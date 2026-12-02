import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 24b: the database's side of paying. A payment says what a workspace bought and paid, so a
// workspace must never read another's, the ERP's own role must never write one (a bug in any route
// could otherwise mark its own try paid), and nobody may change what a payment bought or delete
// it. These tests connect as omnivo_app, the API's login, and switch role the way the billing code
// does (billing-roles.ts), so a migration that forgets a REVOKE or a policy fails here.
// rls-coverage.tenant-leak.int.spec.ts checks that row-level security is on at all.

const A = '0192f0c4-7b6e-7c1a-9d2e-00000000aa01';
const B = '0192f0c4-7b6e-7c1a-9d2e-00000000bb01';
const PLAN = '0192f0c4-7b6e-7c1a-9d2e-00000000cc01';
const ADDON = '0192f0c4-7b6e-7c1a-9d2e-00000000cc02';
const PLAN_PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd01';
// A's try still on the gateway's page, A's paid renewal, and B's paid renewal
const A_STARTED = '0192f0c4-7b6e-7c1a-9d2e-00000000ee01';
const A_PAID = '0192f0c4-7b6e-7c1a-9d2e-00000000ee02';
const B_PAID = '0192f0c4-7b6e-7c1a-9d2e-00000000ee03';

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (the guards raise it too)

type Role = 'omnivo_platform';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// What a statement failed with (SQLSTATE and constraint), or null when it ran. Each statement has
// its own transaction: after an error Postgres refuses the rest of the same one
async function failureOf(
  run: (sql: postgres.TransactionSql) => Promise<unknown>,
  { role, tenant, as = app }: { role?: Role; tenant?: string; as?: postgres.Sql } = {},
): Promise<{ code: string; constraint: string | undefined } | null> {
  try {
    await as.begin(async (tx) => {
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

// The ids a role sees in a table, inside one transaction like the API's
async function visible(
  table: 'subscription_payments' | 'tenant_subscription_items',
  { role, tenant }: { role?: Role; tenant?: string } = {},
): Promise<string[]> {
  return app.begin(async (tx) => {
    if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
    if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    const column = table === 'subscription_payments' ? 'id' : 'tenant_id';
    const rows = await tx<{ id: string }[]>`
      SELECT ${tx(column)} AS id FROM ${tx(table)} ORDER BY 1`;
    return rows.map((row) => row.id);
  });
}

// One payment, as the checkout writes it: a month of Growth. Paid ones carry the gateway's answer
// and their receipt number (subscription_payments_status_check)
async function payment(
  id: string,
  tenantId: string,
  { paid, receiptNo }: { paid: boolean; receiptNo?: string },
): Promise<void> {
  await superuser`
    INSERT INTO subscription_payments (
      id, tenant_id, status, kind, method, tran_id, release_number, plan_product_id,
      plan_price_id, plan_code, plan_name_en, interval, plan_rank, lines, subtotal, discount,
      credit, total, coupon_months, starts_at, ends_at, paid_at, val_id, card_type, store_amount,
      receipt_no)
    VALUES (
      ${id}, ${tenantId}, ${paid ? 'paid' : 'started'}, 'renew', 'sslcommerz',
      ${`T${id.replaceAll('-', '').slice(-19).toUpperCase()}`}, 1, ${PLAN}, ${PLAN_PRICE},
      'growth', 'Growth', 'month', 2500, '[{"code":"growth"}]', 2500, 0, 0, 2500, 0, now(),
      now() + interval '1 month', ${paid ? new Date() : null}, ${paid ? `VAL${id.slice(-4)}` : null},
      ${paid ? 'BKASH-BKash' : null}, ${paid ? 2437.5 : null}, ${receiptNo ?? null})`;
}

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1, onnotice: () => undefined });
  app = postgres(pg.appUrl, { max: 1, onnotice: () => undefined });
  // Two workspaces; 24a's trigger gives each its trial
  await superuser`
    INSERT INTO tenants (id, name, slug) VALUES
      (${A}, 'Rahman Garments Ltd.', 'rahman-garments'),
      (${B}, 'Karim Pharma', 'karim-pharma')`;
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order) VALUES
      (${PLAN}, 'growth', 'plan', 'Growth', 'Growing firms', 1),
      (${ADDON}, 'extra_users', 'addon', 'Extra users', 'More people', 2)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (${PLAN_PRICE}, ${PLAN}, 'month', 2500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, '{"format": 1, "products": []}')`;
  await payment(A_STARTED, A, { paid: false });
  await payment(A_PAID, A, { paid: true, receiptNo: 'OMN-2026-27-00001' });
  await payment(B_PAID, B, { paid: true, receiptNo: 'OMN-2026-27-00002' });
  await superuser`
    INSERT INTO subscription_receipt_counters (fiscal_year, last_number) VALUES ('2026-27', 1)`;
  await superuser`
    UPDATE subscription_receipt_counters SET last_number = 2 WHERE fiscal_year = '2026-27'`;
  for (const [tenantId, quantity] of [
    [A, 2],
    [B, 1],
  ] as const) {
    await superuser`
      INSERT INTO tenant_subscription_items (tenant_id, product_id, code, type, name_en, quantity,
                                             entitlements)
      VALUES (${tenantId}, ${ADDON}, 'extra_users', 'addon', 'Extra users', ${quantity},
              '[{"key":"limit.users","limit":5}]')`;
  }
  await superuser`
    INSERT INTO plan_coupons (id, code, kind, value, duration)
    VALUES (gen_random_uuid(), 'WELCOME500', 'amount', 500, 'first_payment')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('subscription_payments', () => {
  it("shows omnivo_app its own workspace's payments, and none without a workspace", async () => {
    expect(await visible('subscription_payments', { tenant: A })).toEqual([A_STARTED, A_PAID]);
    expect(await visible('subscription_payments', { tenant: B })).toEqual([B_PAID]);
    // Asking for B's payment by its id from inside A finds nothing
    const crossed = await app.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${A}, true)`;
      return tx`SELECT 1 FROM subscription_payments WHERE id = ${B_PAID}`;
    });
    expect(crossed).toHaveLength(0);
    expect(await visible('subscription_payments')).toEqual([]);
    // The gateway's return knows no workspace yet: only the platform's role finds the try
    expect(await visible('subscription_payments', { role: 'omnivo_platform' })).toEqual([
      A_STARTED,
      A_PAID,
      B_PAID,
    ]);
  });

  it('lets omnivo_app write no payment, even its own', async () => {
    const own = { tenant: A };
    for (const write of [
      // The try still on the page, marked paid by the workspace itself
      (tx: postgres.TransactionSql) => tx`
        UPDATE subscription_payments SET status = 'paid', paid_at = now(), val_id = 'MINE',
          store_amount = 2500, receipt_no = 'OMN-2026-27-00099'
        WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM subscription_payments`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO subscription_payments (id, tenant_id, status, kind, method, tran_id)
        VALUES (gen_random_uuid(), ${A}, 'started', 'start', 'sslcommerz', 'AAAAAAAAAAAAAAAAAAAA')`,
      // Nor a period of its own that waits, nor a receipt number, nor a look at the coupons
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET next_payment_id = ${A_PAID}`,
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM subscription_receipt_counters`,
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM plan_coupons`,
    ]) {
      expect((await failureOf(write, own))?.code).toBe(DENIED);
    }
  });

  it('lets omnivo_platform record the gateway’s answer, never change what was bought', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    // Not what it costs, not whose it is, and never a deletion
    for (const write of [
      (tx: postgres.TransactionSql) =>
        tx`UPDATE subscription_payments SET total = 1 WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) =>
        tx`UPDATE subscription_payments SET tenant_id = ${B} WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) =>
        tx`DELETE FROM subscription_payments WHERE id = ${A_STARTED}`,
    ]) {
      expect((await failureOf(write, platform))?.code).toBe(DENIED);
    }
    // A paid payment is final: no step back, no other receipt number
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE subscription_payments SET status = 'failed', paid_at = NULL, val_id = NULL,
            card_type = NULL, store_amount = NULL, receipt_no = NULL
          WHERE id = ${A_PAID}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_status_move' });
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE subscription_payments SET receipt_no = 'OMN-2026-27-00099' WHERE id = ${A_PAID}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_paid_fixed' });
    // Not even the superuser changes what a payment bought, or deletes one (the guards)
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE subscription_payments SET total = 2400, subtotal = 2400 WHERE id = ${A_PAID}`,
        { as: superuser },
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_fixed' });
    expect(
      await failureOf((tx) => tx`DELETE FROM subscription_payments WHERE id = ${B_PAID}`, {
        as: superuser,
      }),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_kept' });
  });

  it('never lets a workspace wait for another workspace’s payment', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE tenant_subscriptions SET next_payment_id = ${B_PAID} WHERE tenant_id = ${A}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'tenant_subscriptions_next_payment' });
  });
});

describe('tenant_subscription_items', () => {
  it("shows omnivo_app its own workspace's add-ons only, and lets it write none", async () => {
    expect(await visible('tenant_subscription_items', { tenant: A })).toEqual([A]);
    expect(await visible('tenant_subscription_items', { tenant: B })).toEqual([B]);
    expect(await visible('tenant_subscription_items')).toEqual([]);
    for (const write of [
      (tx: postgres.TransactionSql) => tx`UPDATE tenant_subscription_items SET quantity = 100`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscription_items`,
    ]) {
      expect((await failureOf(write, { tenant: A }))?.code).toBe(DENIED);
    }
  });
});

describe('subscription_receipt_counters', () => {
  it('only goes up by one, and is never deleted', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    // Back to a number already given, or a jump that leaves a gap
    for (const last of [1, 10]) {
      expect(
        await failureOf(
          (tx) => tx`UPDATE subscription_receipt_counters SET last_number = ${last}`,
          platform,
        ),
      ).toEqual({ code: CHECK, constraint: 'subscription_receipt_counters_next' });
    }
    expect(
      (await failureOf((tx) => tx`DELETE FROM subscription_receipt_counters`, platform))?.code,
    ).toBe(DENIED);
    expect(
      await failureOf((tx) => tx`DELETE FROM subscription_receipt_counters`, { as: superuser }),
    ).toEqual({ code: CHECK, constraint: 'subscription_receipt_counters_kept' });
  });
});
