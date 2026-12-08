import { Honey01Icon, ShoppingBag01Icon } from '@hugeicons/core-free-icons';
import type { ShopCategory } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  CATEGORY_ICONS,
  createListingTint,
  railEntries,
  tintAt,
  topCategoryOf,
} from './category-icons';

function category(
  id: string,
  parentId: string | null,
  extra: Partial<ShopCategory> = {},
): ShopCategory {
  return { id, slug: id, name: id, parentId, altName: null, icon: null, tint: null, ...extra };
}

// Ten top categories and two under the first, so the tints go round once
const tops = Array.from({ length: 10 }, (_, index) => category(`top-${String(index)}`, null));
const categories = [...tops, category('child', 'top-0'), category('grandchild', 'child')];

describe('tintAt', () => {
  it('takes the tenant’s tint when there is one, else one by the place', () => {
    expect(tintAt(category('a', null, { tint: 'date' }), 0)).toBe('date');
    expect(tintAt(category('a', null), 0)).toBe('green');
    expect(tintAt(category('a', null), 1)).toBe('honey');
    // Nine tints: the tenth category starts again
    expect(tintAt(category('a', null), 9)).toBe('green');
  });
});

describe('railEntries', () => {
  it('lists only the top categories, in the shop’s order', () => {
    expect(railEntries(categories).map((entry) => entry.category.id)).toEqual(
      tops.map((top) => top.id),
    );
  });

  it('draws the key’s icon, and a bag for a category with none', () => {
    const [honey, plain] = railEntries([
      category('honey', null, { icon: 'honey' }),
      category('plain', null),
    ]);
    expect(honey?.icon).toBe(Honey01Icon);
    expect(plain?.icon).toBe(ShoppingBag01Icon);
  });

  it('has an icon for every key', () => {
    for (const icon of Object.values(CATEGORY_ICONS)) expect(icon).toBeDefined();
  });
});

describe('topCategoryOf', () => {
  it('walks up to the top', () => {
    expect(topCategoryOf(categories, 'grandchild')?.id).toBe('top-0');
    expect(topCategoryOf(categories, 'top-3')?.id).toBe('top-3');
  });

  it('is null for a category that is gone, or a parent that is gone', () => {
    expect(topCategoryOf(categories, 'nowhere')).toBeNull();
    expect(topCategoryOf([category('orphan', 'gone')], 'orphan')).toBeNull();
  });

  it('stops on a loop instead of hanging the page', () => {
    const loop = [category('a', 'b'), category('b', 'a')];
    expect(topCategoryOf(loop, 'a')).toBeNull();
  });
});

describe('createListingTint', () => {
  it('gives a card its top category’s tint, the same as the rail’s chip', () => {
    const tintOf = createListingTint(categories);
    expect(tintOf({ categoryId: 'grandchild' })).toBe('green');
    expect(tintOf({ categoryId: 'top-2' })).toBe('amber');
    expect(tintOf({ categoryId: 'gone' })).toBeNull();
  });
});
