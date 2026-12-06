import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 24a: the database's side of decision 4. A workspace's subscription says what it paid for,
// so a workspace must never read another's, and the ERP's own role must never change one: a bug in
// any route could otherwise move its own access_ends_at a year on. Only omnivo_platform writes it,
// and only the plan's columns. These tests connect as omnivo_app, the API's login, and switch role
// the way PlatformDb does, so a migration that forgets a REVOKE or grants a column too many fails
// here. rls-coverage.tenant-leak.int.spec.ts checks that row-level security is on at all.

const A = '0192f0c4-7b6e-7c1a-9d2e-00000000aa01';
const B = '0192f0c4-7b6e-7c1a-9d2e-00000000bb01';
const PRODUCT = '0192f0c4-7b6e-7c1a-9d2e-00000000cc01';
const ADDON = '0192f0c4-7b6e-7c1a-9d2e-00000000cc02';
const PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd01';
const ADDON_PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd02';

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (the plan guard raises it too)
const FOREIGN_KEY = '23503';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// What a statement failed with (SQLSTATE and constraint), or null when it ran. Each statement has
// its own transaction: after an error Postgres refuses the rest of the same one
async function failureOf(
  run: (sql: postgres.TransactionSql) => Promise<unknown>,
  { role, tenant }: { role?: 'omnivo_platform'; tenant?: string } = {},
): Promise<{ code: string; constraint: string | undefined } | null> {
  try {
    await app.begin(async (tx) => {
      if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
      if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
      await run(tx);
    });
    return null;
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      return { code: error.code, constraint: error.constraint_name };
    }
    throw error;
  }
}

// The rows a role sees, inside one transaction like the API's
async function visible({
  role,
  tenant,
}: { role?: 'omnivo_platform'; tenant?: string } = {}): Promise<string[]> {
  return app.begin(async (tx) => {
    if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
    if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    const rows = await tx<{ tenant_id: string }[]>`
      SELECT tenant_id FROM tenant_subscriptions ORDER BY tenant_id`;
    return rows.map((row) => row.tenant_id);
  });
}

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1, onnotice: () => undefined });
  app = postgres(pg.appUrl, { max: 1, onnotice: () => undefined });
  // Two workspaces, made the way the old API or the seed would: the trigger gives each its trial
  await superuser`
    INSERT INTO tenants (id, name, slug) VALUES
      (${A}, 'Rahman Garments Ltd.', 'rahman-garments'),
      (${B}, 'Karim Pharma', 'karim-pharma')`;
  // A plan and an add-on with their prices, and a release, for the rules below
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order) VALUES
      (${PRODUCT}, 'growth', 'plan', 'Growth', 'Growing firms', 1),
      (${ADDON}, 'extra_users', 'addon', 'Extra users', 'More people', 2)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount) VALUES
      (${PRICE}, ${PRODUCT}, 'month', 2500),
      (${ADDON_PRICE}, ${ADDON}, 'month', 500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, '{"format": 1, "products": []}')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('tenant_subscriptions', () => {
  it('gives every workspace a row, whatever code made it', async () => {
    expect(await visible({ role: 'omnivo_platform' })).toEqual([A, B]);
  });

  it("shows omnivo_app its own workspace's row, and none without a workspace", async () => {
    expect(await visible({ tenant: A })).toEqual([A]);
    // Filtering by B from inside A finds nothing
    const crossed = await app.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${A}, true)`;
      return tx`SELECT 1 FROM tenant_subscriptions WHERE tenant_id = ${B}`;
    });
    expect(crossed).toHaveLength(0);
    expect(await visible()).toEqual([]);
  });

  it('lets omnivo_app read only, even its own row', async () => {
    const own = { tenant: A };
    const writes = [
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET access_ends_at = now() + interval '1 year'`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscriptions`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO tenant_subscriptions (tenant_id, period_kind, access_ends_at, grace_ends_at)
        VALUES (${A}, 'trial', now(), now())`,
    ];
    for (const write of writes) expect((await failureOf(write, own))?.code).toBe(DENIED);
  });

  it('lets omnivo_platform read every row and change the plan columns, nothing more', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE tenant_subscriptions
          SET access_ends_at = access_ends_at + interval '7 days',
              grace_ends_at = grace_ends_at + interval '7 days', version = version + 1
          WHERE tenant_id = ${A}`,
        platform,
      ),
    ).toBeNull();
    // Not whose row it is, not the plan the website named, never a new row or a deletion
    for (const write of [
      (tx: postgres.TransactionSql) => tx`UPDATE tenant_subscriptions SET tenant_id = tenant_id`,
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET chosen_plan_code = 'growth'`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscriptions`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO tenant_subscriptions (tenant_id, period_kind, access_ends_at, grace_ends_at)
        VALUES (${A}, 'trial', now(), now())`,
      // Still nothing of a workspace's books. Of its settings, only the time zone (24d's 0100)
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM ledger_accounts LIMIT 1`,
      (tx: postgres.TransactionSql) => tx`SELECT legal_name FROM tenant_settings`,
    ]) {
      expect((await failureOf(write, platform))?.code).toBe(DENIED);
    }
  });

  it('refuses a row that breaks its rules, each by its own name', async () => {
    // Each case: the SET list, and the constraint that must refuse it. Run as omnivo_platform, the
    // only role that writes these columns
    const cases: [set: string, code: string, constraint: string][] = [
      [
        `entitlements = '[{"key":"feature.pos","limit":null}]'`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [
        `period_kind = 'free', access_ends_at = NULL, grace_ends_at = NULL`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [`grace_ends_at = NULL`, CHECK, 'tenant_subscriptions_dates_check'],
      [
        `grace_ends_at = access_ends_at - interval '1 day'`,
        CHECK,
        'tenant_subscriptions_dates_check',
      ],
      [
        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}'`,
        CHECK,
        'tenant_subscriptions_plan_copy_check',
      ],
      // 24d (D26): a paid period may name no price row (a "Talk to us" plan paid by bank
      // transfer at a typed price). The check still ties the dates to the kind: the Free plan
      // never ends, so a free period that keeps the trial's end is refused
      [
        `period_kind = 'free', plan_product_id = '${PRODUCT}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [
        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${ADDON_PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
        FOREIGN_KEY,
        'tenant_subscriptions_plan_price_fk',
      ],
      [
        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${ADDON}', plan_price_id = '${ADDON_PRICE}', plan_code = 'extra_users', plan_name_en = 'Extra users', release_number = 1`,
        CHECK,
        'tenant_subscriptions_plan_kind',
      ],
      [
        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'starter', plan_name_en = 'Growth', release_number = 1`,
        CHECK,
        'tenant_subscriptions_plan_kind',
      ],
      [
        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 9`,
        FOREIGN_KEY,
        'tenant_subscriptions_release_fk',
      ],
      // 24b.2: a paid period comes with its interval and monthly rank, and a trial has neither.
      // Every 'paid' case above sets both, so it still fails on its own rule
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
        CHECK,
        'tenant_subscriptions_paid_check',
      ],
      [`interval = 'month'`, CHECK, 'tenant_subscriptions_paid_check'],
    ];
    for (const [set, code, constraint] of cases) {
      // The SET lists are this file's own constants, never a value from outside the test
      const failure = await failureOf(
        (tx) => tx.unsafe(`UPDATE tenant_subscriptions SET ${set} WHERE tenant_id = '${B}'`),
        { role: 'omnivo_platform' },
      );
      expect(failure, set).toEqual({ code, constraint });
    }
    // A right paid period passes
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE tenant_subscriptions
          SET period_kind = 'paid', plan_product_id = ${PRODUCT}, plan_price_id = ${PRICE},
              plan_code = 'growth', plan_name_en = 'Growth', release_number = 1,
              entitlements = '[{"key":"limit.users","limit":5}]', interval = 'month',
              plan_rank = 2500
          WHERE tenant_id = ${B}`,
        { role: 'omnivo_platform' },
      ),
    ).toBeNull();
    // ...and so does one with no price row (D26)
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE tenant_subscriptions
          SET period_kind = 'paid', plan_product_id = ${PRODUCT}, plan_price_id = NULL,
              plan_code = 'growth', plan_name_en = 'Growth', release_number = 1,
              entitlements = '[{"key":"limit.users","limit":5}]', interval = 'month',
              plan_rank = 2500
          WHERE tenant_id = ${B}`,
        { role: 'omnivo_platform' },
      ),
    ).toBeNull();
  });
});
