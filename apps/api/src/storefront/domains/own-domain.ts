import { storefrontDomains } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction } from '../../common/tenant/with-tenant.js';
import type { ShopAddress } from '../shop-url.js';

// Step 29f: the workspace's active own domain ("www.sunanshop.com"), or null. For the ERP's links
// to the shop (shop-url.ts): "View shop", a listing's and a text page's "View in the shop", and
// the design preview. As omnivo_app inside the workspace (tenant_isolation). Only an active one:
// a pending domain does not answer yet, and a failed one stopped (G6), so the shop is on its
// Omnivo address until it works
export async function activeDomainOf(tx: Transaction): Promise<string | null> {
  const [row] = await tx
    .select({ hostname: storefrontDomains.hostname })
    .from(storefrontDomains)
    .where(
      and(eq(storefrontDomains.tenantId, getTenantId()), eq(storefrontDomains.status, 'active')),
    );
  return row?.hostname ?? null;
}

// The shop's address for the ERP's links, from its subdomain (the settings row the caller has
// already read) and its active domain
export async function shopAddressOf(tx: Transaction, subdomain: string): Promise<ShopAddress> {
  return { subdomain, ownDomain: await activeDomainOf(tx) };
}

// Whether a name is one of ours, so no workspace can make it its own domain (storefront_domain_ours):
// the shops' base domain and every name under it (another shop's address, or the base itself),
// and the zone of the fallback origin with every name under it (the app, the API, the console:
// shop.omnivosoft.com → omnivosoft.com). In development both are "localhost"-like names, which
// the contract's pattern refuses anyway (no dot)
export function isOurName(
  hostname: string,
  ours: { baseDomain: string; fallbackOrigin: string },
): boolean {
  const zone = ours.fallbackOrigin.split('.').slice(1).join('.');
  return [ours.baseDomain, zone].some(
    (name) => name !== '' && (hostname === name || hostname.endsWith(`.${name}`)),
  );
}
