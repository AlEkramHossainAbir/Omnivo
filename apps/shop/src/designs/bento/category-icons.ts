import {
  BabyBottleIcon,
  Book02Icon,
  Bread01Icon,
  CleaningBucketIcon,
  FishFoodIcon,
  GiftIcon,
  GridViewIcon,
  Honey01Icon,
  JarIcon,
  Leaf01Icon,
  MedicineBottle01Icon,
  MilkBottleIcon,
  NutIcon,
  OilBarrelIcon,
  OrangeIcon,
  PepperIcon,
  PerfumeIcon,
  RiceBowl01Icon,
  RunningShoesIcon,
  ShoppingBag01Icon,
  SmartPhone01Icon,
  SoftDrinkIcon,
  SteakIcon,
  TeaIcon,
  ToyTrainIcon,
  TShirtIcon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import {
  SHOP_TINTS,
  type ShopCategory,
  type ShopCategoryIcon,
  type ShopListing,
  type ShopTint,
} from '@omnivo/contracts';

// Step 29c.4: what Bento draws for a category's icon key and tint (docs/step-29c-bento-pages.en.md
// § 2 and § 2.2). The keys are the contract's (SHOP_CATEGORY_ICONS): the DB keeps a key, never an
// icon's name, so a HugeIcons rename is a change to this file only. Server only: the rail and the
// cards draw their icons in the page's HTML, and no browser script imports this file.

// `satisfies Record<…>`: a key added to SHOP_CATEGORY_ICONS fails the type check here until Bento
// gives it an icon, so a category can never show an empty circle
export const CATEGORY_ICONS = {
  honey: Honey01Icon,
  oil: OilBarrelIcon,
  rice: RiceBowl01Icon,
  spice: PepperIcon,
  tea: TeaIcon,
  nut: NutIcon,
  fruit: OrangeIcon,
  milk: MilkBottleIcon,
  bakery: Bread01Icon,
  meat: SteakIcon,
  fish: FishFoodIcon,
  baby: BabyBottleIcon,
  beauty: PerfumeIcon,
  medicine: MedicineBottle01Icon,
  cleaning: CleaningBucketIcon,
  phone: SmartPhone01Icon,
  clothes: TShirtIcon,
  shoes: RunningShoesIcon,
  books: Book02Icon,
  toys: ToyTrainIcon,
  gifts: GiftIcon,
  leaf: Leaf01Icon,
  jar: JarIcon,
  bottle: SoftDrinkIcon,
  sack: ShoppingBag01Icon,
  all: GridViewIcon,
} satisfies Record<ShopCategoryIcon, IconSvgElement>;

// A category with no icon of its own: a shopping bag says "things to buy" for any shop, where a
// food icon would be wrong for a phone shop
const FALLBACK_ICON = ShoppingBag01Icon;

// The tint a category shows. Its own when the tenant picked one; else one by its place among the top
// categories (spec § 2: SHOP_TINTS[index % 9]), so a shop that set nothing still has a colorful rail,
// and a category keeps its color on every page because the order of the list is the tenant's
export function tintAt(category: ShopCategory, index: number): ShopTint {
  return category.tint ?? SHOP_TINTS[index % SHOP_TINTS.length] ?? 'green';
}

export interface RailEntry {
  category: ShopCategory;
  tint: ShopTint;
  icon: IconSvgElement;
}

// The top categories in the tenant's order (the list comes sorted), each with what the rail draws
export function railEntries(categories: readonly ShopCategory[]): RailEntry[] {
  return categories
    .filter((category) => category.parentId === null)
    .map((category, index) => ({
      category,
      tint: tintAt(category, index),
      icon: category.icon === null ? FALLBACK_ICON : CATEGORY_ICONS[category.icon],
    }));
}

// The top category a category is under (itself for a top one). Walks up by parentId; the `seen`
// set stops a loop a broken answer could hold (a category that is its own grandparent), so a bad
// row can never hang the page
export function topCategoryOf(
  categories: readonly ShopCategory[],
  categoryId: string,
): ShopCategory | null {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const seen = new Set<string>();
  let current = byId.get(categoryId);
  while (current !== undefined) {
    if (current.parentId === null) return current;
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    current = byId.get(current.parentId);
  }
  // A parent that is not in the list (deleted a moment ago): no top category to take a tint from
  return null;
}

// What a card's image box takes: its listing's top category's tint, the same color as that
// category's chip on the rail. null for a listing whose category is gone (a card the API answered
// before the category was deleted): bento.css then gives the box the plain `soft` color
export function createListingTint(
  categories: readonly ShopCategory[],
): (listing: Pick<ShopListing, 'categoryId'>) => ShopTint | null {
  const tints = new Map(railEntries(categories).map((entry) => [entry.category.id, entry.tint]));
  return (listing) => {
    const top = topCategoryOf(categories, listing.categoryId);
    return top === null ? null : (tints.get(top.id) ?? null);
  };
}
