import {
  type ConsoleWorkspace,
  type ConsoleWorkspaceState,
  consoleWorkspaceState,
  DEFAULT_SETTINGS,
  extendGrace,
  extendTrial,
  limitOf,
  isShopDesignId,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  shopDesignIdOf,
  subscriptionStatus,
} from '@omnivo/contracts';
import {
  platformWorkspaceOwners,
  storefrontDesignGrants,
  subscriptionPayments,
  tenants,
  tenantSettings,
  tenantSubscriptions,
  users,
  workspaceDeletionNotices,
} from '@omnivo/db';
import { and, asc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { notFound } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { itemsOf, type SubscriptionRow } from '../billing/billing-quote.js';
import { tenantPlanOf, type NextPaymentRow } from '../billing/workspace-plan.js';

// Step 24d (D3, D4): how the console reads a workspace. Every function takes a transaction that is
// omnivo_platform already (PlatformDb.staff, or asPlatform), with no tenant context: the role's
// policies see every workspace's subscription, add-ons and payments (0095, 0097), its column
// grants show five columns of tenants and the time zone of tenant_settings (0100), and the rest
// comes through the owners view and the usage function. Nothing here may read another column of
// a workspace: the grants refuse it, and that is the point (D4).

// The workspace's own row, or 404. A deleted workspace is gone for the console too: its people
// can't sign in, and nothing about it is the team's to change
export async function workspaceRow(
  tx: Transaction,
  tenantId: string,
): Promise<{ id: string; name: string; slug: string; createdAt: Date }> {
  const [row] = await tx
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      createdAt: tenants.createdAt,
    })
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), isNull(tenants.deletedAt)));
  if (row === undefined) throw notFound('Workspace');
  return row;
}

// A workspace's state at `now`, in SQL, for the list's filter: consoleWorkspaceState()'s rules
// written again over the columns, so a page of 50 is found by the database and never filtered in
// TypeScript after the paging. The two must agree; the list's rows are worked out by the function
// itself, and part 4's test pages through every state.
// - free: the Free plan, which never ends
// - trialing / active: the days have not ended (a trial and a paid period always have an end)
// - past_due: the days ended and the grace has not
// - read_only: the grace ended too
export function stateWhere(state: ConsoleWorkspaceState, now: Date): SQL {
  const s = tenantSubscriptions;
  const at = sql`${now.toISOString()}::timestamptz`;
  switch (state) {
    case 'free':
      return sql`${s.periodKind} = 'free'`;
    case 'trialing':
      return sql`${s.periodKind} = 'trial' AND ${s.accessEndsAt} > ${at}`;
    case 'active':
      return sql`${s.periodKind} = 'paid' AND ${s.accessEndsAt} > ${at}`;
    case 'past_due':
      return sql`${s.periodKind} <> 'free' AND ${s.accessEndsAt} <= ${at} AND ${s.graceEndsAt} > ${at}`;
    case 'read_only':
      return sql`${s.periodKind} <> 'free' AND ${s.graceEndsAt} <= ${at}`;
  }
}

// The owners of the workspace in the outer query (tenants), as a correlated subquery's FROM and
// WHERE: the view's rows joined to the account, leaving out a deleted account. The list counts
// them, shows the first and searches their emails with it
function ownersOf(more: SQL = sql``): SQL {
  return sql`FROM ${platformWorkspaceOwners}
    JOIN ${users} ON ${users.id} = ${platformWorkspaceOwners.userId}
    WHERE ${platformWorkspaceOwners.tenantId} = ${tenants.id} AND ${users.deletedAt} IS NULL ${more}`;
}

// The first owner (the one who joined first: the person who signed up, unless that person left),
// as JSON: one subquery for both the name and the email
export const firstOwner = sql<unknown>`(
  SELECT json_build_object('fullName', ${users.fullName}, 'email', ${users.email})
  ${ownersOf(sql`ORDER BY ${platformWorkspaceOwners.joinedAt}, ${platformWorkspaceOwners.userId} LIMIT 1`)})`;

export const ownerCount = sql<number>`(SELECT count(*)::int ${ownersOf()})`.mapWith(Number);

// The search: a part of the name, the subdomain or an owner's email
export function workspaceSearch(pattern: string): SQL {
  return sql`(lower(${tenants.name}) LIKE ${pattern}
    OR lower(${tenants.slug}) LIKE ${pattern}
    OR EXISTS (SELECT 1 ${ownersOf(sql`AND lower(${users.email}) LIKE ${pattern}`)}))`;
}

// The JSON the database built, checked: it is data from outside this process like any other
export const ownerJsonSchema = z.object({ fullName: z.string(), email: z.string() }).nullable();

// What platform_workspace_usage() answers (0100): one row of counts
const usageRowSchema = z.array(
  z.object({
    users: z.number().int(),
    branches: z.number().int(),
    pos_registers: z.number().int(),
    invoices_this_month: z.number().int(),
    invoice_month: z.string(),
  }),
);

// Each limit key and the count that goes with it, in PLAN_LIMIT_KEYS' order like usageOf()
const COUNT_OF = {
  'limit.users': 'users',
  'limit.branches': 'branches',
  'limit.pos_registers': 'pos_registers',
  'limit.invoices_per_month': 'invoices_this_month',
} as const satisfies Record<PlanLimitKey, keyof z.output<typeof usageRowSchema>[number]>;

// The whole page of one workspace (D4), at the server's clock `now`
export async function readConsoleWorkspace(
  tx: Transaction,
  tenantId: string,
  now: Date,
): Promise<ConsoleWorkspace> {
  const workspace = await workspaceRow(tx, tenantId);

  const [settings] = await tx
    .select({ timezone: tenantSettings.timezone })
    .from(tenantSettings)
    .where(eq(tenantSettings.tenantId, tenantId));

  const [subscription] = await tx
    .select()
    .from(tenantSubscriptions)
    .where(eq(tenantSubscriptions.tenantId, tenantId));
  // The trigger on tenants (0095) makes one for every workspace
  if (subscription === undefined) {
    throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
  }
  const items = await itemsOf(tx, tenantId);
  const next = await nextPaymentOf(tx, subscription);
  const plan = tenantPlanOf(subscription, items, next);

  const owners = await tx
    .select({
      userId: platformWorkspaceOwners.userId,
      fullName: users.fullName,
      email: users.email,
      // Step 31b: the workspace page's delete button (0113 granted this column to the console)
      emailConfirmed: users.emailVerified,
    })
    .from(platformWorkspaceOwners)
    .innerJoin(users, eq(users.id, platformWorkspaceOwners.userId))
    .where(and(eq(platformWorkspaceOwners.tenantId, tenantId), isNull(users.deletedAt)))
    .orderBy(asc(platformWorkspaceOwners.joinedAt), asc(platformWorkspaceOwners.userId));

  // A staff member's id when the team changed it last (more days); null when the system did
  const [updatedBy] =
    subscription.updatedBy === null
      ? []
      : await tx
          .select({ id: users.id, fullName: users.fullName })
          .from(users)
          .where(eq(users.id, subscription.updatedBy));

  const [counts] = usageRowSchema.parse(
    await tx.execute(sql`SELECT * FROM platform_workspace_usage(${tenantId}::uuid)`),
  );
  if (counts === undefined) throw new Error('platform_workspace_usage gave no row');

  const dates = {
    periodKind: subscription.periodKind,
    accessEndsAt: subscription.accessEndsAt,
    graceEndsAt: subscription.graceEndsAt,
    hasNextPeriod: subscription.nextPaymentId !== null,
  };

  return {
    id: workspace.id,
    name: workspace.name,
    subdomain: workspace.slug,
    createdAt: workspace.createdAt.toISOString(),
    timeZone: settings?.timezone ?? DEFAULT_SETTINGS.timezone,
    owners,
    subscription: {
      periodKind: subscription.periodKind,
      status: subscriptionStatus(dates, now),
      state: consoleWorkspaceState(dates, now),
      plan: plan.plan,
      release: subscription.releaseNumber,
      interval: subscription.interval,
      periodStartedAt: subscription.periodStartedAt.toISOString(),
      accessEndsAt: plan.accessEndsAt,
      graceEndsAt: plan.graceEndsAt,
      chosenPlanCode: subscription.chosenPlanCode,
      addons: items.map((item) => ({
        code: item.code,
        type: item.type,
        name: { en: item.nameEn, bn: item.nameBn },
        quantity: item.quantity,
      })),
      entitlements: plan.entitlements,
      nextPeriod: plan.nextPeriod,
      // One day is enough to ask: the rules refuse by the period, never by the number of days
      canExtendTrial: extendTrial(dates, 1, now).ok,
      canExtendGrace: extendGrace(dates, 1, now).ok,
      updatedAt: subscription.updatedAt.toISOString(),
      updatedBy: updatedBy ?? null,
      version: subscription.version,
    },
    usage: {
      items: PLAN_LIMIT_KEYS.map((key) => ({
        key,
        used: counts[COUNT_OF[key]],
        limit: limitOf(plan.entitlements, key),
      })),
      invoiceMonth: counts.invoice_month,
    },
    // Step 29e (F1): the Shop designs card
    designs: await designsOf(tx, tenantId),
    // Step 41 (41.5): the open warning of the cleanup, for the page's notice
    deletionNotice: await deletionNoticeOf(tx, tenantId),
    serverTime: now.toISOString(),
  };
}

// Step 41 (41.5): the open warning, with the use it was sent for. 0126's platform_read policy on
// the notices and its column grant on tenants.last_active_at. A closed warning is history (the
// audit card has it), so only the open one
async function deletionNoticeOf(
  tx: Transaction,
  tenantId: string,
): Promise<ConsoleWorkspace['deletionNotice']> {
  const [row] = await tx
    .select({
      warnedAt: workspaceDeletionNotices.warnedAt,
      deletesAt: workspaceDeletionNotices.deletesAt,
      lastActiveAt: workspaceDeletionNotices.lastActiveAt,
    })
    .from(workspaceDeletionNotices)
    .where(
      and(
        eq(workspaceDeletionNotices.tenantId, tenantId),
        isNull(workspaceDeletionNotices.closedAt),
      ),
    );
  if (row === undefined) return null;
  return {
    warnedAt: row.warnedAt.toISOString(),
    deletesAt: row.deletesAt.toISOString(),
    lastActiveAt: row.lastActiveAt.toISOString(),
  };
}

// What platform_workspace_design() answers (0108): the design id, or null without a shop
const designRowSchema = z.object({ design: z.string().nullable() });

// Step 29e (F1): the shop's design and the workspace's grants. The design through the SECURITY
// DEFINER function, the one column of storefront_settings the console may know (the row holds the
// shop's address and phone, which are the workspace's). The grants through omnivo_platform's own
// policy on the table (0108), which sees every workspace's rows, so the tenant is in the WHERE
async function designsOf(tx: Transaction, tenantId: string): Promise<ConsoleWorkspace['designs']> {
  const [shop] = z
    .array(designRowSchema)
    .parse(await tx.execute(sql`SELECT platform_workspace_design(${tenantId}::uuid) AS design`));
  const rows = await tx
    .select({
      design: storefrontDesignGrants.design,
      grantedAt: storefrontDesignGrants.grantedAt,
      byId: users.id,
      byName: users.fullName,
    })
    .from(storefrontDesignGrants)
    // A left join: a staff member's users row stays when they leave the team, but a grant from a
    // migration or by hand may name nobody
    .leftJoin(users, eq(users.id, storefrontDesignGrants.grantedBy))
    .where(eq(storefrontDesignGrants.tenantId, tenantId))
    .orderBy(asc(storefrontDesignGrants.grantedAt), asc(storefrontDesignGrants.design));
  return {
    // Unknown is Classic, as the shop itself draws it
    shop: shop?.design == null ? null : shopDesignIdOf(shop.design),
    // A row naming a design this code does not know (written by a newer version) is left out: the
    // card has no words for it, and the contract's enum would refuse the whole page
    granted: rows.flatMap((row) =>
      isShopDesignId(row.design)
        ? [
            {
              design: row.design,
              grantedAt: row.grantedAt.toISOString(),
              grantedBy:
                row.byId === null || row.byName === null
                  ? null
                  : { id: row.byId, fullName: row.byName },
            },
          ]
        : [],
    ),
  };
}

// The paid period that waits, as 24c's readWorkspacePlan() reads it (the platform's policy on the
// payments sees it without a tenant context)
async function nextPaymentOf(
  tx: Transaction,
  subscription: SubscriptionRow,
): Promise<NextPaymentRow | null> {
  if (subscription.nextPaymentId === null) return null;
  const [payment] = await tx
    .select({
      planCode: subscriptionPayments.planCode,
      planNameEn: subscriptionPayments.planNameEn,
      planNameBn: subscriptionPayments.planNameBn,
      interval: subscriptionPayments.interval,
      startsAt: subscriptionPayments.startsAt,
    })
    .from(subscriptionPayments)
    .where(
      and(
        eq(subscriptionPayments.tenantId, subscription.tenantId),
        eq(subscriptionPayments.id, subscription.nextPaymentId),
      ),
    );
  return payment ?? null;
}
