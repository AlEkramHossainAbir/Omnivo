import type { ShopDesign } from '@omnivo/contracts';

// Step 29c.4: data a design's home page needs beyond what every design gets. The page
// (src/pages/index.astro) asks this, never the design's id, and loads only what it says, so a
// Classic shop makes exactly the calls it made before step 29 (CLAUDE.md → Storefront designs:
// nirvorshop must see no slowdown).
// A switch with a `never` line like the dispatchers: a design added to SHOP_DESIGN_IDS fails the
// type check here until it says what it needs.
export interface HomeNeeds {
  // The checkout settings (zones, payment, free delivery)
  checkout: boolean;
}

export function homeNeeds(design: ShopDesign): HomeNeeds {
  switch (design.id) {
    case 'classic':
      return { checkout: false };
    // Bento's promise strip says the shop's own facts when the tenant wrote no cards
    // (designs/bento/promises.ts); with the tenant's cards it needs nothing more
    case 'bento':
      return { checkout: design.settings.promises.length === 0 };
    default: {
      const missing: never = design;
      return missing;
    }
  }
}
