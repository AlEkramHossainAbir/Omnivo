import {
  includedTaxOf,
  isZeroMoney,
  listingPricing,
  percentOfWhole,
  storefrontSaleSchema,
  subtractMoney,
} from '@omnivo/contracts';

import { type SaleForm, saleFromForm } from './storefront';

// The listing editor's profit card (components/storefront-listing-profit.tsx): pure, and in a file
// of its own so the listing page's chunk does not carry it.

// The sale price the form's sale gives, whether or not the sale is on today: the profit card shows
// what a sale will earn before it starts, and what it earned after it ended. null = no sale, or a
// sale the form cannot read yet (a half-typed value), or one that takes nothing off
export function salePriceOf(regular: string, sale: SaleForm, timeZone: string): string | null {
  if (sale.kind === 'none') return null;
  const parsed = storefrontSaleSchema.safeParse(saleFromForm(sale, timeZone));
  if (!parsed.success) return null;
  // Without its days, so listingPricing() always applies it
  const pricing = listingPricing(
    regular,
    { ...parsed.data, startsAt: null, endsAt: null },
    new Date(),
  );
  return pricing.compareAtPrice === null ? null : pricing.price;
}

// What one base unit earns at a shop price. A shop price always holds the VAT (a shop order's
// sales order is made with pricesIncludeVat), and the average cost never does (input VAT is not
// part of the stock's cost), so the VAT comes out first. Coupons and the delivery charge are not
// counted: they belong to an order, not to the listing.
// net: the price without VAT; profit: net − cost (below zero = a loss); percent: the profit as a
// share of net with 1 decimal ("9.6", "-6.0"), null when the net is zero. All decimal strings.
export interface ListingProfit {
  net: string;
  profit: string;
  percent: string | null;
}

export function listingProfit(price: string, vatRate: string, cost: string): ListingProfit {
  const net = subtractMoney(price, includedTaxOf(price, vatRate));
  const profit = subtractMoney(net, cost);
  return { net, profit, percent: isZeroMoney(net) ? null : percentOfWhole(profit, net) };
}
