import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { problemSchema, type SignUpInput } from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REDIS } from '../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  lockWaitsOfApi,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import {
  type SignedIn,
  sessionOf,
  signUp,
  verificationTokenFor,
  verifyEmail,
} from '../testing/http.js';
import { lastMailTo } from '../testing/mailpit.js';

// Step 30: "Forgot password?" end to end: the API's three routes, the worker's emails through
// Mailpit, the limits in Redis. Every test has its own person and its own client address, because
// the limits count per email and per address across the whole file.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

const RESET_SUBJECT = 'Set a new password for Omnivo';
const CHANGED_SUBJECT = 'Your Omnivo password was changed';

let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
// Reads the global tables and the audit log from outside the API
let superuser: postgres.Sql;

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  // The real worker: the link is made there (account-mail-runner.ts), so a test that reads the
  // email reads the link a person would get
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
    }),
  );
  superuser = postgres(pg.superuserUrl, { max: 1 });
}, 120_000);

afterAll(async () => {
  await superuser.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});

// One owner per test, in their own workspace
function person(slug: string): SignUpInput {
  return {
    companyName: `${slug} Ltd.`,
    workspaceSlug: slug,
    fullName: 'Sumi Akter',
    email: `sumi@${slug}.com`,
    password: 'Depot-Rangpur-2026',
  };
}

const NEW_PASSWORD = 'Lc-opened-Chattogram-2027';

// light-my-request takes remoteAddress as the socket's address, which is what the API counts with
// no proxy in front (trustProxy off), as in testing/staff.ts
function forgot(email: string, address: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/forgot-password',
    remoteAddress: address,
    payload: { email },
  });
}

function check(token: string): Promise<InjectResponse> {
  return app.inject({ method: 'POST', url: '/auth/reset-password/check', payload: { token } });
}

function reset(token: string, password = NEW_PASSWORD): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/reset-password',
    payload: { token, password },
  });
}

function login(email: string, password: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password, keepSignedIn: true },
  });
}

function refresh(refreshToken: string): Promise<InjectResponse> {
  return app.inject({ method: 'POST', url: '/auth/refresh', cookies: { omnivo_rt: refreshToken } });
}

function codeOf(response: InjectResponse): string {
  return problemSchema.parse(response.json()).code;
}

// The link in the newest reset email to this address, read the way a person would click it.
// other: wait for an email whose link is not this one (a second request's email)
async function resetTokenFor(email: string, other?: string): Promise<string> {
  return eventually(async () => {
    const message = await lastMailTo(mail.apiUrl, email, RESET_SUBJECT);
    const token = /http:\/\/localhost:5173\/reset-password#([\w-]+)/.exec(message.text)?.[1];
    if (!token) throw new Error('no reset link in the email');
    if (token === other) throw new Error('still the first email');
    return token;
  });
}

async function resetRowOf(
  email: string,
): Promise<{ tokenHash: string | null; sentAt: Date | null; usedAt: Date | null } | undefined> {
  const [row] = await superuser<
    { tokenHash: string | null; sentAt: Date | null; usedAt: Date | null }[]
  >`
    SELECT r.token_hash AS "tokenHash", r.sent_at AS "sentAt", r.used_at AS "usedAt"
    FROM password_resets r JOIN users u ON u.id = r.user_id
    WHERE u.email = ${email}`;
  return row;
}

// The per-minute counters only, as if a minute had passed: a test that needs a second request for
// one email does not wait 60 seconds. The hour's counters stay, so they are still tested
async function aMinuteLater(): Promise<void> {
  const client = app.get<symbol, Redis>(REDIS);
  const keys = await client.keys('password-reset:emailMinute:*');
  if (keys.length > 0) await client.del(...keys);
}

describe('asking for a link', () => {
  it('answers 204 for an address with no account, and keeps nothing for it', async () => {
    // Tests in a file run one after another, so the count can't move under this one
    const count = async (): Promise<number | undefined> =>
      (await superuser<{ n: number }[]>`SELECT count(*)::int AS n FROM password_resets`)[0]?.n;
    const before = await count();
    const response = await forgot('nobody@sylhet-pharmacy.com', '203.0.113.10');
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(await count()).toBe(before);
  });

  it('emails a link to the address, and the link’s page can check it without using it', async () => {
    const sumi = person('rangpur-depot');
    await signUp(app, sumi);

    expect((await forgot(sumi.email, '203.0.113.11')).statusCode).toBe(204);
    const token = await resetTokenFor(sumi.email);

    // Checked twice: a check reads only, so the link still works after it
    for (let i = 0; i < 2; i += 1) {
      const checked = await check(token);
      expect(checked.statusCode).toBe(204);
      expect(checked.headers['cache-control']).toBe('no-store');
    }
    // The worker marked it sent, and the row holds only a hash, never the token. It writes
    // sent_at after the email goes, so the email can be in Mailpit a moment before the row changes
    const row = await eventually(async () => {
      const found = await resetRowOf(sumi.email);
      if (!found?.sentAt) throw new Error('sent_at not written yet');
      return found;
    });
    expect(row.tokenHash).not.toBe(token);
  });
});

describe('setting the new password', () => {
  it('changes the password once: the old one stops, the new one works, the link dies', async () => {
    const sumi = person('bogura-mills');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.20');
    const token = await resetTokenFor(sumi.email);

    const done = await reset(token);
    expect(done.statusCode).toBe(204);
    expect(done.headers['cache-control']).toBe('no-store');
    // The refresh cookie is cleared (an empty value that has already ended)
    const cleared = done.cookies.find((c) => c.name === 'omnivo_rt');
    expect(cleared?.value).toBe('');

    // A link works once: the check, and a second reset, get the one "no longer works" answer
    expect(codeOf(await check(token))).toBe('password_reset_link_invalid');
    const again = await reset(token, 'Another-password-2027');
    expect(again.statusCode).toBe(400);
    expect(codeOf(again)).toBe('password_reset_link_invalid');

    expect((await login(sumi.email, sumi.password)).statusCode).toBe(401);
    expect((await login(sumi.email, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await resetRowOf(sumi.email))?.usedAt).not.toBeNull();
  });

  it('emails "your password was changed", with a link to the sign-in page', async () => {
    const sumi = person('jessore-traders');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.21');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    const changed = await eventually(() => lastMailTo(mail.apiUrl, sumi.email, CHANGED_SUBJECT));
    expect(changed.text).toContain('http://localhost:5173/login');
    // No reset link in it: the notice can't be used to change the password again
    expect(changed.text).not.toContain('/reset-password');
  });

  it('refuses a password that is too short as a field error, and keeps the link', async () => {
    const sumi = person('comilla-feeds');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.22');
    const token = await resetTokenFor(sumi.email);

    const refused = await reset(token, 'short');
    expect(refused.statusCode).toBe(400);
    expect(problemSchema.parse(refused.json()).fieldErrors).toEqual({
      password: ['password_too_short'],
    });
    expect((await check(token)).statusCode).toBe(204);
  });

  it('lets only one of two resets with the same link through, and never fails with a 5xx', async () => {
    const sumi = person('khulna-fish');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.23');
    const token = await resetTokenFor(sumi.email);

    // A double click, or two tabs, at the same moment for sure: the test holds the link's row, sends
    // both, and lets go only once both wait for it. Sent plainly, one request hashes its password
    // while the other commits, so the test would pass without the row lock too (tried on purpose)
    let sent: Promise<InjectResponse>[] = [];
    await superuser.begin(async (tx) => {
      await tx`
        SELECT 1 FROM password_resets
        WHERE user_id = (SELECT id FROM users WHERE email = ${sumi.email}) FOR UPDATE`;
      sent = [reset(token, 'First-tab-password-2027'), reset(token, 'Second-tab-password-2027')];
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
    });
    const answers = await Promise.all(sent);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([204, 400]);
    const winner = answers[0]?.statusCode === 204 ? 'First' : 'Second';
    expect((await login(sumi.email, `${winner}-tab-password-2027`)).statusCode).toBe(200);
  });
});

describe('a link that no longer works', () => {
  it('gives an unknown link, an ended one and a replaced one the same answer', async () => {
    const sumi = person('narsingdi-textiles');
    await signUp(app, sumi);

    // Unknown: well formed, never sent
    expect(codeOf(await check('a'.repeat(43)))).toBe('password_reset_link_invalid');

    // Replaced: a new request kills the old link at once, before its own email is sent
    await forgot(sumi.email, '203.0.113.30');
    const first = await resetTokenFor(sumi.email);
    await aMinuteLater();
    await forgot(sumi.email, '203.0.113.30');
    expect(codeOf(await check(first))).toBe('password_reset_link_invalid');
    const second = await resetTokenFor(sumi.email, first);
    expect((await check(second)).statusCode).toBe(204);

    // Ended: an hour after its email
    await superuser`
      UPDATE password_resets SET expires_at = now() - interval '1 minute'
      WHERE user_id = (SELECT id FROM users WHERE email = ${sumi.email})`;
    expect(codeOf(await check(second))).toBe('password_reset_link_invalid');
    expect(codeOf(await reset(second))).toBe('password_reset_link_invalid');
    // Nothing changed: the old password still works
    expect((await login(sumi.email, sumi.password)).statusCode).toBe(200);
  });
});

describe('what the reset ends', () => {
  it('ends every session of the person, and nobody else’s', async () => {
    const sumi = person('gazipur-knit');
    const rafiq = person('savar-leather');
    rafiq.email = 'rafiq@savar-leather.com';
    const first = await signUp(app, sumi);
    const second: SignedIn = sessionOf(await login(sumi.email, sumi.password));
    const other = await signUp(app, rafiq);

    await forgot(sumi.email, '203.0.113.40');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    // Both of Sumi's sign-ins (two devices) end at their next refresh: the sessions are gone, and
    // their refresh tokens with them (ON DELETE CASCADE)
    expect((await refresh(first.refreshToken)).statusCode).toBe(401);
    expect((await refresh(second.refreshToken)).statusCode).toBe(401);
    const [left] = await superuser<{ sessions: number; tokens: number }[]>`
      SELECT
        (SELECT count(*)::int FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE u.email = ${sumi.email}) AS sessions,
        (SELECT count(*)::int FROM refresh_tokens t JOIN sessions s ON s.id = t.session_id
          JOIN users u ON u.id = s.user_id WHERE u.email = ${sumi.email}) AS tokens`;
    expect(left).toEqual({ sessions: 0, tokens: 0 });

    // Rafiq is signed in as before
    expect((await refresh(other.refreshToken)).statusCode).toBe(200);
  });

  it('writes auth.password_reset in every workspace the person is in', async () => {
    const sumi = person('dinajpur-rice');
    const neighbour = person('rajshahi-mango');
    neighbour.email = 'owner@rajshahi-mango.com';
    await signUp(app, sumi);
    await signUp(app, neighbour);
    // Sumi in the second workspace too (an invitation's result, made with SQL)
    await superuser`
      INSERT INTO memberships (id, tenant_id, user_id)
      SELECT gen_random_uuid(), t.id, u.id FROM tenants t, users u
      WHERE t.slug = ${neighbour.workspaceSlug} AND u.email = ${sumi.email}`;

    await forgot(sumi.email, '203.0.113.41');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    const rows = await superuser<{ slug: string; actor: boolean }[]>`
      SELECT t.slug, (a.actor_user_id = u.id) AS actor
      FROM audit_logs a
      JOIN tenants t ON t.id = a.tenant_id
      JOIN users u ON u.email = ${sumi.email}
      WHERE a.action = 'auth.password_reset' AND a.entity_id = u.id
      ORDER BY t.slug`;
    expect(rows).toEqual([
      { slug: sumi.workspaceSlug, actor: true },
      { slug: neighbour.workspaceSlug, actor: true },
    ]);
  });

  it('keeps an unconfirmed address unconfirmed', async () => {
    const sumi = person('feni-poultry');
    // Signed up, but the confirmation link was never opened
    const signedUp = await app.inject({ method: 'POST', url: '/auth/sign-up', payload: sumi });
    expect(signedUp.statusCode).toBe(201);

    // Whoever reads the inbox may set a password. That proves the inbox, but the address stays
    // unconfirmed until its own link (decision H4): the reset never sets email_verified
    await forgot(sumi.email, '203.0.113.42');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);
    const verifiedNow = async (): Promise<boolean | undefined> =>
      (
        await superuser<{ verified: boolean }[]>`
          SELECT email_verified AS verified FROM users WHERE email = ${sumi.email}`
      )[0]?.verified;
    expect(await verifiedNow()).toBe(false);

    // The new password is right, so the sign-in asks for the address, as before the reset; its
    // email's link then lets the person in
    const refused = await login(sumi.email, NEW_PASSWORD);
    expect(refused.statusCode).toBe(403);
    expect(codeOf(refused)).toBe('email_not_verified');
    const opened = await verifyEmail(app, await verificationTokenFor(app, sumi.email));
    expect(opened.statusCode).toBe(200);
    expect(await verifiedNow()).toBe(true);
  });
});

describe('limits', () => {
  it('sends one email a minute and five an hour for one address', async () => {
    const sumi = person('mymensingh-dairy');
    await signUp(app, sumi);

    // Five requests, a minute apart, each from another place: each one is taken (a new link)
    let token: string | undefined;
    for (let i = 1; i <= 5; i += 1) {
      await aMinuteLater();
      expect((await forgot(sumi.email, `198.51.100.${String(i)}`)).statusCode).toBe(204);
      token = await resetTokenFor(sumi.email, token);
    }
    const kept = (await resetRowOf(sumi.email))?.tokenHash;
    expect(kept).not.toBeNull();

    // A second request in the same minute: still 204, and nothing changes. A request that was
    // taken would have set the hash to NULL before it answered, so "the same hash" is certain
    const sameMinute = await forgot(sumi.email, '198.51.100.6');
    expect(sameMinute.statusCode).toBe(204);
    expect((await resetRowOf(sumi.email))?.tokenHash).toBe(kept);

    // The sixth in the hour, even a minute later: refused the same quiet way
    await aMinuteLater();
    expect((await forgot(sumi.email, '198.51.100.7')).statusCode).toBe(204);
    expect((await resetRowOf(sumi.email))?.tokenHash).toBe(kept);
    expect((await check(token ?? '')).statusCode).toBe(204);
  });

  it('takes twenty requests an hour from one network, counting addresses with no account', async () => {
    const sumi = person('bhola-boats');
    await signUp(app, sumi);

    // Twenty addresses with no account, from one IPv6 /64 (each device of a network has its own
    // address in it, so the limit counts the /64)
    for (let i = 1; i <= 20; i += 1) {
      const response = await forgot(
        `nobody${String(i)}@bhola-boats.com`,
        `2001:db8:7::${String(i)}`,
      );
      expect(response.statusCode).toBe(204);
    }
    // The 21st, for a real account: 204 and no row, as for an address with no account
    expect((await forgot(sumi.email, '2001:db8:7::99')).statusCode).toBe(204);
    expect(await resetRowOf(sumi.email)).toBeUndefined();

    // Another network is not held up by this one. A minute later, though: the refused request
    // still counted for Sumi's email, as every request does (password-reset-limits.ts)
    await aMinuteLater();
    expect((await forgot(sumi.email, '2001:db8:8::1')).statusCode).toBe(204);
    expect(await resetRowOf(sumi.email)).toBeDefined();
    await resetTokenFor(sumi.email);
  });
});
