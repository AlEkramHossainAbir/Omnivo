import type {
  StorefrontBulkCreateInput,
  StorefrontBulkPreviewItem,
  StorefrontCategory,
} from '@omnivo/contracts';

// Step 32: the rules of the "Add to shop" dialog for many products, with no React, so a unit test
// can read them. The dialog keeps a shop category per product and which "Remember" boxes are off

export type BulkMode = 'each' | 'one';

export interface BulkChoices {
  mode: BulkMode;
  // 'each': product id → shop category id, '' = not picked yet
  picked: ReadonlyMap<string, string>;
  // 'one': the shop category of them all, '' = not picked yet
  one: string;
  // Product categories whose "Remember" box was unticked. Ticked is the start, so the second bulk
  // add asks nothing (K5)
  forget: ReadonlySet<string>;
}

// The products the dialog can do something for: one with no new variant is a line of words, not a
// row with a select
export function addable(items: readonly StorefrontBulkPreviewItem[]): StorefrontBulkPreviewItem[] {
  return items.filter((item) => item.newVariants > 0);
}

export function startChoices(items: readonly StorefrontBulkPreviewItem[]): BulkChoices {
  return {
    mode: 'each',
    picked: new Map(
      addable(items).map((item) => [item.productId, item.suggestion?.categoryId ?? '']),
    ),
    one: '',
    forget: new Set(),
  };
}

// A category picked for one product of "Snacks" fills the other unmatched Snacks that are still
// empty: thirty of them should not need thirty picks. A row somebody picked already stays as it is
export function pickCategory(
  items: readonly StorefrontBulkPreviewItem[],
  choices: BulkChoices,
  productId: string,
  categoryId: string,
): BulkChoices {
  const picked = new Map(choices.picked).set(productId, categoryId);
  const from = items.find((item) => item.productId === productId);
  if (categoryId !== '' && from?.suggestion === null && from.productCategory !== null) {
    for (const item of addable(items)) {
      if (
        item.suggestion === null &&
        item.productCategory?.id === from.productCategory.id &&
        picked.get(item.productId) === ''
      ) {
        picked.set(item.productId, categoryId);
      }
    }
  }
  return { ...choices, picked };
}

export interface RememberOffer {
  // The row that shows the box: the first unmatched product of that product category
  productId: string;
  productCategoryId: string;
  categoryId: string;
}

// The links worth a "Remember" box. Only for a product category nothing matched, and only when the
// shop category picked for it fills from nothing yet: a shop category keeps one product category
// (K5), so a box here never takes a link away without saying so. Two product categories put in one
// shop category in the same dialog: the first one gets the box
export function rememberOffers(
  items: readonly StorefrontBulkPreviewItem[],
  choices: BulkChoices,
  categories: readonly StorefrontCategory[],
): RememberOffer[] {
  if (choices.mode === 'one') return [];
  const linked = new Set(
    categories.flatMap((category) => (category.productCategoryId === null ? [] : [category.id])),
  );
  const asked = new Set<string>();
  const offers: RememberOffer[] = [];
  for (const item of addable(items)) {
    if (item.suggestion !== null || item.productCategory === null) continue;
    if (asked.has(item.productCategory.id)) continue;
    asked.add(item.productCategory.id);
    const categoryId = choices.picked.get(item.productId) ?? '';
    if (categoryId === '' || linked.has(categoryId)) continue;
    linked.add(categoryId);
    offers.push({
      productId: item.productId,
      productCategoryId: item.productCategory.id,
      categoryId,
    });
  }
  return offers;
}

// What the button sends, or null while a product has no category yet
export function bulkInput(
  items: readonly StorefrontBulkPreviewItem[],
  choices: BulkChoices,
  categories: readonly StorefrontCategory[],
): StorefrontBulkCreateInput | null {
  const rows = addable(items).map((item) => ({
    productId: item.productId,
    categoryId: choices.mode === 'one' ? choices.one : (choices.picked.get(item.productId) ?? ''),
  }));
  if (rows.length === 0 || rows.some((row) => row.categoryId === '')) return null;
  return {
    items: rows,
    remember: rememberOffers(items, choices, categories)
      .filter((offer) => !choices.forget.has(offer.productCategoryId))
      .map(({ productCategoryId, categoryId }) => ({ productCategoryId, categoryId })),
  };
}
