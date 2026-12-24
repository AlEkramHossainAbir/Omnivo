import { Injectable } from '@nestjs/common';
import {
  type AssignDesignInput,
  type ConsoleDesignPage,
  type consoleDesignQuerySchema,
  type ConsoleWorkspace,
  SHOP_DESIGN_DEFAULT,
  shopDesignIdOf,
} from '@omnivo/contracts';
import { storefrontDesignGrants, tenants } from '@omnivo/db';
import { and, desc, eq, isNull, ne, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { containsPattern } from '../common/db/search.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { assignedDesign, lockDesign } from '../storefront/design-assignment.js';
import { isoText } from '../storefront/listing-sql.js';
import { workspaceRow, workspaceSearch } from './console-workspace-read.js';
import { ConsoleWorkspacesService } from './console-workspaces.service.js';

type DesignQuery = z.output<typeof consoleDesignQuerySchema>;

// [created_at as Postgres's own text to the microsecond, id], like the Workspaces list
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

const drawnSchema = z.array(z.object({ design: z.string().nullable() }));

// A workspace's template in SQL: what its shop draws, else the newest row it was given, else
// Classic (assignedDesign()'s rule, over every workspace at once). `shops` is the join below
const templateOf = sql<string>`coalesce(shops.design, (
  SELECT g.design FROM storefront_design_grants g WHERE g.tenant_id = ${tenants.id}
  ORDER BY g.granted_at DESC, g.design DESC LIMIT 1), ${SHOP_DESIGN_DEFAULT})`;

// platform_shop_designs() (0128): two facts of every shop, never the rest of its settings
const SHOPS = sql`platform_shop_designs() AS shops`;
const ON_TENANT = sql`shops.tenant_id = ${tenants.id}`;

// Step 42: each workspace has one template, and only a super admin picks it. As omnivo_platform
// through PlatformDb: no workspace's own request can change its template (omnivo_app may only read
// storefront_design_grants, and no ERP route writes storefront_settings.design)
@Injectable()
export class ConsoleDesignsService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly workspaces: ConsoleWorkspacesService,
  ) {}

  list(query: DesignQuery): Promise<ConsoleDesignPage> {
    return this.platformDb.staff(
      async (tx) => {
        const filters: SQL[] = [isNull(tenants.deletedAt)];
        if (query.search !== undefined && query.search !== '') {
          filters.push(workspaceSearch(containsPattern(query.search)));
        }
        if (query.design !== undefined) filters.push(sql`${templateOf} = ${query.design}`);
        const cursor = decodeCursor(query.cursor, cursorSchema);
        if (cursor !== undefined) {
          const [createdAt, id] = cursor;
          filters.push(
            sql`(${tenants.createdAt}, ${tenants.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
          );
        }
        const rows = await tx
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
            createdKey: isoText(sql`${tenants.createdAt}`).mapWith(String),
            design: templateOf.mapWith(String),
            // NULL = no settings row: the shop was never set up
            launched: sql<boolean | null>`shops.launched`,
          })
          .from(tenants)
          .leftJoin(SHOPS, ON_TENANT)
          .where(and(...filters))
          .orderBy(desc(tenants.createdAt), desc(tenants.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.id]);

        const totals = await tx
          .select({ design: templateOf.mapWith(String), n: sql<number>`count(*)::int` })
          .from(tenants)
          .leftJoin(SHOPS, ON_TENANT)
          .where(isNull(tenants.deletedAt))
          .groupBy(sql`1`);
        const counts: ConsoleDesignPage['counts'] = { classic: 0, bento: 0 };
        // Added, not set: a design this code does not know counts as Classic, as its shop draws it
        for (const total of totals) counts[shopDesignIdOf(total.design)] += total.n;

        return {
          items: page.items.map((row) => ({
            id: row.id,
            name: row.name,
            subdomain: row.slug,
            design: shopDesignIdOf(row.design),
            shop:
              row.launched === null
                ? ('not_set_up' as const)
                : row.launched
                  ? ('open' as const)
                  : ('not_open' as const),
          })),
          nextCursor: page.nextCursor,
          counts,
        };
      },
      { readOnly: true },
    );
  }

  async assign(tenantId: string, input: AssignDesignInput): Promise<ConsoleWorkspace> {
    await this.platformDb.staff(async (tx) => {
      await workspaceRow(tx, tenantId);
      await lockDesign(tx, tenantId);
      const given = await assignedDesign(tx, tenantId);
      // The shop first, the grants after it: 0108's trigger refuses to delete the grant of the
      // design a shop still draws. The function changes the design and the row's version, nothing
      // else, so the logo, the colors and all of the shop's data stay. NULL = no shop yet
      const [shop] = drawnSchema.parse(
        await tx.execute(
          sql`SELECT platform_set_shop_design(${tenantId}::uuid, ${input.design}) AS design`,
        ),
      );
      const before = shop?.design ?? given;

      await tx
        .delete(storefrontDesignGrants)
        .where(
          and(
            eq(storefrontDesignGrants.tenantId, tenantId),
            ne(storefrontDesignGrants.design, input.design),
          ),
        );
      // Classic needs no row: a workspace without one is Classic, and the workspace deletes (31b,
      // 41) read a row as "the team made something for this client"
      if (input.design !== SHOP_DESIGN_DEFAULT) {
        await tx
          .insert(storefrontDesignGrants)
          .values({ tenantId, design: input.design, grantedBy: currentStaffId() })
          .onConflictDoNothing();
      }

      // A second click, or a second tab: the workspace had it already, so nothing happened
      if (before === input.design) return;
      // In the platform's log with the workspace (24d's D19), so its page lists it, never the
      // workspace's own log: the workspace did not do this
      await platformAudit(tx, {
        action: 'workspace.design_assigned',
        entityType: 'workspace',
        entityId: tenantId,
        workspaceId: tenantId,
        changes: {
          design: { from: before, to: input.design },
          reason: { from: null, to: input.reason },
        },
      });
    });
    return this.workspaces.get(tenantId);
  }
}
