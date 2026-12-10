import { Inject, Injectable } from '@nestjs/common';
import { type ShopDesignId, shopDesignIdOf } from '@omnivo/contracts';
import { type Db, storefrontDomains, storefrontSettings } from '@omnivo/db';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { AppError } from '../common/http/app-error.js';
import { setTenantContext, type Transaction } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { CONFIG, DB } from '../infra/tokens.js';
import { type DesignPreview, DesignPreviews, previewInvalid } from './design-previews.js';
import { ownDomainOf, subdomainOf } from './shop-host.js';
import type { ShopVisit } from './shop-visit.decorator.js';

// The one answer for every address that is not a launched shop: no such subdomain, a shop not
// launched yet, a deleted workspace, or a header that is not a host at all. Telling them apart
// would tell a stranger which workspaces are about to open a shop
export function storefrontNotFound(): AppError {
  return new AppError(404, 'storefront_not_found', 'There is no shop at this address.');
}

// What every public read knows about its shop once it is found. Step 29f: it is a ShopAddress
// (shop-url.ts), so shopUrl(config, shop, …) takes it as it is
export interface ShopScope {
  tenantId: string;
  // Step 27a: the shop's own label ("nirvor"), for the tracking link the confirm SMS carries.
  // Step 29f: read from the shop's settings, so it is there on a request to the own domain too
  subdomain: string;
  // Step 29f: the shop's active own domain ("www.sunanshop.com"), or null. The tracking link in an
  // SMS goes there, and the public answer tells the shop's server (its 301, G5)
  ownDomain: string | null;
  // Step 29f: whether this request came on the own domain. The payment page sends the shopper
  // back to the host the checkout ran on, because the checkout's cookie belongs to that host
  onOwnDomain: boolean;
  // Where the shop counts its stock (decision 3)
  warehouseId: string;
  // One clock for the whole answer: a sale that ends during the request is either on in every
  // card of it or in none, and the SQL's price (listing-sql.ts) and listingPricing() agree
  now: Date;
  // Step 29e: the design this answer is drawn in. The saved one (an id this code does not know is
  // Classic, shopDesignIdOf), or the previewed one while a preview token matched. Every rule that
  // asks "does the design have this feature" (designHas) asks it of this, never of the column, so
  // a preview of Bento gets Bento's answers all the way to its checkout's settings
  design: ShopDesignId;
  // Step 29e: until when the preview runs, or null for a shopper's request (and always for
  // orders(): an order is never placed from a preview, decision F3)
  preview: { expiresAt: Date } | null;
}

// Step 29e: a shop that is not launched may have no warehouse yet (Shop settings lets it stay
// empty until the launch). Its preview counts its stock in a warehouse that cannot exist, so every
// card says "Out of stock", which is the truth: a shop with no warehouse has nothing to sell. The
// nil uuid passes the ::uuid casts of listing-sql.ts and matches no row
const NO_WAREHOUSE = '00000000-0000-0000-0000-000000000000';

const tenantRowSchema = z.object({ tenant_id: z.uuid().nullable() });

// Step 26f: how the public API reads the database (decision 15). Every public request is one
// read-only transaction that first becomes omnivo_public (migration 0064), so even a bug in this
// module reads only what the shop's own pages show, and writes nothing.
//
// Step 27a: the order routes go through orders() instead, as omnivo_shop (0071, 27a's decision
// 22): the public reads plus the order tables, and nothing else. Both find the shop the same way.
//
// Step 29e: read() also takes a design preview token (11.2, F2). With one, the shop is the one the
// token was made for, found even before its launch, and drawn in the token's design.
@Injectable()
export class ShopDb {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
    private readonly previews: DesignPreviews,
  ) {}

  // A host alone (the order services' own look-ups), or a visit with its preview token (the
  // public reads, through the ShopVisit decorator)
  async read<T>(
    at: string | undefined | ShopVisit,
    fn: (tx: Transaction, shop: ShopScope) => Promise<T>,
  ): Promise<T> {
    const visit: ShopVisit = typeof at === 'object' ? at : { host: at, preview: undefined };
    // Redis is asked only when a token came, so a shopper's page never waits for it. A token that
    // opens nothing is an error, not the shop without it: the shop's server must learn that its
    // cookie is dead (it drops the cookie and asks again), or it would draw a "Preview" bar over
    // the real shop for the rest of the 30 minutes
    let preview: DesignPreview | null = null;
    if (visit.preview !== undefined) {
      preview = await this.previews.find(visit.preview);
      if (preview === null) throw previewInvalid();
    }
    // READ ONLY on top of the role's SELECT-only grants: a write here fails twice over
    return this.run(visit.host, sql`omnivo_public`, 'read only', fn, preview);
  }

  // Step 27a: placing an order, its phone code, and the order and tracking pages. Read-write only
  // where it writes: the pages that only show an order pass readOnly, so a bug there cannot change
  // one either
  orders<T>(
    host: string | undefined,
    fn: (tx: Transaction, shop: ShopScope) => Promise<T>,
    { readOnly = false }: { readOnly?: boolean } = {},
  ): Promise<T> {
    return this.run(host, sql`omnivo_shop`, readOnly ? 'read only' : 'read write', fn);
  }

  private run<T>(
    host: string | undefined,
    role: SQL,
    accessMode: 'read only' | 'read write',
    fn: (tx: Transaction, shop: ShopScope) => Promise<T>,
    preview: DesignPreview | null = null,
  ): Promise<T> {
    // Before any database work: a host that cannot be a shop of ours costs nothing. With a token
    // too: a token is for one shop's address, and no address is no shop. Step 29f: a host under
    // the base domain is a subdomain and only that; any other host may be a shop's own domain
    const label = subdomainOf(host, this.config.storefront.baseDomain);
    const domain = label === null ? ownDomainOf(host, this.config.storefront.baseDomain) : null;
    if (label === null && domain === null)
      return Promise.reject(preview === null ? storefrontNotFound() : previewInvalid());

    return this.db.transaction(
      async (tx) => {
        // LOCAL: only until this transaction ends. The pooled connection is omnivo_app again for
        // the next request, as with set_config(…, true) in setTenantContext. The role is one of
        // the two written above, never a value from the request
        await tx.execute(sql`SET LOCAL ROLE ${role}`);
        const tenantId =
          preview === null ? await this.launchedShop(tx, label, domain) : preview.tenantId;

        if (preview !== null) {
          // Migration 0108's policy on storefront_settings: "launched, or the workspace this
          // transaction previews". LOCAL (the third argument): it ends with this transaction, so
          // the pooled connection's next request previews nothing. Set only here, only after the
          // token matched its hash in Redis: the shop's server never reaches the database, so no
          // request can set it any other way
          await tx.execute(sql`SELECT set_config('app.preview_tenant', ${tenantId}, true)`);
        }
        // From here on, the same tenant_isolation as the ERP's own requests
        await setTenantContext(tx, tenantId);
        // Step 29f: with the shop's active own domain. 0110's storefront_public_active shows these
        // roles an active domain of a shop they may see (launched, or the one previewed), and only
        // its name, workspace and status
        const [settings] = await tx
          .select({
            warehouseId: storefrontSettings.defaultWarehouseId,
            subdomain: storefrontSettings.subdomain,
            design: storefrontSettings.design,
            ownDomain: storefrontDomains.hostname,
          })
          .from(storefrontSettings)
          .leftJoin(
            storefrontDomains,
            and(
              eq(storefrontDomains.tenantId, storefrontSettings.tenantId),
              eq(storefrontDomains.status, 'active'),
            ),
          )
          .where(eq(storefrontSettings.tenantId, tenantId));

        if (preview !== null) {
          // The token names the workspace, the host names the shop, and the two must be the same
          // shop: a token made for one shop never opens another one's address (the shop's server
          // keeps the cookie per host anyway, so this is a pasted or a forged header). No row: the
          // shop was never set up, or its workspace is gone. Its address changed since the link
          // was made: the old address shows nothing, as for a shopper. Step 29f: on an own domain,
          // the shop's active domain must be this host (a preview opens on a shop's own domain only
          // once it works, and only that shop's)
          const here =
            label === null ? settings?.ownDomain === domain : settings?.subdomain === label;
          if (settings === undefined || !here) throw previewInvalid();
          return fn(tx, {
            tenantId,
            subdomain: settings.subdomain,
            ownDomain: settings.ownDomain,
            onOwnDomain: domain !== null,
            warehouseId: settings.warehouseId ?? NO_WAREHOUSE,
            now: new Date(),
            design: preview.design,
            preview: { expiresAt: preview.expiresAt },
          });
        }

        // A launched shop always has its warehouse (storefront_settings_launch_check). No row at
        // all would mean the shop's launch was undone between the two queries: the same 404
        if (settings?.warehouseId == null) throw storefrontNotFound();

        return fn(tx, {
          tenantId,
          subdomain: settings.subdomain,
          ownDomain: settings.ownDomain,
          onOwnDomain: domain !== null,
          warehouseId: settings.warehouseId,
          now: new Date(),
          // Step 29a's rule: an id this code does not know (written by a newer version, then rolled
          // back) is Classic here, so it never reaches the shop
          design: shopDesignIdOf(settings.design),
          preview: null,
        });
      },
      { accessMode },
    );
  }

  // The one look across workspaces, through the database's own functions: each answers one id for
  // a launched shop, or NULL. A preview never comes here: the token already names its workspace.
  // Step 29f: a domain through 0110's storefront_tenant_for_domain() (an active domain only)
  private async launchedShop(
    tx: Transaction,
    label: string | null,
    domain: string | null,
  ): Promise<string> {
    const [found] = z
      .array(tenantRowSchema)
      .parse(
        await tx.execute(
          label !== null
            ? sql`SELECT storefront_tenant_for_subdomain(${label})::text AS tenant_id`
            : sql`SELECT storefront_tenant_for_domain(${domain})::text AS tenant_id`,
        ),
      );
    const tenantId = found?.tenant_id ?? null;
    if (tenantId === null) throw storefrontNotFound();
    return tenantId;
  }
}
