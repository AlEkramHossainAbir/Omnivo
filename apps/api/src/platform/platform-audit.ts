import type { AuditChanges, PlatformAuditAction, PlatformAuditEntityType } from '@omnivo/contracts';
import { platformAuditLogs } from '@omnivo/db';

import { currentRequest } from '../common/request/request-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { currentStaffId } from './staff-context.js';

export interface PlatformAuditEvent {
  action: PlatformAuditAction;
  entityType: PlatformAuditEntityType;
  entityId: string;
  changes?: AuditChanges;
  // Step 23b: who did it, when the request has no staff token to say so: the person signing in
  // (a public route), or null for the server's command (no person at all). Left out: the staff
  // member behind the request, as in 23a
  actorUserId?: string | null;
  // Step 24d (D19): the workspace the change is about, so its page in the console lists it. Left
  // out for the plans and the team, which belong to no workspace
  workspaceId?: string;
}

// Step 23a: a staff member's change, in the platform's own log (decision 11), in the same
// transaction as the change, like audit() for a workspace (common/audit/audit.ts): the change and
// its row commit together or not at all. Never audit() itself: that writes the transaction's
// tenant, and a staff transaction has none, so the row would fail its NOT NULL (or, worse, land in
// a workspace's log if a tenant were ever set)
export async function platformAudit(tx: Transaction, event: PlatformAuditEvent): Promise<void> {
  const request = currentRequest();
  await tx.insert(platformAuditLogs).values({
    actorUserId: event.actorUserId === undefined ? currentStaffId() : event.actorUserId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    workspaceId: event.workspaceId ?? null,
    payload: { changes: event.changes ?? {} },
    requestId: request?.id ?? null,
    ipAddress: request?.ipAddress ?? null,
    userAgent: request?.userAgent ?? null,
  });
}
