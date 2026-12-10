import type { HeroBanner, ShopHome, ShopListing, ShopTile } from '@omnivo/contracts';

// Step 29c.4: what Bento's grid at the top of the home page holds, and how its blocks share the room
// (CLAUDE.md → Bento design → Layout). Pure, so every mix of hero, spotlight and tiles is checked in
// bento-grid.spec.ts without drawing a page.
//
// The grid is 4 columns of 230px rows from 1100px (2 columns from 640px, 1 on a phone). The hero
// takes two columns and both rows. The other half is the "side": a 2 × 2 block of its own with the
// spotlight and the tiles. A missing part never leaves a hole:
// - no hero: the side takes the whole width;
// - no tiles: the spotlight takes the side;
// - one tile: it takes both rows of its column;
// - no spotlight: the tiles take the side, one row each.

// How many of the side's 2 columns and 2 rows a block takes
export interface Span {
  cols: 1 | 2;
  rows: 1 | 2;
}

export interface BentoSpotlight {
  // null = Bento's own word ("Best seller")
  eyebrow: string | null;
  listing: ShopListing;
}

export interface BentoGridPlan {
  hero: HeroBanner | null;
  // The side is null when there is neither a spotlight nor a tile: the hero then takes the row
  side: {
    // Wide: no hero, so the side spans the hero's columns too
    wide: boolean;
    spotlight: { item: BentoSpotlight; span: Span } | null;
    tiles: { item: ShopTile; span: Span }[];
  } | null;
}

// The spotlight Bento shows. The tenant's pick when there is one; else the first listing of the
// first collection (decision in 29b: a design draws its own fallback), so a shop that never picked
// one still has a full grid. null only for a shop with no collection either
export function spotlightOf(home: ShopHome): BentoSpotlight | null {
  if (home.spotlight !== null) return home.spotlight;
  for (const block of home.blocks) {
    if (block.kind !== 'collection') continue;
    const listing = block.collection.listings[0];
    if (listing !== undefined) return { eyebrow: null, listing };
  }
  return null;
}

// `tileLimit` is the design's (SHOP_DESIGNS.bento.limits.tiles, 2): a shop may keep 4 tiles for a
// later design, and Bento draws its first two, in the tenant's order
export function planBentoGrid(home: ShopHome, tileLimit: number): BentoGridPlan | null {
  const spotlight = spotlightOf(home);
  const tiles = home.tiles.slice(0, tileLimit);
  if (home.hero === null && spotlight === null && tiles.length === 0) return null;
  if (spotlight === null && tiles.length === 0) return { hero: home.hero, side: null };

  // The tiles' column: one row each when there are two, both rows when there is one. Without a
  // spotlight they also take its column
  const tileCols: Span['cols'] = spotlight === null ? 2 : 1;
  const tileRows: Span['rows'] = tiles.length === 1 ? 2 : 1;
  return {
    hero: home.hero,
    side: {
      wide: home.hero === null,
      spotlight:
        spotlight === null
          ? null
          : { item: spotlight, span: { cols: tiles.length === 0 ? 2 : 1, rows: 2 } },
      tiles: tiles.map((item) => ({ item, span: { cols: tileCols, rows: tileRows } })),
    },
  };
}
