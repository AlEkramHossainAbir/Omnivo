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
}

// Step 23a: a staff member's change, in the platform's own log (decision 11), in the same
// transaction as the change, like audit() for a workspace (common/audit/audit.ts): the change and
// its row commit together or not at all. Never audit() itself: that writes the transaction's
// tenant, and a staff transaction has none, so the row would fail its NOT NULL (or, worse, land in
// a workspace's log if a tenant were ever set)
export async function platformAudit(tx: Transaction, event: PlatformAuditEvent): Promise<void> {
  const request = currentRequest();
  await tx.insert(platformAuditLogs).values({
    actorUserId: currentStaffId(),
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    payload: { changes: event.changes ?? {} },
    requestId: request?.id ?? null,
    ipAddress: request?.ipAddress ?? null,
    userAgent: request?.userAgent ?? null,
  });
}
