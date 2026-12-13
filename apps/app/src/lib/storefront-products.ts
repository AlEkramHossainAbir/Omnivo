import { routes, type StorefrontProductStatus } from '@omnivo/contracts';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';

// Step 32: what the products list asks about the shop. Its own small file, not lib/storefront.ts:
// that one brings the listing's form schemas with it, and the products page is open all day for
// people who never sell online. The keys are the Storefront menu's (['storefront', tenantId]), so
// its one refresh after a save reaches the list too

// The shop's settings, or `shop: null` before it is set up
export function storefrontSetupQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'settings'],
    queryFn: () => call(routes.storefront.getSettings),
  });
}

// Where up to 100 products stand in the shop. A product with no listing is not in the map
export function storefrontProductStatusQuery(tenantId: string, ids: readonly string[]) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'product-status', ids],
    queryFn: async () =>
      new Map<string, StorefrontProductStatus>(
        (
          await call(routes.storefrontBulk.productStatus, { query: { ids: ids.join(',') } })
        ).items.map((item) => [item.id, item]),
      ),
    placeholderData: keepPreviousData,
  });
}
