import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  type PlanEntitlement,
  type PlanSnapshotProduct,
  planSnapshotSchema,
  type Problem,
  problemSchema,
  type StaffRole,
} from '@omnivo/contracts';
import type postgres from 'postgres';
import { expect } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import type { TestPlan } from './billing.js';
import { bearer } from './http.js';

// Step 24d: what the console's tests share. The console's people, a release of plans to sell, and
// the requests as the Admin console sends them.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

// A person of the Omnivo team: an account with no workspace (the team's people are not members
// of anything), its platform_staff row, and a staff token as 23b's sign-in makes it. Both rows as
// the superuser: no route adds staff (the `staff add` command does). role null = an account that
// is not on the team. The StaffGuard reads the role on every request, so a test may change it
// later with an UPDATE
export async function staffMember(
  app: NestFastifyApplication,
  sql: postgres.Sql,
  { email, fullName, role }: { email: string; fullName: string; role: StaffRole | null },
): Promise<{ userId: string; token: string }> {
  const [user] = await sql<{ id: string }[]>`
    INSERT INTO users (id, email, full_name) VALUES (gen_random_uuid(), ${email}, ${fullName})
    RETURNING id`;
  if (!user) throw new Error(`no user ${email}`);
  if (role !== null) {
    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${user.id}, ${role})`;
  }
  const { token } = await app.get<Auth>(AUTH).signStaffToken({
    userId: user.id,
    // The guard never reads the session: only the refresh cookie's route does (23b)
    sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d91',
  });
  return { userId: user.id, token };
}

export type Send = (
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: object,
) => Promise<InjectResponse>;

// Requests with one person's token, as the console sends them
export function sender(app: NestFastifyApplication, token: string): Send {
  return (method, url, payload) =>
    app.inject({ method, url, headers: bearer(token), ...(payload && { payload }) });
}

// The status, then the problem body, so a failing test prints what the API said
export async function refused(response: Promise<InjectResponse>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

// The status and the body, checked with the route's own schema
export async function answered<T>(
  response: Promise<InjectResponse>,
  status: number,
  schema: { parse: (value: unknown) => T },
): Promise<T> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return schema.parse(res.json());
}

// ---------------------------------------------------------------------------------------------
// The plans for sale: one release, made the way the console publishes it (a row per product and
// price, and a snapshot that names their ids), checked with the contract's own schema first

export interface TestRelease {
  number: number;
  products: Record<string, PlanSnapshotProduct>;
}

async function product(
  sql: postgres.Sql,
  code: string,
  type: PlanSnapshotProduct['type'],
  prices: Partial<Record<'month' | 'year', string>>,
  entitlements: PlanEntitlement[],
  { nameBn = null, contactSales = false }: { nameBn?: string | null; contactSales?: boolean } = {},
): Promise<PlanSnapshotProduct> {
  const name = code.charAt(0).toUpperCase() + code.slice(1).replace('_', ' ');
  const [made] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, name_bn, audience_en, sort_order)
    VALUES (gen_random_uuid(), ${code}, ${type}, ${name}, ${nameBn}, 'For a growing firm',
            (SELECT coalesce(max(sort_order), 0) + 1 FROM plan_products))
    RETURNING id`;
  if (!made) throw new Error(`no product ${code}`);
  const rows: PlanSnapshotProduct['prices'] = [];
  for (const interval of ['month', 'year'] as const) {
    const amount = prices[interval];
    if (amount === undefined) continue;
    const [price] = await sql<{ id: string }[]>`
      INSERT INTO plan_prices (id, product_id, interval, amount)
      VALUES (gen_random_uuid(), ${made.id}, ${interval}, ${amount})
      RETURNING id`;
    if (!price) throw new Error(`no ${interval} price for ${code}`);
    rows.push({ id: price.id, interval, currency: 'BDT', amount: `${amount}.0000` });
  }
  return {
    id: made.id,
    code,
    type,
    name: { en: name, bn: nameBn },
    audience: { en: 'For a growing firm', bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales,
    prices: rows,
    entitlements,
  };
}

// Free (৳0), Starter, Growth (with its Bangla name), Enterprise ("Talk to us": no price at all,
// so a bank transfer for it is priced by hand, D26) and an add-on. One release, number 1
export async function publishTestRelease(sql: postgres.Sql): Promise<TestRelease> {
  const products = [
    await product(sql, 'free', 'plan', { month: '0' }, [{ key: 'limit.users', limit: 2 }]),
    await product(sql, 'starter', 'plan', { month: '1000', year: '10000' }, [
      { key: 'limit.users', limit: 3 },
    ]),
    await product(
      sql,
      'growth',
      'plan',
      { month: '2500', year: '25000' },
      [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 5 },
      ],
      { nameBn: 'গ্রোথ' },
    ),
    await product(
      sql,
      'enterprise',
      'plan',
      {},
      [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: null },
      ],
      { contactSales: true },
    ),
    await product(sql, 'extra_users', 'addon', { month: '300', year: '3000' }, [
      { key: 'limit.users', limit: 5 },
    ]),
  ];
  const snapshot = planSnapshotSchema.parse({ format: 1, products });
  const [release] = await sql<{ number: number }[]>`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), (SELECT coalesce(max(number), 0) + 1 FROM plan_releases),
            ${sql.json(snapshot)})
    RETURNING number`;
  if (!release) throw new Error('no release made');
  return {
    number: release.number,
    products: Object.fromEntries(snapshot.products.map((p) => [p.code, p])),
  };
}

// A plan of the release as 24a's setPlan() takes it: the product, its month price, the release
export function testPlanOf(release: TestRelease, code: string): TestPlan {
  const found = release.products[code];
  const price = found?.prices.find((candidate) => candidate.interval === 'month');
  if (found === undefined || price === undefined) throw new Error(`no month price for ${code}`);
  return { productId: found.id, priceId: price.id, releaseNumber: release.number, code };
}

// Makes a person an owner of a workspace too: a membership and the workspace's owner role, as an
// accepted invitation would, written as the superuser. The person's account must exist
export async function makeOwner(sql: postgres.Sql, email: string, slug: string): Promise<void> {
  await sql`
    INSERT INTO memberships (id, tenant_id, user_id)
    SELECT gen_random_uuid(), t.id, u.id FROM tenants t, users u
    WHERE t.slug = ${slug} AND u.email = ${email}`;
  await sql`
    INSERT INTO membership_roles (id, tenant_id, membership_id, role_id)
    SELECT gen_random_uuid(), m.tenant_id, m.id, r.id
    FROM memberships m
    JOIN tenants t ON t.id = m.tenant_id AND t.slug = ${slug}
    JOIN users u ON u.id = m.user_id AND u.email = ${email}
    JOIN roles r ON r.tenant_id = m.tenant_id AND r.kind = 'owner'`;
}
