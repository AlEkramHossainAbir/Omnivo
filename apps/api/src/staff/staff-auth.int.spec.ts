import { createHash } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  authSessionSchema,
  type Problem,
  problemSchema,
  STAFF_CHALLENGE_MINUTES,
  STAFF_SESSION_HOURS,
  staffMeSchema,
  type StaffRole,
  staffTwoStepSetupResultSchema,
} from '@omnivo/contracts';
import { createDb, type Db } from '@omnivo/db';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, refreshCookieOf, signUp } from '../testing/http.js';
import { STAFF_COOKIE, StaffConsole, staffCookieOf, TestAuthenticator } from '../testing/staff.js';
import { addStaff } from './staff-commands.js';

// Step 23b: the Admin console's sign-in end to end (decisions 2–5), against a real database
// (0092 and 0093) and a real Redis (the limits). Each describe signs in its own people from its
// own address: the limits count misses per email and per address across the whole file, so a
// group that shared either would stop the next group's sign-ins.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser, to look at rows no route shows (a challenge's tries, a session) and to move a
// row's time back, which no route does
let sql: postgres.Sql;
// The server's command adds the team (no route does), as the migrator, like staff-cli.ts
let migrator: Db;

const PASSWORD = 'correct horse battery';

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function problemOf(response: InjectResponse): Problem {
  return problemSchema.parse(response.json());
}

// A new account on the team, made by the command: no workspace, only the console
async function addToTeam(email: string, role: StaffRole = 'catalog_manager'): Promise<string> {
  const { userId } = await addStaff(
    { migrator, auth: app.get<Auth>(AUTH) },
    { email, role, fullName: 'Nusrat Jahan', password: PASSWORD },
  );
  return userId;
}

async function challengeOf(
  userId: string,
): Promise<{ sessionId: string; kind: string; tries: number; secretSealed: Buffer | null }[]> {
  return sql`
    SELECT session_id AS "sessionId", kind, tries, secret_sealed AS "secretSealed"
    FROM platform_staff_challenges WHERE user_id = ${userId}`;
}

async function refreshRowsOf(
  userId: string,
): Promise<{ sessionId: string; expiresAt: Date; usedAt: Date | null; tokenHash: string }[]> {
  return sql`
    SELECT session_id AS "sessionId", expires_at AS "expiresAt", used_at AS "usedAt",
           token_hash AS "tokenHash"
    FROM platform_staff_refresh_tokens WHERE user_id = ${userId} ORDER BY created_at`;
}

async function sessionExists(sessionId: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM sessions WHERE id = ${sessionId}`;
  return rows.length > 0;
}

async function onlyChallengeOf(userId: string) {
  const rows = await challengeOf(userId);
  expect(rows).toHaveLength(1);
  const [row] = rows;
  if (!row) throw new Error(`No challenge for ${userId}`);
  return row;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  const url = new URL(pg.superuserUrl);
  url.username = 'omnivo_migrator';
  url.password = 'migrator_dev_password';
  migrator = createDb(url.toString(), { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await migrator.$client.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may call the sign-in', () => {
  // Made in the test, not here: the app exists only once beforeAll ran
  const admin = () => new StaffConsole(app, '10.23.1.1');

  it('answers only the console’s own page', async () => {
    await addToTeam('origin@omnivo.test');
    const body = { email: 'origin@omnivo.test', password: PASSWORD };
    // No Origin at all (curl, a script) and the address of a shop, which is the same site
    for (const origin of [null, 'http://sunan.localhost:4321', 'http://localhost:5173']) {
      const response = await admin().post('/staff-auth/sign-in', { body, origin });
      expect(response.statusCode, `${String(origin)}: ${response.body}`).toBe(403);
      expect(problemOf(response).code).toBe('staff_origin_refused');
    }
    // The refresh and the sign-out too: they carry the cookie, which is what a shop's script
    // would be after
    for (const url of ['/staff-auth/refresh', '/staff-auth/sign-out']) {
      const response = await admin().post(url, { cookie: 'anything', origin: null });
      expect(problemOf(response).code, url).toBe('staff_origin_refused');
    }
    // The refusals were not sign-in tries: the right password still works at once
    expect((await admin().signIn('origin@omnivo.test', PASSWORD)).step).toBe('setup');
  });

  it('is off on a server without ADMIN_ORIGIN or CREDENTIALS_KEY', async () => {
    const config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
    for (const admin of [
      { ...config.admin, origin: null },
      { ...config.admin, credentialsKey: null },
    ]) {
      const off = await createTestApp({ ...config, admin });
      try {
        const response = await new StaffConsole(off, '10.23.1.2').post('/staff-auth/sign-in', {
          body: { email: 'origin@omnivo.test', password: PASSWORD },
        });
        expect(response.statusCode, response.body).toBe(503);
        expect(problemOf(response).code).toBe('admin_console_off');
      } finally {
        await off.close();
      }
    }
  });

  it('gives a member who is not on the team the answer of a wrong password', async () => {
    await signUp(app, {
      companyName: 'Karim Traders',
      workspaceSlug: 'karim',
      fullName: 'Karim Uddin',
      email: 'karim@karim.test',
      password: PASSWORD,
    });
    const [user] = await sql<
      { id: string }[]
    >`SELECT id FROM users WHERE email = 'karim@karim.test'`;
    if (!user) throw new Error('No Karim');
    const sessions = async () =>
      (await sql`SELECT 1 FROM sessions WHERE user_id = ${user.id}`).length;
    const before = await sessions();

    const right = await admin().post('/staff-auth/sign-in', {
      body: { email: 'karim@karim.test', password: PASSWORD },
    });
    const wrong = await admin().post('/staff-auth/sign-in', {
      body: { email: 'karim@karim.test', password: 'not his password' },
    });
    // The same status, code and words: the console never says an ERP password was right
    expect(right.statusCode, right.body).toBe(401);
    const shape = ({ status, code, title, detail }: Problem) => ({ status, code, title, detail });
    expect(shape(problemOf(right))).toEqual(shape(problemOf(wrong)));
    expect(problemOf(right).code).toBe('invalid_credentials');
    // Better Auth made a session for the right password; nothing may use it, so it is gone
    expect(await sessions()).toBe(before);
  });
});

describe('setting up the app', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.2.1');
  });
  let userId = '';
  let challenge = '';
  let secret = '';
  let firstCode = '';
  let authenticator: TestAuthenticator;

  it('asks a new member for the app, with a secret that is sealed in the database', async () => {
    userId = await addToTeam('setup@omnivo.test');
    const response = await admin.post('/staff-auth/sign-in', {
      body: { email: 'setup@omnivo.test', password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const result = await admin.signIn('setup@omnivo.test', PASSWORD);
    if (result.step !== 'setup') throw new Error('Expected the setup');
    // 20 random bytes, Base32: what every authenticator app takes
    expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(result.otpauthUri).toContain(`secret=${result.secret}`);
    expect(result.otpauthUri).toContain('issuer=Omnivo%20Admin');
    const minutes = (Date.parse(result.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(STAFF_CHALLENGE_MINUTES - 1);
    expect(minutes).toBeLessThanOrEqual(STAFF_CHALLENGE_MINUTES);

    // The second sign-in replaced the first one's challenge: one challenge, the newer one
    const row = await onlyChallengeOf(userId);
    expect(row.kind).toBe('setup');
    // Sealed, never the secret itself: a copy of the database does not give the codes
    expect(row.secretSealed).not.toBeNull();
    expect(row.secretSealed?.includes(Buffer.from(result.secret))).toBe(false);
    challenge = result.challenge;
    secret = result.secret;
    authenticator = new TestAuthenticator(secret);
  });

  it('ends the older challenge and its session when the person signs in again', async () => {
    const older = await onlyChallengeOf(userId);
    const newer = await admin.signIn('setup@omnivo.test', PASSWORD);
    if (newer.step !== 'setup') throw new Error('Expected the setup');
    expect(await sessionExists(older.sessionId)).toBe(false);
    // The older challenge's QR code no longer sets anything up
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    challenge = newer.challenge;
    secret = newer.secret;
    authenticator = new TestAuthenticator(secret);
  });

  it('refuses a setup sent to the code route, without spending a try', async () => {
    const response = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: '123456' },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
  });

  it('counts a wrong first code', async () => {
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: authenticator.wrongCode() },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response)).toMatchObject({
      code: 'two_step_code_wrong',
      params: { triesLeft: 4 },
    });
    expect((await onlyChallengeOf(userId)).tries).toBe(1);
  });

  it('turns two-step on with the first right code and signs the person in', async () => {
    const [before] = await sql<{ version: number }[]>`
      SELECT version FROM platform_staff WHERE user_id = ${userId}`;
    firstCode = await authenticator.code();
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: firstCode },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = staffTwoStepSetupResultSchema.parse(response.json());

    // Ten codes on paper, shown once, kept only as hashes of their 12 characters
    expect(body.recoveryCodes).toHaveLength(10);
    for (const code of body.recoveryCodes)
      expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const hashes = await sql<{ codeHash: string }[]>`
      SELECT code_hash AS "codeHash" FROM platform_staff_recovery_codes WHERE user_id = ${userId}`;
    const expected = body.recoveryCodes.map((code) =>
      createHash('sha256').update(code.replaceAll('-', '')).digest('hex'),
    );
    expect(hashes.map((row) => row.codeHash).sort()).toEqual(expected.sort());

    // The cookie: httpOnly, Strict, only for /staff-auth, ending with the sign-in
    const cookie = response.cookies.find((c) => c.name === STAFF_COOKIE);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/staff-auth' });
    const [refresh] = await refreshRowsOf(userId);
    if (!refresh || !cookie?.expires) throw new Error('No refresh row or cookie end');
    const hours = (refresh.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(STAFF_SESSION_HOURS - 0.1);
    expect(hours).toBeLessThanOrEqual(STAFF_SESSION_HOURS);
    expect(Math.abs(cookie.expires.getTime() - refresh.expiresAt.getTime())).toBeLessThan(1_000);
    // The cookie keeps only a hash in the database
    expect(refresh.tokenHash).toBe(createHash('sha256').update(cookie.value).digest('hex'));
    expect(Date.parse(body.session.accessTokenExpiresAt)).toBeLessThanOrEqual(
      refresh.expiresAt.getTime(),
    );

    // The challenge is spent; the person's row has the app, one version newer
    expect(await challengeOf(userId)).toEqual([]);
    const [after] = await sql<{ version: number; enabled: Date | null; signedIn: Date | null }[]>`
      SELECT version, totp_enabled_at AS enabled, last_signed_in_at AS "signedIn"
      FROM platform_staff WHERE user_id = ${userId}`;
    expect(after?.version).toBe((before?.version ?? 0) + 1);
    expect(after?.enabled).not.toBeNull();
    expect(after?.signedIn).not.toBeNull();
    const actions = await sql<{ action: string; actor: string | null }[]>`
      SELECT action, actor_user_id AS actor FROM platform_audit_logs
      WHERE entity_id = ${userId} ORDER BY created_at`;
    // Not by their order: the last two share one transaction, and so one created_at
    expect(actions).toHaveLength(3);
    expect(actions).toEqual(
      expect.arrayContaining([
        { action: 'staff.added', actor: null },
        { action: 'staff.two_step_enabled', actor: userId },
        { action: 'staff.signed_in', actor: userId },
      ]),
    );

    // /admin/me says who it is and when this sign-in ends
    const me = await app.inject({
      method: 'GET',
      url: '/admin/me',
      headers: bearer(body.session.accessToken),
    });
    expect(me.statusCode, me.body).toBe(200);
    expect(staffMeSchema.parse(me.json())).toMatchObject({
      user: { id: userId, email: 'setup@omnivo.test' },
      role: 'catalog_manager',
      recoveryCodesLeft: 10,
      sessionExpiresAt: refresh.expiresAt.toISOString(),
    });
  });

  it('asks for a code at the next sign-in, and never takes the same code twice', async () => {
    const next = await admin.signIn('setup@omnivo.test', PASSWORD);
    expect(next.step).toBe('code');
    const used = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code: firstCode },
    });
    expect(used.statusCode, used.body).toBe(401);
    expect(problemOf(used)).toMatchObject({
      code: 'two_step_code_wrong',
      params: { triesLeft: 4 },
    });
    const ok = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code: await authenticator.code() },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    authSessionSchema.parse(ok.json());
  });
});

describe('codes and recovery codes', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.3.1');
  });
  let userId = '';
  let authenticator: TestAuthenticator;
  let recoveryCodes: string[] = [];

  it('refuses a code sent to the setup route, without spending a try', async () => {
    userId = await addToTeam('codes@omnivo.test');
    ({ authenticator, recoveryCodes } = await admin.signInFully('codes@omnivo.test', PASSWORD));
    const next = await admin.signIn('codes@omnivo.test', PASSWORD);
    // One code for both requests: the refusal comes before the code is looked at, so the code is
    // not used up (and a third code inside 30 seconds would make the helper wait for the clock)
    const code = await authenticator.code();
    const refused = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge: next.challenge, code },
    });
    expect(refused.statusCode, refused.body).toBe(401);
    expect(problemOf(refused).code).toBe('staff_challenge_ended');
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
    // The same challenge and the same code still work where they belong
    const ok = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code },
    });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('takes a recovery code once, typed in any case and with its dashes', async () => {
    const code = (recoveryCodes[3] ?? '').toLowerCase();
    const first = await admin.signIn('codes@omnivo.test', PASSWORD);
    const used = await admin.post('/staff-auth/two-step', {
      body: { method: 'recovery', challenge: first.challenge, code },
    });
    expect(used.statusCode, used.body).toBe(200);
    const access = authSessionSchema.parse(used.json()).accessToken;
    const me = await app.inject({ method: 'GET', url: '/admin/me', headers: bearer(access) });
    expect(staffMeSchema.parse(me.json()).recoveryCodesLeft).toBe(9);
    const [audit] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM platform_audit_logs
      WHERE entity_id = ${userId} AND action = 'staff.recovery_code_used'`;
    expect(audit?.n).toBe(1);

    // The same code again, without its dashes this time: used up
    const second = await admin.signIn('codes@omnivo.test', PASSWORD);
    const again = await admin.post('/staff-auth/two-step', {
      body: { method: 'recovery', challenge: second.challenge, code: code.replaceAll('-', '') },
    });
    expect(again.statusCode, again.body).toBe(401);
    expect(problemOf(again)).toMatchObject({
      code: 'recovery_code_wrong',
      params: { triesLeft: 4 },
    });
  });
});

describe('the limits', () => {
  it('end a challenge at the fifth wrong code, and then stop the email', async () => {
    const userId = await addToTeam('guess@omnivo.test');
    const admin = new StaffConsole(app, '10.23.4.1');
    const { authenticator } = await admin.signInFully('guess@omnivo.test', PASSWORD);
    const { challenge } = await admin.signIn('guess@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    for (const triesLeft of [4, 3, 2, 1, 0]) {
      const response = await admin.post('/staff-auth/two-step', {
        body: { method: 'code', challenge, code: authenticator.wrongCode() },
      });
      expect(problemOf(response)).toMatchObject({
        code: 'two_step_code_wrong',
        params: { triesLeft },
      });
    }
    // The last try deleted the challenge and its session: even the right code is too late
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
    const late = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(problemOf(late).code).toBe('staff_challenge_ended');

    // Five misses for this email: the right password waits now, from any address
    for (const address of ['10.23.4.1', '10.23.4.2']) {
      const response = await new StaffConsole(app, address).post('/staff-auth/sign-in', {
        body: { email: 'guess@omnivo.test', password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(429);
      expect(problemOf(response)).toMatchObject({
        code: 'staff_sign_in_too_many',
        params: { minutes: 15 },
      });
    }
  });

  it('are asked before every code, not only before the password', async () => {
    const userId = await addToTeam('slow@omnivo.test');
    const here = new StaffConsole(app, '10.23.4.3');
    const { authenticator } = await here.signInFully('slow@omnivo.test', PASSWORD);
    const { challenge } = await here.signIn('slow@omnivo.test', PASSWORD);
    // Someone else guesses the password from another address meanwhile
    const there = new StaffConsole(app, '10.23.4.4');
    for (let i = 0; i < 5; i += 1) {
      const response = await there.post('/staff-auth/sign-in', {
        body: { email: 'slow@omnivo.test', password: `guess ${String(i)}` },
      });
      expect(response.statusCode).toBe(401);
    }
    const response = await here.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(429);
    // Refused before the code was looked at: no try spent, the challenge waits
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
  });

  it('stop one address, counted by its /64, after 20 misses on any accounts', async () => {
    await addToTeam('busy@omnivo.test');
    for (let i = 1; i <= 20; i += 1) {
      // Twenty addresses of one IPv6 network, and twenty emails nobody has
      const response = await new StaffConsole(app, `2001:db8:23:1::${i.toString(16)}`).post(
        '/staff-auth/sign-in',
        { body: { email: `nobody${String(i)}@omnivo.test`, password: PASSWORD } },
      );
      expect(response.statusCode).toBe(401);
    }
    const sameNetwork = await new StaffConsole(app, '2001:db8:23:1::ff').post(
      '/staff-auth/sign-in',
      { body: { email: 'busy@omnivo.test', password: PASSWORD } },
    );
    expect(sameNetwork.statusCode, sameNetwork.body).toBe(429);
    // The account itself is fine: from another network the same sign-in goes on
    const elsewhere = await new StaffConsole(app, '2001:db8:23:2::1').signIn(
      'busy@omnivo.test',
      PASSWORD,
    );
    expect(elsewhere.step).toBe('setup');
  });
});

describe('between the two steps', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.5.1');
  });

  it('ends a challenge after five minutes', async () => {
    const userId = await addToTeam('late@omnivo.test');
    const { challenge } = await admin.signIn('late@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    // Both times back, so the table's check (at most 5 minutes after created_at) still holds
    await sql`
      UPDATE platform_staff_challenges
      SET created_at = created_at - interval '10 minutes',
          expires_at = expires_at - interval '10 minutes'
      WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: '123456' },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
  });

  it('ends a challenge of someone taken off the team meanwhile', async () => {
    const userId = await addToTeam('leaver@omnivo.test');
    const { authenticator } = await admin.signInFully('leaver@omnivo.test', PASSWORD);
    const { challenge } = await admin.signIn('leaver@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    // As the server's own fix would: the challenge hangs on users, so it stays behind
    await sql`DELETE FROM platform_staff WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
  });
});

describe('refresh and sign-out', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.6.1');
  });

  it('renews the token, never the sign-in’s end, and a copied cookie ends it all', async () => {
    const userId = await addToTeam('refresh@omnivo.test');
    const { signedIn } = await admin.signInFully('refresh@omnivo.test', PASSWORD);
    const [first] = await refreshRowsOf(userId);
    if (!first) throw new Error('No refresh row');

    const renewed = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(renewed.statusCode, renewed.body).toBe(200);
    expect(renewed.headers['cache-control']).toBe('no-store');
    authSessionSchema.parse(renewed.json());
    const next = staffCookieOf(renewed);
    expect(next).not.toBe(signedIn.cookie);
    const rows = await refreshRowsOf(userId);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.usedAt).not.toBeNull();
    // The new row ends when the first did: twelve hours after the code, however often it renews
    expect(rows[1]?.expiresAt.toISOString()).toBe(first.expiresAt.toISOString());

    // The first cookie again: someone kept a copy. Both copies stop, and the cookie is cleared
    const copied = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(copied.statusCode, copied.body).toBe(401);
    expect(problemOf(copied).code).toBe('session_ended');
    expect(copied.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(first.sessionId)).toBe(false);
    const dead = await admin.post('/staff-auth/refresh', { cookie: next });
    expect(problemOf(dead).code).toBe('session_ended');

    const none = await admin.post('/staff-auth/refresh');
    expect(none.statusCode, none.body).toBe(401);
    expect(problemOf(none).code).toBe('session_ended');
  });

  it('never gives an access token that outlives the sign-in', async () => {
    const userId = await addToTeam('ending@omnivo.test');
    const { signedIn } = await admin.signInFully('ending@omnivo.test', PASSWORD);
    // The sign-in's last two minutes, as if the code was typed 11 h 58 min ago. The access
    // token lives longer than that (15 minutes), so the end must cut it
    await sql`
      UPDATE platform_staff_refresh_tokens SET expires_at = now() + interval '2 minutes'
      WHERE user_id = ${userId}`;
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    const renewed = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(renewed.statusCode, renewed.body).toBe(200);
    const session = authSessionSchema.parse(renewed.json());
    expect(Date.parse(session.accessTokenExpiresAt)).toBeLessThanOrEqual(row.expiresAt.getTime());
    const cookie = renewed.cookies.find((c) => c.name === STAFF_COOKIE);
    if (!cookie?.expires) throw new Error('No cookie end');
    expect(Math.abs(cookie.expires.getTime() - row.expiresAt.getTime())).toBeLessThan(1_000);
  });

  it('signs out of the console only, and is quiet about a cookie that renews nothing', async () => {
    // A workspace owner on the team: the ERP sign-in and the console's are two sign-ins
    const erp = await signUp(app, {
      companyName: 'Rahman Garments',
      workspaceSlug: 'rahman',
      fullName: 'Farhana Rahman',
      email: 'farhana@rahman.test',
      password: PASSWORD,
    });
    const userId = await addStaff(
      { migrator, auth: app.get<Auth>(AUTH) },
      {
        email: 'farhana@rahman.test',
        role: 'finance',
        fullName: undefined,
        password: undefined,
      },
    ).then((added) => added.userId);
    const { signedIn } = await admin.signInFully('farhana@rahman.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');

    const out = await admin.post('/staff-auth/sign-out', { cookie: signedIn.cookie });
    expect(out.statusCode, out.body).toBe(204);
    expect(out.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
    const after = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(problemOf(after).code).toBe('session_ended');

    // The ERP sign-in goes on
    const erpRefresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { omnivo_rt: erp.refreshToken },
    });
    expect(erpRefresh.statusCode, erpRefresh.body).toBe(200);
    refreshCookieOf(erpRefresh);

    // Twice, and with no cookie at all: still "signed out"
    for (const again of [
      await admin.post('/staff-auth/sign-out', { cookie: signedIn.cookie }),
      await admin.post('/staff-auth/sign-out'),
    ]) {
      expect(again.statusCode, again.body).toBe(204);
    }
  });

  it('ends the sign-in of someone taken off the team at the next refresh', async () => {
    const userId = await addToTeam('gone@omnivo.test');
    const { signedIn } = await admin.signInFully('gone@omnivo.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    await sql`DELETE FROM platform_staff WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('session_ended');
    expect(response.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
  });

  it('sweeps everyone’s ended sign-ins at the next sign-in', async () => {
    const userId = await addToTeam('old@omnivo.test');
    await admin.signInFully('old@omnivo.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    // Signed in 13 hours ago: ended an hour ago, and nobody signed out
    await sql`
      UPDATE platform_staff_refresh_tokens
      SET created_at = now() - interval '13 hours', expires_at = now() - interval '1 hour'
      WHERE user_id = ${userId}`;
    await addToTeam('new@omnivo.test');
    await admin.signIn('new@omnivo.test', PASSWORD);
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
  });
});
