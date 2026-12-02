// Step 24b (B11): who gives a subscription receipt. Omnivo is the seller here, not the workspace,
// so these are Omnivo's own name and address, the same on every receipt. PLACEHOLDERS: the company
// fills in its real legal name, address, BIN and phone before the first live payment. A receipt
// already drawn keeps what it said (its PDF is stored once), so fill these in first.
// The type is written out, not taken from the values: with `as const`, `bin: null` would make
// every "is there a BIN?" check look useless to the linter, and fail it once a BIN is typed in
export interface Seller {
  legalName: string;
  address: readonly string[];
  bin: string | null;
  phone: string;
  email: string;
}

export const OMNIVO_SELLER: Seller = {
  // The registered company's name, as on its trade licence
  legalName: 'Omnivo Software Ltd.',
  // One line per line, as the address is printed
  address: ['House 00, Road 00', 'Dhaka 1200, Bangladesh'],
  // null = not registered for VAT yet: the line is left out
  bin: null,
  phone: '+880 1700-000000',
  email: 'billing@omnivosoft.com',
};
