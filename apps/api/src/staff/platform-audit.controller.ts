import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
import { platformAuditLogs, users } from '@omnivo/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { Endpoint } from '../common/http/endpoint.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { PlatformDb } from '../platform/platform-db.js';

type ListRoute = typeof routes.platformAudit.list;

// Step 23b (decision 10): the platform's audit log, newest first, for super admins and Finance
// (platform.audit.read). Like a workspace's audit list (audit/audit.controller.ts), the same
// keyset and the same text cursor, without the tenant and the device, as omnivo_platform
@Controller()
export class PlatformAuditController {
  constructor(private readonly platformDb: PlatformDb) {}

  @Endpoint(routes.platformAudit.list)
  list({ query }: RouteInput<ListRoute>): Promise<RouteResponse<ListRoute>> {
    // [the last row's created_at as text, its id]: text keeps Postgres' microseconds, which a JS
    // Date would round to milliseconds and so skip rows of the same millisecond (audit.controller)
    const after = decodeCursor(query.cursor, z.tuple([z.string().max(64), z.uuid()]));

    return this.platformDb.staff(
      async (tx) => {
        const rows = await tx
          .select({
            id: platformAuditLogs.id,
            action: platformAuditLogs.action,
            entityType: platformAuditLogs.entityType,
            entityId: platformAuditLogs.entityId,
            payload: platformAuditLogs.payload,
            ipAddress: platformAuditLogs.ipAddress,
            createdAt: platformAuditLogs.createdAt,
            createdAtText: sql<string>`${platformAuditLogs.createdAt}::text`,
            // users' id and full_name are among the four columns omnivo_platform may read
            actorId: users.id,
            actorName: users.fullName,
          })
          .from(platformAuditLogs)
          // No foreign key on the actor (the row outlives the account), so a left join: a
          // deleted account's rows still show, with no name, and the server's command has none
          .leftJoin(users, eq(users.id, platformAuditLogs.actorUserId))
          .where(
            and(
              query.entityType === undefined
                ? undefined
                : eq(platformAuditLogs.entityType, query.entityType),
              query.entityId === undefined
                ? undefined
                : eq(platformAuditLogs.entityId, query.entityId),
              after &&
                sql`(${platformAuditLogs.createdAt}, ${platformAuditLogs.id}) < (${after[0]}::text::timestamptz, ${after[1]}::uuid)`,
            ),
          )
          .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
          .limit(query.limit + 1);

        const page = toPage(rows, query.limit, (last) => [last.createdAtText, last.id]);
        return {
          items: page.items.map((row) => ({
            id: row.id,
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            actor:
              row.actorId !== null && row.actorName !== null
                ? { id: row.actorId, fullName: row.actorName }
                : null,
            changes: row.payload?.changes ?? {},
            ipAddress: row.ipAddress,
            createdAt: row.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }
}
