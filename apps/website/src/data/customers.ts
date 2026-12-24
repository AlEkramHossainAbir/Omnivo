// The businesses that run on Omnivo today, and what their owners said about it. Shown on the home
// page (src/components/Customers.astro), after the book.
//
// Only real facts go here. A customer is listed with their permission, and a review is only ever
// the owner's own words, copied as they said or wrote them: never written for them, never
// "improved". Until a customer's words arrive, their review stays out and the section shows only
// the customer cards.

export interface Customer {
  // The name the business uses with its shoppers
  readonly name: string;
  // What it sells, in a few words. null when we have not confirmed it with the owner
  readonly trade: string | null;
  // The shop's public address, shown without https://
  readonly shop: string;
  // What it runs on Omnivo, as short chips
  readonly uses: readonly string[];
}

export interface Review {
  // Must match a Customer's name, so the card can say which shop it is from
  readonly customer: string;
  // The owner's own words, exactly as given
  readonly quote: string;
  // 'bn' when the owner wrote in Bangla, so the page sets lang="bn" and the Bangla font
  readonly lang: 'en' | 'bn';
  // Who said it, as they want to be named
  readonly person: string;
  readonly role: string;
}

export const customers = [
  {
    name: 'Sunan Mart',
    trade: null,
    shop: 'www.sunanmart.com',
    uses: ['Online shop', 'Shop orders', 'Stock'],
  },
  {
    name: 'nirvorshop',
    trade: 'Cosmetics and skin care',
    shop: 'www.nirvorshopbd.com',
    uses: ['Online shop', 'Shop orders', 'Stock'],
  },
] as const satisfies readonly Customer[];

export type CustomerName = (typeof customers)[number]['name'];

// Empty until the owners send their words. Add one like this:
//   { customer: 'nirvorshop', quote: '…', lang: 'bn', person: '…', role: 'Owner' },
// The type keeps `customer` to a listed name, so a typo fails the type check
export const reviews: readonly (Review & { readonly customer: CustomerName })[] = [];

// Two letters for the avatar tile: the first letters of the first two words, or the first two
// letters of a one-word name ("Sunan Mart" → "SM", "nirvorshop" → "NI")
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const [first = '', second] = words;
  const letters =
    second === undefined ? first.slice(0, 2) : `${first.charAt(0)}${second.charAt(0)}`;
  return letters.toUpperCase();
}
