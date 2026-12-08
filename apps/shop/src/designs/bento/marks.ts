import { Calendar03Icon, Leaf01Icon, StarIcon } from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { ShopBadge, ShopDiscount } from '@omnivo/contracts';

import type { ShopLocale } from '../../lib/locale';

// Step 29c.5: what Bento writes on a photo: the discount pill's words and each badge's icon. Moved
// out of ProductCard.astro (29c.4) because the product page's gallery shows the same marks, and
// the card and the page must never say a sale two ways.

// A badge's icon beside its word, or none. `satisfies` with the contract's list: a badge added to
// SHOP_BADGES fails the type check here until it has its entry
export const BADGE_ICONS = {
  most_picked: StarIcon,
  new: null,
  buy_one_get_one: null,
  organic: Leaf01Icon,
  seasonal: Calendar03Icon,
} satisfies Record<ShopBadge, IconSvgElement | null>;

// "10% off", "৳50 off", or '' when nothing is taken off. The server writes it (and the card's
// chips carry each size's), so the browser never formats money
export function offText(discount: ShopDiscount | null, locale: ShopLocale): string {
  if (discount === null) return '';
  const amount =
    discount.kind === 'amount' ? locale.money(discount.value) : `${String(discount.value)}%`;
  return locale.t('shop.bento.card.off', { amount });
}
