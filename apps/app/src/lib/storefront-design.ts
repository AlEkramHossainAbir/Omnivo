import { designHas, type ShopDesignFeature, type ShopDesignId } from '@omnivo/contracts';
import { useQuery } from '@tanstack/react-query';

import { storefrontSetupQuery } from './storefront';
import { useOnline } from './use-online';
import { useTenantId } from './workspace';

// Step 29b (8.9): which editors the Storefront pages show. A shop's design uses some of the shared
// data (a second name, a category's icon, tiles…) and not the rest; an editor shows only when the
// shop's design draws what it edits, so a Classic shop's staff never see a box that changes
// nothing in their shop. Screens ask about a feature, never about a design id, like the billing
// screens ask about a plan's flag and never its name.

// The shop's design, from the settings read every Storefront page already makes (the same query
// key, so no second request). null while it loads, offline, or before the shop is set up
export function useShopDesign(): ShopDesignId | null {
  const tenantId = useTenantId();
  const online = useOnline();
  const { data } = useQuery({
    ...storefrontSetupQuery(tenantId),
    enabled: online,
    select: (setup) => setup.shop?.design ?? null,
  });
  return data ?? null;
}

// false until the design is known: a Classic shop's page never shows a box for a moment and then
// takes it away. A Bento shop's boxes come in once, with the settings
export function useDesignHas(feature: ShopDesignFeature): boolean {
  const design = useShopDesign();
  return design !== null && designHas(design, feature);
}
