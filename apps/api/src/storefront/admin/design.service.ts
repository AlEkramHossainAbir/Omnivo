import { Inject, Injectable } from '@nestjs/common';
import {
  canUseDesign,
  type PreviewStorefrontDesignInput,
  SHOP_DESIGN_IDS,
  SHOP_DESIGN_PREVIEW_PARAM,
  SHOP_DESIGNS,
  type SetStorefrontDesignInput,
  type ShopDesignId,
  shopDesignIdOf,
  type StorefrontDesignChoice,
  type StorefrontDesignPreviewLink,
} from '@omnivo/contracts';
import { storefrontDesignGrants, storefrontSettings } from '@omnivo/db';
import { eq, sql } from 'drizzle-orm';

import { audit, diff } from '../../common/audit/audit.js';
import { AppError, versionConflict } from '../../common/http/app-error.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { DesignPreviews } from '../design-previews.js';
import { shopAddressOf } from '../domains/own-domain.js';
import { shopUrl } from '../shop-url.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

type SettingsRow = typeof storefrontSettings.$inferSelect;

// 403: the member may manage the shop, but this workspace may not use that design. The card shows
// only the designs the shop may use, so a person sees this only when the team took the grant back
// a moment ago (or with an old tab)
function notGranted(): AppError {
  return new AppError(
    403,
    'storefront_design_not_granted',
    'This shop may not use that design. Ask the Omnivo team.',
  );
}

// The design ids this workspace's grants name, as the table holds them (plain text: a row may name
// a design this version does not know, and canUseDesign() gives such a row nothing). As
// omnivo_app, inside the workspace: tenant_isolation shows its own rows only, and 0108 gave the
// role SELECT alone, so nothing here can add one
async function grantsOf(tx: Transaction): Promise<string[]> {
  const rows = await tx
    .select({ design: storefrontDesignGrants.design })
    .from(storefrontDesignGrants)
    .where(eq(storefrontDesignGrants.tenantId, getTenantId()));
  return rows.map((row) => row.design);
}

// Step 29e (11.1, F4, F6): the Design card on Shop appearance. The design is a column of the
// settings row, so a switch takes the row's one version, like Logo and colors and Shop settings
// (26h's decision 12): none of the three can overwrite another unseen.
@Injectable()
export class StorefrontDesignService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    private readonly settings: StorefrontSettingsService,
    private readonly previews: DesignPreviews,
  ) {}

  get(): Promise<StorefrontDesignChoice> {
    return this.withTenant(async (tx) => {
      const shop = await this.settings.find(tx, false);
      if (shop === null) throw notSetUp();
      return this.toChoice(shop, await grantsOf(tx));
    });
  }

  set(input: SetStorefrontDesignInput): Promise<StorefrontDesignChoice> {
    return this.withTenant(async (tx) => {
      // FOR UPDATE, and before the grants are read: 29e.2's race with a revoke. The revoke's
      // trigger reads this row FOR SHARE, which waits for this lock (and this lock waits for a
      // revoke that has it). Whichever comes second sees the first one's commit: a revoke that
      // went first has deleted the grant by the time grantsOf() runs (READ COMMITTED: each
      // statement sees what committed before it started), and a revoke that comes second reads the
      // new design and is refused. Reading the grants first would let both through
      const before = await this.settings.find(tx, true);
      if (before === null) throw notSetUp();
      if (before.version !== input.version) throw versionConflict();
      const granted = await grantsOf(tx);
      if (!canUseDesign(input.design, granted)) throw notGranted();

      // Decision F4: the design's own pair, or the shop's colors as they are. The pairs in
      // SHOP_DESIGNS pass checkThemeContrast already (storefront-designs.spec.ts), so this needs
      // no contrast check of its own, and Logo and colors can change them again afterwards
      const colors = input.useDesignColors
        ? SHOP_DESIGNS[input.design].colors
        : { brandColor: before.brandColor, accentColor: before.accentColor };
      const view = (row: Pick<SettingsRow, 'design' | 'brandColor' | 'accentColor'>) => ({
        design: row.design,
        brandColor: row.brandColor,
        accentColor: row.accentColor,
      });
      const changes = diff(view(before), view({ design: input.design, ...colors }));
      // The same design with the same colors (a second click, or a box ticked on a shop that has
      // the pair already): nothing to save, no new version and no audit row that says nothing
      if (Object.keys(changes).length === 0) return this.toChoice(before, granted);

      const [after] = await tx
        .update(storefrontSettings)
        .set({
          design: input.design,
          ...colors,
          version: sql`${storefrontSettings.version} + 1`,
          updatedBy: currentPrincipal().userId,
        })
        .where(eq(storefrontSettings.tenantId, getTenantId()))
        .returning();
      if (!after) throw notSetUp();
      // From and to, and the colors only when they changed with it: the log says what the shop
      // looked like before, so a switch can be undone by hand. The shop's design settings rows
      // stay as they are: going back to Bento finds its promise cards again (29b)
      await audit(tx, {
        action: 'storefront.design_changed',
        entityType: 'storefront',
        entityId: after.tenantId,
        changes,
      });
      return this.toChoice(after, granted);
    });
  }

  // "Preview": a 30-minute link to the shop's own address. A design the shop may use, the current
  // one included (to see a shop that is not launched yet). Not launched is fine; not set up is not:
  // with no settings row there is no address and nothing to draw
  async preview(input: PreviewStorefrontDesignInput): Promise<StorefrontDesignPreviewLink> {
    const shop = await this.withTenant(async (tx) => {
      const row = await this.settings.find(tx, false);
      if (row === null) throw notSetUp();
      if (!canUseDesign(input.design, await grantsOf(tx))) throw notGranted();
      // Who let the shop be seen in what, and until when: for a shop that is not launched, the
      // only record that anyone outside the workspace saw it. Never the token: the log is read by
      // more people than may open a preview. The expiry is worked out here and kept by Redis
      await audit(tx, {
        action: 'storefront.design_previewed',
        entityType: 'storefront',
        entityId: row.tenantId,
        changes: { design: { from: null, to: input.design } },
      });
      // Step 29f: on the shop's own domain once it works (ShopDb previews there too)
      return { tenantId: row.tenantId, address: await shopAddressOf(tx, row.subdomain) };
    });
    // After the commit: a link that Redis keeps for a request that then rolled back would open a
    // shop with no record of who opened it. The other way round (the commit, then Redis down) is
    // a 500 and an audit row for a link nobody got, which says no more than the truth
    const { token, expiresAt } = await this.previews.create(shop.tenantId, input.design);
    const query = new URLSearchParams({ [SHOP_DESIGN_PREVIEW_PARAM]: token });
    return {
      url: shopUrl(this.config.storefront, shop.address, `/?${query.toString()}`),
      expiresAt: expiresAt.toISOString(),
    };
  }

  private toChoice(row: SettingsRow, granted: readonly string[]): StorefrontDesignChoice {
    const design: ShopDesignId = shopDesignIdOf(row.design);
    return {
      design,
      // The designs the shop may pick, in the registry's order, and always its own: a shop keeps
      // its design even when no grant names it any more (a revoke of a design in use is refused,
      // so only a row changed by hand could do that), and the card must still show it selected
      designs: SHOP_DESIGN_IDS.filter((id) => id === design || canUseDesign(id, granted)),
      brandColor: row.brandColor,
      accentColor: row.accentColor,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
