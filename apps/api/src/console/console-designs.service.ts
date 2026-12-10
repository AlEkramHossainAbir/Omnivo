import { Injectable } from '@nestjs/common';
import { type ConsoleDesignInput, type ConsoleWorkspace } from '@omnivo/contracts';
import { storefrontDesignGrants } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { isCheckViolation } from '../common/db/pg-errors.js';
import { AppError } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { workspaceRow } from './console-workspace-read.js';
import { ConsoleWorkspacesService } from './console-workspaces.service.js';

// 409, like the extend refusals: the request is right, the shop is not in the state it needs. The
// card's revoke button is off for the design in use, so a person sees this only when the owner
// switched to it a moment ago
function inUse(): AppError {
  return new AppError(
    409,
    'console_design_in_use',
    "The workspace's shop uses this design now. Its owner switches to another design first.",
  );
}

const designRowSchema = z.object({ design: z.string().nullable() });

// The design the shop draws now, as stored (not through shopDesignIdOf: the database's trigger
// compares the stored text too, and the two must agree on what "in use" means)
async function shopDesign(tx: Transaction, tenantId: string): Promise<string | null> {
  const [row] = z
    .array(designRowSchema)
    .parse(await tx.execute(sql`SELECT platform_workspace_design(${tenantId}::uuid) AS design`));
  return row?.design ?? null;
}

// Step 29e (F1): the console's Shop designs card. A granted design (Bento) given to one workspace,
// or taken back. As omnivo_platform through PlatformDb, with no tenant context: only that role may
// write storefront_design_grants (0108), so no workspace's own request can ever grant itself one.
// Both answer the workspace's page again, read after the commit, like the extend routes
@Injectable()
export class ConsoleDesignsService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly workspaces: ConsoleWorkspacesService,
  ) {}

  async grant(tenantId: string, input: ConsoleDesignInput): Promise<ConsoleWorkspace> {
    await this.platformDb.staff(async (tx) => {
      await workspaceRow(tx, tenantId);
      // ON CONFLICT DO NOTHING on the pair (the key): a second click or a second tab finds the
      // row and adds nothing. returning() then gives no row, and nothing goes to the log: the
      // workspace had the design already, so nothing happened
      const added = await tx
        .insert(storefrontDesignGrants)
        .values({ tenantId, design: input.design, grantedBy: currentStaffId() })
        .onConflictDoNothing()
        .returning({ design: storefrontDesignGrants.design });
      if (added.length === 0) return;
      // In the platform's log with the workspace (24d's D19), so its page lists it, never the
      // workspace's own log: the workspace did not do this
      await platformAudit(tx, {
        action: 'workspace.design_granted',
        entityType: 'workspace',
        entityId: tenantId,
        workspaceId: tenantId,
        changes: { design: { from: null, to: input.design } },
      });
    });
    return this.workspaces.get(tenantId);
  }

  async revoke(tenantId: string, input: ConsoleDesignInput): Promise<ConsoleWorkspace> {
    try {
      await this.platformDb.staff(async (tx) => {
        await workspaceRow(tx, tenantId);
        // The nice error first. The trigger (0108) is the net for the race this check can't see:
        // the owner switching to this design at the same moment (caught below)
        if ((await shopDesign(tx, tenantId)) === input.design) throw inUse();
        const removed = await tx
          .delete(storefrontDesignGrants)
          .where(
            and(
              eq(storefrontDesignGrants.tenantId, tenantId),
              eq(storefrontDesignGrants.design, input.design),
            ),
          )
          .returning({ design: storefrontDesignGrants.design });
        // Not granted (a second click): nothing taken, nothing logged
        if (removed.length === 0) return;
        await platformAudit(tx, {
          action: 'workspace.design_revoked',
          entityType: 'workspace',
          entityId: tenantId,
          workspaceId: tenantId,
          changes: { design: { from: input.design, to: null } },
        });
      });
    } catch (error) {
      if (isCheckViolation(error, 'storefront_design_grants_in_use')) throw inUse();
      throw error;
    }
    return this.workspaces.get(tenantId);
  }
}
