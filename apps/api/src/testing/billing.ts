import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  GRACE_DAYS,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanEntitlement,
  type PlanFlagKey,
  type PlanLimitKey,
} from '@omnivo/contracts';
import type postgres from 'postgres';

import { EntitlementService } from '../billing/entitlement.service.js';

// Step 24a: puts a workspace on a plan for a test. Paying (24b) and the console (24d) are what
// will move a subscription; until they exist nothing in the API writes one but the trial's
// trigger and the trial-to-Free sweep. So the tests write the row as the superuser, the way the
// order tests write stock_balances: the row is the input here, not what is being tested.

const DAY_MS = 24 * 60 * 60 * 1000;

// A plan product, its month price and a release, made as the superuser. A paid or free row must
// name all three (the table's foreign keys and its plan guard), but what the workspace may do
// comes from the row's own entitlements, so one product serves every test. The release is empty:
// a sweep that reads it finds no Free plan and moves nobody
export interface TestPlan {
  productId: string;
  priceId: string;
  releaseNumber: number;
  code: string;
}

export async function makeTestPlan(sql: postgres.Sql, code = 'business'): Promise<TestPlan> {
  const [product] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order)
    VALUES (gen_random_uuid(), ${code}, 'plan', 'Business', 'For a growing firm',
            (SELECT coalesce(max(sort_order), 0) + 1 FROM plan_products))
    RETURNING id`;
  if (!product) throw new Error('no plan product made');
  const [price] = await sql<{ id: string }[]>`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (gen_random_uuid(), ${product.id}, 'month', 2500)
    RETURNING id`;
  if (!price) throw new Error('no plan price made');
  const [release] = await sql<{ number: number }[]>`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), (SELECT coalesce(max(number), 0) + 1 FROM plan_releases),
            '{"format": 1, "products": []}')
    RETURNING number`;
  if (!release) throw new Error('no plan release made');
  return { productId: product.id, priceId: price.id, releaseNumber: release.number, code };
}

// The rows a plan gives: the flags named, and the limits named with their numbers (null = no
// limit). A limit left out is 0, as limitOf() reads it
export function entitlementsOf({
  flags = [],
  limits = {},
}: {
  flags?: readonly PlanFlagKey[];
  limits?: Partial<Record<PlanLimitKey, number | null>>;
}): PlanEntitlement[] {
  return [
    ...flags.map((key) => ({ key, limit: null })),
    // In the contracts' order, so the key keeps its type (Object.entries would make it a string)
    ...PLAN_LIMIT_KEYS.flatMap((key) => {
      const limit = limits[key];
      return limit === undefined ? [] : [{ key, limit }];
    }),
  ];
}

// Every flag and no limit, as a trial has, with the given limits in their place
export function everythingWith(
  limits: Partial<Record<PlanLimitKey, number | null>> = {},
): PlanEntitlement[] {
  const none: Partial<Record<PlanLimitKey, null>> = {};
  for (const key of PLAN_LIMIT_KEYS) none[key] = null;
  return entitlementsOf({ flags: PLAN_FLAG_KEYS, limits: { ...none, ...limits } });
}

export type PlanState =
  // Paid days: active until `endsInDays`, then the grace. A negative number is in the past, so
  // -10 with the usual 7 grace days is read only
  | { kind: 'paid'; plan: TestPlan; entitlements: PlanEntitlement[]; endsInDays?: number }
  // A trial that ends in `endsInDays`
  | { kind: 'trial'; endsInDays: number }
  // A free plan: no end
  | { kind: 'free'; plan: TestPlan; entitlements: PlanEntitlement[] };

// Writes the workspace's row as the superuser, then clears the plan the guard keeps in Redis, as
// 24b's payment will after its commit. Without that the guard would go on reading the old row for
// up to five minutes
export async function setPlan(
  app: NestFastifyApplication,
  sql: postgres.Sql,
  tenantId: string,
  state: PlanState,
): Promise<void> {
  const now = Date.now();
  if (state.kind === 'trial') {
    const ends = new Date(now + state.endsInDays * DAY_MS);
    await sql`
      UPDATE tenant_subscriptions
      SET period_kind = 'trial', plan_product_id = NULL, plan_price_id = NULL,
          release_number = NULL, plan_code = NULL, plan_name_en = NULL, plan_name_bn = NULL,
          entitlements = '[]', access_ends_at = ${ends},
          grace_ends_at = ${new Date(ends.getTime() + GRACE_DAYS * DAY_MS)},
          interval = NULL, plan_rank = NULL, next_payment_id = NULL
      WHERE tenant_id = ${tenantId}`;
  } else {
    const { plan } = state;
    const ends = state.kind === 'paid' ? new Date(now + (state.endsInDays ?? 30) * DAY_MS) : null;
    const grace = ends === null ? null : new Date(ends.getTime() + GRACE_DAYS * DAY_MS);
    // 24b.2: a paid period has its interval and its monthly rank (tenant_subscriptions_paid_check);
    // a free plan has neither. The rank's number only matters to 24b's change rules, not here
    const paid = state.kind === 'paid';
    await sql`
      UPDATE tenant_subscriptions
      SET period_kind = ${state.kind}, plan_product_id = ${plan.productId},
          plan_price_id = ${plan.priceId}, release_number = ${plan.releaseNumber},
          plan_code = ${plan.code}, plan_name_en = 'Business', plan_name_bn = NULL,
          entitlements = ${sql.json(state.entitlements)}, access_ends_at = ${ends},
          grace_ends_at = ${grace}, interval = ${paid ? 'month' : null},
          plan_rank = ${paid ? '2500' : null}, next_payment_id = NULL
      WHERE tenant_id = ${tenantId}`;
  }
  await app.get(EntitlementService).invalidate([tenantId]);
}

// Paid days that ended 10 days ago: past the 7 grace days (GRACE_DAYS), so read only
export function readOnlyState(plan: TestPlan): PlanState {
  return { kind: 'paid', plan, entitlements: everythingWith(), endsInDays: -10 };
}
