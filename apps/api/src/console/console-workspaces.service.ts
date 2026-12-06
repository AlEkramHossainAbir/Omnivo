import { Injectable } from '@nestjs/common';
import {
  type ConsoleWorkspace,
  type ConsoleWorkspacePage,
  type consoleWorkspaceQuerySchema,
  consoleWorkspaceState,
  type ExtendDaysInput,
  extendGrace,
  type ExtendProblem,
  extendTrial,
  type pageQuerySchema,
  type PlatformAuditPage,
} from '@omnivo/contracts';
import { platformAuditLogs, subscriptionPayments, tenants, tenantSubscriptions } from '@omnivo/db';
import { and, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { containsPattern } from '../common/db/search.js';
import { AppError, versionConflict } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { lockSubscription } from '../billing/billing-quote.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import { platformAudit } from '../platform/platform-audit.js';
import { platformAuditPage } from '../platform/platform-audit-read.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { isoText } from '../storefront/listing-sql.js';
import {
  firstOwner,
  ownerCount,
  ownerJsonSchema,
  readConsoleWorkspace,
  stateWhere,
  workspaceRow,
  workspaceSearch,
} from './console-workspace-read.js';

type WorkspaceQuery = z.output<typeof consoleWorkspaceQuerySchema>;

// [created_at as Postgres's own text to the microsecond, id]: newest first (coupons.service.ts)
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

// The rules' refusals in the API's words. 409: the request is right, the workspace is not in the
// state it needs (the page's buttons are hidden then, so a person sees this only when someone else
// changed the workspace a moment ago)
function extendRefused(problem: ExtendProblem): AppError {
  const detail = {
    console_not_in_trial: 'The workspace is not in its trial.',
    console_not_in_grace: 'The workspace is not past due or read only.',
    console_period_waiting: 'A paid period waits to start when these days end.',
  } satisfies Record<ExtendProblem, string>;
  return new AppError(409, problem, detail[problem]);
}

// Step 24d (D3, D4, D5): the console's Workspaces pages and the two "more days" actions. All of it
// as omnivo_platform through PlatformDb, with no tenant context: the reads cross every workspace,
// and the only workspace row the actions write is the subscription, which is the platform's
@Injectable()
export class ConsoleWorkspacesService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly entitlements: EntitlementService,
  ) {}

  list(query: WorkspaceQuery): Promise<ConsoleWorkspacePage> {
    // One clock for the filter and the rows, so a workspace found as past due says past due
    const now = new Date();
    return this.platformDb.staff(
      async (tx) => {
        const filters: SQL[] = [isNull(tenants.deletedAt)];
        if (query.search !== undefined && query.search !== '') {
          filters.push(workspaceSearch(containsPattern(query.search)));
        }
        if (query.state !== undefined) filters.push(stateWhere(query.state, now));
        const cursor = decodeCursor(query.cursor, cursorSchema);
        if (cursor !== undefined) {
          const [createdAt, id] = cursor;
          filters.push(
            sql`(${tenants.createdAt}, ${tenants.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
          );
        }
        const rows = await tx
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
            createdAt: tenants.createdAt,
            createdKey: isoText(sql`${tenants.createdAt}`).mapWith(String),
            owner: firstOwner,
            ownerCount,
            periodKind: tenantSubscriptions.periodKind,
            planCode: tenantSubscriptions.planCode,
            planNameEn: tenantSubscriptions.planNameEn,
            planNameBn: tenantSubscriptions.planNameBn,
            interval: tenantSubscriptions.interval,
            accessEndsAt: tenantSubscriptions.accessEndsAt,
            graceEndsAt: tenantSubscriptions.graceEndsAt,
            nextPeriodStartsAt: subscriptionPayments.startsAt,
          })
          .from(tenants)
          // Every workspace has its row (0095's trigger): an inner join leaves out none
          .innerJoin(tenantSubscriptions, eq(tenantSubscriptions.tenantId, tenants.id))
          // The paid period that waits, if one does (the platform's policy reads every
          // workspace's payments). The tenant in the join keeps it to the workspace's own row
          .leftJoin(
            subscriptionPayments,
            and(
              eq(subscriptionPayments.tenantId, tenants.id),
              eq(subscriptionPayments.id, tenantSubscriptions.nextPaymentId),
            ),
          )
          .where(and(...filters))
          .orderBy(desc(tenants.createdAt), desc(tenants.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.id]);
        return {
          items: page.items.map((row) => ({
            id: row.id,
            name: row.name,
            subdomain: row.slug,
            createdAt: row.createdAt.toISOString(),
            owner: ownerJsonSchema.parse(row.owner),
            ownerCount: row.ownerCount,
            state: consoleWorkspaceState(row, now),
            periodKind: row.periodKind,
            plan:
              row.planCode === null || row.planNameEn === null
                ? null
                : { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
            interval: row.interval,
            accessEndsAt: row.accessEndsAt?.toISOString() ?? null,
            graceEndsAt: row.graceEndsAt?.toISOString() ?? null,
            nextPeriodStartsAt: row.nextPeriodStartsAt?.toISOString() ?? null,
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  get(tenantId: string): Promise<ConsoleWorkspace> {
    return this.platformDb.staff((tx) => readConsoleWorkspace(tx, tenantId, new Date()), {
      readOnly: true,
    });
  }

  // What the team did to the workspace (D19), from the platform's own log
  history(tenantId: string, query: z.output<typeof pageQuerySchema>): Promise<PlatformAuditPage> {
    return this.platformDb.staff(
      async (tx) => {
        await workspaceRow(tx, tenantId);
        return platformAuditPage(tx, eq(platformAuditLogs.workspaceId, tenantId), query);
      },
      { readOnly: true },
    );
  }

  // More trial days or more grace days (D5). Under the subscription's lock, which every writer of
  // a workspace's billing takes first (24b's checkout, settle and sweeps, 24a's trial-to-Free
  // sweep), so a payment that lands at the same moment is either before this, and the rules see
  // it, or after it, and starts from the new dates
  async extend(
    tenantId: string,
    input: ExtendDaysInput,
    which: 'trial' | 'grace',
  ): Promise<ConsoleWorkspace> {
    const now = new Date();
    await this.platformDb.staff(async (tx) => {
      await workspaceRow(tx, tenantId);
      const row = await lockSubscription(tx, tenantId);
      // The version the page read: two people giving days at once would both add theirs to the
      // same old end, and the second would quietly undo the first's reason
      if (row.version !== input.version) throw versionConflict();
      const dates = {
        periodKind: row.periodKind,
        accessEndsAt: row.accessEndsAt,
        graceEndsAt: row.graceEndsAt,
        hasNextPeriod: row.nextPaymentId !== null,
      };
      const result =
        which === 'trial'
          ? extendTrial(dates, input.days, now)
          : extendGrace(dates, input.days, now);
      if (!result.ok) throw extendRefused(result.problem);

      await tx
        .update(tenantSubscriptions)
        .set({
          accessEndsAt: result.accessEndsAt,
          graceEndsAt: result.graceEndsAt,
          updatedAt: now,
          // A staff member this time, so the page can say who gave the days (24a's column)
          updatedBy: currentStaffId(),
          version: sql`${tenantSubscriptions.version} + 1`,
        })
        .where(eq(tenantSubscriptions.tenantId, tenantId));

      // In the platform's log, never the workspace's (D12): the workspace did not do this
      await platformAudit(tx, {
        action: which === 'trial' ? 'workspace.trial_extended' : 'workspace.grace_extended',
        entityType: 'workspace',
        entityId: tenantId,
        workspaceId: tenantId,
        changes: {
          days: { from: null, to: input.days },
          reason: { from: null, to: input.reason },
          accessEndsAt: {
            from: row.accessEndsAt?.toISOString() ?? null,
            to: result.accessEndsAt.toISOString(),
          },
          graceEndsAt: {
            from: row.graceEndsAt?.toISOString() ?? null,
            to: result.graceEndsAt.toISOString(),
          },
        },
      });
    });
    // After the commit: the guard and GET /billing/plan read the cached copy for up to 5 minutes,
    // and a read-only workspace that got more grace must open at once (D5). No email: the
    // banner changes by itself, and Support tells the owner
    await this.entitlements.invalidate([tenantId]);
    return this.get(tenantId);
  }
}
