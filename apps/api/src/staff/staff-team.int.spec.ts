import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  type Problem,
  platformAuditPageSchema,
  type PlatformAuditEntry,
  problemSchema,
  STAFF_ROLE_PERMISSIONS,
  staffListSchema,
  staffMeSchema,
  staffMemberSchema,
  type StaffRole,
} from '@omnivo/contracts';
import { createDb, type Db } from '@omnivo/db';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, eventually, lockWaitsOfApi, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, refreshCookieOf, type SignedIn, signUp } from '../testing/http.js';
import { StaffConsole, type StaffSignedIn, TestAuthenticator } from '../testing/staff.js';
import {
  addStaff,
  listStaff,
  resetStaffTwoStep,
  StaffCommandError,
  type StaffCommandDeps,
} from './staff-commands.js';

// Step 23b: the team (decision 6) and the platform's audit log (decision 10) end to end: the
// server's command that adds people, /admin/me, the team page and its rules, and the log that
// keeps all of it. The describes run in order and build on each other, like a first week: the
// command adds the team, everyone signs in, the super admin changes roles, resets a lost phone and
// takes someone off; the last test removes a super admin, so it comes last.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let sql: postgres.Sql;
let migrator: Db;
let deps: StaffCommandDeps;
let admin: StaffConsole;

const PASSWORD = 'correct horse battery';
// The console's address in this file. The team page's rows keep it (ip_address)
const ADDRESS = '10.24.0.1';

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function problemOf(response: InjectResponse): Problem {
  return problemSchema.parse(response.json());
}

// Each person's console sign-in, their app, and (for the two workspace owners) their ERP
// sign-in. Filled in as the describes go
interface Person {
  email: string;
  userId: string;
  console: StaffSignedIn;
  authenticator: TestAuthenticator;
}
const NAMES = ['boss', 'deputy', 'farhana', 'finance', 'karim'] as const;
const people: Record<(typeof NAMES)[number], Person> = {
  boss: blank('boss@omnivo.test'),
  deputy: blank('deputy@omnivo.test'),
  farhana: blank('farhana@rahman.test'),
  finance: blank('finance@omnivo.test'),
  karim: blank('karim@karim.test'),
};
const erp: { farhana: SignedIn; karim: SignedIn } = {
  farhana: { accessToken: '', refreshToken: '' },
  karim: { accessToken: '', refreshToken: '' },
};

function blank(email: string): Person {
  return {
    email,
    userId: '',
    console: { accessToken: '', cookie: '' },
    authenticator: new TestAuthenticator('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
  };
}

function as(person: Person) {
  return bearer(person.console.accessToken);
}

function get(url: string, headers: Record<string, string>) {
  return app.inject({ method: 'GET', url, headers, remoteAddress: ADDRESS });
}

function send(method: 'PUT' | 'POST', url: string, by: Person, payload: object) {
  return app.inject({ method, url, headers: as(by), payload, remoteAddress: ADDRESS });
}

async function memberOf(person: Person) {
  const list = staffListSchema.parse((await get('/admin/staff', as(people.boss))).json());
  const member = list.items.find((item) => item.userId === person.userId);
  if (!member) throw new Error(`${person.email} is not on the team`);
  return member;
}

async function sessionExists(sessionId: string): Promise<boolean> {
  return (await sql`SELECT 1 FROM sessions WHERE id = ${sessionId}`).length > 0;
}

// The Better Auth session behind a person's console sign-in
async function consoleSessionOf(person: Person): Promise<string> {
  const [row] = await sql<{ sessionId: string }[]>`
    SELECT DISTINCT session_id AS "sessionId" FROM platform_staff_refresh_tokens
    WHERE user_id = ${person.userId}`;
  if (!row) throw new Error(`${person.email} has no console sign-in`);
  return row.sessionId;
}

// The ERP sign-in goes on: its refresh cookie still renews (and is kept for the next check)
async function expectErpSignedIn(who: 'farhana' | 'karim'): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/refresh',
    cookies: { omnivo_rt: erp[who].refreshToken },
  });
  expect(response.statusCode, response.body).toBe(200);
  erp[who] = { ...erp[who], refreshToken: refreshCookieOf(response) };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  const url = new URL(pg.superuserUrl);
  url.username = 'omnivo_migrator';
  url.password = 'migrator_dev_password';
  migrator = createDb(url.toString(), { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  deps = { migrator, auth: app.get<Auth>(AUTH) };
  admin = new StaffConsole(app, ADDRESS);

  // Two workspace owners, who will be on the team too: most of the team are ERP members
  erp.farhana = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahman.test',
    password: PASSWORD,
  });
  erp.karim = await signUp(app, {
    companyName: 'Karim Traders',
    workspaceSlug: 'karim',
    fullName: 'Karim Uddin',
    email: 'karim@karim.test',
    password: PASSWORD,
  });
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await migrator.$client.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the staff command', () => {
  it('adds a new account, and an ERP member who keeps their password', async () => {
    const add = (email: string, role: StaffRole, fullName?: string) =>
      addStaff(deps, {
        email,
        role,
        fullName,
        password: fullName === undefined ? undefined : PASSWORD,
      });
    const boss = await add('boss@omnivo.test', 'super_admin', 'Al Ekram Hossain');
    expect(boss.createdAccount).toBe(true);
    const farhana = await add('farhana@rahman.test', 'catalog_manager');
    expect(farhana.createdAccount).toBe(false);
    const deputy = await add('deputy@omnivo.test', 'super_admin', 'Sumi Akter');
    const finance = await add('finance@omnivo.test', 'finance', 'Nusrat Jahan');
    const karim = await add('karim@karim.test', 'support');
    people.boss.userId = boss.userId;
    people.farhana.userId = farhana.userId;
    people.deputy.userId = deputy.userId;
    people.finance.userId = finance.userId;
    people.karim.userId = karim.userId;

    // The email is the one place a typo can't hide: upper case and spaces are the same person
    await expect(
      addStaff(deps, {
        email: ' Farhana@Rahman.test ',
        role: 'support',
        fullName: undefined,
        password: undefined,
      }),
    ).rejects.toThrow('farhana@rahman.test is on the team already');

    expect(await listStaff(deps)).toEqual([
      {
        email: 'boss@omnivo.test',
        fullName: 'Al Ekram Hossain',
        role: 'super_admin',
        twoStep: false,
      },
      {
        email: 'farhana@rahman.test',
        fullName: 'Farhana Rahman',
        role: 'catalog_manager',
        twoStep: false,
      },
      { email: 'deputy@omnivo.test', fullName: 'Sumi Akter', role: 'super_admin', twoStep: false },
      { email: 'finance@omnivo.test', fullName: 'Nusrat Jahan', role: 'finance', twoStep: false },
      { email: 'karim@karim.test', fullName: 'Karim Uddin', role: 'support', twoStep: false },
    ]);
  });

  it('refuses what it can’t add, in words the person at the server can act on', async () => {
    const cases: [Parameters<typeof addStaff>[1], string][] = [
      [{ email: 'not an email', role: 'support', fullName: 'X Y', password: PASSWORD }, '--email'],
      [{ email: 'new@omnivo.test', role: 'owner', fullName: 'X Y', password: PASSWORD }, '--role'],
      [
        { email: 'new@omnivo.test', role: undefined, fullName: 'X Y', password: PASSWORD },
        '--role',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: undefined, password: PASSWORD },
        '--name',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: 'X Y', password: undefined },
        '--password-stdin',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: 'X Y', password: 'short' },
        '8 to 128',
      ],
    ];
    for (const [input, words] of cases) {
      const error: unknown = await addStaff(deps, input).catch((caught: unknown) => caught);
      expect(error, JSON.stringify(input)).toBeInstanceOf(StaffCommandError);
      expect(String(error)).toContain(words);
    }
    expect(await sql`SELECT 1 FROM users WHERE email = 'new@omnivo.test'`).toHaveLength(0);

    // A deleted account stays deleted: the command never brings it back onto the team
    await signUp(app, {
      companyName: 'Sylhet Pharmacy',
      workspaceSlug: 'sylhet',
      fullName: 'Rafiq Islam',
      email: 'rafiq@sylhet.test',
      password: PASSWORD,
    });
    await sql`UPDATE users SET deleted_at = now() WHERE email = 'rafiq@sylhet.test'`;
    await expect(
      addStaff(deps, {
        email: 'rafiq@sylhet.test',
        role: 'support',
        fullName: undefined,
        password: undefined,
      }),
    ).rejects.toThrow('The account of rafiq@sylhet.test was deleted.');
  });

  it('takes a new account back when its team row fails', async () => {
    // omnivo_app in the migrator's place: it reads users, but may not add to platform_staff
    // (0091), so the account is made and then the INSERT is refused
    const app_ = createDb(pg.appUrl, { max: 1 });
    try {
      const error: unknown = await addStaff(
        { ...deps, migrator: app_ },
        { email: 'half@omnivo.test', role: 'support', fullName: 'Half Made', password: PASSWORD },
      ).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(StaffCommandError);
    } finally {
      await app_.$client.end();
    }
    expect(await sql`SELECT 1 FROM users WHERE email = 'half@omnivo.test'`).toHaveLength(0);
  });
});

describe('who may use what', () => {
  it('signs everyone in and tells each of them who they are', async () => {
    for (const name of NAMES) {
      const person = people[name];
      const { signedIn, authenticator } = await admin.signInFully(person.email, PASSWORD);
      person.console = signedIn;
      person.authenticator = authenticator;
    }
    const roles: Record<(typeof NAMES)[number], StaffRole> = {
      boss: 'super_admin',
      deputy: 'super_admin',
      farhana: 'catalog_manager',
      finance: 'finance',
      karim: 'support',
    };
    for (const name of NAMES) {
      const response = await get('/admin/me', as(people[name]));
      expect(response.statusCode, response.body).toBe(200);
      const me = staffMeSchema.parse(response.json());
      const role = roles[name];
      expect(me.role, name).toBe(role);
      expect(me.permissions, name).toEqual([...STAFF_ROLE_PERMISSIONS[role]]);
    }
  });

  it('wants a staff token, and the permission of each route', async () => {
    const none = await get('/admin/me', {});
    expect(none.statusCode, none.body).toBe(401);
    expect(problemOf(none).code).toBe('staff_only');
    // A member's token of the same person is no staff token (another audience)
    const member = await get('/admin/me', bearer(erp.farhana.accessToken));
    expect(member.statusCode, member.body).toBe(401);
    expect(problemOf(member).code).toBe('staff_only');

    // The team page is the super admins'; the log is theirs and Finance's
    const checks: [Person, string, number][] = [
      [people.farhana, '/admin/staff', 403],
      [people.finance, '/admin/staff', 403],
      [people.karim, '/admin/staff', 403],
      [people.deputy, '/admin/staff', 200],
      [people.finance, '/admin/audit-logs', 200],
      [people.farhana, '/admin/audit-logs', 403],
      [people.karim, '/admin/audit-logs', 403],
    ];
    for (const [person, url, status] of checks) {
      const response = await get(url, as(person));
      expect(response.statusCode, `${person.email} ${url}`).toBe(status);
      if (status === 403) {
        expect(problemOf(response).code).toBe('staff_permission_missing');
      }
    }
  });
});

describe('the team page', () => {
  it('lists the team, oldest first, with who has set up the app', async () => {
    const response = await get('/admin/staff', as(people.boss));
    expect(response.statusCode, response.body).toBe(200);
    const { items } = staffListSchema.parse(response.json());
    expect(items.map((item) => item.email)).toEqual([
      'boss@omnivo.test',
      'farhana@rahman.test',
      'deputy@omnivo.test',
      'finance@omnivo.test',
      'karim@karim.test',
    ]);
    for (const item of items) {
      expect(item).toMatchObject({ twoStep: 'on', recoveryCodesLeft: 10 });
      expect(item.lastSignedInAt).not.toBeNull();
    }
    // A deleted account (Rafiq's, above) is never on the list, and neither is anyone else
    expect(items).toHaveLength(5);
  });

  it('never lets a super admin change their own staff account', async () => {
    const self = await memberOf(people.boss);
    const tries = [
      send('PUT', `/admin/staff/${self.userId}/role`, people.boss, {
        role: 'support',
        version: self.version,
      }),
      send('POST', `/admin/staff/${self.userId}/reset-two-step`, people.boss, {
        version: self.version,
      }),
      send('POST', `/admin/staff/${self.userId}/remove`, people.boss, { version: self.version }),
    ];
    for (const response of await Promise.all(tries)) {
      expect(response.statusCode, response.body).toBe(409);
      expect(problemOf(response).code).toBe('staff_self');
    }
    const unknown = await send('PUT', `/admin/staff/${randomUUID()}/role`, people.boss, {
      role: 'support',
      version: 1,
    });
    expect(unknown.statusCode, unknown.body).toBe(404);
    expect(problemOf(unknown).code).toBe('staff_not_found');
  });

  it('changes a role, which counts from the person’s next click', async () => {
    const before = await memberOf(people.farhana);
    const changed = await send('PUT', `/admin/staff/${before.userId}/role`, people.boss, {
      role: 'finance',
      version: before.version,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const after = staffMemberSchema.parse(changed.json());
    expect(after).toMatchObject({ role: 'finance', version: before.version + 1 });
    // No new sign-in: the token she has reads the log now, which Catalog Manager could not
    expect((await get('/admin/audit-logs', as(people.farhana))).statusCode).toBe(200);

    // The same role again changes nothing: no new version and no new row in the log
    const rows = async () =>
      (
        await sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM platform_audit_logs WHERE action = 'staff.role_changed'`
      )[0]?.n;
    const count = await rows();
    const same = await send('PUT', `/admin/staff/${before.userId}/role`, people.boss, {
      role: 'finance',
      version: after.version,
    });
    expect(staffMemberSchema.parse(same.json()).version).toBe(after.version);
    expect(await rows()).toBe(count);

    // A page opened before the change sends the old version
    const stale = await send('PUT', `/admin/staff/${before.userId}/role`, people.deputy, {
      role: 'support',
      version: before.version,
    });
    expect(stale.statusCode, stale.body).toBe(409);
    expect(problemOf(stale).code).toBe('version_conflict');
  });

  it('resets a lost phone: the console signs out, the ERP does not', async () => {
    const before = await memberOf(people.farhana);
    const sessionId = await consoleSessionOf(people.farhana);
    const response = await send(
      'POST',
      `/admin/staff/${before.userId}/reset-two-step`,
      people.boss,
      { version: before.version },
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(staffMemberSchema.parse(response.json())).toMatchObject({
      twoStep: 'not_set_up',
      recoveryCodesLeft: 0,
      version: before.version + 1,
    });
    expect(await sessionExists(sessionId)).toBe(false);
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.farhana.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    await expectErpSignedIn('farhana');

    // Her next sign-in sets up a new app; the old one's codes are worth nothing now
    const next = await admin.signIn(people.farhana.email, PASSWORD);
    expect(next.step).toBe('setup');
    ({ signedIn: people.farhana.console, authenticator: people.farhana.authenticator } =
      await admin.signInFully(people.farhana.email, PASSWORD));
  });

  it('takes someone off the team, and nothing else of theirs', async () => {
    const before = await memberOf(people.karim);
    const sessionId = await consoleSessionOf(people.karim);
    const removed = await send('POST', `/admin/staff/${before.userId}/remove`, people.boss, {
      version: before.version,
    });
    expect(removed.statusCode, removed.body).toBe(204);

    // The console closes at once, token and cookie
    const me = await get('/admin/me', as(people.karim));
    expect(me.statusCode, me.body).toBe(403);
    expect(problemOf(me).code).toBe('staff_only');
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.karim.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    expect(await sessionExists(sessionId)).toBe(false);
    expect(
      await sql`SELECT 1 FROM platform_staff_recovery_codes WHERE user_id = ${before.userId}`,
    ).toHaveLength(0);
    const again = await send('POST', `/admin/staff/${before.userId}/remove`, people.boss, {
      version: before.version,
    });
    expect(problemOf(again).code).toBe('staff_not_found');

    // His workspace sign-in goes on, and he can still sign in to it
    await expectErpSignedIn('karim');
    await logIn(app, {
      workspace: 'karim',
      email: 'karim@karim.test',
      password: PASSWORD,
      keepSignedIn: false,
    });
  });
});

describe('the platform audit log', () => {
  it('pages through every row, newest first', async () => {
    const seen: PlatformAuditEntry[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
      const response = await get(`/admin/audit-logs?limit=4${query}`, as(people.finance));
      expect(response.statusCode, response.body).toBe(200);
      const page = platformAuditPageSchema.parse(response.json());
      seen.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor !== null);
    const all = await sql<{ id: string }[]>`
      SELECT id FROM platform_audit_logs ORDER BY created_at DESC, id DESC`;
    expect(seen.map((entry) => entry.id)).toEqual(all.map((row) => row.id));
  });

  it('shows one person’s history, with who did each step', async () => {
    const response = await get(
      `/admin/audit-logs?entityType=staff&entityId=${people.farhana.userId}&limit=100`,
      as(people.finance),
    );
    const { items } = platformAuditPageSchema.parse(response.json());
    expect(new Set(items.map((entry) => entry.entityId))).toEqual(new Set([people.farhana.userId]));
    const byAction = (action: string) => items.filter((entry) => entry.action === action);

    // The command: no person signed in, so no actor
    expect(byAction('staff.added')).toHaveLength(1);
    expect(byAction('staff.added')[0]).toMatchObject({
      actor: null,
      changes: { role: { from: null, to: 'catalog_manager' } },
    });
    // Her own sign-ins, and the boss's changes, from the console's address
    expect(byAction('staff.signed_in')).toHaveLength(2);
    expect(byAction('staff.signed_in')[0]?.actor).toEqual({
      id: people.farhana.userId,
      fullName: 'Farhana Rahman',
    });
    expect(byAction('staff.role_changed')).toEqual([
      expect.objectContaining({
        actor: { id: people.boss.userId, fullName: 'Al Ekram Hossain' },
        changes: { role: { from: 'catalog_manager', to: 'finance' } },
        ipAddress: ADDRESS,
      }),
    ]);
    expect(byAction('staff.two_step_reset')[0]?.actor?.id).toBe(people.boss.userId);
    expect(byAction('staff.two_step_enabled')).toHaveLength(2);

    const removed = await get(
      `/admin/audit-logs?entityType=staff&entityId=${people.karim.userId}`,
      as(people.finance),
    );
    expect(
      platformAuditPageSchema.parse(removed.json()).items.find((e) => e.action === 'staff.removed'),
    ).toMatchObject({ changes: { role: { from: 'support', to: null } } });
  });
});

describe('the command’s reset', () => {
  it('resets someone who lost everything, from the server', async () => {
    const sessionId = await consoleSessionOf(people.farhana);
    await resetStaffTwoStep(deps, { email: 'farhana@rahman.test' });
    expect(await sessionExists(sessionId)).toBe(false);
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.farhana.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    await expectErpSignedIn('farhana');
    const member = await memberOf(people.farhana);
    expect(member).toMatchObject({ twoStep: 'not_set_up', recoveryCodesLeft: 0 });
    const [row] = await sql<{ actor: string | null }[]>`
      SELECT actor_user_id AS actor FROM platform_audit_logs
      WHERE entity_id = ${people.farhana.userId} AND action = 'staff.two_step_reset'
      ORDER BY created_at DESC LIMIT 1`;
    expect(row).toEqual({ actor: null });

    await expect(resetStaffTwoStep(deps, { email: 'karim@karim.test' })).rejects.toThrow(
      'karim@karim.test is not on the team.',
    );
    await expect(resetStaffTwoStep(deps, { email: 'nobody@omnivo.test' })).rejects.toThrow(
      'nobody@omnivo.test has no account.',
    );
  });
});

describe('the last super admin', () => {
  it('stays, even when two super admins take each other off at the same moment', async () => {
    const boss = await memberOf(people.boss);
    const deputy = await memberOf(people.deputy);
    // The test holds the trigger's lock (0093), so both requests pass the API's own check (each
    // still sees the other) and then wait in the trigger. Released, the first goes through, and
    // the second finds no super admin left
    const gate = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended('platform_staff_super_admins', 0))`;
      const sent = [
        send('POST', `/admin/staff/${deputy.userId}/remove`, people.boss, {
          version: deputy.version,
        }),
        send('POST', `/admin/staff/${boss.userId}/remove`, people.deputy, {
          version: boss.version,
        }),
      ];
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
      return { all: Promise.all(sent) };
    });
    const answers = await gate.all;
    expect(answers.map((response) => response.statusCode).sort()).toEqual([204, 409]);
    const refused = answers.find((response) => response.statusCode === 409);
    if (!refused) throw new Error('No refusal');
    expect(problemOf(refused).code).toBe('staff_last_super_admin');
    const supers = await sql`SELECT 1 FROM platform_staff WHERE role = 'super_admin'`;
    expect(supers).toHaveLength(1);
  });
});
