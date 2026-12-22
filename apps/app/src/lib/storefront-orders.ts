import {
  compareQuantity,
  type CourierExportRow,
  isOpenShipment,
  isQuantity,
  isZeroMoney,
  type PackStorefrontOrderFormValues,
  PHONE_CHECK_LATE_HOURS,
  routes,
  type ShipmentStatus,
  type StorefrontOrder,
  type StorefrontOrderSort,
  type StorefrontOrderView,
  type StorefrontPackPlan,
  type StorefrontShipment,
  sumQuantity,
} from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';

// Step 27b: the Shop orders pages' reads and the Packed dialog's form. Its own file, not
// lib/storefront.ts: a packer with only storefront.order.read opens these two pages and nothing
// else of the menu, so their chunk does not carry the catalog's and the appearance's code. Every
// key starts with ['storefront', tenantId, 'orders'], so the menu's refresh reaches them too, and
// one invalidate of that prefix after a move refreshes the list, the order and the sidebar's count.

// ---------------------------------------------------------------------------------------------
// Reads

export interface OrderFilter {
  view: StorefrontOrderView;
  search: string;
  sort: StorefrontOrderSort;
}

export function storefrontOrdersQuery(tenantId: string, filter: OrderFilter) {
  return infiniteQueryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'list', filter],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.storefrontOrders.listOrders, {
        query: {
          limit: 50,
          view: filter.view,
          sort: filter.sort,
          ...(filter.search !== '' && { search: filter.search }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // Another tab keeps the old rows until its first page comes: no flash of an empty table
    placeholderData: keepPreviousData,
  });
}

export function storefrontOrderQuery(tenantId: string, orderId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'one', orderId],
    queryFn: () => call(routes.storefrontOrders.getOrder, { params: { id: orderId } }),
  });
}

// Step 37: the member's own choice of emails for new orders. Under the orders' key prefix, so the
// menu's refresh reaches it too; it is one tiny GET
export function orderEmailsQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'emails'],
    queryFn: () => call(routes.storefrontOrderEmails.getOrderEmails),
  });
}

// What the Packed dialog opens with. Asked each time the dialog opens (staleTime 0, gcTime 0): the
// batches' stock changes with every sale, and a plan from an hour ago would suggest a batch that
// is empty now
export function storefrontPackPlanQuery(tenantId: string, orderId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'pack-plan', orderId],
    queryFn: () => call(routes.storefrontOrders.getPackPlan, { params: { id: orderId } }),
    staleTime: 0,
    gcTime: 0,
  });
}

// Step 28a.6: the accounts the Packed dialog and Book courier offer (courierChoices). Asked each
// time one of them opens, like the pack plan: an account archived a minute ago must not be offered
export function storefrontCourierChoicesQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'courier-choices'],
    queryFn: () => call(routes.storefrontOrders.courierChoices),
    staleTime: 0,
  });
}

// Step 28b: what the "Record what came back" dialog opens with, asked each time it opens like the
// pack plan (the challan does not change, but an order moved in another tab would answer 409)
export function storefrontReturnPlanQuery(tenantId: string, orderId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'return-plan', orderId],
    queryFn: () =>
      call(routes.storefrontOrderDeliveries.getReturnPlan, { params: { id: orderId } }),
    staleTime: 0,
    gcTime: 0,
  });
}

// ---------------------------------------------------------------------------------------------
// One order

// The step a member can take next, by status (decisions 5–8, 28). A confirmed order with no sales
// order cannot be packed: the challan is written from the sales order, so the page offers to make
// it first (decisions 1 and 29). Step 34a: before both, the call to a shopper whose order waits for
// one: nothing is made or packed until then (S1, S2)
export type OrderStep = 'confirmByPhone' | 'makeSalesOrder' | 'pack' | 'ship' | 'deliver';

export function nextStep(order: StorefrontOrder): OrderStep | null {
  switch (order.status) {
    case 'confirmed':
      if (order.waitsForCall) return 'confirmByPhone';
      return order.salesOrder === null ? 'makeSalesOrder' : 'pack';
    case 'packed':
      return 'ship';
    case 'shipped':
      return 'deliver';
    default:
      return null;
  }
}

// Step 34a (S3): an order nobody called about for a day holds its stock for nothing, so its pill and
// its notice turn warn. Nothing cancels it by itself
export function callIsLate(confirmedAt: string, now: number = Date.now()): boolean {
  return now - Date.parse(confirmedAt) >= PHONE_CHECK_LATE_HOURS * 60 * 60 * 1000;
}

// Step 34a (S4): which counts of the phone's other orders the page names, the ones that say the
// most first. Empty: the phone's first order here
export type PhoneHistoryKind = keyof StorefrontOrder['phoneHistory'];
const PHONE_HISTORY_KINDS = [
  'delivered',
  'returned',
  'cancelled',
  'open',
] as const satisfies readonly PhoneHistoryKind[];

export function phoneHistoryOf(
  order: StorefrontOrder,
): { kind: PhoneHistoryKind; count: number }[] {
  return PHONE_HISTORY_KINDS.map((kind) => ({ kind, count: order.phoneHistory[kind] })).filter(
    (item) => item.count > 0,
  );
}

// Step 39: what Steadfast's panel said about the order's phone, kept 24 hours by the API. Under
// the order's own key, so the order's refresh reaches it; it never refetches by itself, because it
// changes only when someone presses the button (whose answer goes into this key)
export function courierHistoryQuery(tenantId: string, orderId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'orders', 'one', orderId, 'courier-history'],
    queryFn: () => call(routes.courierHistory.getCourierHistory, { params: { id: orderId } }),
    staleTime: Infinity,
  });
}

// Step 39: under this share delivered, the phone "often cancels" (a warn pill). Information only:
// nothing is refused for it
export const RISKY_DELIVERY_RATE = 0.5;

// The pill for Steadfast's numbers: none with no parcel yet, warn under the rate, else good with the
// whole percent delivered (rounded down, so 49.9% never reads as 50%)
export function courierHistoryTone(history: {
  delivered: number;
  total: number;
}): { tone: 'none' } | { tone: 'warn' } | { tone: 'good'; percent: number } {
  if (history.total === 0) return { tone: 'none' };
  const rate = history.delivered / history.total;
  if (rate < RISKY_DELIVERY_RATE) return { tone: 'warn' };
  return { tone: 'good', percent: Math.floor(rate * 100) };
}

// Decision 8: a new or packed order can be cancelled. A shipped one is with the courier, and its
// coming back is step 28's "returned"
export function canCancel(order: StorefrontOrder): boolean {
  return order.status === 'confirmed' || order.status === 'packed';
}

// ---------------------------------------------------------------------------------------------
// The Packed dialog's form

// What the dialog edits for one line. Not the contract's input: a serial line is one box of serial
// numbers (SerialNumbersInput keeps the list), and a batch line's picks keep the box's text as typed
// until the send
export interface PackLineValues {
  position: number;
  picks: { batchId: string; quantity: string }[];
  serials: string[];
}

// The API writes stock quantities with four decimals ("3.0000") and the order's own quantities as
// whole numbers ("2"), decision 32. A box shows what a person would type: only the zeros at the
// end go, never a digit that counts
export function plainQuantity(value: string): string {
  if (!value.includes('.')) return value;
  return value.replace(/0+$/, '').replace(/\.$/, '');
}

// How many decimals a quantity has once its zeros at the end are gone ("2.50" → 1), so the dialog
// formats it with the user's digits without rounding it
export function decimalsOf(value: string): number {
  return plainQuantity(value).split('.')[1]?.length ?? 0;
}

// The dialog's start: the API's suggestion (FEFO for a batch line, one pick for an untracked one),
// and an empty box for a serial line. A batch line with no suggestion (no batch has stock) starts
// with one empty pick, so the packer sees the select and the noBatches line together
export function packFormValues(plan: StorefrontPackPlan): PackLineValues[] {
  return plan.lines.map((line) => {
    if (line.tracking === 'serial') {
      return { position: line.position, picks: [], serials: [] };
    }
    const picks = line.picks.map((pick) => ({
      batchId: pick.batchId ?? '',
      quantity: plainQuantity(pick.quantity),
    }));
    return {
      position: line.position,
      picks: picks.length > 0 ? picks : [{ batchId: '', quantity: plainQuantity(line.quantity) }],
      serials: [],
    };
  });
}

// What "Mark packed" sends. A serial line is one pick of the whole quantity with the serial
// numbers typed; the challan checks that their count matches. A box that is not a quantity is
// sent as it is: the contract's schema refuses it on that box, with the same path as the API's
export function toPackInput(
  plan: StorefrontPackPlan,
  lines: readonly PackLineValues[],
  version: number,
): PackStorefrontOrderFormValues {
  return {
    version,
    lines: lines.map((values, index) => {
      const planned = plan.lines[index];
      if (planned?.tracking === 'serial') {
        return {
          position: values.position,
          picks: [
            {
              batchId: '',
              quantity: plainQuantity(planned.quantity),
              serialNumbers: [...values.serials],
            },
          ],
        };
      }
      return {
        position: values.position,
        picks: values.picks.map((pick) => ({
          batchId: pick.batchId,
          quantity: pick.quantity.trim(),
          serialNumbers: [],
        })),
      };
    }),
  };
}

// The line's count under its picks: what was picked so far, and whether it is exactly the line.
// A box that is not a quantity yet counts as nothing, so the count never shows NaN while typing
export function pickedOf(
  values: PackLineValues,
  quantity: string,
): { picked: string; complete: boolean } {
  const picked = sumQuantity(
    values.picks.map((pick) => pick.quantity.trim()).filter((value) => isQuantity(value)),
  );
  // sumQuantity writes four decimals; the count shows what a person would write
  return { picked: plainQuantity(picked), complete: compareQuantity(picked, quantity) === 0 };
}

// ---------------------------------------------------------------------------------------------
// Step 28a: the order's parcels

// The order's parcels come oldest first (storefrontOrderSchema). The page shows the newest first:
// the one that matters now is on top, and an earlier failed one sits under it
export function parcelsNewestFirst(order: StorefrontOrder): StorefrontShipment[] {
  return [...order.shipments].reverse();
}

// The parcel on its way, if any. The database keeps at most one per order (28a.2's open_idx)
export function openParcel(order: StorefrontOrder): StorefrontShipment | null {
  return order.shipments.find((parcel) => isOpenShipment(parcel.status)) ?? null;
}

// "Needs attention" on the order's page, by the API's own rule for the list (parcelNeedsAttention):
// a packed order whose last parcel failed to book. "Book again" made a new parcel, so a failed one
// under a newer one no longer counts
export function parcelFailed(order: StorefrontOrder): StorefrontShipment | null {
  const last = order.shipments.at(-1);
  return order.status === 'packed' && last?.status === 'booking_failed' ? last : null;
}

// "Book courier": a packed order with no parcel on its way (none yet, or the last one failed or
// was cancelled). The API refuses the rest with storefront_order_not_bookable
export function canBook(order: StorefrontOrder): boolean {
  return order.status === 'packed' && openParcel(order) === null;
}

// ---------------------------------------------------------------------------------------------
// Step 28b: the parcel at the shopper's door

// The parcel the courier took to the door, by the API's own rule (cod-receipts.ts doorParcel): the
// newest one that is not still booking or failed (the courier never had it), not a cancelled
// booking, and not one received back. Delivered asks what its rider collected, and its COD receipt
// is the one the page talks about
export function doorParcel(order: StorefrontOrder): StorefrontShipment | null {
  const skip: readonly ShipmentStatus[] = ['booking', 'booking_failed', 'cancelled', 'returned'];
  return parcelsNewestFirst(order).find((parcel) => !skip.includes(parcel.status)) ?? null;
}

// Whether Delivered (and Record what came back) asks what the rider collected: only when a COD
// receipt will be made, so the parcel's account has a COD account and the rider had something to
// collect (an order paid online has codAmount 0)
export function asksCollected(parcel: StorefrontShipment | null): parcel is StorefrontShipment {
  return parcel !== null && parcel.account.hasCodAccount && !isZeroMoney(parcel.codAmount);
}

// What the amount box starts with: what the courier said the rider collected, else what the rider
// was to collect. Shown as the shop writes money ("538", "247.50"): the API keeps four decimals
export function collectedStart(parcel: StorefrontShipment): string {
  return plainMoney(parcel.collectedAmount ?? parcel.codAmount);
}

// "538.0000" → "538", "247.5000" → "247.50": what a person would type in a money box
export function plainMoney(amount: string): string {
  const [whole = '0', fraction = ''] = amount.split('.');
  const paisa = fraction.padEnd(2, '0').slice(0, 2);
  return paisa === '00' ? whole : `${whole}.${paisa}`;
}

// The three moves of a shipped order (approved with the mockup), and which one is the primary
// button: the one the newest parcel asks for. The courier said part of it came back → Record what
// came back; it is bringing it back (or says it is back) → Receive the return; else Mark delivered.
// A manual parcel never says, so the three are always there
export type DoorMove = 'cameBack' | 'receive' | 'deliver';

export function primaryDoorMove(order: StorefrontOrder): DoorMove {
  const status = order.shipments.at(-1)?.status;
  if (status === 'partly_delivered') return 'cameBack';
  if (status === 'returning' || status === 'returned') return 'receive';
  return 'deliver';
}

// A delivered parcel whose COD receipt could not be made (mine 14: the error sits on the parcel).
// The newest one: "Make the receipt" fixes one at a time
export function receiptFailed(order: StorefrontOrder): StorefrontShipment | null {
  return parcelsNewestFirst(order).find((parcel) => parcel.receiptError !== null) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Step 28a: the export for a courier's bulk upload (decision 19)

// The columns of Steadfast's bulk upload, in its own words, which the other couriers' panels take
// too. They stay English in a Bangla app: the courier's panel reads them, not a person
export const COURIER_CSV_COLUMNS = [
  'Invoice',
  'Name',
  'Address',
  'Phone',
  'Amount',
  'Note',
] as const;

// One CSV cell. Quoted when it holds a comma, a quote or a line break (an address often has all
// three), with its quotes doubled. A shopper typed the name and the address: one that starts with
// = + - or @ would run as a formula when the file is opened in Excel, so it gets a ' in front
// (OWASP's CSV injection advice). Only those two: a phone or an amount never starts that way, and
// a ' there would reach the courier's panel
function csvCell(value: string, typed = false): string {
  const safe = typed && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

// Found in 28a.7: the API answers money with 4 decimals ("538.0000"), and a courier's panel wants
// taka and paisa ("538.00"). Every shop amount is whole paisa (its prices, and a percent off rounds
// to the paisa), so the last two digits are always 0 and cutting them loses nothing
function paisaOf(amount: string): string {
  const [whole = '0', fraction = ''] = amount.split('.');
  return `${whole}.${fraction.padEnd(2, '0').slice(0, 2)}`;
}

// The whole file. note(row) is the rider's line ("3 items", in the reader's words; step 29d.7: with
// the delivery time the shopper picked, decision E4). CRLF, as RFC 4180 says, and a byte order mark
// first, so Excel reads a Bangla name as UTF-8, not as question marks. The amount with paisa and a
// dot (paisaOf): the courier's panel reads it
export function courierCsv(
  rows: readonly CourierExportRow[],
  note: (row: CourierExportRow) => string,
): string {
  const lines = [
    COURIER_CSV_COLUMNS.join(','),
    ...rows.map((row) =>
      [
        csvCell(row.invoice),
        csvCell(row.name, true),
        csvCell(row.address, true),
        csvCell(row.phone),
        csvCell(paisaOf(row.amount)),
        csvCell(note(row), true),
      ].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
