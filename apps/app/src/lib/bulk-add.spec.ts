import type { StorefrontBulkPreviewItem, StorefrontCategory } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { bulkInput, pickCategory, rememberOffers, startChoices } from './bulk-add';

const SNACKS = { id: 'pc-snacks', name: 'Snacks' };
const DRINKS = { id: 'pc-drinks', name: 'Drinks' };

function item(
  productId: string,
  over: Partial<StorefrontBulkPreviewItem> = {},
): StorefrontBulkPreviewItem {
  return {
    productId,
    name: productId,
    productCategory: SNACKS,
    newVariants: 1,
    listedVariants: 0,
    suggestion: null,
    ...over,
  };
}

function category(id: string, productCategoryId: string | null = null): StorefrontCategory {
  return {
    id,
    parentId: null,
    position: 1,
    name: id,
    slug: id,
    listingCount: 0,
    altName: null,
    icon: null,
    tint: null,
    productCategoryId,
    version: 1,
    updatedAt: '2026-12-13T00:00:00.000Z',
  };
}

const matched = item('soap', {
  productCategory: { id: 'pc-soap', name: 'Soap' },
  suggestion: { categoryId: 'soaps', how: 'same_name' },
});
const categories = [category('soaps'), category('food'), category('taken', 'pc-other')];

describe('bulk add to the shop', () => {
  it('starts with what the API matched, and waits for the rest', () => {
    const items = [matched, item('chips')];
    const choices = startChoices(items);
    expect([...choices.picked]).toEqual([
      ['soap', 'soaps'],
      ['chips', ''],
    ]);
    expect(bulkInput(items, choices, categories)).toBeNull();
  });

  it('leaves out a product with nothing new', () => {
    const items = [matched, item('chips', { newVariants: 0, listedVariants: 2 })];
    expect(bulkInput(items, startChoices(items), categories)).toEqual({
      items: [{ productId: 'soap', categoryId: 'soaps' }],
      remember: [],
    });
    const none = [item('chips', { newVariants: 0 })];
    expect(bulkInput(none, startChoices(none), categories)).toBeNull();
  });

  it('fills the empty rows of the same product category, never a picked or a matched one', () => {
    const items = [
      matched,
      item('chips'),
      item('kitkat'),
      item('biscuit'),
      item('cola', { productCategory: DRINKS }),
      item('loose', { productCategory: null }),
    ];
    let choices = pickCategory(items, startChoices(items), 'kitkat', 'soaps');
    // chips and biscuit followed; now biscuit is changed, and chips again: biscuit stays
    choices = pickCategory(items, choices, 'biscuit', 'food');
    choices = pickCategory(items, choices, 'chips', 'taken');
    expect(Object.fromEntries(choices.picked)).toEqual({
      soap: 'soaps',
      chips: 'taken',
      kitkat: 'soaps',
      biscuit: 'food',
      cola: '',
      loose: '',
    });
  });

  it('remembers one link per product category, and not when its box is unticked', () => {
    const items = [item('chips'), item('kitkat')];
    const choices = pickCategory(items, startChoices(items), 'chips', 'food');
    expect(rememberOffers(items, choices, categories)).toEqual([
      { productId: 'chips', productCategoryId: SNACKS.id, categoryId: 'food' },
    ]);
    expect(bulkInput(items, choices, categories)?.remember).toEqual([
      { productCategoryId: SNACKS.id, categoryId: 'food' },
    ]);
    const forget = { ...choices, forget: new Set([SNACKS.id]) };
    expect(bulkInput(items, forget, categories)?.remember).toEqual([]);
  });

  it('offers no link that would take one away', () => {
    const items = [item('chips'), item('cola', { productCategory: DRINKS })];
    // A shop category that fills from another product category already
    const taken = pickCategory(items, startChoices(items), 'chips', 'taken');
    expect(rememberOffers(items, taken, categories)).toEqual([]);
    // Two product categories into one shop category: the first gets the box
    let both = pickCategory(items, startChoices(items), 'chips', 'food');
    both = pickCategory(items, both, 'cola', 'food');
    expect(rememberOffers(items, both, categories).map((offer) => offer.productId)).toEqual([
      'chips',
    ]);
  });

  it('puts them all in one category, and remembers nothing', () => {
    const items = [matched, item('chips')];
    const choices = { ...startChoices(items), mode: 'one' as const };
    expect(bulkInput(items, choices, categories)).toBeNull();
    expect(bulkInput(items, { ...choices, one: 'food' }, categories)).toEqual({
      items: [
        { productId: 'soap', categoryId: 'food' },
        { productId: 'chips', categoryId: 'food' },
      ],
      remember: [],
    });
  });
});
