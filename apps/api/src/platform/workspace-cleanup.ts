import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CLEANUP_MAX_DELETES,
  CLEANUP_UNCONFIRMED_DAYS,
  cleanupStep,
  DEFAULT_SETTINGS,
  hourIn,
  type WorkspaceNoticeCloseReason,
} from '@omnivo/contracts';
import { type Db, tenants, tenantSettings, users, workspaceDeletionNotices } from '@omnivo/db';
import { and, eq, isNull, sql } from 'drizzle-orm';

import { asApp, asPlatform } from '../billing/billing-roles.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import { isAnyForeignKeyViolation } from '../common/db/pg-errors.js';
import { emit } from '../common/outbox/outbox.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, DB, WITH_TENANT } from '../infra/tokens.js';
import { StoragePurgeQueue } from '../storage/storage-purge-queue.js';
import { unconfirmedCandidates, workspaceCandidates } from './cleanup-candidates.js';
import { lockPerson, PersonNotDeletable, removePersonAndWorkspace } from './person-delete.js';
import { platformAudit } from './platform-audit.js';
import { PlatformDb } from './platform-db.js';
import {
  deletePerson,
  deleteWorkspace,
  personDeleteBlockers,
  type WorkspaceContents,
  workspaceDeleteBlockers,
  workspacePeople,
} from './workspace-delete.js';

// How many warnings and closes one run may look at. Cheap (an insert and an outbox event each);
// the deletes stop at CLEANUP_MAX_DELETES (U12)
const WORKSPACES_PER_RUN = 500;

export interface CleanupCounts {
  warned: number;
  kept: number;
  deleted: number;
  signups: number;
}

type Done = Exclude<keyof CleanupCounts, 'signups'>;

// Step 41 (U5–U12): every hour, the unused workspaces and the unconfirmed sign-ups. Provided by
// WorkerModule only.
//
// Like 24d's reminders: the candidates are read across every workspace as omnivo_platform, then
// each one is judged again in its own short transaction, with the workspace's row locked. The lock
// answers the one race that matters, a person signing in at the moment of the delete:
// touchWorkspace's UPDATE waits for the lock. If the job deletes, the update then finds no row and
// the sign-in finds no membership; if the person was first, the job reads the new last_active_at
// and keeps the workspace.
@Injectable()
export class WorkspaceCleanup {
  private readonly logger = new Logger(WorkspaceCleanup.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(DB) private readonly db: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly entitlements: EntitlementService,
    private readonly storagePurge: StoragePurgeQueue,
  ) {}

  async run(now: Date = new Date()): Promise<CleanupCounts> {
    const counts: CleanupCounts = { warned: 0, kept: 0, deleted: 0, signups: 0 };
    // U10: off and dry_run read and write nothing here. The console works the list out itself
    if (this.config.cleanupMode !== 'live') return counts;

    const found = await this.platformDb.staff(
      async (tx) => ({
        workspaces: await workspaceCandidates(tx, now, WORKSPACES_PER_RUN),
        signups: await unconfirmedCandidates(tx, now, CLEANUP_MAX_DELETES),
      }),
      { readOnly: true },
    );

    for (const candidate of found.workspaces.rows) {
      // U12: once this run has deleted its share, it only warns and closes
      const mayDelete = counts.deleted < CLEANUP_MAX_DELETES;
      try {
        const done = await this.judge(candidate.tenantId, now, mayDelete);
        if (done !== null) counts[done] += 1;
      } catch (error) {
        // One broken workspace never stops the others; the next hour tries it again
        this.logger.error(`cleanup ${candidate.tenantId}: ${String(error)}`);
      }
    }
    for (const signup of found.signups.rows) {
      try {
        if (await this.removeSignup(signup)) counts.signups += 1;
      } catch (error) {
        this.logger.error(`cleanup signup ${signup.userId}: ${String(error)}`);
      }
    }
    return counts;
  }

  // The workspace judged again on its locked row. Answers what was done, or null
  private async judge(tenantId: string, now: Date, mayDelete: boolean): Promise<Done | null> {
    // The transaction answers what was deleted, for the purge after the commit: TypeScript does
    // not see a variable set inside the callback
    const result = await runWithTenant(tenantId, () =>
      this.withTenant(async (tx): Promise<{ done: Done; contents?: WorkspaceContents } | null> => {
        // As omnivo_app first: FOR UPDATE needs the UPDATE right, which the platform's role has not
        const [row] = await tx
          .select({ lastActiveAt: tenants.lastActiveAt, name: tenants.name, slug: tenants.slug })
          .from(tenants)
          .where(and(eq(tenants.id, tenantId), isNull(tenants.deletedAt)))
          .for('update');
        if (row === undefined) return null;
        await asPlatform(tx);

        const blockers = await workspaceDeleteBlockers(tx, tenantId);
        const [notice] = await tx
          .select()
          .from(workspaceDeletionNotices)
          .where(
            and(
              eq(workspaceDeletionNotices.tenantId, tenantId),
              isNull(workspaceDeletionNotices.closedAt),
            ),
          );
        const step = cleanupStep(
          {
            lastActiveAt: row.lastActiveAt,
            blocked: blockers.length > 0,
            notice: notice ?? null,
            localHour: hourIn(await timeZoneOf(tx, tenantId), now),
          },
          now,
        );

        switch (step.kind) {
          case 'none':
            return null;
          case 'warn':
            return (await this.warn(tx, tenantId, row.lastActiveAt, now, step.deletesAt))
              ? { done: 'warned' }
              : null;
          case 'close':
            // Only an open warning is closed (cleanupStep's first branch)
            if (notice === undefined) return null;
            await this.close(tx, tenantId, notice.id, step.reason);
            return { done: 'kept' };
          case 'delete':
            if (!mayDelete || notice === undefined) return null;
            return { done: 'deleted', contents: await this.deleteAll(tx, tenantId, row, notice) };
          default: {
            // A new kind of step fails the type check here, never does nothing quietly
            const never: never = step;
            return never;
          }
        }
      }),
    );
    if (result === null) return null;
    // After the commit, like 31b: neither may undo the delete, and neither throws
    if (result.contents !== undefined) await this.afterDelete(tenantId, result.contents);
    return result.done;
  }

  private async warn(
    tx: Transaction,
    tenantId: string,
    lastActiveAt: Date,
    now: Date,
    deletesAt: Date,
  ): Promise<boolean> {
    // warnedAt is the job's clock, like deletesAt (now + 7 days), never the database's: the two
    // must agree, and a use after it (lastActiveAt > warnedAt) closes the warning
    const [added] = await tx
      .insert(workspaceDeletionNotices)
      .values({ tenantId, lastActiveAt, warnedAt: now, deletesAt })
      .onConflictDoNothing()
      .returning({ id: workspaceDeletionNotices.id });
    // Another run got there first (the partial unique index)
    if (added === undefined) return false;
    await platformAudit(tx, {
      action: 'workspace.deletion_warned',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: { deletesAt: { from: null, to: deletesAt.toISOString() } },
    });
    // The outbox is the workspace's table: as omnivo_app, in the same transaction, so the row and
    // the email commit together (24d's rule): never twice, never lost
    await asApp(tx, () => emit(tx, 'workspace.deletion_warning', { noticeId: added.id }));
    return true;
  }

  // No email when a workspace is kept: someone used it, so its people know. A blocked one gets
  // none either: it started real work
  private async close(
    tx: Transaction,
    tenantId: string,
    noticeId: string,
    reason: WorkspaceNoticeCloseReason,
  ): Promise<void> {
    await tx
      .update(workspaceDeletionNotices)
      .set({ closedAt: sql`now()`, closedReason: reason })
      .where(eq(workspaceDeletionNotices.id, noticeId));
    await platformAudit(tx, {
      action: 'workspace.deletion_kept',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: { reason: { from: null, to: reason } },
    });
  }

  // U8: the workspace, then each of its people who has nothing else. 31b's functions, in order.
  // platform_delete_workspace() checks the blockers once more under its own lock and refuses with
  // workspace_not_deletable: the error ends the transaction, nothing goes, and the next run closes
  // the warning as blocked
  private async deleteAll(
    tx: Transaction,
    tenantId: string,
    workspace: { name: string; slug: string },
    notice: { warnedAt: Date; lastActiveAt: Date },
  ): Promise<WorkspaceContents> {
    // Read before the delete: after it, the memberships are gone
    const people = await workspacePeople(tx, tenantId);
    const contents = await deleteWorkspace(tx, tenantId);
    await platformAudit(tx, {
      action: 'workspace.deleted',
      entityType: 'workspace',
      entityId: tenantId,
      workspaceId: tenantId,
      actorUserId: null,
      changes: {
        // English, fixed text: the team's console is English only
        reason: {
          from: null,
          to: `Not used since ${notice.lastActiveAt.toISOString()}; warned ${notice.warnedAt.toISOString()}`,
        },
        name: { from: workspace.name, to: null },
        subdomain: { from: workspace.slug, to: null },
        rows: { from: Object.values(contents.rows).reduce((sum, n) => sum + n, 0), to: 0 },
        files: { from: contents.files.length + contents.shopImages.length, to: 0 },
      },
    });

    for (const userId of people) {
      // A savepoint per person: a refusal (a row elsewhere names them) undoes only that person,
      // never the workspace's delete above. Without it one foreign key error would abort the
      // whole transaction
      await tx
        .transaction(async (sp) => {
          // null: no workspace of theirs to ask about (31b's R4). This workspace's memberships are
          // gone, so other_workspaces means a real other workspace
          const blockers = await personDeleteBlockers(sp, userId, null);
          // A confirmed email is no reason to keep someone whose only workspace is gone (31b
          // needed it; this job does not). Staff and other workspaces still keep the account
          if (blockers.some((code) => code !== 'email_confirmed')) return;
          // 0091's grant: after the delete, the audit row is the only record of who it was
          const [person] = await sp
            .select({ email: users.email, fullName: users.fullName })
            .from(users)
            .where(and(eq(users.id, userId), isNull(users.deletedAt)));
          if (person === undefined) return;
          await deletePerson(sp, userId);
          await platformAudit(sp, {
            action: 'user.deleted',
            entityType: 'user',
            entityId: userId,
            workspaceId: tenantId,
            actorUserId: null,
            changes: {
              reason: { from: null, to: 'Their only workspace was deleted for not being used' },
              email: { from: person.email, to: null },
              fullName: { from: person.fullName, to: null },
            },
          });
        })
        .catch((error: unknown) => {
          if (!isAnyForeignKeyViolation(error)) throw error;
          this.logger.warn(
            `cleanup ${tenantId}: kept person ${userId}: a row elsewhere names them`,
          );
        });
    }
    return contents;
  }

  // Both copy 31b's console delete. Neither throws (the queue logs a lost job)
  private async afterDelete(tenantId: string, contents: WorkspaceContents): Promise<void> {
    // The cached plan would answer for a workspace that is gone for 5 minutes
    await this.entitlements.invalidate([tenantId]);
    const { files, shopImages } = contents;
    if (files.length + shopImages.length > 0) {
      await this.storagePurge.add({ tenantId, files, shopImages });
    }
  }

  // U9: 31b's delete, started by the job: the person locked as omnivo_app, then the shared delete
  private async removeSignup(signup: {
    userId: string;
    tenantId: string | null;
  }): Promise<boolean> {
    // undefined: confirmed a moment ago, so nothing was deleted. Else what the workspace had
    let deleted: { contents: WorkspaceContents | null } | undefined;
    try {
      deleted = await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, signup.userId);
        if (person.emailVerified) return undefined;
        await asPlatform(tx);
        const contents = await removePersonAndWorkspace(tx, {
          userId: signup.userId,
          tenantId: signup.tenantId,
          person,
          reason: `Email not confirmed within ${String(CLEANUP_UNCONFIRMED_DAYS)} days`,
          actorUserId: null,
        });
        return { contents };
      });
    } catch (error) {
      // A blocker (an invitation was sent, a member joined): kept, and asked again next hour
      if (error instanceof PersonNotDeletable) return false;
      throw error;
    }
    if (deleted === undefined) return false;
    if (signup.tenantId !== null && deleted.contents !== null) {
      await this.afterDelete(signup.tenantId, deleted.contents);
    }
    return true;
  }
}

// The workspace's time zone (0100's column grant), else the default, like the reminders
async function timeZoneOf(tx: Transaction, tenantId: string): Promise<string> {
  const [row] = await tx
    .select({ timeZone: tenantSettings.timezone })
    .from(tenantSettings)
    .where(eq(tenantSettings.tenantId, tenantId));
  return row?.timeZone ?? DEFAULT_SETTINGS.timezone;
}
