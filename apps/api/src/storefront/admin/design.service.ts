import { Inject, Injectable } from '@nestjs/common';
import {
  type PreviewStorefrontDesignInput,
  SHOP_DESIGN_PREVIEW_PARAM,
  shopDesignIdOf,
  type StorefrontDesignChoice,
  type StorefrontDesignPreviewLink,
} from '@omnivo/contracts';
import type { storefrontSettings } from '@omnivo/db';

import { audit } from '../../common/audit/audit.js';
import { AppError } from '../../common/http/app-error.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { DesignPreviews } from '../design-previews.js';
import { shopAddressOf } from '../domains/own-domain.js';
import { shopUrl } from '../shop-url.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

type SettingsRow = typeof storefrontSettings.$inferSelect;

// 403: the member may manage the shop, but the Omnivo team picks its template (step 42). A person
// sees this only when the team changed it a moment ago (or with an old tab)
function notGranted(): AppError {
  return new AppError(
    403,
    'storefront_design_not_granted',
    'That is not the template of this shop. The Omnivo team picks it.',
  );
}

// The Design card on Shop appearance. Step 42: it shows the shop's one template and previews it;
// only the console (console-designs.service.ts) changes it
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
      return this.toChoice(shop);
    });
  }

  // "Preview": a 30-minute link to the shop's own address. The shop's own design only, to see a
  // shop that is not launched yet. Not launched is fine; not set up is not:
  // with no settings row there is no address and nothing to draw
  async preview(input: PreviewStorefrontDesignInput): Promise<StorefrontDesignPreviewLink> {
    const shop = await this.withTenant(async (tx) => {
      const row = await this.settings.find(tx, false);
      if (row === null) throw notSetUp();
      if (input.design !== shopDesignIdOf(row.design)) throw notGranted();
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

  private toChoice(row: SettingsRow): StorefrontDesignChoice {
    const design = shopDesignIdOf(row.design);
    return {
      design,
      // Never another one: a shop on Bento is not told that Classic exists, and the other way round
      designs: [design],
      brandColor: row.brandColor,
      accentColor: row.accentColor,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
