import type { ShopHome, ShopTile } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { mockHome } from '../../data/mock/home';
import { planBentoGrid, spotlightOf } from './bento-grid';

const LIMIT = 2;

function tile(id: string): ShopTile {
  return {
    id,
    kind: 'tile',
    href: '/c/all',
    eyebrow: null,
    headline: id,
    colors: { background: '#e3f4e6', text: '#0b3b24' },
    image: null,
  };
}

const firstListing = mockHome.featured[0];
if (firstListing === undefined) throw new Error('The mock home page has no card');
const picked = { eyebrow: 'Fresh this week', listing: firstListing };

// The mock's home page with the parts a test names
function home(parts: Partial<ShopHome>): ShopHome {
  return { ...mockHome, tiles: [], spotlight: null, ...parts };
}

// A home page with no collection, so there is no spotlight to fall back on
const noCollections = mockHome.blocks.filter((block) => block.kind !== 'collection');

describe('spotlightOf', () => {
  it('takes the tenant’s pick', () => {
    expect(spotlightOf(home({ spotlight: picked }))).toEqual(picked);
  });

  it('falls back on the first collection’s first card, with Bento’s own word', () => {
    const first = mockHome.blocks.find((block) => block.kind === 'collection');
    expect(spotlightOf(home({}))).toEqual({
      eyebrow: null,
      listing: first?.kind === 'collection' ? first.collection.listings[0] : undefined,
    });
  });

  it('is null with no pick and no collection', () => {
    expect(spotlightOf(home({ blocks: noCollections }))).toBeNull();
  });
});

describe('planBentoGrid', () => {
  it('lays out the full grid: the hero, the spotlight down one column, a tile a row', () => {
    const plan = planBentoGrid(home({ tiles: [tile('a'), tile('b')] }), LIMIT);
    expect(plan?.hero).toBe(mockHome.hero);
    expect(plan?.side?.wide).toBe(false);
    expect(plan?.side?.spotlight?.span).toEqual({ cols: 1, rows: 2 });
    expect(plan?.side?.tiles.map(({ span }) => span)).toEqual([
      { cols: 1, rows: 1 },
      { cols: 1, rows: 1 },
    ]);
  });

  it('draws only the design’s number of tiles, in the tenant’s order', () => {
    const plan = planBentoGrid(home({ tiles: [tile('a'), tile('b'), tile('c')] }), LIMIT);
    expect(plan?.side?.tiles.map(({ item }) => item.id)).toEqual(['a', 'b']);
  });

  it('gives one tile both rows', () => {
    const plan = planBentoGrid(home({ tiles: [tile('a')] }), LIMIT);
    expect(plan?.side?.tiles[0]?.span).toEqual({ cols: 1, rows: 2 });
  });

  it('gives the spotlight the whole side when there is no tile', () => {
    const plan = planBentoGrid(home({}), LIMIT);
    expect(plan?.side?.spotlight?.span).toEqual({ cols: 2, rows: 2 });
    expect(plan?.side?.tiles).toEqual([]);
  });

  it('gives the tiles the whole side when there is no spotlight', () => {
    const plan = planBentoGrid(
      home({ blocks: noCollections, tiles: [tile('a'), tile('b')] }),
      LIMIT,
    );
    expect(plan?.side?.spotlight).toBeNull();
    expect(plan?.side?.tiles.map(({ span }) => span)).toEqual([
      { cols: 2, rows: 1 },
      { cols: 2, rows: 1 },
    ]);
  });

  it('widens the side when there is no hero', () => {
    expect(planBentoGrid(home({ hero: null }), LIMIT)?.side?.wide).toBe(true);
  });

  it('lets the hero take the row when there is nothing beside it', () => {
    expect(planBentoGrid(home({ blocks: noCollections }), LIMIT)).toEqual({
      banner: null,
      hero: mockHome.hero,
      side: null,
    });
  });

  it('is null when there is nothing to draw', () => {
    expect(planBentoGrid(home({ hero: null, blocks: noCollections }), LIMIT)).toBeNull();
  });

  // Step 33: a picture hero goes above the grid, and the grid works as for a shop with no hero
  describe('with a full-picture hero', () => {
    const pictureHero = { ...mockHome.hero, layout: 'picture' as const };

    it('puts it above the grid and widens the side under it', () => {
      const plan = planBentoGrid(home({ hero: pictureHero, tiles: [tile('a')] }), LIMIT);
      expect(plan?.banner).toBe(pictureHero);
      expect(plan?.hero).toBeNull();
      expect(plan?.side?.wide).toBe(true);
    });

    it('still draws it alone, with no grid under it', () => {
      expect(planBentoGrid(home({ hero: pictureHero, blocks: noCollections }), LIMIT)).toEqual({
        banner: pictureHero,
        hero: null,
        side: null,
      });
    });

    it('keeps a panel hero in the grid', () => {
      expect(planBentoGrid(home({}), LIMIT)?.banner).toBeNull();
    });
  });
});
