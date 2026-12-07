import { Inject, Injectable } from '@nestjs/common';
import {
  type SaveStorefrontDesignSettingsInput,
  type ShopDesignId,
  type StorefrontDesignSettings,
  storefrontDesignSettingsSchema,
} from '@omnivo/contracts';
import { storefrontDesignSettings } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';

import { audit } from '../../common/audit/audit.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { versionConflict } from '../../common/http/app-error.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../../infra/tokens.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

type Row = typeof storefrontDesignSettings.$inferSelect;

// The answer for one design: its row read through the design's schema with .catch (the contract's
// storefrontDesignSettingsSchema), so a shape an older or a newer version wrote is the design's
// defaults, never a failed page. No row yet: the defaults, with no version (the form's first save
// then sends version null)
function toView(design: ShopDesignId, row: Row | null): StorefrontDesignSettings {
  return storefrontDesignSettingsSchema.parse({
    design,
    settings: row?.settings ?? {},
    version: row?.version ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  });
}

// Step 29b (8.8): a design's own options for this shop (Bento's promise cards), one row per shop
// and design. A shop that tries Bento and goes back to Classic keeps its Bento row for next time.
@Injectable()
export class StorefrontDesignSettingsService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly settings: StorefrontSettingsService,
  ) {}

  // For the Appearance page's read, in its transaction: the settings of the shop's design
  async of(tx: Transaction, design: ShopDesignId): Promise<StorefrontDesignSettings> {
    return toView(design, await this.find(tx, design, false));
  }

  // version null makes the row, a number changes it: the hero's and the text pages' rule, so a
  // second tab's first save meets version_conflict instead of overwriting the first
  async save(input: SaveStorefrontDesignSettingsInput): Promise<StorefrontDesignSettings> {
    try {
      return await this.withTenant(async (tx) => {
        if ((await this.settings.find(tx, false)) === null) throw notSetUp();
        const before = await this.find(tx, input.design, true);
        if ((before === null) !== (input.version === null)) throw versionConflict();
        if (before !== null && before.version !== input.version) throw versionConflict();
        // input.settings is already the design's own shape: the contract's union checked the body
        // with SHOP_DESIGNS[design].settings, so nothing unknown reaches the JSON column
        const [after] =
          before === null
            ? await tx
                .insert(storefrontDesignSettings)
                .values({
                  tenantId: getTenantId(),
                  design: input.design,
                  settings: input.settings,
                  updatedBy: currentPrincipal().userId,
                })
                .returning()
            : await tx
                .update(storefrontDesignSettings)
                .set({
                  settings: input.settings,
                  version: sql`${storefrontDesignSettings.version} + 1`,
                  updatedBy: currentPrincipal().userId,
                })
                .where(
                  and(
                    eq(storefrontDesignSettings.tenantId, getTenantId()),
                    eq(storefrontDesignSettings.design, input.design),
                  ),
                )
                .returning();
        if (!after) throw new Error('Design settings save returned no row');
        // Compared as the schema reads them: jsonb gives the keys back in its own order, so the
        // raw texts of two equal objects can differ
        const changed =
          before === null ||
          JSON.stringify(toView(input.design, before).settings) !==
            JSON.stringify(toView(input.design, after).settings);
        await audit(tx, {
          action: 'storefront.design_settings_saved',
          entityType: 'storefront',
          entityId: getTenantId(),
          // The design names whose options these are. The options themselves say only
          // "changed": four promise cards as JSON would be a wall of text in the log
          changes: {
            design: { from: null, to: input.design },
            ...(changed && { settings: { from: null, to: 'changed' } }),
          },
        });
        return toView(input.design, after);
      });
    } catch (error) {
      // Two first saves at once: both saw no row, and the key stopped the second
      if (isUniqueViolation(error, 'storefront_design_settings_pkey')) throw versionConflict();
      throw error;
    }
  }

  private async find(tx: Transaction, design: ShopDesignId, lock: boolean): Promise<Row | null> {
    const query = tx
      .select()
      .from(storefrontDesignSettings)
      .where(
        and(
          eq(storefrontDesignSettings.tenantId, getTenantId()),
          eq(storefrontDesignSettings.design, design),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    return row ?? null;
  }
}
