import type { CourierProblem } from './courier.js';

// Step 39: a courier's merchant panel, read with the merchant's own sign-in, for what a phone did
// with its parcels. Kept apart from CourierAdapter on purpose: that one is the courier's official
// API, this one reads a web page that may change any day. When the panel breaks, booking must not
// (P1).

// The panel's sign-in, opened from its sealed box for one check (storefront/shipping/
// courier-keys.ts). In memory only for the call
export interface PanelLogin {
  email: string;
  password: string;
}

// - history: the panel's numbers. No total: the panel sends none, and the caller adds the two, so
//   one place decides what "total" means
// - login_failed: the panel refused the email and password (or its login form changed so much that
//   it looks like a refusal)
// - unreadable: the panel answered, but not in a shape we know. Apart from 'problem', so the log
//   says "the page changed", not "Steadfast is down"
// - problem: no answer in time, or a server error
export type PhoneHistoryAnswer =
  | { kind: 'history'; delivered: number; cancelled: number }
  | { kind: 'login_failed' }
  | { kind: 'unreadable' }
  | { kind: 'problem'; problem: CourierProblem };

export interface PhoneHistoryReader {
  // Never throws, and never logs the phone, the email or the password
  check(login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer>;
}
