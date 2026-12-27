import {
  plainQuantity,
  type ShopOrderLine,
  type ShopProduct,
  toBaseQuantity,
} from '@omnivo/contracts';
import { formatNumber, type Language } from '@omnivo/i18n';

import type { ShopLocale } from './locale';

// Step 43: what one of a listing is, in words. A listing sells the base unit ("Per Piece") or a pack
// of it ("Per Box (42 Piece)"). Both designs use these, so the words are the same in both.
export function perUnitText(
  product: Pick<ShopProduct, 'unitName' | 'pack'>,
  { t, language }: ShopLocale,
): string {
  if (product.pack === null) return t('shop.product.perUnit', { unit: product.unitName });
  return t('shop.product.perPack', {
    unit: product.pack.unitName,
    quantity: plainNumber(product.pack.quantity, language),
    base: product.pack.baseUnitName,
  });
}

// An order's line: "2 × ৳229", or "2 Box (84 Piece) × ৳750", so the shopper sees how many pieces
// come
export function lineQuantityText(
  line: Pick<ShopOrderLine, 'quantity' | 'unitPrice' | 'pack'>,
  { t, money, language }: ShopLocale,
): string {
  const quantity = formatNumber(line.quantity, language);
  const price = money(line.unitPrice);
  if (line.pack === null) return t('shop.order.lineQuantity', { quantity, price });
  return t('shop.order.linePack', {
    quantity,
    unit: line.pack.unitName,
    pieces: plainNumber(
      plainQuantity(toBaseQuantity(String(line.quantity), line.pack.quantity, 4)),
      language,
    ),
    base: line.pack.baseUnitName,
    price,
  });
}

// "42" and "2.5" as they are: formatNumber alone rounds a 2.5 kg sack to "3"
function plainNumber(value: string, language: Language): string {
  return formatNumber(value, language, value.split('.')[1]?.length ?? 0);
}
