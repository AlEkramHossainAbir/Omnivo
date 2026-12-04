import {
  type BillingUsage,
  limitOf,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  withinLimit,
} from '@omnivo/contracts';
import {
  branches,
  invitations,
  invoices,
  memberships,
  posRegisters,
  tenantSettings,
} from '@omnivo/db';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';

import { getTenantId } from '../common/tenant/tenant-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import {
  planLimitReached,
  readWorkspacePlan,
  statusOf,
  workspaceReadOnly,
} from './workspace-plan.js';

// Step 24a (decision 5): the plan's limits. Each limit is counted by one function below, and the
// usage route (GET /billing/usage) and the checks use the same ones, so "5 of 5 users" on the
// screen and the refusal of a sixth can never count differently.

type Counter = (tx: Transaction) => Promise<number>;

async function countOf(query: Promise<{ count: number }[]>): Promise<number> {
  const [row] = await query;
  return row?.count ?? 0;
}

// The people now in the workspace (the owner too: an owner is a user of the plan)
export const countMembers: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(memberships)
      .where(and(eq(memberships.tenantId, getTenantId()), isNull(memberships.deletedAt))),
  );

// And the open invitations: each is a seat promised to someone, so with 4 members and 1 open
// invitation a 5-user plan is full. Otherwise an owner could send 20 invitations to a 5-user plan
// and only find out when the sixth person clicks the link
async function countUsers(tx: Transaction): Promise<number> {
  const open = await countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, getTenantId()),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      ),
  );
  return (await countMembers(tx)) + open;
}

// Archived ones do not count: archiving is how a workspace gets back under a smaller plan
const countBranches: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(branches)
      .where(and(eq(branches.tenantId, getTenantId()), isNull(branches.archivedAt))),
  );

const countPosRegisters: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(posRegisters)
      .where(and(eq(posRegisters.tenantId, getTenantId()), isNull(posRegisters.archivedAt))),
  );

// The workspace's time zone: the invoice limit counts its calendar month
async function zoneOf(tx: Transaction): Promise<string> {
  const [settings] = await tx
    .select({ timezone: tenantSettings.timezone })
    .from(tenantSettings)
    .where(eq(tenantSettings.tenantId, getTenantId()));
  return settings?.timezone ?? 'Asia/Dhaka';
}

// The instant this month began in that zone (midnight of the 1st there), in SQL with the
// database's clock, like posted_at itself. Compared in SQL too: a timestamp sent back to
// JavaScript as text and parsed again would be one more place for a time zone to slip
function monthStart(zone: string) {
  return sql`(date_trunc('month', now() AT TIME ZONE ${zone}) AT TIME ZONE ${zone})`;
}

// "2026-12", the month the usage route names
async function invoiceMonthOf(tx: Transaction): Promise<string> {
  const zone = await zoneOf(tx);
  // A raw query's rows are data the types know nothing about: parsed, like holds-permission.ts
  const [month] = z
    .array(z.object({ label: z.string() }))
    .parse(await tx.execute(sql`SELECT to_char(now() AT TIME ZONE ${zone}, 'YYYY-MM') AS label`));
  if (!month) throw new Error('The invoice month query returned no row');
  return month.label;
}

// Posted this month, by when it was posted, not by its date: an invoice dated last month and
// posted today is today's work, and a date typed by hand cannot move one out of the count. Every
// posted invoice counts, the shop's too; only a member's post is ever refused (InvoicesService)
async function countInvoices(tx: Transaction): Promise<number> {
  const zone = await zoneOf(tx);
  return countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(invoices)
      .where(
        and(eq(invoices.tenantId, getTenantId()), sql`${invoices.postedAt} >= ${monthStart(zone)}`),
      ),
  );
}

// A Record, so a fifth limit in plans.ts is a type error here until someone says how it counts
const COUNTERS: Record<PlanLimitKey, Counter> = {
  'limit.users': countUsers,
  'limit.branches': countBranches,
  'limit.pos_registers': countPosRegisters,
  'limit.invoices_per_month': countInvoices,
};

// Call inside the transaction that makes the row, before it makes it. Two things make this safe
// when two requests come at once:
// - the advisory lock: one per workspace and limit, held until the transaction ends, so the second
//   request waits here and then counts the first one's row. Without it both would count 4 of 5,
//   both pass, and the workspace would have 6. An advisory lock and not FOR UPDATE on the
//   subscription: omnivo_app may only read that row (decision 4), and FOR UPDATE needs UPDATE
// - the plan read in the same transaction (readWorkspacePlan), not from the cache: a plan that
//   was just made smaller counts from the moment it commits
//
// It refuses a read-only workspace too. The guard does that for member routes, but an invitation
// is accepted on a public route, which no guard of the plan sees.
//
// `count` replaces the limit's own counter where a route counts differently (joining counts the
// members only: the invitation being accepted was a seat already). Over the limit after a smaller
// plan, nothing is taken away; only a new row is refused (decision 9).
export async function assertWithinLimit(
  tx: Transaction,
  key: PlanLimitKey,
  { adding = 1, count = COUNTERS[key] }: { adding?: number; count?: Counter } = {},
): Promise<void> {
  const lock = `plan_limit:${getTenantId()}:${key}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
  const plan = await readWorkspacePlan(tx);
  if (statusOf(plan) === 'read_only') throw workspaceReadOnly();
  const limit = limitOf(plan.entitlements, key);
  // No limit: nothing to count
  if (limit === null) return;
  if (!withinLimit(limit, await count(tx), adding)) throw planLimitReached(key, limit);
}

// GET /billing/usage: every limit, how much of it is used, and the month invoices count
export async function usageOf(tx: Transaction): Promise<BillingUsage> {
  const plan = await readWorkspacePlan(tx);
  const items: BillingUsage['items'] = [];
  for (const key of PLAN_LIMIT_KEYS) {
    items.push({ key, used: await COUNTERS[key](tx), limit: limitOf(plan.entitlements, key) });
  }
  return { items, invoiceMonth: await invoiceMonthOf(tx) };
}
