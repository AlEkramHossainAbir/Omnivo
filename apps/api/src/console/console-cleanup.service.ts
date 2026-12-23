import { Inject, Injectable } from '@nestjs/common';
import { CONSOLE_CLEANUP_LIMIT, type ConsoleCleanup } from '@omnivo/contracts';
import { tenants } from '@omnivo/db';
import { inArray } from 'drizzle-orm';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { unconfirmedCandidates, workspaceCandidates } from '../platform/cleanup-candidates.js';
import { PlatformDb } from '../platform/platform-db.js';

// Step 41 (41.5): the console's Cleanup page. The job's own reads (cleanup-candidates.ts), as
// omnivo_platform and read only, so the page shows what the job will look at. It never writes:
// in dry_run the job writes nothing, so this page is the dry run (U10)
@Injectable()
export class ConsoleCleanupService {
  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async read(): Promise<ConsoleCleanup> {
    const now = new Date();
    const found = await this.platformDb.staff(
      async (tx) => {
        const workspaces = await workspaceCandidates(tx, now, CONSOLE_CLEANUP_LIMIT);
        const signups = await unconfirmedCandidates(tx, now, CONSOLE_CLEANUP_LIMIT);
        // The sign-ups' workspaces by one read, not one per row. 0100's column grants on tenants
        const ids = [
          ...new Set(signups.rows.flatMap((row) => (row.tenantId === null ? [] : [row.tenantId]))),
        ];
        const named =
          ids.length === 0
            ? []
            : await tx
                .select({ tenantId: tenants.id, name: tenants.name, subdomain: tenants.slug })
                .from(tenants)
                .where(inArray(tenants.id, ids));
        return { workspaces, signups, named };
      },
      { readOnly: true },
    );
    const workspaceOf = new Map(found.named.map((row) => [row.tenantId, row]));
    return {
      mode: this.config.cleanupMode,
      // Only what will happen: a blocked workspace with no warning is never touched (U3). A warned
      // one that got a blocker stays until the next run closes it: the page shows the real state
      workspaces: found.workspaces.rows
        .filter((row) => row.blockers.length === 0 || row.noticeId !== null)
        .map((row) => ({
          tenantId: row.tenantId,
          name: row.name,
          subdomain: row.subdomain,
          lastActiveAt: row.lastActiveAt.toISOString(),
          state: row.noticeId === null ? ('due' as const) : ('warned' as const),
          warnedAt: row.warnedAt?.toISOString() ?? null,
          deletesAt: row.deletesAt?.toISOString() ?? null,
        })),
      signups: found.signups.rows.map((row) => ({
        userId: row.userId,
        email: row.email,
        fullName: row.fullName,
        createdAt: row.createdAt.toISOString(),
        // null when the link names none, or its workspace is already gone
        workspace: row.tenantId === null ? null : (workspaceOf.get(row.tenantId) ?? null),
      })),
      more: { workspaces: found.workspaces.more, signups: found.signups.more },
      serverTime: now.toISOString(),
    };
  }
}
