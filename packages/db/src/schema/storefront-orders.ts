import {
  SHOP_CART_MAX_LINES,
  SHOP_CART_MAX_QUANTITY,
  SHOP_COD_CHECKS,
  SHOP_CODE_SENDS,
  SHOP_CODE_TRIES,
  SHOP_ORDER_STATUSES,
  SHOP_PAYMENT_METHODS,
  type StorefrontImage,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { invoices } from './invoices.js';
import { productVariants } from './products.js';
import { deliveries, salesOrders } from './sales-documents.js';
import { salesReturns } from './sales-returns.js';
import { storefrontCoupons } from './storefront-coupons.js';
import { chatOrderDrafts } from './chat.js';
import { tenants } from './tenants.js';
import { units } from './units.js';
import { warehouses } from './warehouses.js';

// Step 27a: the shop's orders. A shopper's request, not an ERP document (system design §14.3):
// it may be fake or cancelled, so it lives apart from sales_orders, and step 27b makes the sales
// order only once the order is confirmed. The shop's server writes these tables as omnivo_shop
// (migration 0071), the ERP's screens (27b) as omnivo_app.

// A SHA-256 or HMAC-SHA256 in lower-case hex, as document_shares keeps its token's hash
const HASH_PATTERN = '^[0-9a-f]{64}$';

// Step 29d: a slot's hour, "18:00" (shopSlotHourSchema's rule, with [0-9] for \d)
const SLOT_HOUR_PATTERN = '^([01][0-9]|2[0-3]):00$';

// One order. It is "pending" while it waits for the phone code: then it has the code's columns and
// no number. The right code confirms it (decision 2): it gets its number and its tracking token,
// and the code's columns are emptied. A pending order is never kept: five wrong codes delete it at
// once, and the worker's sweep deletes the ones older than SHOP_ORDER_HOLD_MINUTES (decision 19)
export const storefrontOrders = pgTable(
  'storefront_orders',
  {
    id: baseColumns().id,
    // When the shopper pressed Confirm Order: the "Placed on" date and the first dot of the
    // timeline (shopOrderSchema.placedAt)
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    // The member who last changed it in the ERP (27b); NULL while only the shopper has
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // "W-000123", given at confirm (decision 20). NULL while pending
    orderNo: text('order_no'),
    status: text('status', { enum: SHOP_ORDER_STATUSES }).notNull().default('pending'),
    // The delivery details as the shopper typed them. The checkout's rules (shopOrderRequestSchema)
    // again in the checks below, so a row the API did not write is still one the courier can use
    customerName: text('customer_name').notNull(),
    // 11 digits, "01786120356": shopPhoneSchema's form. The SMS, the limits and /track compare it
    // as it is, so one phone is always written one way
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    // The zone the shopper picked, with its name and charge as they were. Copies: the tenant may
    // rename or remove a zone later, and the order must still say where it goes and what it cost
    zoneId: text('zone_id').notNull(),
    zoneName: text('zone_name').notNull(),
    paymentMethod: text('payment_method', { enum: SHOP_PAYMENT_METHODS }).notNull(),
    // The server's own sums, never the browser's (system design §14.4). discount is what the
    // coupon took off the items (shopCouponDiscount), '0' without one
    subtotal: numeric('subtotal', { precision: 19, scale: 4 }).notNull(),
    discount: numeric('discount', { precision: 19, scale: 4 }).notNull().default('0'),
    // Step 27c: the coupon the order was placed with, and its code as the shopper typed it (upper
    // case). Both or neither; the foreign key below names the pair, so the code is the coupon's
    couponId: uuid('coupon_id'),
    couponCode: text('coupon_code'),
    deliveryCharge: numeric('delivery_charge', { precision: 19, scale: 4 }).notNull(),
    total: numeric('total', { precision: 19, scale: 4 }).notNull(),
    // The browser's token, kept in its httpOnly cookie (decision 16). Only its SHA-256 is here:
    // a leaked database dump cannot be turned back into cookies that open the orders
    orderTokenHash: text('order_token_hash').notNull(),
    // The tracking link's token (decision 9), made at confirm and sent by SMS. NULL while pending
    trackingTokenHash: text('tracking_token_hash'),
    // The phone code (decision 7), only while pending. The hash is an HMAC with the API's own key
    // over the order's id and the code: with a plain SHA-256, a leaked dump would give the code
    // back after a million tries, which takes a laptop a second
    codeHash: text('code_hash'),
    // When the code stops working (SHOP_CODE_VALID_MINUTES after it was sent)
    codeExpiresAt: timestamp('code_expires_at', { withTimezone: true }),
    // When the last code was sent: "Resend code" opens SHOP_CODE_RESEND_SECONDS after it
    codeSentAt: timestamp('code_sent_at', { withTimezone: true }),
    // How many codes were sent (1 to SHOP_CODE_SENDS), and how many wrong ones may still come
    codeSends: smallint('code_sends'),
    codeTriesLeft: smallint('code_tries_left'),
    // When each step happened: the order's history (shopOrderSchema.history) is read from these,
    // so there is no table of events to keep in step with the status
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    packedAt: timestamp('packed_at', { withTimezone: true }),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    // Step 27b: the ERP documents the order made, each NULL until its step. The link lives here
    // and not on the documents: a sales order or a challan does not need to know it came from the
    // shop, and the sales tables stay as every other sale writes them. The sales order (and its
    // customer) is made by the confirm event's handler (decision 1)
    salesOrderId: uuid('sales_order_id'),
    // The posted challan made at Packed (decision 5)
    deliveryId: uuid('delivery_id'),
    // The posted invoice made at Delivered (decision 7)
    invoiceId: uuid('invoice_id'),
    // The posted sales return made when a packed order is cancelled (decision 8). Step 28b: also
    // what came back of a partly delivered order (before its invoice) and a returned one's
    salesReturnId: uuid('sales_return_id'),
    // Why the handler could not make the sales order (decision 16): an error code
    // ("sales_variant_archived"), never a message. The page shows it with t('errors.…')
    documentError: text('document_error'),
    // What the member typed when cancelling, for the staff only (decision 19)
    cancelReason: text('cancel_reason'),
    // Step 29d (delivery_slots): the slot the shopper picked, copied when the order is placed, so
    // a slot the tenant changes or deletes later never changes an old order. The shop's local day
    // and the hours ("18:00", "20:00"), not a label: every screen says it in its own language
    // ("Tue 8 Dec, 6 – 8 pm", "মঙ্গল ৮ ডিসে, সন্ধ্যা ৬টা – রাত ৮টা"). NULL = no slot (a zone
    // without slots, or a design without them)
    deliverySlotDate: date('delivery_slot_date', { mode: 'string' }),
    deliverySlotFrom: text('delivery_slot_from'),
    deliverySlotTo: text('delivery_slot_to'),
    // The moment the slot stopped taking orders (its start minus its cut-off, in the shop's time
    // zone), worked out by the API when the order is placed. An online order whose payment comes
    // after it keeps its slot (decision E6), and the ERP shows it as late: confirmed_at >
    // delivery_slot_closes_at. Copied for the hours' reason: the cut-off may change later
    deliverySlotClosesAt: timestamp('delivery_slot_closes_at', { withTimezone: true }),
    // Step 34a: the check a Cash on Delivery order was placed with, copied at confirm, so a later
    // change of the shop's setting never moves an old order. NULL: pending, paid online, or
    // confirmed before 34a (then always by the phone code). 'call' with no called_at is an order
    // that waits for a member's call
    codCheck: text('cod_check', { enum: SHOP_COD_CHECKS }),
    // "Confirmed by phone": when, and the member who called. No FK to users, like updated_by
    calledAt: timestamp('called_at', { withTimezone: true }),
    calledBy: uuid('called_by'),
    // Step 35a: the shopper's account the order is in; NULL for a guest's. Its FK, (tenant_id,
    // shopper_id) with ON DELETE SET NULL of this one column, is in migration 0118: drizzle cannot
    // write a column list after SET NULL. Deleting an account keeps the order for the books (A4)
    shopperId: uuid('shopper_id'),
    // true: the shopper added it by its number and phone (decision A2), so their account shows it
    // without the name, the phone and the address, as /track does
    shopperAdded: boolean('shopper_added').notNull().default(false),
    // Step 44b: the chat draft the order was placed from; NULL = the shop's checkout. Unique, so one
    // draft can never become two orders, whatever crashes in between
    chatDraftId: uuid('chat_draft_id'),
  },
  (table) => [
    // The target of the lines' and the holds' FKs. A constraint, not a uniqueIndex like the other
    // tables' (tenant_id, id): drizzle writes a constraint inside CREATE TABLE, but an index after
    // every ALTER TABLE … ADD FOREIGN KEY, and Postgres refuses an FK whose target has no unique
    // index yet (42830). The lines and the holds are in the same migration, so the order matters
    unique('storefront_orders_tenant_id_key').on(table.tenantId, table.id),
    // One number, one order, in each shop. NULLs (pending orders) never collide
    uniqueIndex('storefront_orders_order_no_idx').on(table.tenantId, table.orderNo),
    // The cookie's and the link's lookups. A token is 128 random bits, so two orders never share
    // one; unique all the same, so a bug that wrote one twice fails here instead of opening
    // another person's order
    uniqueIndex('storefront_orders_order_token_idx').on(table.tenantId, table.orderTokenHash),
    uniqueIndex('storefront_orders_tracking_token_idx')
      .on(table.tenantId, table.trackingTokenHash)
      .where(sql`${table.trackingTokenHash} IS NOT NULL`),
    // The worker's sweep looks for old pending orders in EVERY workspace, so this index does not
    // start with tenant_id, like the outbox's. Partial: only the few pending rows are in it
    index('storefront_orders_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    check(
      'storefront_orders_order_no_check',
      sql`${table.orderNo} IS NULL OR ${table.orderNo} ~ '^W-[0-9]{6,9}$'`,
    ),
    check('storefront_orders_phone_check', sql`${table.phone} ~ '^01[3-9][0-9]{8}$'`),
    check(
      'storefront_orders_text_check',
      sql`char_length(${table.customerName}) BETWEEN 1 AND 80
        AND char_length(${table.address}) BETWEEN 10 AND 300
        AND char_length(${table.zoneId}) BETWEEN 1 AND 32
        AND char_length(${table.zoneName}) >= 1`,
    ),
    // The bill adds up: the total is what the courier collects, so it must be the parts' sum
    check(
      'storefront_orders_amounts_check',
      sql`${table.subtotal} > 0 AND ${table.discount} >= 0 AND ${table.discount} <= ${table.subtotal}
        AND ${table.deliveryCharge} >= 0
        AND ${table.total} = ${table.subtotal} - ${table.discount} + ${table.deliveryCharge}`,
    ),
    check(
      'storefront_orders_hashes_check',
      sql`${table.orderTokenHash} ~ '${sql.raw(HASH_PATTERN)}'
        AND (${table.trackingTokenHash} IS NULL OR ${table.trackingTokenHash} ~ '${sql.raw(HASH_PATTERN)}')
        AND (${table.codeHash} IS NULL OR ${table.codeHash} ~ '${sql.raw(HASH_PATTERN)}')`,
    ),
    // Two exact cases. Pending: no number, no tracking token, no confirmed_at, and every code
    // column when it waits for its phone code (Cash on Delivery), none when it waits for its
    // payment (step 27d: an online order skips the code). Anything after it: no code column and
    // all three of the others. So a confirmed order can never still answer a code, and a pending
    // one can never be tracked
    check(
      'storefront_orders_pending_check',
      sql`(${table.status} = 'pending'
          AND num_nonnulls(${table.codeHash}, ${table.codeExpiresAt}, ${table.codeSentAt}, ${table.codeSends}, ${table.codeTriesLeft})
            = CASE ${table.paymentMethod} WHEN 'cod' THEN 5 ELSE 0 END
          AND num_nonnulls(${table.orderNo}, ${table.trackingTokenHash}, ${table.confirmedAt}) = 0)
        OR (${table.status} <> 'pending'
          AND num_nonnulls(${table.codeHash}, ${table.codeExpiresAt}, ${table.codeSentAt}, ${table.codeSends}, ${table.codeTriesLeft}) = 0
          AND num_nonnulls(${table.orderNo}, ${table.trackingTokenHash}, ${table.confirmedAt}) = 3)`,
    ),
    // The code's counts stay inside the contract's rules. SHOP_CODE_TRIES wrong codes delete the
    // order, so a pending row has at least one try left
    check(
      'storefront_orders_code_check',
      sql`${table.codeSends} IS NULL OR (
        ${table.codeSends} BETWEEN 1 AND ${sql.raw(String(SHOP_CODE_SENDS))}
        AND ${table.codeTriesLeft} BETWEEN 1 AND ${sql.raw(String(SHOP_CODE_TRIES))}
        AND ${table.codeExpiresAt} > ${table.codeSentAt})`,
    ),
    // The time of the status the order is in is always known, and the two ends (cancelled,
    // returned) only on an order that ended that way. Which step may follow which is the API's
    // rule (27b), not the database's: a parcel can come back before or after it was delivered
    check(
      'storefront_orders_steps_check',
      sql`CASE ${table.status}
          WHEN 'packed' THEN ${table.packedAt} IS NOT NULL
          WHEN 'shipped' THEN ${table.shippedAt} IS NOT NULL
          WHEN 'delivered' THEN ${table.deliveredAt} IS NOT NULL
          ELSE true END
        AND (${table.status} = 'cancelled') = (${table.cancelledAt} IS NOT NULL)
        AND (${table.status} = 'returned') = (${table.returnedAt} IS NOT NULL)`,
    ),
    // Step 29d: the slot's four columns go together, and its hours are whole hours, in order on
    // one day (storefrontSlotInputSchema's rule). "HH:00" strings sort in time order, so < works
    // on text
    check(
      'storefront_orders_slot_check',
      sql`num_nonnulls(${table.deliverySlotDate}, ${table.deliverySlotFrom}, ${table.deliverySlotTo}, ${table.deliverySlotClosesAt}) IN (0, 4)
        AND (${table.deliverySlotFrom} IS NULL OR (
          ${table.deliverySlotFrom} ~ '${sql.raw(SLOT_HOUR_PATTERN)}'
          AND ${table.deliverySlotTo} ~ '${sql.raw(SLOT_HOUR_PATTERN)}'
          AND ${table.deliverySlotFrom} < ${table.deliverySlotTo}))`,
    ),
    // Step 29d: a slot's capacity (decision E5) is a count of one shop's orders for one day and
    // hour, made inside every order's transaction. Partial: most orders have no slot, and the
    // index then holds only the ones that do
    index('storefront_orders_slot_idx')
      .on(table.tenantId, table.deliverySlotDate, table.deliverySlotFrom)
      .where(sql`${table.deliverySlotDate} IS NOT NULL`),
    // Step 27b: the list's tabs ("New" = confirmed) and the nav's count, newest first. Partial:
    // the ERP never shows a pending order (decision 13), and the pending ones come and go
    index('storefront_orders_list_idx')
      .on(table.tenantId, table.status, table.confirmedAt.desc())
      .where(sql`${table.status} <> 'pending'`),
    // Step 34a: this phone's other orders, read on every order page (decision S4)
    index('storefront_orders_phone_idx')
      .on(table.tenantId, table.phone)
      .where(sql`${table.status} <> 'pending'`),
    // Step 35a: an account's orders, newest first (the id breaks a tie). Partial: most are guests'
    index('storefront_orders_shopper_idx')
      .on(table.tenantId, table.shopperId, table.createdAt.desc(), table.id.desc())
      .where(sql`${table.shopperId} IS NOT NULL`),
    uniqueIndex('storefront_orders_chat_draft_idx')
      .on(table.tenantId, table.chatDraftId)
      .where(sql`${table.chatDraftId} IS NOT NULL`),
    foreignKey({
      name: 'storefront_orders_chat_draft_fk',
      columns: [table.tenantId, table.chatDraftId],
      foreignColumns: [chatOrderDrafts.tenantId, chatOrderDrafts.id],
    }),
    // Step 34a: only a confirmed Cash on Delivery order has a check, and only the call has a caller.
    // IS NOT DISTINCT FROM, because a CHECK that comes out NULL passes
    check(
      'storefront_orders_cod_check_check',
      sql`(${table.codCheck} IS NULL OR (${table.paymentMethod} = 'cod' AND ${table.status} <> 'pending'
          AND ${table.codCheck} IN (${sql.raw(SHOP_COD_CHECKS.map((c) => `'${c}'`).join(', '))})))
        AND (${table.calledAt} IS NULL OR ${table.codCheck} IS NOT DISTINCT FROM 'call')
        AND (${table.calledBy} IS NULL OR ${table.calledAt} IS NOT NULL)`,
    ),
    // Step 34a (decisions S1 and S2): until the call, the order is a wish. It has no sales order and
    // can only be cancelled, whatever code tries to move it
    check(
      'storefront_orders_call_first_check',
      sql`${table.codCheck} IS DISTINCT FROM 'call' OR ${table.calledAt} IS NOT NULL
        OR (${table.status} IN ('confirmed', 'cancelled')
          AND num_nonnulls(${table.salesOrderId}, ${table.documentError}) = 0)`,
    ),
    // One document belongs to one order. 27b.3 writes each link once; unique all the same, so a
    // bug that linked one challan to two orders fails here instead of packing one parcel twice
    uniqueIndex('storefront_orders_sales_order_idx')
      .on(table.tenantId, table.salesOrderId)
      .where(sql`${table.salesOrderId} IS NOT NULL`),
    uniqueIndex('storefront_orders_delivery_idx')
      .on(table.tenantId, table.deliveryId)
      .where(sql`${table.deliveryId} IS NOT NULL`),
    uniqueIndex('storefront_orders_invoice_idx')
      .on(table.tenantId, table.invoiceId)
      .where(sql`${table.invoiceId} IS NOT NULL`),
    uniqueIndex('storefront_orders_sales_return_idx')
      .on(table.tenantId, table.salesReturnId)
      .where(sql`${table.salesReturnId} IS NOT NULL`),
    // Documents of this workspace. No ON DELETE: a posted document is never deleted, and the
    // sales order is made confirmed, so it is never a draft that could be
    foreignKey({
      name: 'storefront_orders_sales_order_fk',
      columns: [table.tenantId, table.salesOrderId],
      foreignColumns: [salesOrders.tenantId, salesOrders.id],
    }),
    foreignKey({
      name: 'storefront_orders_delivery_fk',
      columns: [table.tenantId, table.deliveryId],
      foreignColumns: [deliveries.tenantId, deliveries.id],
    }),
    foreignKey({
      name: 'storefront_orders_invoice_fk',
      columns: [table.tenantId, table.invoiceId],
      foreignColumns: [invoices.tenantId, invoices.id],
    }),
    foreignKey({
      name: 'storefront_orders_sales_return_fk',
      columns: [table.tenantId, table.salesReturnId],
      foreignColumns: [salesReturns.tenantId, salesReturns.id],
    }),
    // Each document comes after the one it is made from, and at its step: a challan only with a
    // sales order, an invoice and a return only with a challan. Packed, Shipped and Delivered
    // always have their challan, Delivered its invoice, and a cancel after Packed its return. A
    // pending order has none of them: omnivo_shop may INSERT whole rows, and this keeps it from
    // placing an order that points at a sales order. Step 28b: a return also on a partly
    // delivered order (Delivered, decision 6) and always on a Returned one, which has no invoice
    // (decision 7): the whole challan came back, so nothing was billed. A return after the
    // invoice is a credit note (15d), not this column
    check(
      'storefront_orders_documents_check',
      sql`(${table.deliveryId} IS NULL OR ${table.salesOrderId} IS NOT NULL)
        AND (${table.invoiceId} IS NULL OR ${table.deliveryId} IS NOT NULL)
        AND (${table.salesReturnId} IS NULL OR (${table.deliveryId} IS NOT NULL
          AND ${table.status} IN ('cancelled', 'delivered', 'returned')))
        AND (${table.status} <> 'returned' OR (${table.salesReturnId} IS NOT NULL AND ${table.invoiceId} IS NULL))
        AND (${table.status} NOT IN ('packed', 'shipped', 'delivered') OR ${table.deliveryId} IS NOT NULL)
        AND (${table.status} <> 'delivered' OR ${table.invoiceId} IS NOT NULL)
        AND (${table.status} <> 'cancelled' OR ${table.packedAt} IS NULL OR ${table.salesReturnId} IS NOT NULL)
        AND (${table.status} <> 'pending' OR num_nonnulls(${table.salesOrderId}, ${table.documentError}) = 0)`,
    ),
    // An error code in snake_case, and only while there is no sales order: once the retry made
    // it, the error is out of date. The pattern keeps a bug from storing an exception's message,
    // which the page would then show to the staff as it is
    check(
      'storefront_orders_document_error_check',
      sql`${table.documentError} IS NULL OR (${table.salesOrderId} IS NULL
        AND ${table.documentError} ~ '^[a-z][a-z0-9_]{0,63}$')`,
    ),
    // The reason belongs to a cancelled order, 1 to 200 characters (cancelStorefrontOrderInputSchema)
    check(
      'storefront_orders_cancel_reason_check',
      sql`${table.cancelReason} IS NULL OR (${table.status} = 'cancelled'
        AND char_length(${table.cancelReason}) BETWEEN 1 AND 200)`,
    ),
    // Step 27c: the coupon of this workspace, with the code it has. MATCH SIMPLE skips the key when
    // either column is NULL, so the check below makes it both or neither. No ON DELETE (a coupon is
    // archived, never deleted) and no ON UPDATE: while an order points at it, the code cannot
    // change, which 0074's guard says first, with a name the API can answer by
    foreignKey({
      name: 'storefront_orders_coupon_fk',
      columns: [table.tenantId, table.couponId, table.couponCode],
      foreignColumns: [storefrontCoupons.tenantId, storefrontCoupons.id, storefrontCoupons.code],
    }),
    // No coupon, no discount. A coupon may still take ৳0 off: 1% of ৳0.40 is less than a paisa
    check(
      'storefront_orders_coupon_check',
      sql`(${table.couponId} IS NULL) = (${table.couponCode} IS NULL)
        AND (${table.couponId} IS NOT NULL OR ${table.discount} = 0)`,
    ),
    // How many orders hold a use of a coupon (storefront_coupon_uses() in 0074): the quote asks it
    // for every cart with a code, so it reads this index and not the orders. Partial: most orders
    // have no coupon
    index('storefront_orders_coupon_idx')
      .on(table.tenantId, table.couponId, table.status, table.createdAt)
      .where(sql`${table.couponId} IS NOT NULL`),
  ],
);

// What was bought, priced at the moment of the order. Copies of the listing (its name, link name,
// pack size and first photo), because the listing may change or go, and the order must still say
// what it was (shopOrderSchema's lines). Written once with the order, never changed.
export const storefrontOrderLines = pgTable(
  'storefront_order_lines',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    orderId: uuid('order_id').notNull(),
    // 1 = the cart's first line, so the order page lists them as the cart did
    position: smallint('position').notNull(),
    // The listing it came from, as a copy with no FK (decision 21): an FK would stop the tenant
    // from deleting a listing that was ever ordered, and the order needs only its id and words
    listingId: uuid('listing_id').notNull(),
    // The stock item. A real FK: 27b's sales order and challan need it, and a product that was
    // ordered cannot be deleted (it is archived instead), like every other document line
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    packSize: text('pack_size').notNull(),
    // Step 46: the product's country then (ISO alpha-2). NULL = not said, or ordered before step 46
    originCountry: text('origin_country'),
    // The listing's first photo then (StorefrontImage: id and alt text)
    image: jsonb('image').$type<StorefrontImage>().notNull(),
    // In the listing's unit: pieces, or packs when unit_id is set (step 43)
    quantity: integer('quantity').notNull(),
    // Step 43: the pack that was ordered, and how many base units one held then (a product's pack
    // may change later). NULL and 1 = the base unit, as on every line before step 43
    unitId: uuid('unit_id'),
    factor: numeric('factor', { precision: 19, scale: 6 }).notNull().default('1'),
    // The two units' names then, for the shop's order page ("2 box (84 Piece)"). Set with unit_id
    unitName: text('unit_name'),
    baseUnitName: text('base_unit_name'),
    unitPrice: numeric('unit_price', { precision: 19, scale: 4 }).notNull(),
    lineTotal: numeric('line_total', { precision: 19, scale: 4 }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'storefront_order_lines_pkey',
      columns: [table.tenantId, table.orderId, table.position],
    }),
    // A cart has each listing once (cartLinesSchema), so an order does too
    uniqueIndex('storefront_order_lines_listing_idx').on(
      table.tenantId,
      table.orderId,
      table.listingId,
    ),
    // A pending order's lines go with it
    foreignKey({
      name: 'storefront_order_lines_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [storefrontOrders.tenantId, storefrontOrders.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'storefront_order_lines_variant_fk',
      columns: [table.tenantId, table.productId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.productId, productVariants.id],
    }),
    foreignKey({
      name: 'storefront_order_lines_unit_fk',
      columns: [table.tenantId, table.unitId],
      foreignColumns: [units.tenantId, units.id],
    }),
    // A pack has its names; the base unit has none and a factor of 1
    check(
      'storefront_order_lines_unit_check',
      sql`${table.factor} > 0
        AND (${table.unitId} IS NULL) = (${table.unitName} IS NULL)
        AND (${table.unitId} IS NULL) = (${table.baseUnitName} IS NULL)
        AND (${table.unitId} IS NOT NULL OR ${table.factor} = 1)`,
    ),
    check(
      'storefront_order_lines_position_check',
      sql`${table.position} BETWEEN 1 AND ${sql.raw(String(SHOP_CART_MAX_LINES))}`,
    ),
    check(
      'storefront_order_lines_quantity_check',
      sql`${table.quantity} BETWEEN 1 AND ${sql.raw(String(SHOP_CART_MAX_QUANTITY))}`,
    ),
    check(
      'storefront_order_lines_amounts_check',
      sql`${table.unitPrice} > 0 AND ${table.lineTotal} > 0`,
    ),
    check(
      'storefront_order_lines_text_check',
      sql`char_length(${table.slug}) >= 1 AND char_length(${table.name}) >= 1 AND jsonb_typeof(${table.image}) = 'object'`,
    ),
  ],
);

// The stock an order holds (decision 6). The shop shows what is on hand in its warehouse minus
// what is held there, so the last piece is sold once. A pending order's hold ends at expires_at
// (SHOP_ORDER_HOLD_MINUTES after the order); confirm sets it to NULL, and the hold then lasts
// until 27b's challan takes the stock out for real. Its own table, not a column on the lines:
// omnivo_public reads it to count what is free, and it holds no name, phone or address.
export const storefrontStockHolds = pgTable(
  'storefront_stock_holds',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    orderId: uuid('order_id').notNull(),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    // The shop's warehouse when the order was placed. A copy: if the tenant picks another
    // warehouse later, an order already confirmed is still picked where its stock was held
    warehouseId: uuid('warehouse_id').notNull(),
    // In the base unit, like stock_balances.quantity, so the two subtract with no conversion
    quantity: numeric('quantity', { precision: 19, scale: 4 }).notNull(),
    // NULL = held until the challan (a confirmed order)
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    // One hold per variant per order: a piece line and a pack line of one variant (step 43) are
    // summed into one hold
    primaryKey({
      name: 'storefront_stock_holds_pkey',
      columns: [table.tenantId, table.orderId, table.variantId],
    }),
    // "How much of this variant is held in this warehouse": the shop's cards, the quote and every
    // order placed read this sum
    index('storefront_stock_holds_variant_idx').on(
      table.tenantId,
      table.warehouseId,
      table.variantId,
    ),
    // A dropped order frees its stock in the same statement
    foreignKey({
      name: 'storefront_stock_holds_order_fk',
      columns: [table.tenantId, table.orderId],
      foreignColumns: [storefrontOrders.tenantId, storefrontOrders.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'storefront_stock_holds_variant_fk',
      columns: [table.tenantId, table.productId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.productId, productVariants.id],
    }),
    foreignKey({
      name: 'storefront_stock_holds_warehouse_fk',
      columns: [table.tenantId, table.warehouseId],
      foreignColumns: [warehouses.tenantId, warehouses.id],
    }),
    check('storefront_stock_holds_quantity_check', sql`${table.quantity} > 0`),
  ],
);

// The last order number each shop gave (decision 20). Not number_series: a tenant may change an
// ERP document's prefix and year in Settings → Numbering, but the shop's /track form and links
// read "W-" and digits only (shopOrderNoSchema). Not a SEQUENCE either, for number_series'
// reason: a sequence does not roll back, and a confirm that failed would leave a gap. The row
// goes up inside the confirm's own transaction, and its row lock puts two confirms in a line.
export const storefrontOrderCounters = pgTable(
  'storefront_order_counters',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id),
    lastValue: integer('last_value').notNull(),
  },
  (table) => [
    // W- and 6 to 9 digits: the number after 999,999,999 could not be written
    check('storefront_order_counters_value_check', sql`${table.lastValue} BETWEEN 1 AND 999999999`),
  ],
);
