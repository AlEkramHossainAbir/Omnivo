import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
import { platformAuditLogs } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import { Endpoint } from '../common/http/endpoint.js';
import { platformAuditPage } from '../platform/platform-audit-read.js';
import { PlatformDb } from '../platform/platform-db.js';

type ListRoute = typeof routes.platformAudit.list;

// Step 23b (decision 10): the platform's audit log, newest first, for super admins and Finance
// (platform.audit.read). Like a workspace's audit list (audit/audit.controller.ts), the same
// keyset and the same text cursor, without the tenant and the device, as omnivo_platform. Step
// 24d: the page itself is read by platformAuditPage(), which a workspace's history shares
@Controller()
export class PlatformAuditController {
  constructor(private readonly platformDb: PlatformDb) {}

  @Endpoint(routes.platformAudit.list)
  list({ query }: RouteInput<ListRoute>): Promise<RouteResponse<ListRoute>> {
    return this.platformDb.staff(
      (tx) =>
        platformAuditPage(
          tx,
          and(
            query.entityType === undefined
              ? undefined
              : eq(platformAuditLogs.entityType, query.entityType),
            query.entityId === undefined
              ? undefined
              : eq(platformAuditLogs.entityId, query.entityId),
          ),
          query,
        ),
      { readOnly: true },
    );
  }
}
