import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 23a: the database's side of decision 11. The plans and the staff list belong to no
// workspace, so row-level security cannot guard them (rls-coverage looks only at tables with a
// tenant_id). The guard is who may touch the table at all, set by migration 0091. These tests read
// the database as the API does (connected as omnivo_app, then SET LOCAL ROLE), so a migration that
// forgets a REVOKE, or grants one column too many, fails here and not on the server.

const PLATFORM_TABLES = [
  'plan_products',
  'plan_prices',
  'plan_entitlements',
  'plan_releases',
  'plan_preview_tokens',
  'platform_staff',
  'platform_audit_logs',
  // Step 23b: the staff sign-in's own (0092, 0093)
  'platform_staff_challenges',
  'platform_staff_recovery_codes',
  'platform_staff_refresh_tokens',
] as const;

type Role = 'omnivo_platform' | 'omnivo_public' | 'omnivo_shop';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// The SQLSTATE a statement fails with, or null when it ran. Each statement gets its own
// transaction: after an error Postgres refuses everything else in the same one, so one refusal
// would hide the next check
async function failureOf(run: (sql: postgres.TransactionSql) => Promise<unknown>, role?: Role) {
  try {
    await app.begin(async (tx) => {
      // The role name is one of the three above, never a value from outside the test
      if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
      await run(tx);
    });
    return null;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return error.code;
    throw error;
  }
}

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (0091's triggers raise it)
// foreign_key_violation: the statement was allowed, and only its made-up ids were refused
const FOREIGN_KEY = '23503';

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1 });
  // The API's own login. Not the superuser: the superuser skips every grant
  app = postgres(pg.appUrl, { max: 1 });

  // One product with a price and one release, written as the superuser, so the reads below have
  // rows to find (a refused SELECT on an empty table proves the same, but an allowed one proves
  // more when it returns something)
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000001', 'starter', 'plan', 'Starter', 'For a shop', 1)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000002', '0192f0c4-7b6e-7c1a-9d2e-000000000001',
            'month', 1500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot, note)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000003', 1, '{"format": 1, "products": []}',
            'For the team only')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('platform tables', () => {
  it('are closed to omnivo_app, the role every workspace route runs as', async () => {
    for (const table of PLATFORM_TABLES) {
      expect(await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`), table).toBe(DENIED);
    }
  });

  it('let omnivo_app become omnivo_platform, but not inherit its rights', async () => {
    // INHERIT FALSE is what keeps the first test true: a member that inherits would read the
    // tables without SET ROLE. SET TRUE is what lets PlatformDb switch at all
    const [membership] = await superuser<{ inherit: boolean; set: boolean }[]>`
      SELECT inherit_option AS inherit, set_option AS set
      FROM pg_auth_members
      WHERE roleid = 'omnivo_platform'::regrole AND member = 'omnivo_app'::regrole`;
    expect(membership).toEqual({ inherit: false, set: true });
    expect(await failureOf((tx) => tx`SELECT id FROM plan_products`, 'omnivo_platform')).toBeNull();
  });
});

describe('omnivo_platform, the Admin console', () => {
  it('reads the platform tables and the four columns of users it needs', async () => {
    for (const table of PLATFORM_TABLES) {
      expect(
        await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, 'omnivo_platform'),
        table,
      ).toBeNull();
    }
    expect(
      await failureOf(
        (tx) => tx`SELECT id, email, full_name, deleted_at FROM users`,
        'omnivo_platform',
      ),
    ).toBeNull();
  });

  it('reads no workspace table and no password', async () => {
    // A bug in the console must not reach a workspace's books. Step 24 grants what it needs by name
    for (const table of [
      'journal_entries',
      'accounts',
      'audit_logs',
      'memberships',
      'roles',
      'branches',
      'invoices',
    ]) {
      expect(
        await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, 'omnivo_platform'),
        table,
      ).toBe(DENIED);
    }
    // users has more columns than the four: SELECT * asks for all of them
    expect(await failureOf((tx) => tx`SELECT * FROM users`, 'omnivo_platform')).toBe(DENIED);
    // Step 24d (0099): five columns of tenants, for the console's lists, and nothing else of it
    expect(
      await failureOf(
        (tx) => tx`SELECT id, name, slug, created_at, deleted_at FROM tenants`,
        'omnivo_platform',
      ),
    ).toBeNull();
    expect(await failureOf((tx) => tx`SELECT * FROM tenants`, 'omnivo_platform')).toBe(DENIED);
  });

  it('never changes a price, a release, the audit log or the staff list', async () => {
    const as = 'omnivo_platform';
    expect(await failureOf((tx) => tx`UPDATE plan_prices SET amount = 1`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_prices`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`UPDATE plan_releases SET note = 'x'`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_releases`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_products`, as)).toBe(DENIED);
    // Every column of a product may change but the id, the type and who made it
    expect(await failureOf((tx) => tx`UPDATE plan_products SET type = 'addon'`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`UPDATE plan_products SET created_by = NULL`, as)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`UPDATE platform_audit_logs SET action = 'x'`, as)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`DELETE FROM platform_audit_logs`, as)).toBe(DENIED);
    // 23b's command line adds staff, as the migrator: never a route
    expect(
      await failureOf(
        (tx) =>
          tx`INSERT INTO platform_staff (user_id, role) VALUES (gen_random_uuid(), 'super_admin')`,
        as,
      ),
    ).toBe(DENIED);
  });
});

describe('the website and the shop', () => {
  it('read a release’s number, snapshot and day, and nothing else', async () => {
    // omnivo_shop inherits omnivo_public (0071), so both see the same
    for (const role of ['omnivo_public', 'omnivo_shop'] as const) {
      expect(
        await failureOf((tx) => tx`SELECT number, snapshot, published_at FROM plan_releases`, role),
        role,
      ).toBeNull();
      // The note and who published it are the team's
      expect(await failureOf((tx) => tx`SELECT note FROM plan_releases`, role), role).toBe(DENIED);
      expect(await failureOf((tx) => tx`SELECT published_by FROM plan_releases`, role), role).toBe(
        DENIED,
      );
      // The draft is not on the website until it is published
      for (const table of PLATFORM_TABLES.filter((name) => name !== 'plan_releases')) {
        expect(
          await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, role),
          `${role} ${table}`,
        ).toBe(DENIED);
      }
    }
  });
});

describe('a price and a release', () => {
  it('never change, not even for the superuser', async () => {
    // The grants stop the API; 0091's triggers stop a hand-run fix on the server too. A
    // subscription (step 24) keeps a price's id, and it must keep meaning the same amount
    const fails = async (run: () => Promise<unknown>) =>
      run().then(
        () => null,
        (error: unknown) => (error instanceof postgres.PostgresError ? error.code : error),
      );
    expect(await fails(() => superuser`UPDATE plan_prices SET amount = 1800`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM plan_prices`)).toBe(CHECK);
    expect(await fails(() => superuser`UPDATE plan_releases SET note = 'x'`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM plan_releases`)).toBe(CHECK);
  });
});

// Step 23b: the staff sign-in's tables (0093). A refresh token or a challenge is a way into the
// console, so these say exactly what omnivo_platform may do with each column: what the sign-in and
// the team page do, nothing more. A grant on the whole table would let a bug move a sign-in's end
// or give a used code back.
describe('the staff sign-in’s tables', () => {
  const as = 'omnivo_platform';
  const hash = '0'.repeat(64);

  it('let omnivo_platform do what the sign-in does', async () => {
    const allowed = [
      'UPDATE platform_staff SET role = role, totp_last_step = 1, last_signed_in_at = now()',
      'UPDATE platform_staff SET totp_sealed = NULL, totp_key_version = NULL, totp_enabled_at = NULL',
      'UPDATE platform_staff SET updated_at = now(), updated_by = NULL, version = version + 1',
      'DELETE FROM platform_staff',
      'UPDATE platform_staff_challenges SET tries = tries + 1',
      'DELETE FROM platform_staff_challenges',
      'UPDATE platform_staff_recovery_codes SET used_at = now()',
      'DELETE FROM platform_staff_recovery_codes',
      'UPDATE platform_staff_refresh_tokens SET used_at = now()',
      'DELETE FROM platform_staff_refresh_tokens',
    ];
    for (const statement of allowed) {
      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBeNull();
    }
    // An INSERT gets past the grant and stops only at the made-up user and session
    const inserts = [
      `INSERT INTO platform_staff_challenges (id, user_id, session_id, token_hash, kind, expires_at)
       VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '${hash}', 'code',
               now() + interval '1 minute')`,
      `INSERT INTO platform_staff_recovery_codes (id, user_id, code_hash)
       VALUES (gen_random_uuid(), gen_random_uuid(), '${hash}')`,
      `INSERT INTO platform_staff_refresh_tokens (id, session_id, user_id, token_hash, expires_at)
       VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '${hash}',
               now() + interval '1 hour')`,
    ];
    for (const statement of inserts) {
      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBe(FOREIGN_KEY);
    }
  });

  it('never let omnivo_platform move a key, an end, a hash or who made a row', async () => {
    const refused = [
      'UPDATE platform_staff SET user_id = gen_random_uuid()',
      'UPDATE platform_staff SET created_at = now()',
      'UPDATE platform_staff SET created_by = NULL',
      'UPDATE platform_staff_challenges SET expires_at = now()',
      'UPDATE platform_staff_challenges SET token_hash = token_hash',
      'UPDATE platform_staff_challenges SET kind = kind',
      'UPDATE platform_staff_challenges SET secret_sealed = NULL',
      'UPDATE platform_staff_challenges SET user_id = user_id',
      'UPDATE platform_staff_recovery_codes SET code_hash = code_hash',
      'UPDATE platform_staff_recovery_codes SET user_id = user_id',
      'UPDATE platform_staff_refresh_tokens SET expires_at = now()',
      'UPDATE platform_staff_refresh_tokens SET token_hash = token_hash',
      'UPDATE platform_staff_refresh_tokens SET session_id = session_id',
      // Nothing on sessions (mine 43): the console's role must not sign anyone out of the ERP
      'SELECT id FROM sessions',
      'DELETE FROM sessions',
      'UPDATE sessions SET expires_at = now()',
    ];
    for (const statement of refused) {
      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBe(DENIED);
    }
  });

  it('keep their rules for the superuser too', async () => {
    const fails = async (run: () => Promise<unknown>) =>
      run().then(
        () => null,
        (error: unknown) => (error instanceof postgres.PostgresError ? error.code : error),
      );
    // One person on the team, with a set-up app, a sign-in and a recovery code
    const [user] = await superuser<{ id: string }[]>`
      INSERT INTO users (id, email, full_name)
      VALUES (gen_random_uuid(), 'boss@omnivo.test', 'Al Ekram Hossain') RETURNING id`;
    if (!user) throw new Error('No user');
    const [session] = await superuser<{ id: string }[]>`
      INSERT INTO sessions (id, user_id, token, expires_at)
      VALUES (gen_random_uuid(), ${user.id}, 'staff-session', now() + interval '1 day')
      RETURNING id`;
    if (!session) throw new Error('No session');
    await superuser`
      INSERT INTO platform_staff (user_id, role, totp_sealed, totp_key_version, totp_enabled_at,
                                  totp_last_step)
      VALUES (${user.id}, 'super_admin', decode(repeat('ab', 40), 'hex'), 1, now(), 100)`;
    await superuser`
      INSERT INTO platform_staff_refresh_tokens (id, session_id, user_id, token_hash, expires_at,
                                                 used_at)
      VALUES (gen_random_uuid(), ${session.id}, ${user.id}, ${hash}, now() + interval '1 hour',
              now())`;
    await superuser`
      INSERT INTO platform_staff_recovery_codes (id, user_id, code_hash, used_at)
      VALUES (gen_random_uuid(), ${user.id}, ${hash}, now())`;

    // A used code or refresh token never becomes unused again
    expect(
      await fails(() => superuser`UPDATE platform_staff_recovery_codes SET used_at = NULL`),
    ).toBe(CHECK);
    expect(
      await fails(() => superuser`UPDATE platform_staff_refresh_tokens SET used_at = NULL`),
    ).toBe(CHECK);
    // The app's step only moves on, until a new setup (a new totp_enabled_at) starts it again
    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = 99`)).toBe(CHECK);
    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = NULL`)).toBe(
      CHECK,
    );
    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = 101`)).toBeNull();
    expect(
      await fails(
        () =>
          superuser`UPDATE platform_staff SET totp_enabled_at = now() + interval '1 second', totp_last_step = 5`,
      ),
    ).toBeNull();
    // The only super admin stays: not by a role change, a DELETE, or the account's cascade
    expect(await fails(() => superuser`UPDATE platform_staff SET role = 'support'`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM platform_staff`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM users WHERE id = ${user.id}`)).toBe(CHECK);
  });
});
