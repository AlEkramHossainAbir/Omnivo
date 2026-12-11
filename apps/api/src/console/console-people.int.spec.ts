import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type ConsolePerson,
  consolePersonPageSchema,
  consolePersonSchema,
  platformAuditPageSchema,
  problemSchema,
  roleSchema,
  type SignUpInput,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { hashInvitationToken } from '../invitations/invitation-token.js';
import { createTestApp, testConfig } from '../testing/app.js';
import { answered, refused, type Send, sender, staffMember } from '../testing/console.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import {
  bearer,
  type SignedIn,
  signUp,
  verificationTokenFor,
  verifyEmail,
} from '../testing/http.js';
import { tenantIdOf } from '../testing/storefront.js';

// Step 31a: the console's People page. Who may use it, what a person's page shows, and the four
// actions (send the link, mark confirmed, turn off, turn on) with what each does to the sign-in.
// Farhana owns Rahman Garments (confirmed), Karim signed up for Karim Electronics and never opened
// the link, Mitu joined Rahman by an invitation. The describes run in order and build on each
// other.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let sql: postgres.Sql;
const as = {} as Record<'superAdmin' | 'catalog' | 'support', Send>;
let nadiaId: string;
let farhana: SignedIn;
let farhanaId: string;
let karimId: string;
let karimTenantId: string;
let mituId: string;
let rahmanId: string;

const FARHANA: SignUpInput = {
  companyName: 'Rahman Garments',
  workspaceSlug: 'rahman',
  fullName: 'Farhana Rahman',
  email: 'farhana@rahmangarments.com',
  password: 'Rahman-garments-2026',
};
const KARIM: SignUpInput = {
  companyName: 'Karim Electronics',
  workspaceSlug: 'karimelectronics',
  fullName: 'Karim Hossain',
  email: 'karim@karimelectronics.com',
  password: 'Karim-electronics-2026',
};
const REASON = 'The owner called Support: the email never arrived.';

const personOf = (userId: string) =>
  answered(as.superAdmin('GET', `/admin/people/${userId}`), 200, consolePersonSchema);

const act = (
  userId: string,
  action: 'send-link' | 'confirm-email' | 'disable' | 'enable',
  payload: object,
  send: Send = as.superAdmin,
) => send('POST', `/admin/people/${userId}/${action}`, payload);

async function turnOff(userId: string): Promise<ConsolePerson> {
  const { version } = await personOf(userId);
  return answered(act(userId, 'disable', { reason: REASON, version }), 200, consolePersonSchema);
}

async function turnOn(userId: string): Promise<ConsolePerson> {
  const { version } = await personOf(userId);
  return answered(act(userId, 'enable', { reason: REASON, version }), 200, consolePersonSchema);
}

function login(email: string, password: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password, keepSignedIn: true },
  });
}

function codeOf(response: InjectResponse): string {
  return problemSchema.parse(response.json()).code;
}

const countRow = z.array(z.object({ n: z.number() }));

async function sessionCount(userId: string): Promise<number> {
  const [row] = countRow.parse(
    await sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${userId}`,
  );
  return row?.n ?? 0;
}

async function outboxCount(type: string, tenantId: string, userId: string): Promise<number> {
  const [row] = countRow.parse(
    await sql`
      SELECT count(*)::int AS n FROM outbox_events
      WHERE type = ${type} AND tenant_id = ${tenantId} AND payload->>'userId' = ${userId}`,
  );
  return row?.n ?? 0;
}

async function platformRows(action: string, userId: string) {
  return z.array(z.object({ workspace: z.string().nullable(), changes: z.unknown() })).parse(
    await sql`
        SELECT workspace_id::text AS workspace, payload->'changes' AS changes
        FROM platform_audit_logs
        WHERE entity_type = 'user' AND entity_id = ${userId} AND action = ${action}
        ORDER BY created_at, id`,
  );
}

async function userIdOf(email: string): Promise<string> {
  const [row] = z
    .array(z.object({ id: z.string() }))
    .parse(await sql`SELECT id::text FROM users WHERE email = ${email}`);
  if (!row) throw new Error(`no user ${email}`);
  return row.id;
}

// Farhana invites someone into Rahman Garments, and the test gives the invitation a token it
// knows (no worker runs here), as the billing spec does. Sign-up makes only the Owner role (the
// templates come from the provisioning worker, which does not run here), so the test makes a
// role of its own: inviting with "the last role" would make Mitu a second owner. The role is made
// once and kept, because a second POST with the same name is 409 role_name_taken
let inviteRoleId: string | undefined;

async function inviteRole(): Promise<string> {
  if (inviteRoleId) return inviteRoleId;
  const made = await app.inject({
    method: 'POST',
    url: '/roles',
    headers: bearer(farhana.accessToken),
    payload: { name: 'Cutting supervisor', description: '' },
  });
  expect(made.statusCode, made.body).toBe(201);
  inviteRoleId = roleSchema.parse(made.json()).id;
  return inviteRoleId;
}

async function invite(email: string, token: string): Promise<void> {
  const roleId = await inviteRole();
  const res = await app.inject({
    method: 'POST',
    url: '/invitations',
    headers: bearer(farhana.accessToken),
    payload: { email, roleIds: [roleId] },
  });
  expect(res.statusCode, res.body).toBe(201);
  await sql`UPDATE invitations SET token_hash = ${hashInvitationToken(token)} WHERE email = ${email}`;
}

function accept(payload: object): Promise<InjectResponse> {
  return app.inject({ method: 'POST', url: '/invitations/accept', payload });
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));

  const team = [
    ['superAdmin', 'nadia@omnivosoft.com', 'Nadia Islam', 'super_admin'],
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
  ] as const;
  for (const [key, email, fullName, role] of team) {
    const made = await staffMember(app, sql, { email, fullName, role });
    as[key] = sender(app, made.token);
    if (key === 'superAdmin') nadiaId = made.userId;
  }

  farhana = await signUp(app, FARHANA);
  farhanaId = await userIdOf(FARHANA.email);
  rahmanId = await tenantIdOf(sql, 'rahman');

  // Karim signs up and never opens the link
  const karim = await app.inject({ method: 'POST', url: '/auth/sign-up', payload: KARIM });
  expect(karim.statusCode, karim.body).toBe(201);
  karimId = await userIdOf(KARIM.email);
  karimTenantId = await tenantIdOf(sql, 'karimelectronics');

  // Mitu joins Rahman by an invitation (confirmed by it, no link of her own)
  await invite('mitu@rahmangarments.com', 'people-test-invitation-token-000000000001');
  const joined = await accept({
    account: 'new',
    token: 'people-test-invitation-token-000000000001',
    fullName: 'Mitu Akter',
    password: 'Cutting-floor-2026',
  });
  expect(joined.statusCode, joined.body).toBe(200);
  mituId = await userIdOf('mitu@rahmangarments.com');
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may', () => {
  it('is the super admin alone (platform.accounts.read and .manage)', async () => {
    for (const send of [as.support, as.catalog]) {
      expect((await refused(send('GET', '/admin/people'), 403)).code).toBe(
        'staff_permission_missing',
      );
      expect((await refused(send('GET', `/admin/people/${karimId}`), 403)).code).toBe(
        'staff_permission_missing',
      );
      for (const action of ['send-link', 'confirm-email', 'disable', 'enable'] as const) {
        const problem = await refused(
          act(karimId, action, { reason: REASON, version: 1 }, send),
          403,
        );
        expect(problem.code).toBe('staff_permission_missing');
      }
    }
    // A workspace's member has the wrong audience
    const member = await app.inject({
      method: 'GET',
      url: '/admin/people',
      headers: bearer(farhana.accessToken),
    });
    expect(member.statusCode).toBe(401);
    expect(codeOf(member)).toBe('staff_only');
  });

  it('lists everyone, newest first, and finds by name, email and state', async () => {
    const all = await answered(as.superAdmin('GET', '/admin/people'), 200, consolePersonPageSchema);
    const emails = all.items.map((row) => row.email);
    expect(emails.indexOf('mitu@rahmangarments.com')).toBeLessThan(emails.indexOf(KARIM.email));
    expect(emails.indexOf(KARIM.email)).toBeLessThan(emails.indexOf(FARHANA.email));
    expect(all.items.find((row) => row.email === 'nadia@omnivosoft.com')?.isStaff).toBe(true);
    expect(all.items.find((row) => row.email === FARHANA.email)).toMatchObject({
      isStaff: false,
      emailConfirmed: true,
      workspaceCount: 1,
    });

    for (const search of ['karim', 'KARIMELECTRONICS', 'Hossain']) {
      const found = await answered(
        as.superAdmin('GET', `/admin/people?search=${search}`),
        200,
        consolePersonPageSchema,
      );
      expect(found.items.map((row) => row.id)).toEqual([karimId]);
    }
    const unconfirmed = await answered(
      as.superAdmin('GET', '/admin/people?filter=unconfirmed'),
      200,
      consolePersonPageSchema,
    );
    // The staff rows made by staffMember() are not confirmed either; Karim is the only member
    expect(unconfirmed.items.filter((row) => !row.isStaff).map((row) => row.id)).toEqual([karimId]);
  });
});

describe('the person’s page', () => {
  it('shows an owner’s workspace, sign-ins and last sign-in', async () => {
    const page = await personOf(farhanaId);
    expect(page).toMatchObject({
      emailConfirmed: true,
      disabledAt: null,
      disabledBy: null,
      isStaff: false,
      workspaceCount: 1,
    });
    expect(page.workspaces).toEqual([
      expect.objectContaining({ id: rahmanId, subdomain: 'rahman', owner: true, onlyOwner: true }),
    ]);
    expect(page.openSignIns).toBeGreaterThanOrEqual(1);
    // P11: the email link's sign-in wrote it
    expect(page.lastSignedInAt).not.toBeNull();
    expect(page.emailLink?.confirmedAt).not.toBeNull();
  });

  it('shows a member with no link of their own', async () => {
    const page = await personOf(mituId);
    expect(page.emailLink).toBeNull();
    expect(page.workspaces).toEqual([
      expect.objectContaining({ id: rahmanId, owner: false, onlyOwner: false }),
    ]);
  });

  it('answers 404 for nobody and 400 for a bad id', async () => {
    const nobody = '0192f0c4-7b6e-7c1a-9d2e-000000000000';
    expect((await refused(as.superAdmin('GET', `/admin/people/${nobody}`), 404)).code).toBe(
      'not_found',
    );
    await refused(as.superAdmin('GET', '/admin/people/abc'), 400);
  });
});

describe('send the link again', () => {
  it('restarts the link in its workspace and logs it', async () => {
    const before = await outboxCount('account.verification_requested', karimTenantId, karimId);
    const { version } = await personOf(karimId);
    const page = await answered(act(karimId, 'send-link', { version }), 200, consolePersonSchema);
    expect(page.emailLink?.sentAt).toBeNull();
    expect(page.emailLink?.workspaceId).toBe(karimTenantId);
    expect(await outboxCount('account.verification_requested', karimTenantId, karimId)).toBe(
      before + 1,
    );
    expect(await platformRows('user.link_sent', karimId)).toEqual([
      { workspace: karimTenantId, changes: {} },
    ]);
  });

  it('refuses a second at once, and sends nothing', async () => {
    const before = await outboxCount('account.verification_requested', karimTenantId, karimId);
    const { version } = await personOf(karimId);
    expect((await refused(act(karimId, 'send-link', { version }), 429)).code).toBe(
      'console_link_limit',
    );
    expect(await outboxCount('account.verification_requested', karimTenantId, karimId)).toBe(
      before,
    );
  });

  it('refuses a person with no open link, and an old version', async () => {
    for (const userId of [mituId, farhanaId]) {
      const { version } = await personOf(userId);
      expect((await refused(act(userId, 'send-link', { version }), 409)).code).toBe(
        'console_no_email_link',
      );
    }
    // Sending the link does not raise the person's version, so Karim is still at 1, and 0 would
    // fail the body's own check (400). Any other version is a conflict
    const { version } = await personOf(karimId);
    expect((await refused(act(karimId, 'send-link', { version: version + 1 }), 409)).code).toBe(
      'version_conflict',
    );
  });
});

describe('mark confirmed', () => {
  it('needs a reason of ten characters', async () => {
    const { version } = await personOf(karimId);
    const problem = await refused(
      act(karimId, 'confirm-email', { reason: 'Too short', version }),
      400,
    );
    expect(problem.fieldErrors).toEqual({ reason: ['console_reason_short'] });
  });

  it('confirms, ends the link, opens the workspace, and logs only on the platform', async () => {
    const [ownBefore] = countRow.parse(
      await sql`SELECT count(*)::int AS n FROM audit_logs WHERE tenant_id = ${karimTenantId}`,
    );
    const { version } = await personOf(karimId);
    const page = await answered(
      act(karimId, 'confirm-email', { reason: REASON, version }),
      200,
      consolePersonSchema,
    );
    expect(page.emailConfirmed).toBe(true);
    expect(page.version).toBe(version + 1);

    const [link] = z
      .array(z.object({ tokenHash: z.string().nullable(), verifiedAt: z.date().nullable() }))
      .parse(
        await sql`
          SELECT token_hash AS "tokenHash", verified_at AS "verifiedAt"
          FROM email_verifications WHERE user_id = ${karimId}`,
      );
    expect(link?.tokenHash).toBeNull();
    expect(link?.verifiedAt).not.toBeNull();
    expect(await outboxCount('workspace.created', karimTenantId, karimId)).toBe(1);
    expect(await platformRows('user.email_confirmed', karimId)).toEqual([
      {
        workspace: karimTenantId,
        changes: {
          reason: { from: null, to: REASON },
          emailConfirmed: { from: false, to: true },
        },
      },
    ]);
    // P9: the workspace did not do this
    const [ownAfter] = countRow.parse(
      await sql`SELECT count(*)::int AS n FROM audit_logs WHERE tenant_id = ${karimTenantId}`,
    );
    expect(ownAfter?.n).toBe(ownBefore?.n);
  });

  it('lets the person sign in with the password, and refuses a second time', async () => {
    const res = await login(KARIM.email, KARIM.password);
    expect(res.statusCode, res.body).toBe(200);
    const { version } = await personOf(karimId);
    expect(
      (await refused(act(karimId, 'confirm-email', { reason: REASON, version }), 409)).code,
    ).toBe('console_email_confirmed');
  });
});

describe('turn off', () => {
  let farhanaRefresh: string;

  it('turns the account off and ends every sign-in', async () => {
    farhanaRefresh = farhana.refreshToken;
    const before = await personOf(farhanaId);
    const page = await turnOff(farhanaId);
    expect(page.disabledAt).not.toBeNull();
    expect(page.disabledBy).toEqual({ id: nadiaId, fullName: 'Nadia Islam' });
    expect(page.openSignIns).toBe(0);
    expect(page.version).toBe(before.version + 1);
    expect(await sessionCount(farhanaId)).toBe(0);
    const [tokens] = countRow.parse(
      await sql`
        SELECT count(*)::int AS n FROM refresh_tokens rt
        JOIN sessions s ON s.id = rt.session_id WHERE s.user_id = ${farhanaId}`,
    );
    expect(tokens?.n).toBe(0);
  });

  it('refuses the old refresh token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { omnivo_rt: farhanaRefresh },
    });
    expect(res.statusCode).toBe(401);
    expect(codeOf(res)).toBe('session_ended');
  });

  it('says account_disabled only after the right password, and keeps no session', async () => {
    const right = await login(FARHANA.email, FARHANA.password);
    expect(right.statusCode).toBe(403);
    expect(codeOf(right)).toBe('account_disabled');
    expect(await sessionCount(farhanaId)).toBe(0);

    const wrong = await login(FARHANA.email, 'Not-her-password-2026');
    expect(wrong.statusCode).toBe(401);
    expect(codeOf(wrong)).toBe('invalid_credentials');
  });

  it('sends no reset link', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/forgot-password',
      payload: { email: FARHANA.email },
    });
    expect(res.statusCode).toBe(204);
    const [row] = countRow.parse(
      await sql`SELECT count(*)::int AS n FROM password_resets WHERE user_id = ${farhanaId}`,
    );
    expect(row?.n).toBe(0);
  });

  it('never turns off a team member', async () => {
    const { version } = await personOf(nadiaId);
    expect((await refused(act(nadiaId, 'disable', { reason: REASON, version }), 409)).code).toBe(
      'console_person_is_staff',
    );
    // The trigger is the net under the API's check
    await expect(
      sql`UPDATE users SET disabled_at = now(), disabled_by = ${nadiaId} WHERE id = ${nadiaId}`,
    ).rejects.toMatchObject({ constraint_name: 'users_disabled_not_staff' });
  });
});

describe('turn on', () => {
  it('lets the person sign in again, with everything as before', async () => {
    const page = await turnOn(farhanaId);
    expect(page.disabledAt).toBeNull();
    expect(page.disabledBy).toBeNull();
    expect(page.workspaces).toEqual([
      expect.objectContaining({ id: rahmanId, owner: true, onlyOwner: true }),
    ]);
    const res = await login(FARHANA.email, FARHANA.password);
    expect(res.statusCode, res.body).toBe(200);
  });

  it('refuses the link and the confirmation on a turned-off account', async () => {
    // Rina signed up and never opened her link
    const rina = await app.inject({
      method: 'POST',
      url: '/auth/sign-up',
      payload: {
        companyName: 'Rina Pharma',
        workspaceSlug: 'rinapharma',
        fullName: 'Rina Das',
        email: 'rina@rinapharma.com',
        password: 'Rina-pharma-2026',
      },
    });
    expect(rina.statusCode, rina.body).toBe(201);
    const rinaId = await userIdOf('rina@rinapharma.com');
    const token = await verificationTokenFor(app, 'rina@rinapharma.com');
    await turnOff(rinaId);

    const { version } = await personOf(rinaId);
    expect((await refused(act(rinaId, 'send-link', { version }), 409)).code).toBe(
      'console_person_disabled',
    );
    expect(
      (await refused(act(rinaId, 'confirm-email', { reason: REASON, version }), 409)).code,
    ).toBe('console_person_disabled');
    // Her old link opens nothing while she is off
    const opened = await verifyEmail(app, token);
    expect(opened.statusCode).toBe(400);
    expect(codeOf(opened)).toBe('verification_link_invalid');

    await turnOn(rinaId);
  });

  it('refuses an invitation accepted by a turned-off account', async () => {
    await invite(KARIM.email, 'people-test-invitation-token-000000000002');
    await turnOff(karimId);
    const res = await accept({
      account: 'existing',
      token: 'people-test-invitation-token-000000000002',
      password: KARIM.password,
    });
    expect(res.statusCode).toBe(403);
    expect(codeOf(res)).toBe('account_disabled');
    expect(await sessionCount(karimId)).toBe(0);
    await turnOn(karimId);
  });
});

describe('history', () => {
  it('lists what the team did to the person, newest first', async () => {
    const history = await answered(
      as.superAdmin('GET', `/admin/people/${farhanaId}/history`),
      200,
      platformAuditPageSchema,
    );
    expect(history.items.map((row) => row.action)).toEqual(['user.enabled', 'user.disabled']);
    for (const row of history.items) {
      expect(row.changes.reason?.to).toBe(REASON);
      expect(row.actor).toEqual({ id: nadiaId, fullName: 'Nadia Islam' });
    }
  });
});
