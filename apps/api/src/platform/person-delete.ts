import type { ConsolePersonDeleteBlocker } from '@omnivo/contracts';
import { tenants, users } from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import { notFound } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from './platform-audit.js';
import {
  deletePerson,
  deleteWorkspace,
  personDeleteBlockers,
  type WorkspaceContents,
} from './workspace-delete.js';

// Step 31b's delete of a person and the workspace their link opens. Moved out of the People
// service in step 41, so the console (a super admin's click) and the cleanup job (decision U9) run
// the same steps, with the same audit rows. There is still only one delete.

export interface LockedPerson {
  version: number;
  emailVerified: boolean;
  disabledAt: Date | null;
  // Step 31b: the delete compares the email and writes both into the audit row
  email: string;
  fullName: string;
}

// The person's row, locked until the transaction ends, as omnivo_app (FOR UPDATE needs UPDATE
// rights, which the console's role does not have). Every action takes it first, so two super
// admins (or a super admin and the job) on one person run one after the other, and the second
// sees the first's version (31a, P15)
export async function lockPerson(tx: Transaction, userId: string): Promise<LockedPerson> {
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

// A blocker said no. The console answers it as 409 console_person_not_deletable; the job leaves
// the person and asks again on its next run
export class PersonNotDeletable extends Error {
  constructor(readonly blockers: readonly ConsolePersonDeleteBlocker[]) {
    super(`The person can't be deleted now: ${blockers.join(', ')}`);
    this.name = 'PersonNotDeletable';
  }
}

export interface RemovePersonInput {
  userId: string;
  // The workspace their open confirmation link names, or null (31b's R4: only the account goes)
  tenantId: string | null;
  person: Pick<LockedPerson, 'email' | 'fullName'>;
  reason: string;
  // null: the server (the cleanup job). Left out: the staff member behind the request
  actorUserId?: string | null;
}

// The caller has locked the person (lockPerson) and switched to omnivo_platform (asPlatform):
// only that role may run 0123's functions. The blockers are asked again here, inside the
// transaction: the dialog (or the job's list) read them a moment ago, and the SQL delete checks
// the workspace's a third time, under the workspace's lock. Nothing is deleted without its audit
// row, and no audit row is written for a delete that failed.
//
// Answers what was deleted of the workspace (null: it had none), for the file purge after the
// commit. Throws PersonNotDeletable when a blocker says no
export async function removePersonAndWorkspace(
  tx: Transaction,
  input: RemovePersonInput,
): Promise<WorkspaceContents | null> {
  const { userId, tenantId, person, reason } = input;
  const blockers = await personDeleteBlockers(tx, userId, tenantId);
  if (blockers.length > 0) throw new PersonNotDeletable(blockers);
  // exactOptionalPropertyTypes: the key only when the caller named an actor
  const actor = input.actorUserId === undefined ? {} : { actorUserId: input.actorUserId };

  let deleted: WorkspaceContents | null = null;
  const workspace = tenantId === null ? undefined : await workspaceRef(tx, tenantId);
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
      ...actor,
      changes: {
        reason: { from: null, to: reason },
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
    ...actor,
    changes: {
      reason: { from: null, to: reason },
      email: { from: person.email, to: null },
      fullName: { from: person.fullName, to: null },
    },
  });
  return deleted;
}

// The workspace's name and address, as omnivo_platform (0100's column grant on tenants)
export async function workspaceRef(
  tx: Transaction,
  tenantId: string,
): Promise<{ name: string; slug: string } | undefined> {
  const [row] = await tx
    .select({ name: tenants.name, slug: tenants.slug })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return row;
}
