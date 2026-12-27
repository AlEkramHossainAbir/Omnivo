import { addMoney, followProduct, priceOfUnit, type Product, sameListing } from '@omnivo/contracts';
import { storefrontListings } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';

import { audit, diff } from '../common/audit/audit.js';
import { currentPrincipal, getTenantId } from '../common/tenant/tenant-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// A saved product's new name and price on its shop listings, in the product's own transaction, so
// the ERP and the shop never disagree. Only what the listing had from the product follows
// (followProduct): a name or price typed for the shop stays. The link (slug) never changes here:
// it may be in a Facebook post already
export async function followProductInShop(
  tx: Transaction,
  before: Product,
  after: Product,
): Promise<void> {
  const ofProduct = and(
    eq(storefrontListings.tenantId, getTenantId()),
    eq(storefrontListings.productId, after.id),
  );
  // Locked in the order of their ids, like publishMany: two saves wait instead of deadlocking
  const listings = await tx
    .select({
      id: storefrontListings.id,
      variantId: storefrontListings.variantId,
      unitId: storefrontListings.unitId,
      name: storefrontListings.name,
      priceOverride: storefrontListings.priceOverride,
      images: storefrontListings.images,
    })
    .from(storefrontListings)
    .where(ofProduct)
    .orderBy(storefrontListings.id)
    .for('update');

  for (const listing of listings) {
    const was = before.variants.find((variant) => variant.id === listing.variantId);
    const is = after.variants.find((variant) => variant.id === listing.variantId);
    if (was === undefined || is === undefined) continue;
    const next = followProduct(
      listing,
      {
        productName: before.name,
        optionValues: was.optionValues,
        salePrice: priceOfUnit(before, was, listing.unitId),
      },
      {
        productName: after.name,
        optionValues: is.optionValues,
        salePrice: priceOfUnit(after, is, listing.unitId),
      },
    );
    if (sameListing(listing, next)) continue;
    await tx
      .update(storefrontListings)
      .set({
        ...next,
        // "Add photo" in the catalog writes the listing's name as the photo's words
        images: listing.images.map((image) =>
          image.alt === listing.name ? { ...image, alt: next.name } : image,
        ),
        // An editor open on the old name gets a version_conflict, not a save that puts it back
        version: sql`${storefrontListings.version} + 1`,
        updatedBy: currentPrincipal().userId,
      })
      .where(and(ofProduct, eq(storefrontListings.id, listing.id)));
    await audit(tx, {
      action: 'storefront_listing.updated',
      entityType: 'storefront_listing',
      entityId: listing.id,
      changes: diff(
        { name: listing.name, priceOverride: plain(listing.priceOverride) },
        { name: next.name, priceOverride: plain(next.priceOverride) },
      ),
    });
  }
}

function plain(price: string | null): string | null {
  return price === null ? null : addMoney(price, '0');
}
