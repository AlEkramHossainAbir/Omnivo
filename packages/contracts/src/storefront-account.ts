import { z } from 'zod';

import { emailSchema } from './auth.js';
import { errorCode } from './errors.js';
import { defineRoute } from './http.js';
import { pageOf } from './pagination.js';
import {
  asciiDigits,
  SHOP_CODE_LENGTH,
  SHOP_PAYMENT_METHODS,
  SHOP_ORDER_STATUSES,
  SHOP_SAVED_MAX,
  shopAccountSessionSchema,
  shopImageSchema,
  shopOrderNoSchema,
  shopOrderRequestSchema,
  shopOrderSchema,
  shopOrderTokenSchema,
  shopShipmentSchema,
  shopTrackRequestSchema,
} from './storefront.js';

// Step 35a: a shopper's account in one shop (docs/step-35a-shop-accounts.en.md). Optional: the
// guest checkout stays as it was, and a shop has accounts only once its owner turns them on.
//
// An account belongs to one shop, never to Omnivo: the same email in two shops is two accounts,
// and neither is a row of the ERP's `users`. A shopper signs in with a six-digit code sent to the
// email, so there is no password to keep, to lose or to leak.
//
// Every route is auth: 'shop' (only the shop's server may call it) and a POST with the session's
// token in its body: an address ends up in logs, and this token opens a person's orders.

// How long a sign-in lasts, counted from the sign-in itself: the cookie and the row end together
export const SHOP_ACCOUNT_SESSION_DAYS = 90;
// The sign-in code: ten minutes and five wrong tries, like an order's phone code
export const SHOP_ACCOUNT_CODE_MINUTES = 10;
export const SHOP_ACCOUNT_CODE_TRIES = 5;
// Codes one email may be sent, and one connection may ask for, in an hour. The first keeps a
// stranger from filling someone's inbox, the second keeps a script from doing it to many
export const SHOP_ACCOUNT_CODES_PER_EMAIL = 5;
export const SHOP_ACCOUNT_CODES_PER_ADDRESS = 20;
export const SHOP_ACCOUNT_CODE_WINDOW_MINUTES = 60;
// Saved addresses per account: home, work, the parents' house and two more
export const SHOP_ACCOUNT_ADDRESSES_MAX = 5;
// The order numbers this browser's cookie may hold (apps/shop/src/server/cookies.ts keeps 20)
export const SHOP_ACCOUNT_LINK_ORDERS_MAX = 20;

// Bangla digits and the space people read a code with are taken, like the phone code. Its own error
// code: the phone code's says "from the SMS"
export const shopAccountCodeSchema = z
  .string()
  .transform((value) => asciiDigits(value).replace(/[\s-]/g, ''))
  .refine(
    (value) => new RegExp(`^\\d{${String(SHOP_CODE_LENGTH)}}$`).test(value),
    errorCode('shop_account_code_format'),
  );

// "Send me a code"
export const shopAccountCodeRequestSchema = z.object({
  // 254 characters is the longest address mail can go to; the database checks the same
  email: emailSchema.refine((email) => email.length <= 254, errorCode('email_invalid')),
});

// The answer is the same whether the email has an account or not, so the form never says who shops
// here. The token names this one try: the shop's server keeps it in an httpOnly cookie, so a code
// read over someone's shoulder works only in the browser that asked for it
export const shopAccountCodeSentSchema = z.object({ token: shopAccountSessionSchema });

export const shopAccountSignInRequestSchema = z.object({
  token: shopAccountSessionSchema,
  code: shopAccountCodeSchema,
  // Decision A2: the orders this browser placed (its orders cookie), which join the account. The
  // pair is checked like on /order/<no>, and one that is wrong is skipped, never an error
  orders: z
    .array(z.object({ orderNo: shopOrderNoSchema, token: shopOrderTokenSchema }))
    .max(SHOP_ACCOUNT_LINK_ORDERS_MAX)
    .default([]),
});

// Only the shop's server sees this answer; it puts the session into the cookie
export const shopAccountSignedInSchema = z.object({
  session: shopAccountSessionSchema,
  // How many of the browser's orders joined now, for the page's line
  linkedOrders: z.number().int().min(0),
});

const sessionBodySchema = z.object({ session: shopAccountSessionSchema });

// The same rules as the checkout's boxes, because the checkout is where a saved address goes
export const shopAccountAddressInputSchema = shopOrderRequestSchema.pick({
  name: true,
  phone: true,
  address: true,
  zoneId: true,
});

export const shopAccountAddressSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  address: z.string(),
  // The delivery zone it was saved with. The owner may have deleted it since; the checkout then
  // asks for the zone again
  zoneId: z.string(),
  // The one the checkout starts with
  isDefault: z.boolean(),
});

export const shopAccountSchema = z.object({
  email: z.string(),
  // null until the shopper types one, or their first order brings one
  name: z.string().nullable(),
  phone: z.string().nullable(),
  // Decision A8: campaigns by email, off until the shopper ticks the box
  marketing: z.boolean(),
  // The default first, then the newest
  addresses: z.array(shopAccountAddressSchema),
});

export const shopAccountUpdateSchema = z.object({
  // Empty = none. The two are only there to fill the checkout
  name: z.string().trim().max(80, errorCode('too_long')),
  phone: z.union([z.literal(''), shopOrderRequestSchema.shape.phone]),
  marketing: z.boolean(),
});

// One row of the order list
export const shopAccountOrderRowSchema = z.object({
  orderNo: z.string().min(1),
  placedAt: z.iso.datetime({ offset: true }),
  status: z.enum(SHOP_ORDER_STATUSES),
  waitsForCall: z.boolean(),
  paymentMethod: z.enum(SHOP_PAYMENT_METHODS),
  itemCount: z.number().int().min(1),
  total: z.string(),
  // The first line's photo and name, so a shopper knows the order at a glance
  image: shopImageSchema,
  firstItem: z.string(),
});
export const shopAccountOrderPageSchema = pageOf(shopAccountOrderRowSchema);

// One order. An order added by its number and phone (decision A2) has no name, phone or address
// here, as on /track: someone who knows both must not learn where the parcel went
export const shopAccountOrderSchema = shopOrderSchema.extend({
  name: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  shipments: z.array(shopShipmentSchema),
});

// The saved items (Bento's heart). One route reads and changes: the device sends what it added and
// removed since, and the answer is the whole list, newest first. The ids as the shop's lookup takes
// them (any short text): one that is no listing is skipped, so a broken entry on the device never
// stops the others
const savedIdsSchema = z.array(z.string().min(1).max(64)).max(SHOP_SAVED_MAX);
export const shopAccountSavedChangeSchema = z.object({
  add: savedIdsSchema.default([]),
  remove: savedIdsSchema.default([]),
});
export const shopAccountSavedSchema = z.object({ ids: savedIdsSchema });

export type ShopAccountCodeRequest = z.infer<typeof shopAccountCodeRequestSchema>;
export type ShopAccountCodeSent = z.infer<typeof shopAccountCodeSentSchema>;
export type ShopAccountSignInRequest = z.infer<typeof shopAccountSignInRequestSchema>;
export type ShopAccountSignedIn = z.infer<typeof shopAccountSignedInSchema>;
export type ShopAccountAddressInput = z.infer<typeof shopAccountAddressInputSchema>;
export type ShopAccountAddress = z.infer<typeof shopAccountAddressSchema>;
export type ShopAccount = z.infer<typeof shopAccountSchema>;
export type ShopAccountUpdate = z.infer<typeof shopAccountUpdateSchema>;
export type ShopAccountOrderRow = z.infer<typeof shopAccountOrderRowSchema>;
export type ShopAccountOrderPage = z.infer<typeof shopAccountOrderPageSchema>;
export type ShopAccountOrder = z.infer<typeof shopAccountOrderSchema>;
export type ShopAccountSavedChange = z.infer<typeof shopAccountSavedChangeSchema>;
export type ShopAccountSaved = z.infer<typeof shopAccountSavedSchema>;

// In a shop without accounts the two routes of the sign-in answer 404 shop_accounts_off. Every other
// route but signOut answers 404 shop_account_signed_out when the session is unknown, ended or another
// shop's, or when the owner turned accounts off
export const publicShopAccountRoutes = {
  // 429 shop_account_code_limit (params.minutes)
  requestCode: defineRoute({
    method: 'POST',
    path: '/public/v1/account/code',
    summary: 'Send a sign-in code to an email (shop server only)',
    auth: 'shop',
    status: 201,
    body: shopAccountCodeRequestSchema,
    response: shopAccountCodeSentSchema,
  }),
  // 422 shop_account_code_wrong (params.triesLeft), 422 shop_account_code_ended
  signIn: defineRoute({
    method: 'POST',
    path: '/public/v1/account/sign-in',
    summary: 'Sign in with the code; makes the account the first time (shop server only)',
    auth: 'shop',
    status: 201,
    body: shopAccountSignInRequestSchema,
    response: shopAccountSignedInSchema,
  }),
  signOut: defineRoute({
    method: 'POST',
    path: '/public/v1/account/sign-out',
    summary: "End one browser's sign-in (shop server only)",
    auth: 'shop',
    status: 204,
    body: sessionBodySchema,
    response: z.void(),
  }),
  account: defineRoute({
    method: 'POST',
    path: '/public/v1/account/view',
    summary: 'The signed-in shopper: name, phone, consent and addresses (shop server only)',
    auth: 'shop',
    status: 200,
    body: sessionBodySchema,
    response: shopAccountSchema,
  }),
  updateAccount: defineRoute({
    method: 'POST',
    path: '/public/v1/account/update',
    summary: "Change the shopper's name, phone and email consent (shop server only)",
    auth: 'shop',
    status: 200,
    body: shopAccountUpdateSchema.extend(sessionBodySchema.shape),
    response: shopAccountSchema,
  }),
  // Without an id: a new one (422 shop_account_addresses_full at SHOP_ACCOUNT_ADDRESSES_MAX)
  saveAddress: defineRoute({
    method: 'POST',
    path: '/public/v1/account/addresses/save',
    summary: 'Add or change a saved address (shop server only)',
    auth: 'shop',
    status: 200,
    body: shopAccountAddressInputSchema.extend({
      ...sessionBodySchema.shape,
      id: z.uuid().optional(),
      isDefault: z.boolean(),
    }),
    response: shopAccountSchema,
  }),
  deleteAddress: defineRoute({
    method: 'POST',
    path: '/public/v1/account/addresses/delete',
    summary: 'Delete a saved address (shop server only)',
    auth: 'shop',
    status: 200,
    body: sessionBodySchema.extend({ id: z.uuid() }),
    response: shopAccountSchema,
  }),
  orders: defineRoute({
    method: 'POST',
    path: '/public/v1/account/orders',
    summary: "The shopper's orders, newest first (shop server only)",
    auth: 'shop',
    status: 200,
    body: sessionBodySchema.extend({ cursor: z.string().min(1).max(512).optional() }),
    response: shopAccountOrderPageSchema,
  }),
  order: defineRoute({
    method: 'POST',
    path: '/public/v1/account/orders/find',
    summary: "One of the shopper's orders, with its parcels (shop server only)",
    auth: 'shop',
    status: 200,
    body: sessionBodySchema.extend({ orderNo: shopOrderNoSchema }),
    response: shopAccountOrderSchema,
  }),
  // The /track form's pair and its limit: 404 shop_track_not_found, 429 shop_track_too_many. 409
  // shop_account_order_taken when the order is in another account
  addOrder: defineRoute({
    method: 'POST',
    path: '/public/v1/account/orders/add',
    summary: 'Add an older order by its number and phone (shop server only)',
    auth: 'shop',
    status: 200,
    body: shopTrackRequestSchema.extend(sessionBodySchema.shape),
    response: z.object({ orderNo: z.string().min(1) }),
  }),
  saved: defineRoute({
    method: 'POST',
    path: '/public/v1/account/saved',
    summary: "Change and read the shopper's saved items (shop server only)",
    auth: 'shop',
    status: 200,
    body: shopAccountSavedChangeSchema.extend(sessionBodySchema.shape),
    response: shopAccountSavedSchema,
  }),
  // Decision A4: the name, the email, the addresses, the saved items and every sign-in go. The
  // orders stay for the shop's books, linked to nobody
  deleteAccount: defineRoute({
    method: 'POST',
    path: '/public/v1/account/delete',
    summary: "Delete the shopper's account; their orders stay with the shop (shop server only)",
    auth: 'shop',
    status: 204,
    body: sessionBodySchema,
    response: z.void(),
  }),
};
