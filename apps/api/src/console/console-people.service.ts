import { Inject, Injectable } from '@nestjs/common';
import type {
  ConsolePerson,
  ConsolePersonActionInput,
  ConsolePersonDeleteInput,
  ConsolePersonDeletion,
  ConsolePersonPage,
  ConsolePersonQuery,
  PlatformAuditPage,
} from '@omnivo/contracts';
import { pageQuerySchema } from '@omnivo/contracts';
import {
  type Db,
  emailVerifications,
  platformAuditLogs,
  platformStaff,
  sessions,
  tenants,
  users,
} from '@omnivo/db';
import { and, desc, eq, isNull, isNotNull, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { confirmEmailByHand, restartVerificationLink } from '../auth/account-links.js';
import { VerificationLimits } from '../auth/verification-limits.js';
import { asApp, asPlatform } from '../billing/billing-roles.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import {
  isAnyForeignKeyViolation,
  isCheckViolation,
  isNoDataFound,
} from '../common/db/pg-errors.js';
import { containsPattern } from '../common/db/search.js';
import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { WithUser } from '../common/tenant/with-user.js';
import { DB, WITH_TENANT, WITH_USER } from '../infra/tokens.js';
import { platformAudit } from '../platform/platform-audit.js';
import { platformAuditPage } from '../platform/platform-audit-read.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import {
  deletePerson,
  deleteWorkspace,
  personDeleteBlockers,
  type WorkspaceContents,
  workspaceContents,
} from '../platform/workspace-delete.js';
import { StoragePurgeQueue } from '../storage/storage-purge-queue.js';
import { isoText } from '../storefront/listing-sql.js';
import { isStaffSql, readConsolePerson, workspaceCountSql } from './console-person-read.js';

// Step 31a: the console's People page (P1–P15). Reads go through PlatformDb as omnivo_platform.
// Writes start as omnivo_app (it owns users, sessions, email_verifications and the outbox) and
// switch to omnivo_platform for the platform's own rows (platform_staff, platform_audit_logs),
// with step 24b's asPlatform / asApp, so the change and its audit row commit together.

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

function personIsStaff(): AppError {
  return new AppError(409, 'console_person_is_staff', 'This person is on the Omnivo team.');
}
function personDisabled(): AppError {
  return new AppError(409, 'console_person_disabled', 'This account is turned off.');
}
function emailConfirmed(): AppError {
  return new AppError(409, 'console_email_confirmed', 'This email is confirmed already.');
}
function noEmailLink(): AppError {
  return new AppError(409, 'console_no_email_link', 'This person has no confirmation link.');
}
function linkLimit(): AppError {
  return new AppError(429, 'console_link_limit', 'A link was sent a moment ago.');
}
// Step 31b. 409 for every refusal of a delete: the dialog reads the blockers again and says why
function notDeletable(): AppError {
  return new AppError(409, 'console_person_not_deletable', 'This person can’t be deleted now.');
}
// fieldErrors: the dialog shows it under the email box, not at the top
function emailMismatch(): AppError {
  return new AppError(422, 'console_delete_email_mismatch', 'The email does not match.', {
    fieldErrors: { email: ['console_delete_email_mismatch'] },
  });
}

interface LockedPerson {
  version: number;
  emailVerified: boolean;
  disabledAt: Date | null;
  // Step 31b: the delete compares the email and writes both into the audit row
  email: string;
  fullName: string;
}

// The person's row, locked until the transaction ends, as omnivo_app (FOR UPDATE needs UPDATE
// rights, which the console's role does not have). Every action takes it first, so two super
// admins on one person run one after the other, and the second sees the first's version (P15)
async function lockPerson(tx: Transaction, userId: string): Promise<LockedPerson> {
  const [row] = await tx
    .select({
      version: users.version,
      emailVerified: users.emailVerified,
      disabledAt: users.disabledAt,
      email: users.email,
      fullName: users.fullName,
    })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for('update');
  if (!row) throw notFound('Person');
  return row;
}

// P7, as omnivo_platform (only that role reads platform_staff)
async function refuseStaff(tx: Transaction, userId: string): Promise<void> {
  const [staff] = await tx
    .select({ userId: platformStaff.userId })
    .from(platformStaff)
    .where(eq(platformStaff.userId, userId));
  if (staff) throw personIsStaff();
}

@Injectable()
export class ConsolePeopleService {
  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(DB) private readonly db: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(WITH_USER) private readonly withUser: WithUser,
    private readonly verificationLimits: VerificationLimits,
    private readonly entitlements: EntitlementService,
    private readonly storagePurge: StoragePurgeQueue,
  ) {}

  list(query: ConsolePersonQuery): Promise<ConsolePersonPage> {
    return this.platformDb.staff(
      async (tx) => {
        const filters: SQL[] = [isNull(users.deletedAt)];
        if (query.search !== undefined && query.search !== '') {
          const pattern = containsPattern(query.search);
          const match = or(
            sql`${users.email} ILIKE ${pattern}`,
            sql`${users.fullName} ILIKE ${pattern}`,
          );
          if (match) filters.push(match);
        }
        if (query.filter === 'unconfirmed') {
          filters.push(eq(users.emailVerified, false), isNull(users.disabledAt));
        }
        if (query.filter === 'disabled') filters.push(isNotNull(users.disabledAt));
        const cursor = decodeCursor(query.cursor, cursorSchema);
        if (cursor !== undefined) {
          const [createdAt, id] = cursor;
          filters.push(
            sql`(${users.createdAt}, ${users.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
          );
        }
        const rows = await tx
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            emailVerified: users.emailVerified,
            disabledAt: users.disabledAt,
            lastSignedInAt: users.lastSignedInAt,
            createdAt: users.createdAt,
            createdKey: isoText(sql`${users.createdAt}`).mapWith(String),
            isStaff: isStaffSql,
            workspaceCount: workspaceCountSql,
          })
          .from(users)
          .where(and(...filters))
          .orderBy(desc(users.createdAt), desc(users.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.id]);
        return {
          items: page.items.map((row) => ({
            id: row.id,
            fullName: row.fullName,
            email: row.email,
            emailConfirmed: row.emailVerified,
            disabledAt: row.disabledAt?.toISOString() ?? null,
            isStaff: row.isStaff,
            workspaceCount: row.workspaceCount,
            lastSignedInAt: row.lastSignedInAt?.toISOString() ?? null,
            createdAt: row.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  get(userId: string): Promise<ConsolePerson> {
    return this.platformDb.staff((tx) => readConsolePerson(tx, userId, new Date()), {
      readOnly: true,
    });
  }

  history(userId: string, query: z.output<typeof pageQuerySchema>): Promise<PlatformAuditPage> {
    return this.platformDb.staff(
      async (tx) => {
        // 404 for someone who does not exist, as the workspace's history does
        await readConsolePerson(tx, userId, new Date());
        return platformAuditPage(
          tx,
          and(eq(platformAuditLogs.entityType, 'user'), eq(platformAuditLogs.entityId, userId)),
          query,
        );
      },
      { readOnly: true },
    );
  }

  async disable(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    try {
      await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        // Off already (a second tab that read an older version gets the conflict above; one with
        // the same version cannot exist, since turning off raised it): nothing to do, nothing logged
        if (person.disabledAt !== null) return;
        await asPlatform(tx);
        await refuseStaff(tx, userId);
        await asApp(tx, async () => {
          await tx
            .update(users)
            .set({
              disabledAt: now,
              disabledBy: currentStaffId(),
              updatedAt: now,
              updatedBy: currentStaffId(),
              version: sql`${users.version} + 1`,
            })
            .where(eq(users.id, userId));
          // P4: every sign-in, every workspace, every device's browser. The refresh tokens go
          // with them (ON DELETE CASCADE); the confirmation link's session_id becomes NULL
          await tx.delete(sessions).where(eq(sessions.userId, userId));
        });
        await platformAudit(tx, {
          action: 'user.disabled',
          entityType: 'user',
          entityId: userId,
          changes: {
            reason: { from: null, to: input.reason },
            disabledAt: { from: null, to: now.toISOString() },
          },
        });
      });
    } catch (error) {
      // The trigger (0113) is the net under refuseStaff: someone put on the team a moment ago
      if (isCheckViolation(error, 'users_disabled_not_staff')) throw personIsStaff();
      throw error;
    }
    return this.get(userId);
  }

  async enable(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      const person = await lockPerson(tx, userId);
      if (person.version !== input.version) throw versionConflict();
      if (person.disabledAt === null) return;
      await asPlatform(tx);
      await refuseStaff(tx, userId);
      await asApp(tx, () =>
        tx
          .update(users)
          .set({
            disabledAt: null,
            disabledBy: null,
            updatedAt: now,
            updatedBy: currentStaffId(),
            version: sql`${users.version} + 1`,
          })
          .where(eq(users.id, userId)),
      );
      await platformAudit(tx, {
        action: 'user.enabled',
        entityType: 'user',
        entityId: userId,
        changes: {
          reason: { from: null, to: input.reason },
          disabledAt: { from: person.disabledAt.toISOString(), to: null },
        },
      });
    });
    return this.get(userId);
  }

  async confirmEmail(userId: string, input: ConsolePersonActionInput): Promise<ConsolePerson> {
    const now = new Date();
    const link = await this.openLinkOf(userId);
    const work = async (tx: Transaction) => {
      const person = await lockPerson(tx, userId);
      if (person.version !== input.version) throw versionConflict();
      if (person.emailVerified) throw emailConfirmed();
      if (person.disabledAt !== null) throw personDisabled();
      await asPlatform(tx);
      await refuseStaff(tx, userId);
      await asApp(tx, () => confirmEmailByHand(tx, userId, now, link !== null));
      await platformAudit(tx, {
        action: 'user.email_confirmed',
        entityType: 'user',
        entityId: userId,
        // The workspace the link opens, so its page lists it too. None for an invited member
        ...(link !== null && { workspaceId: link.tenantId }),
        changes: {
          reason: { from: null, to: input.reason },
          emailConfirmed: { from: false, to: true },
        },
      });
    };
    // With a link: in its workspace, where RLS lets omnivo_app write the link row and the outbox.
    // Without: a plain transaction, which only touches users (no RLS)
    if (link !== null) {
      await runWithTenant(link.tenantId, () => this.withTenant(work));
    } else {
      await this.db.transaction(work);
    }
    return this.get(userId);
  }

  async sendLink(userId: string, input: { version: number }): Promise<ConsolePerson> {
    const link = await this.openLinkOf(userId);
    if (link === null) throw noEmailLink();
    await runWithTenant(link.tenantId, () =>
      this.withTenant(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        if (person.emailVerified) throw emailConfirmed();
        if (person.disabledAt !== null) throw personDisabled();
        await asPlatform(tx);
        await refuseStaff(tx, userId);
        // The person's own limits (P10), taken last, so a refusal above costs no slot
        if (!(await this.verificationLimits.take(userId))) throw linkLimit();
        await asApp(tx, () => restartVerificationLink(tx, userId));
        await platformAudit(tx, {
          action: 'user.link_sent',
          entityType: 'user',
          entityId: userId,
          workspaceId: link.tenantId,
        });
      }),
    );
    return this.get(userId);
  }

  // Step 31b: what a delete would take, and what stops it. The workspace is the one of the person's
  // link not used yet (R2), never one a request names, so this route can't reach another workspace.
  // openLinkOf first, in its own transaction as the person (31a). readOnly: the contents function
  // only reads (set_config is allowed), and a mistake that tried to write would fail here
  async deletion(userId: string): Promise<ConsolePersonDeletion> {
    const tenantId = (await this.openLinkOf(userId))?.tenantId ?? null;
    return this.platformDb.staff(
      async (tx) => {
        const [person] = await tx
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            version: users.version,
          })
          .from(users)
          .where(and(eq(users.id, userId), isNull(users.deletedAt)));
        if (!person) throw notFound('Person');
        const blockers = await personDeleteBlockers(tx, userId, tenantId);
        const workspace = tenantId === null ? undefined : await this.workspaceRef(tx, tenantId);
        // A link to a workspace that is gone (an old delete by hand): only the person goes (R4)
        if (tenantId === null || workspace === undefined) {
          return { person, workspace: null, blockers, tables: [], files: 0 };
        }
        const contents = await workspaceContents(tx, tenantId);
        const tables = Object.entries(contents.rows)
          .map(([name, rows]) => ({ name, rows }))
          // Most rows first, then by name: the same list every time the dialog opens
          .sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));
        return {
          person,
          workspace: { id: tenantId, name: workspace.name, subdomain: workspace.slug },
          blockers,
          tables,
          files: contents.files.length + contents.shopImages.length,
        };
      },
      { readOnly: true },
    );
  }

  // Step 31b: the delete (R1–R7). One transaction: the person's row locked as omnivo_app (FOR UPDATE
  // needs UPDATE rights, which the console's role has not), then omnivo_platform for the blockers,
  // the deletes (migration 0123) and the two audit rows. Nothing is deleted without its audit row,
  // and no audit row is written for a delete that failed.
  async remove(userId: string, input: ConsolePersonDeleteInput): Promise<void> {
    const tenantId = (await this.openLinkOf(userId))?.tenantId ?? null;
    let contents: WorkspaceContents | null;
    try {
      // The transaction returns what was deleted: TypeScript does not see a variable set inside the
      // callback, and would type it as null after the await
      contents = await this.db.transaction(async (tx) => {
        const person = await lockPerson(tx, userId);
        if (person.version !== input.version) throw versionConflict();
        // Case ignored: the point of R7 is "you looked at whom you delete", not the letters' case
        if (input.email.toLowerCase() !== person.email.toLowerCase()) throw emailMismatch();
        await asPlatform(tx);
        // Again inside the transaction: the dialog read them a minute ago. The SQL delete checks the
        // workspace's a third time, under the workspace's lock
        const blockers = await personDeleteBlockers(tx, userId, tenantId);
        if (blockers.length > 0) throw notDeletable();

        let deleted: WorkspaceContents | null = null;
        const workspace = tenantId === null ? undefined : await this.workspaceRef(tx, tenantId);
        // The workspace before the person: its rows (memberships, approvals…) point at them
        if (tenantId !== null && workspace !== undefined) {
          deleted = await deleteWorkspace(tx, tenantId);
          // platform_audit_logs.workspace_id has no foreign key (0099): the row outlives the
          // workspace, so the Audit page still finds it. Audit values are scalars: the totals
          await platformAudit(tx, {
            action: 'workspace.deleted',
            entityType: 'workspace',
            entityId: tenantId,
            workspaceId: tenantId,
            changes: {
              reason: { from: null, to: input.reason },
              name: { from: workspace.name, to: null },
              subdomain: { from: workspace.slug, to: null },
              rows: { from: Object.values(deleted.rows).reduce((sum, n) => sum + n, 0), to: 0 },
              files: { from: deleted.files.length + deleted.shopImages.length, to: 0 },
            },
          });
        }
        await deletePerson(tx, userId);
        await platformAudit(tx, {
          action: 'user.deleted',
          entityType: 'user',
          entityId: userId,
          ...(tenantId !== null && { workspaceId: tenantId }),
          changes: {
            reason: { from: null, to: input.reason },
            email: { from: person.email, to: null },
            fullName: { from: person.fullName, to: null },
          },
        });
        return deleted;
      });
    } catch (error) {
      // Every refusal from the database is the same answer: not now, and the dialog asks why
      if (
        isCheckViolation(error, 'workspace_not_deletable') ||
        isCheckViolation(error, 'users_delete_not_staff') ||
        isAnyForeignKeyViolation(error)
      ) {
        throw notDeletable();
      }
      // Someone else deleted it a moment ago
      if (isNoDataFound(error)) throw notFound('Person');
      throw error;
    }

    // After the commit. Neither may undo the delete, and neither throws. The plan's cache would
    // otherwise answer for a workspace that no longer exists for 5 minutes
    if (tenantId !== null) await this.entitlements.invalidate([tenantId]);
    if (tenantId !== null && contents !== null) {
      const { files, shopImages } = contents;
      if (files.length + shopImages.length > 0) {
        await this.storagePurge.add({ tenantId, files, shopImages });
      }
    }
  }

  // The workspace's name and address, as omnivo_platform (0100's column grant on tenants)
  private async workspaceRef(
    tx: Transaction,
    tenantId: string,
  ): Promise<{ name: string; slug: string } | undefined> {
    const [row] = await tx
      .select({ name: tenants.name, slug: tenants.slug })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    return row;
  }

  // The person's confirmation link that has not been used, or null. Read as the person
  // (own_verification, migration 0089), like AuthService.resendVerification: the workspace is not
  // known yet, and this is the read that finds it. A row's workspace never changes once written
  private async openLinkOf(userId: string): Promise<{ tenantId: string } | null> {
    const [row] = await this.withUser(userId, (tx) =>
      tx
        .select({
          tenantId: emailVerifications.tenantId,
          verifiedAt: emailVerifications.verifiedAt,
        })
        .from(emailVerifications)
        .where(eq(emailVerifications.userId, userId)),
    );
    return row?.verifiedAt === null ? { tenantId: row.tenantId } : null;
  }
}
