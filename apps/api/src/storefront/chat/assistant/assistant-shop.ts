import { storefrontDomains, storefrontSettings, tenantSettings } from '@omnivo/db';
import type { LanguageCode } from '@omnivo/contracts';
import { and, eq } from 'drizzle-orm';

import { getTenantId } from '../../../common/tenant/tenant-context.js';
import type { Transaction } from '../../../common/tenant/with-tenant.js';
import type { ShopVisit } from '../../shop-visit.decorator.js';
import type { ShopAddress } from '../../shop-url.js';

export interface AssistantShop {
  name: string;
  language: LanguageCode;
  timeZone: string;
  // For the links a customer gets: the own domain when it works
  address: ShopAddress;
  // For the shop's own reads and orders: the same door a shopper's browser uses
  visit: ShopVisit;
}

// Step 44b: the chat's shop. null: not set up or not open yet, so there is nothing to sell. The host
// is always the subdomain, which works whether or not the shop has a domain of its own
export async function assistantShop(
  tx: Transaction,
  baseDomain: string,
): Promise<AssistantShop | null> {
  const [row] = await tx
    .select({
      name: storefrontSettings.name,
      language: storefrontSettings.language,
      launchedAt: storefrontSettings.launchedAt,
      subdomain: storefrontSettings.subdomain,
      timeZone: tenantSettings.timezone,
      ownDomain: storefrontDomains.hostname,
    })
    .from(storefrontSettings)
    .innerJoin(tenantSettings, eq(tenantSettings.tenantId, storefrontSettings.tenantId))
    .leftJoin(
      storefrontDomains,
      and(
        eq(storefrontDomains.tenantId, storefrontSettings.tenantId),
        eq(storefrontDomains.status, 'active'),
      ),
    )
    .where(eq(storefrontSettings.tenantId, getTenantId()));
  if (row?.launchedAt == null) return null;
  return {
    name: row.name,
    language: row.language,
    timeZone: row.timeZone,
    address: { subdomain: row.subdomain, ownDomain: row.ownDomain },
    visit: { host: `${row.subdomain}.${baseDomain}`, preview: undefined },
  };
}
