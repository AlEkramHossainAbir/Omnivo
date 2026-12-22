import { z } from 'zod';

import { defineRoute } from './http.js';

// Step 39: the Steadfast phone check of a shop order. Its own file, like storefront-bulk.ts: the
// order page loads it in a lazy part, and the routes are a group of their own (the read needs
// storefront.order.read, the check storefront.order.manage)

// What Steadfast's panel says about a phone: the parcels it delivered and the ones cancelled, and
// their sum (the panel sends no total; the API adds the two). Only the numbers: the panel's other
// words (other shops' notes) are never kept or shown
export const courierHistorySchema = z.object({
  delivered: z.number().int().min(0),
  cancelled: z.number().int().min(0),
  total: z.number().int().min(0),
});
export type CourierHistory = z.infer<typeof courierHistorySchema>;

// - history: the numbers, with when they were read (kept 24 hours, P5)
// - none: nothing kept for this phone yet; the page offers the button
// - unavailable: no active Steadfast account with a panel sign-in; the page says where to add one
// The failures of a check are errors (courier_panel_*), never kinds here: the GET never meets
// them, so a reader of the answer handles three cases, not seven
export const courierHistoryAnswerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('history'),
    courier: z.literal('steadfast'),
    history: courierHistorySchema,
    checkedAt: z.iso.datetime(),
  }),
  z.object({ kind: z.literal('none') }),
  z.object({ kind: z.literal('unavailable') }),
]);
export type CourierHistoryAnswer = z.infer<typeof courierHistoryAnswerSchema>;

const idParamsSchema = z.object({ id: z.uuid() });

// Both routes name the order, never a phone: the API reads the phone from the order inside the
// workspace, so the shop's Steadfast sign-in can't be used to look up any number, and the audit
// row says which order it was for
export const courierHistoryRoutes = {
  // Reads only what is kept. Never calls Steadfast, so opening an order costs nothing
  getCourierHistory: defineRoute({
    method: 'GET',
    path: '/storefront/orders/:id/courier-history',
    summary: "What Steadfast said about this order's phone, if it was asked in the last 24 hours",
    auth: 'bearer',
    permission: 'storefront.order.read',
    status: 200,
    params: idParamsSchema,
    response: courierHistoryAnswerSchema,
  }),
  // Asks Steadfast's panel now (P4) and keeps the answer 24 hours (P5). The same shape as the GET,
  // so the page puts it in place of the kept answer with no second request
  checkCourierHistory: defineRoute({
    method: 'POST',
    path: '/storefront/orders/:id/courier-history',
    summary: "Ask Steadfast's panel about this order's phone",
    auth: 'bearer',
    permission: 'storefront.order.manage',
    status: 200,
    params: idParamsSchema,
    response: courierHistoryAnswerSchema,
  }),
} as const;
