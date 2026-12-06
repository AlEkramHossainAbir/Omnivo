import type { PlatformAuditPage } from '@omnivo/contracts';
import { platformAuditLogs, users } from '@omnivo/db';
import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 24d: one page of the platform's audit log, for the two routes that show it: the Audit log
// page (23b, platform.audit.read) and a workspace's history (D19, platform.workspaces.read). One
// reader, so the keyset, the cursor and the answer's shape never differ between them. Moved here
// from 23b's controller as it was; only `where` and the workspace's id are new.
//
// Newest first. The cursor is [the last row's created_at as text, its id]: text keeps Postgres'
// microseconds, which a JS Date would round to milliseconds and so skip rows of the same
// millisecond (audit.controller.ts)
export async function platformAuditPage(
  tx: Transaction,
  where: SQL | undefined,
  page: { cursor?: string | undefined; limit: number },
): Promise<PlatformAuditPage> {
  const after = decodeCursor(page.cursor, z.tuple([z.string().max(64), z.uuid()]));
  const rows = await tx
    .select({
      id: platformAuditLogs.id,
      action: platformAuditLogs.action,
      entityType: platformAuditLogs.entityType,
      entityId: platformAuditLogs.entityId,
      workspaceId: platformAuditLogs.workspaceId,
      payload: platformAuditLogs.payload,
      ipAddress: platformAuditLogs.ipAddress,
      createdAt: platformAuditLogs.createdAt,
      createdAtText: sql<string>`${platformAuditLogs.createdAt}::text`,
      // users' id and full_name are among the four columns omnivo_platform may read
      actorId: users.id,
      actorName: users.fullName,
    })
    .from(platformAuditLogs)
    // No foreign key on the actor (the row outlives the account), so a left join: a deleted
    // account's rows still show, with no name, and the server's command has none
    .leftJoin(users, eq(users.id, platformAuditLogs.actorUserId))
    .where(
      and(
        where,
        after &&
          sql`(${platformAuditLogs.createdAt}, ${platformAuditLogs.id}) < (${after[0]}::text::timestamptz, ${after[1]}::uuid)`,
      ),
    )
    .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
    .limit(page.limit + 1);

  const result = toPage(rows, page.limit, (last) => [last.createdAtText, last.id]);
  return {
    items: result.items.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      workspaceId: row.workspaceId,
      actor:
        row.actorId !== null && row.actorName !== null
          ? { id: row.actorId, fullName: row.actorName }
          : null,
      changes: row.payload?.changes ?? {},
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor: result.nextCursor,
  };
}
