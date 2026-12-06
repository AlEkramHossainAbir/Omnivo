import type {
  AuditChanges,
  AuditValue,
  PlatformAuditAction,
  PlatformAuditEntityType,
  PlatformAuditEntry,
  PlatformAuditPage,
  platformAuditQuerySchema,
} from '@omnivo/contracts';
import type { z } from 'zod';

import type { MockStaff } from './fixtures';

// Step 23b.8: the platform's audit log in mock mode. The plan and team data write into it as the
// API's services do (platformAudit()), and seed their own history when they load. This module
// imports neither of them, so the two can import it without a loop.

// The office's address, for the rows a person made. The command's rows have none: it runs on the
// server, not behind a browser (staff-commands.ts)
export const MOCK_IP_ADDRESS = '103.4.145.10';

const entries: PlatformAuditEntry[] = [];

export interface MockAuditEvent {
  action: PlatformAuditAction;
  entityType: PlatformAuditEntityType;
  entityId: string;
  // Step 24d: the workspace it is about, when it is about one
  workspaceId?: string;
  // null = the staff command on the server
  actor: Pick<MockStaff, 'userId' | 'fullName'> | null;
  changes?: AuditChanges;
  // Now, unless the seed gives its own day
  at?: string;
}

export function recordAudit(event: MockAuditEvent): void {
  entries.push({
    id: crypto.randomUUID(),
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    workspaceId: event.workspaceId ?? null,
    actor: event.actor === null ? null : { id: event.actor.userId, fullName: event.actor.fullName },
    changes: event.changes ?? {},
    ipAddress: event.actor === null ? null : MOCK_IP_ADDRESS,
    createdAt: event.at ?? new Date().toISOString(),
  });
}

// The API's diff() and created() (common/audit/audit.ts): only the fields that changed, so a Save
// with nothing changed writes an entry with no changes
export function auditDiff(
  before: Record<string, AuditValue>,
  after: Record<string, AuditValue>,
): AuditChanges {
  const changes: AuditChanges = {};
  for (const [field, to] of Object.entries(after)) {
    const from = before[field] ?? null;
    if (from !== to) changes[field] = { from, to };
  }
  return changes;
}

export function auditCreated(after: Record<string, AuditValue>): AuditChanges {
  return auditDiff({}, after);
}

type AuditQuery = z.output<typeof platformAuditQuerySchema>;

// Newest first, like the API's keyset. The cursor is how many rows came before: the real one is
// opaque too, so the console never reads it
function pageOf(matching: PlatformAuditEntry[], limit: number, cursor: string | undefined) {
  const sorted = [...matching].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const start = cursor === undefined ? 0 : Number(cursor);
  const end = start + limit;
  return {
    items: sorted.slice(start, end),
    nextCursor: end < sorted.length ? String(end) : null,
  };
}

export function listAudit(query: AuditQuery): PlatformAuditPage {
  return pageOf(
    entries
      .filter((entry) => query.entityType === undefined || entry.entityType === query.entityType)
      .filter((entry) => query.entityId === undefined || entry.entityId === query.entityId),
    query.limit,
    query.cursor,
  );
}

// Step 24d.6: one workspace's history (its page's "What the team did"): every entry about it,
// whatever it names, like the API's read by platform_audit_logs.workspace_id
export function listWorkspaceAudit(
  workspaceId: string,
  limit: number,
  cursor: string | undefined,
): PlatformAuditPage {
  return pageOf(
    entries.filter((entry) => entry.workspaceId === workspaceId),
    limit,
    cursor,
  );
}
