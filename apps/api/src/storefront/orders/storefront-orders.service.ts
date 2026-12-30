import { Inject, Injectable } from '@nestjs/common';
import {
  billableQuantity,
  type BookShipmentInput,
  compareQuantity,
  type DeliverStorefrontOrderInput,
  type CourierChoices,
  type CourierExport,
  type DocumentRef,
  type ErrorCode,
  isErrorCode,
  type PackStorefrontOrderInput,
  type PartlyDeliverStorefrontOrderInput,
  type ReturnStorefrontOrderInput,
  type ShipmentStatus,
  type ShopOrderEmails,
  type StorefrontOrder,
  type StorefrontOrderCounts,
  type StorefrontOrderPage,
  type storefrontOrderQuerySchema,
  STOREFRONT_ORDER_SORTS,
  type StorefrontOrderSort,
  type StorefrontOrderStatus,
  type StorefrontOrderSummary,
  type StorefrontPackPlan,
  type StorefrontReturnPlan,
  storefrontImageSchema,
  sumQuantity,
  subtractQuantity,
} from '@omnivo/contracts';
import {
  batches,
  deliveries,
  deliveryLines,
  invoices,
  memberships,
  parties,
  products,
  productVariants,
  receipts,
  salesOrders,
  salesOrderLines,
  salesReturns,
  stockBalances,
  chatOrderDrafts,
  courierAccounts,
  storefrontImages,
  storefrontOrderLines,
  storefrontOrders,
  storefrontPayments,
  storefrontSettings,
  storefrontShipments,
  storefrontStockHolds,
  units,
  users,
  warehouses,
} from '@omnivo/db';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import { audit, created } from '../../common/audit/audit.js';
import { containsPattern } from '../../common/db/search.js';
import { AppError, notFound, versionConflict } from '../../common/http/app-error.js';
import { decodeCursor, toPage } from '../../common/pagination/cursor.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { DeliveriesService } from '../../sales/deliveries.service.js';
import { SalesOrdersService } from '../../sales/sales-orders.service.js';
import { SalesReturnsService } from '../../sales/sales-returns.service.js';
import { cancelledSms, confirmedSms, returnedSms } from '../../sms/shop-sms.js';
import { SmsQueue } from '../../sms/sms-queue.js';
import { isoText } from '../listing-sql.js';
import { shopAddressOf } from '../domains/own-domain.js';
import { shopImage } from '../media.js';
import { shopUrl } from '../shop-url.js';
import {
  lockOrder,
  moveOrder,
  orderLinesOf,
  refuseBeforeCall,
  salesOrderLinesOf,
  salesOrderOf,
  ShopOrderMoves,
  shopToday,
  stepInvalid,
} from './order-moves.js';
import { baseQuantityOf } from './pack-lines.js';
import { codAmountOf, erpSlotOf, historyOf, type OrderRow, waitsForCall } from './order-view.js';
import { newToken, tokenHash } from './order-secrets.js';
import { ShopCodReceipts } from '../shipping/cod-receipts.js';
import {
  cancelShipments,
  courierChoicesOf,
  courierExportRows,
  followOrder,
  memberEvent,
  newestParcelStatus,
  parcelNeedsAttention,
  retryShipment,
  shipmentsOf,
  startShipment,
} from '../shipping/shipments.js';
import { ShopPaymentReceipts } from './payment-receipts.js';
import { ShopSalesOrderMaker } from './sales-order-maker.js';

type Query = z.output<typeof storefrontOrderQuerySchema>;

// The pieces in an order, for "3 items" on a phone's card. By the table's name: inside the
// subquery a bare "id" would be the line's
// Step 43: the unit a pack line was ordered in, beside its product's base unit (`units`)
const packUnits = alias(units, 'pack_units');

const itemCount = sql<number>`(
  SELECT coalesce(sum(l.quantity), 0)::int FROM storefront_order_lines l
   WHERE l.tenant_id = storefront_orders.tenant_id AND l.order_id = storefront_orders.id
)`;

// Each sort's key, like the catalog's (listings.service.ts): the key's text goes into the cursor,
// ties go by id so the order is total. "confirmed" uses the microseconds (isoText): two orders
// confirmed in one millisecond are not skipped by a cursor. A Record, so a new sort without its
// line here does not compile
const SORTS: Record<
  StorefrontOrderSort,
  { key: SQL; text: SQL; desc: boolean; valid: (key: string) => boolean }
> = {
  '-confirmed': {
    key: sql`${storefrontOrders.confirmedAt}`,
    text: isoText(sql`${storefrontOrders.confirmedAt}`),
    desc: true,
    valid: (key) => !Number.isNaN(Date.parse(key)),
  },
  confirmed: {
    key: sql`${storefrontOrders.confirmedAt}`,
    text: isoText(sql`${storefrontOrders.confirmedAt}`),
    desc: false,
    valid: (key) => !Number.isNaN(Date.parse(key)),
  },
  '-total': {
    key: sql`${storefrontOrders.total}`,
    text: sql`${storefrontOrders.total}::text`,
    desc: true,
    valid: (key) => /^\d{1,15}(?:\.\d{1,4})?$/.test(key),
  },
  total: {
    key: sql`${storefrontOrders.total}`,
    text: sql`${storefrontOrders.total}::text`,
    desc: false,
    valid: (key) => /^\d{1,15}(?:\.\d{1,4})?$/.test(key),
  },
};

// [sort, key, id]: the sort is in it, so a cursor of one order sent with another is refused
const cursorSchema = z.tuple([z.enum(STOREFRONT_ORDER_SORTS), z.string().max(40), z.uuid()]);

function invalidCursor(): AppError {
  return new AppError(400, 'invalid_cursor', 'The cursor is not valid for this list.');
}

// The statuses the ERP shows (decision 13). The routes never read a pending order (their WHERE
// says status <> 'pending'), so one here is a bug, and a loud one
function erpStatus(order: OrderRow): StorefrontOrderStatus {
  const { status } = order;
  if (status === 'pending') throw new Error(`Order ${order.id} is still pending`);
  return status;
}

function confirmedAtOf(order: OrderRow): Date {
  if (order.confirmedAt === null) throw new Error(`Order ${order.id} has no confirmed_at`);
  return order.confirmedAt;
}

function numberOf(order: OrderRow): string {
  if (order.orderNo === null) throw new Error(`Order ${order.id} has no number`);
  return order.orderNo;
}

// Step 28a: parcelAttention is the parcel's half of "Needs attention" (its last booking failed),
// worked out by the caller: in SQL for the list, from the parcels for the order page. Step 28b:
// parcelStatus, the newest parcel's status (or null), the same way
function summaryOf(
  order: OrderRow,
  items: number,
  parcelAttention: boolean,
  parcelStatus: ShipmentStatus | null,
): StorefrontOrderSummary {
  return {
    id: order.id,
    orderNo: numberOf(order),
    status: erpStatus(order),
    placedAt: order.createdAt.toISOString(),
    confirmedAt: confirmedAtOf(order).toISOString(),
    customerName: order.customerName,
    phone: order.phone,
    zoneName: order.zoneName,
    paymentMethod: order.paymentMethod,
    itemCount: items,
    total: order.total,
    needsAttention: order.documentError !== null || parcelAttention,
    parcelStatus,
    waitsForCall: waitsForCall(order),
  };
}

// The challan's own errors name its lines (lines.0, lines.1 …); Packed's dialog has the order's
// lines, each split into picks. `at` maps each challan line to its line and pick, so a stock
// error ("only 2 left in this batch") shows under the pick that asked for too much. Like
// onInvoiceLines in invoices.service.ts
function onPicks(error: unknown, at: readonly { line: number; pick: number }[]): never {
  if (!(error instanceof AppError) || error.options.fieldErrors === undefined) throw error;
  const fieldErrors = Object.fromEntries(
    Object.entries(error.options.fieldErrors).map(([path, codes]) => {
      const match = /^lines\.(\d+)\.(.+)$/.exec(path);
      const where = match === null ? undefined : at[Number(match[1])];
      const field = match?.[2];
      return [
        where === undefined || field === undefined
          ? path
          : `lines.${String(where.line)}.picks.${String(where.pick)}.${field}`,
        codes,
      ];
    }),
  );
  throw new AppError(error.status, error.code, error.message, { ...error.options, fieldErrors });
}

function linesError(code: ErrorCode, fieldErrors: Record<string, ErrorCode[]>): AppError {
  return new AppError(409, code, 'Some lines cannot be packed. Check the highlighted fields.', {
    fieldErrors,
  });
}

// Step 27b: the shop's orders in the ERP (Storefront → Shop orders). Reading needs
// storefront.order.read, every move storefront.order.manage (the contract's routes say which;
// the guard checks it). A move makes its ERP documents with the sales services' own code, in one
// transaction with the order's new status (decisions 5, 7, 8), so the documents and the status
// never disagree. No sales.* permission is asked (decision 9): the services check none themselves,
// and the routes that would are not called. Every move locks the order first (FOR UPDATE), then the
// documents; the handler that makes the sales order takes the same lock first, so the two take
// turns instead of waiting for each other in a circle.
@Injectable()
export class StorefrontOrdersService {
  private readonly mediaUrl: string;

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    private readonly maker: ShopSalesOrderMaker,
    private readonly salesOrders: SalesOrdersService,
    private readonly deliveries: DeliveriesService,
    private readonly salesReturns: SalesReturnsService,
    private readonly sms: SmsQueue,
    private readonly paymentReceipts: ShopPaymentReceipts,
    private readonly moves: ShopOrderMoves,
    private readonly codReceipts: ShopCodReceipts,
  ) {
    this.mediaUrl = config.storefront.mediaUrl;
  }

  // Step 37 (M2): the signed-in member's own choice in this workspace. Always the row of the token's
  // user: the body never names a person, so nobody can turn off a colleague's emails
  async orderEmails(): Promise<ShopOrderEmails> {
    const { userId } = currentPrincipal();
    return this.withTenant(async (tx) => {
      const [row] = await tx
        .select({ on: memberships.shopOrderEmails })
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, getTenantId()),
            eq(memberships.userId, userId),
            isNull(memberships.deletedAt),
          ),
        );
      // The guard let the request in, so the membership is there; a removal in the same second is
      // the only way to miss it
      if (row === undefined) throw notFound('Membership');
      return row;
    });
  }

  async setOrderEmails(input: ShopOrderEmails): Promise<ShopOrderEmails> {
    const { userId } = currentPrincipal();
    return this.withTenant(async (tx) => {
      const [row] = await tx
        .update(memberships)
        .set({ shopOrderEmails: input.on, updatedBy: userId })
        .where(
          and(
            eq(memberships.tenantId, getTenantId()),
            eq(memberships.userId, userId),
            isNull(memberships.deletedAt),
          ),
        )
        .returning({ on: memberships.shopOrderEmails });
      if (row === undefined) throw notFound('Membership');
      return row;
    });
  }

  list(q: Query): Promise<StorefrontOrderPage> {
    const sort = SORTS[q.sort];
    return this.withTenant(async (tx) => {
      const filters: SQL[] = [
        eq(storefrontOrders.tenantId, getTenantId()),
        q.view === 'all'
          ? ne(storefrontOrders.status, 'pending')
          : eq(storefrontOrders.status, q.view),
      ];
      if (q.search !== undefined && q.search !== '') {
        filters.push(this.searchFilter(q.search));
      }
      const cursor = decodeCursor(q.cursor, cursorSchema);
      if (cursor !== undefined) {
        const [cursorSort, key, id] = cursor;
        // The key goes into SQL with a cast; a bad one would be Postgres's cast error, a 500
        if (cursorSort !== q.sort || !sort.valid(key)) throw invalidCursor();
        const cast = q.sort.endsWith('confirmed') ? sql`timestamptz` : sql`numeric`;
        const op = sort.desc ? sql`<` : sql`>`;
        filters.push(
          sql`(${sort.key}, ${storefrontOrders.id}) ${op} (${key}::${cast}, ${id}::uuid)`,
        );
      }
      const direction = sort.desc ? sql`DESC` : sql`ASC`;
      const rows = await tx
        .select({
          order: storefrontOrders,
          items: itemCount,
          sortKey: sort.text,
          parcelAttention: parcelNeedsAttention,
          parcelStatus: newestParcelStatus,
        })
        .from(storefrontOrders)
        .where(and(...filters))
        .orderBy(sql`${sort.key} ${direction}`, sql`${storefrontOrders.id} ${direction}`)
        .limit(q.limit + 1);
      const page = toPage(rows, q.limit, (last) => [q.sort, last.sortKey, last.order.id]);
      return {
        items: page.items.map((row) =>
          summaryOf(row.order, row.items, row.parcelAttention, row.parcelStatus),
        ),
        nextCursor: page.nextCursor,
      };
    });
  }

  // Decision 18: the sidebar's number, without loading a page of orders
  counts(): Promise<StorefrontOrderCounts> {
    return this.withTenant(async (tx) => {
      const [row] = await tx
        .select({ confirmed: sql<number>`count(*)::int` })
        .from(storefrontOrders)
        .where(
          and(
            eq(storefrontOrders.tenantId, getTenantId()),
            eq(storefrontOrders.status, 'confirmed'),
          ),
        );
      return { confirmed: row?.confirmed ?? 0 };
    });
  }

  get(id: string): Promise<StorefrontOrder> {
    return this.withTenant((tx) => this.read(tx, id));
  }

  // Decision 1's retry: the handler could not make the sales order (documentError), or the order
  // was confirmed before 27b and has none. The maker's refusal is kept on the order as before, and
  // the answer is the refusal itself, so the page shows what is still wrong
  async makeSalesOrder(id: string, version: number): Promise<StorefrontOrder> {
    try {
      await this.withTenant(async (tx) => {
        const order = await this.lock(tx, id, version);
        if (order.status !== 'confirmed' || order.salesOrderId !== null) throw stepInvalid();
        refuseBeforeCall(order);
        await this.maker.make(tx, order);
      });
    } catch (error) {
      // keepError() writes only on an order that has been called about (or needs no call): the
      // table refuses an error on one that waits (storefront_orders_call_first_check)
      if (
        error instanceof AppError &&
        !['storefront_order_step_invalid', 'storefront_order_call_first'].includes(error.code)
      ) {
        await this.keepError(id, error.code);
      }
      throw error;
    }
    // Step 27d: the paid tries' receipts waited for the customer the sales order names. Each in
    // its own transaction, after the sales order's commit: a refused receipt keeps its error on
    // its try and leaves the sales order made
    await this.paymentReceipts.makeAll(id);
    return this.get(id);
  }

  // Step 34a: "Confirmed by phone". Two transactions on purpose: the call happened whatever the
  // sales order's rules say, so it is written first and stays. A refused sales order is kept on
  // the order (documentError) and the answer is the order itself, like the handler's: the page
  // then shows the reason with "Make the sales order"
  async confirmByPhone(id: string, version: number): Promise<StorefrontOrder> {
    // The tracking link's token was made when the order was placed, and only its hash is kept, so
    // it cannot be sent now. Nobody ever got that one: a new token takes its place
    const trackingToken = newToken();
    const sms = await this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, version);
      if (!waitsForCall(order)) throw stepInvalid();
      await tx
        .update(storefrontOrders)
        .set({
          calledAt: new Date(),
          calledBy: currentPrincipal().userId,
          trackingTokenHash: tokenHash(trackingToken),
          version: sql`${storefrontOrders.version} + 1`,
          updatedBy: currentPrincipal().userId,
        })
        .where(and(eq(storefrontOrders.tenantId, getTenantId()), eq(storefrontOrders.id, id)));
      await audit(tx, {
        action: 'storefront_order.called',
        entityType: 'storefront_order',
        entityId: id,
        changes: created({ order: numberOf(order) }),
      });
      const [shop] = await tx
        .select({
          subdomain: storefrontSettings.subdomain,
          language: storefrontSettings.language,
          name: storefrontSettings.name,
        })
        .from(storefrontSettings)
        .where(eq(storefrontSettings.tenantId, getTenantId()));
      if (shop === undefined) return null;
      const address = await shopAddressOf(tx, shop.subdomain);
      return {
        to: order.phone,
        text: confirmedSms(
          shop.language,
          shop.name,
          numberOf(order),
          shopUrl(this.config.storefront, address, `/t/${trackingToken}`),
        ),
      };
    });
    if (sms !== null) await this.sms.send(sms);
    try {
      await this.withTenant(async (tx) => {
        const order = await lockOrder(tx, id);
        // Another tab cancelled it, or made the sales order, in the moment between the two
        if (order.status !== 'confirmed' || order.salesOrderId !== null) return;
        await this.maker.make(tx, order);
      });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await this.keepError(id, error.code);
    }
    // A payment that arrived after "Pay on delivery" waited for the customer too (makeSalesOrder)
    await this.paymentReceipts.makeAll(id);
    return this.get(id);
  }

  // Step 27d: "Make the receipt", after a paid try's receipt was refused (receiptError). The same
  // receipt the worker makes, in this request's transaction, by the member who pressed it
  async makePaymentReceipt(
    id: string,
    paymentId: string,
    version: number,
  ): Promise<StorefrontOrder> {
    try {
      return await this.withTenant(async (tx) => {
        const order = await this.lock(tx, id, version);
        const locked = await this.paymentReceipts.lock(tx, id, paymentId);
        if (locked === null) throw notFound('Payment');
        const { payment } = locked;
        // Not paid, made already (the worker's retry won), or no sales order to name the customer
        if (
          payment.status !== 'paid' ||
          payment.receiptId !== null ||
          order.salesOrderId === null
        ) {
          throw stepInvalid();
        }
        await this.paymentReceipts.makeIn(tx, order, payment);
        // The page's version moves on, so another tab that still shows the error reloads first
        await tx
          .update(storefrontOrders)
          .set({
            version: sql`${storefrontOrders.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(and(eq(storefrontOrders.tenantId, getTenantId()), eq(storefrontOrders.id, id)));
        return this.read(tx, id);
      });
    } catch (error) {
      // The receipt's own refusal is kept, as the worker keeps it; a stale page or a wrong id is not
      if (
        error instanceof AppError &&
        !['storefront_order_step_invalid', 'version_conflict', 'not_found'].includes(error.code)
      ) {
        await this.paymentReceipts.keepError(paymentId, error.code);
      }
      throw error;
    }
  }

  // Decision 14: what the Packed dialog opens with. A read, but behind storefront.order.manage:
  // only someone who may pack needs the batches
  packPlan(id: string): Promise<StorefrontPackPlan> {
    return this.withTenant(async (tx) => {
      const order = await this.find(tx, id);
      if (order.status !== 'confirmed') throw stepInvalid();
      refuseBeforeCall(order);
      const salesOrder = await salesOrderOf(tx, order);
      const [warehouse] = await tx
        .select({ id: warehouses.id, name: warehouses.name })
        .from(warehouses)
        .where(
          and(eq(warehouses.tenantId, getTenantId()), eq(warehouses.id, salesOrder.warehouseId)),
        );
      if (!warehouse) throw new Error(`Warehouse ${salesOrder.warehouseId} is missing`);
      const lines = await this.linesOf(tx, id);
      const stock = await this.batchesIn(
        tx,
        warehouse.id,
        lines.filter((line) => line.tracking === 'batch').map((line) => line.line.variantId),
      );
      return {
        warehouse,
        lines: lines.map(({ line, sku, unitCode, tracking }) => {
          const quantity = baseQuantityOf(line);
          const available = stock.get(line.variantId) ?? [];
          // Step 43: a piece line and a pack line of one variant share its batches, so what the
          // first one takes is not suggested again
          const picks = tracking === 'batch' ? fefo(quantity, available) : [];
          stock.set(line.variantId, afterPicks(available, picks));
          return {
            position: line.position,
            name: line.name,
            packSize: line.packSize,
            originCountry: line.originCountry,
            sku,
            unitCode,
            quantity,
            tracking,
            batches: available,
            picks: tracking === 'none' ? [{ batchId: null, quantity, serialNumbers: [] }] : picks,
          };
        }),
      };
    });
  }

  // Decision 5: Packed = a posted challan of the sales order, from the warehouse the stock is held
  // in, and the hold ends in the same transaction (the stock has really left now)
  pack(id: string, input: PackStorefrontOrderInput): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, input.version);
      if (order.status !== 'confirmed') throw stepInvalid();
      refuseBeforeCall(order);
      // Step 28a: the courier first, so a wrong pick is refused before any stock moves
      if (input.courierAccountId !== null) await this.bookableAtPack(tx, input.courierAccountId);
      const salesOrder = await salesOrderOf(tx, order);
      const packed = await this.linesOf(tx, id);
      const orderLines = packed.map(({ line }) => line);
      const soLines = await salesOrderLinesOf(tx, salesOrder.id);

      // Every line of the order once, and only its lines (the contract refused a line twice).
      // The picks of a line add up to what the shopper ordered: the challan would take whatever
      // it is given, and a short box is a mistake the packer can fix now
      const byPosition = new Map(orderLines.map((line, index) => [line.position, index]));
      const fieldErrors: Record<string, ErrorCode[]> = {};
      input.lines.forEach((line, lineIndex) => {
        const index = byPosition.get(line.position);
        const ordered = index === undefined ? undefined : orderLines[index];
        if (ordered === undefined) {
          fieldErrors[`lines.${String(lineIndex)}.position`] = ['storefront_order_line_missing'];
          return;
        }
        const picked = sumQuantity(line.picks.map((pick) => pick.quantity));
        if (compareQuantity(picked, baseQuantityOf(ordered)) !== 0) {
          fieldErrors[`lines.${String(lineIndex)}.picks`] = ['storefront_order_pick_total'];
        }
      });
      const [first] = Object.values(fieldErrors);
      if (first?.[0] !== undefined) throw linesError(first[0], fieldErrors);
      if (input.lines.length !== orderLines.length) {
        throw new AppError(409, 'storefront_order_line_missing', 'Pack every line of the order.');
      }

      // The sales order's goods lines are the order's lines in the cart's order (the maker wrote
      // them so): line i of the order is line number i + 1 of the sales order. Step 43: always in
      // the product's base unit, as the picks are, also for a line sold by the pack
      const challanLines = input.lines.flatMap((line, lineIndex) => {
        const index = byPosition.get(line.position) ?? -1;
        const soLine = soLines[index];
        const ordered = packed[index];
        if (soLine === undefined || soLine.variantId !== ordered?.line.variantId) {
          throw new Error(`Order ${id} line ${String(line.position)} has no sales order line`);
        }
        return line.picks.map((pick, pickIndex) => ({
          at: { line: lineIndex, pick: pickIndex },
          line: {
            variantId: soLine.variantId,
            unitId: ordered.baseUnitId,
            quantity: pick.quantity,
            batchId: pick.batchId,
            serialNumbers: pick.serialNumbers,
            orderLineId: soLine.id,
          },
        }));
      });

      // The hold first: from here on the stock counts as gone through the challan, not the hold
      await tx
        .delete(storefrontStockHolds)
        .where(
          and(
            eq(storefrontStockHolds.tenantId, getTenantId()),
            eq(storefrontStockHolds.orderId, id),
          ),
        );
      let deliveryId: string;
      try {
        deliveryId = await this.deliveries.postForShopOrder(tx, {
          customerId: salesOrder.customerId,
          orderId: salesOrder.id,
          date: await shopToday(tx),
          warehouseId: salesOrder.warehouseId,
          shippingAddress: salesOrder.shippingAddress,
          note: null,
          lines: challanLines.map((entry) => entry.line),
        });
      } catch (error) {
        onPicks(
          error,
          challanLines.map((entry) => entry.at),
        );
      }
      await moveOrder(tx, order, { status: 'packed', packedAt: new Date(), deliveryId });
      // Step 28a (decision 2): the parcel in the same transaction as the challan. The worker books
      // it once this commits; a Packed that rolls back books nothing
      if (input.courierAccountId !== null) {
        await startShipment(tx, await lockOrder(tx, id), {
          accountId: input.courierAccountId,
          trackingCode: '',
        });
      }
      return this.read(tx, id);
    });
  }

  // Step 28a: "Book courier" on a packed order (decision 2), with an API or a manual account
  bookShipment(id: string, input: BookShipmentInput): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, input.version);
      await startShipment(tx, order, input);
      return this.read(tx, id);
    });
  }

  // Step 28a: "Book again" after five failed tries (decision 4)
  retryShipment(id: string, shipmentId: string, version: number): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, version);
      await retryShipment(tx, order, shipmentId);
      return this.read(tx, id);
    });
  }

  // Step 28a (decision 19): the rows for a courier's bulk upload
  // Step 28a.6: the Packed dialog's and Book courier's accounts
  courierChoices(): Promise<CourierChoices> {
    return this.withTenant((tx) => courierChoicesOf(tx));
  }

  courierExport(): Promise<CourierExport> {
    return this.withTenant((tx) => courierExportRows(tx));
  }

  // Decision 6: a status only (the moves are in order-moves.ts since 28a)
  ship(id: string, version: number): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, version);
      await this.moves.ship(tx, order);
      // Step 28a: a parcel booked by hand follows the button (decision 5)
      await followOrder(tx, id, 'picked_up');
      return this.read(tx, id);
    });
  }

  // Decision 7: the invoice (order-moves.ts). Step 28b: and the rider's COD receipt for what the
  // member typed (decision 5); the parcel follows inside (cod-receipts.ts), so no followOrder
  deliver(id: string, input: DeliverStorefrontOrderInput): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, input.version);
      await this.moves.deliver(tx, order, input.collectedAmount);
      return this.read(tx, id);
    });
  }

  // Step 28b: what "Record what came back" opens with: the challan's lines, one per batch, with
  // what each took and, for a serial product, its pieces. Like packPlan, a read behind
  // storefront.order.manage
  returnPlan(id: string): Promise<StorefrontReturnPlan> {
    return this.withTenant(async (tx) => {
      const order = await this.find(tx, id);
      if (order.status !== 'shipped' || order.deliveryId === null) throw stepInvalid();
      const [warehouse] = await tx
        .select({ id: warehouses.id, name: warehouses.name })
        .from(deliveries)
        .innerJoin(
          warehouses,
          and(
            eq(warehouses.tenantId, deliveries.tenantId),
            eq(warehouses.id, deliveries.warehouseId),
          ),
        )
        .where(and(eq(deliveries.tenantId, getTenantId()), eq(deliveries.id, order.deliveryId)));
      if (!warehouse) throw new Error(`Challan ${order.deliveryId} is missing`);
      const lines = await this.challanLinesOf(tx, order);
      return {
        warehouse,
        // The plan's own fields only: the ids the return needs stay in the API
        lines: lines.map((line) => ({
          deliveryLineId: line.deliveryLineId,
          position: line.position,
          name: line.name,
          packSize: line.packSize,
          originCountry: line.originCountry,
          sku: line.sku,
          unitCode: line.unitCode,
          quantity: line.quantity,
          tracking: line.tracking,
          batch: line.batch,
          serialNumbers: line.serialNumbers,
        })),
      };
    });
  }

  // Step 28b (decision 6): the shopper kept part of the parcel. In one transaction: a posted sales
  // return of what came back (before the invoice, so 15d's rule bills only what was kept), the
  // invoice of the rest and the delivery charge, the COD receipt for what the rider collected,
  // then the sales order closed (the return opened it again for goods that will not go out). The
  // order is Delivered, with its return
  partlyDeliver(id: string, input: PartlyDeliverStorefrontOrderInput): Promise<StorefrontOrder> {
    return this.withTenant(async (tx) => {
      const order = await this.lock(tx, id, input.version);
      if (order.status !== 'shipped' || order.deliveryId === null) throw stepInvalid();
      const challan = await this.challanLinesOf(tx, order);
      const byId = new Map(challan.map((line) => [line.deliveryLineId, line]));
      // Only the challan's own lines (the return's rules would say the same as
      // return_delivery_line_invalid, but under its own line numbers; here it is the dialog's)
      const fieldErrors: Record<string, ErrorCode[]> = {};
      input.lines.forEach((line, index) => {
        if (!byId.has(line.deliveryLineId)) {
          fieldErrors[`lines.${String(index)}.deliveryLineId`] = ['storefront_order_line_missing'];
        }
      });
      const [first] = Object.values(fieldErrors);
      if (first?.[0] !== undefined) throw linesError(first[0], fieldErrors);
      // Every piece back is Receive the return (mine 16): that order is Returned, not Delivered
      const back = new Map(input.lines.map((line) => [line.deliveryLineId, line.quantity]));
      if (
        challan.every(
          (line) => compareQuantity(back.get(line.deliveryLineId) ?? '0', line.quantity) >= 0,
        )
      ) {
        throw new AppError(
          409,
          'storefront_order_return_everything',
          'Every piece came back. Use Receive the return instead.',
        );
      }
      const salesReturnId = await this.salesReturns.createIn(tx, {
        customerId: (await salesOrderOf(tx, order)).customerId,
        date: await shopToday(tx),
        warehouseId: (await this.challanWarehouse(tx, order.deliveryId)).id,
        reason: 'other',
        note: input.reason,
        // In the dialog's order, so the return's own field errors (a quantity over what the line
        // took, a serial number that was not in the box) land under the dialog's rows
        lines: input.lines.map((line) => {
          const from = byId.get(line.deliveryLineId);
          if (from === undefined) throw new Error(`Challan line ${line.deliveryLineId} is missing`);
          return {
            variantId: from.variantId,
            unitId: from.unitId,
            quantity: line.quantity,
            batchId: from.batchId,
            serialNumbers: line.serialNumbers,
            deliveryLineId: line.deliveryLineId,
          };
        }),
        post: true,
      });
      await this.moves.deliver(tx, order, input.collectedAmount, {
        salesReturnId,
        changes: { cameBack: input.lines.length, reason: input.reason },
      });
      if (order.salesOrderId !== null) {
        await this.salesOrders.closeIn(tx, order.salesOrderId, null);
      }
      return this.read(tx, id);
    });
  }

  // Step 28b (decision 7): the whole parcel is back on the shelf. A posted sales return of the
  // whole challan, the sales order cancelled (mine 29: after the return it has nothing delivered,
  // which the sales rules call a cancel), the parcel returned, the order Returned, and the
  // shopper's SMS once it has committed. Never on the courier's word alone: the member presses it
  async returnOrder(id: string, input: ReturnStorefrontOrderInput): Promise<StorefrontOrder> {
    const { order, sms } = await this.withTenant(async (tx) => {
      const before = await this.lock(tx, id, input.version);
      if (before.status !== 'shipped') throw stepInvalid();
      const salesReturnId = await this.returnChallan(tx, before, input.reason);
      if (before.salesOrderId !== null) {
        await this.salesOrders.cancelIn(tx, before.salesOrderId, null);
      }
      // The parcel the courier had, unless the courier said returned already. A delivered one
      // the courier was wrong about comes back too (0078's guard lets it); its COD receipt, if
      // any, stays: the money was posted and is voided by hand (mine 26)
      const [parcel] = await tx
        .select({ id: storefrontShipments.id, status: storefrontShipments.status })
        .from(storefrontShipments)
        .where(
          and(
            eq(storefrontShipments.tenantId, getTenantId()),
            eq(storefrontShipments.orderId, id),
            notInArray(storefrontShipments.status, ['booking', 'booking_failed', 'cancelled']),
          ),
        )
        .orderBy(desc(storefrontShipments.parcelNo))
        .limit(1)
        .for('update');
      if (parcel !== undefined && parcel.status !== 'returned') {
        const now = new Date();
        await tx
          .update(storefrontShipments)
          .set({ status: 'returned', updatedAt: now })
          .where(
            and(
              eq(storefrontShipments.tenantId, getTenantId()),
              eq(storefrontShipments.id, parcel.id),
            ),
          );
        await memberEvent(tx, parcel.id, 'returned', now);
      }
      await moveOrder(
        tx,
        before,
        { status: 'returned', returnedAt: new Date(), salesReturnId },
        { changes: { reason: input.reason } },
      );
      const [shop] = await tx
        .select({
          language: storefrontSettings.language,
          name: storefrontSettings.name,
          hotline: storefrontSettings.hotline,
        })
        .from(storefrontSettings)
        .where(eq(storefrontSettings.tenantId, getTenantId()));
      return {
        order: await this.read(tx, id),
        sms:
          shop === undefined
            ? null
            : {
                to: before.phone,
                text: returnedSms(shop.language, shop.name, numberOf(before), shop.hotline),
              },
      };
    });
    // After the commit, as for a cancel
    if (sms !== null) await this.sms.send(sms);
    return order;
  }

  // Step 28b: "Make the receipt" on a parcel whose COD receipt was refused (decision 4). The same
  // receipt Delivered makes, in this request's transaction; a refusal is kept on the parcel again,
  // in its own transaction (this one rolls back), as makePaymentReceipt keeps a payment's
  async makeCodReceipt(id: string, shipmentId: string, version: number): Promise<StorefrontOrder> {
    try {
      return await this.withTenant(async (tx) => {
        const order = await this.lock(tx, id, version);
        await this.codReceipts.retry(tx, order, shipmentId);
        // The version moves on, so another tab that still shows the error reloads first
        await tx
          .update(storefrontOrders)
          .set({
            version: sql`${storefrontOrders.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(and(eq(storefrontOrders.tenantId, getTenantId()), eq(storefrontOrders.id, id)));
        await audit(tx, {
          action: 'storefront_order.cod_receipt_made',
          entityType: 'storefront_order',
          entityId: id,
          changes: created({ order: numberOf(order) }),
        });
        return this.read(tx, id);
      });
    } catch (error) {
      if (
        error instanceof AppError &&
        ![
          'storefront_cod_receipt_not_failed',
          'version_conflict',
          'not_found',
          'storefront_order_step_invalid',
        ].includes(error.code)
      ) {
        await this.keepCodError(shipmentId, error.code);
      }
      throw error;
    }
  }

  // Decision 8: a new order's sales order is cancelled and its hold ends; a packed one's goods
  // come back on a posted sales return of the whole challan first, and then its sales order (which
  // the return opened again, with nothing delivered) is cancelled. After shipping it is step 28's
  // "returned". The shopper gets an SMS once the transaction has committed
  async cancel(
    id: string,
    input: { version: number; reason: string | null },
  ): Promise<StorefrontOrder> {
    const { order, sms } = await this.withTenant(async (tx) => {
      const before = await this.lock(tx, id, input.version);
      if (before.status !== 'confirmed' && before.status !== 'packed') throw stepInvalid();
      // Step 28a (decision 21): a parcel only booked is cancelled with the order; one booking or
      // with the courier refuses the cancel
      await cancelShipments(tx, before);
      let salesReturnId: string | null = null;
      if (before.status === 'packed') {
        salesReturnId = await this.returnChallan(tx, before);
      } else {
        await tx
          .delete(storefrontStockHolds)
          .where(
            and(
              eq(storefrontStockHolds.tenantId, getTenantId()),
              eq(storefrontStockHolds.orderId, id),
            ),
          );
      }
      if (before.salesOrderId !== null) {
        await this.salesOrders.cancelIn(tx, before.salesOrderId, null);
      }
      await moveOrder(tx, before, {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelReason: input.reason,
        salesReturnId,
      });
      const [shop] = await tx
        .select({
          language: storefrontSettings.language,
          name: storefrontSettings.name,
          hotline: storefrontSettings.hotline,
        })
        .from(storefrontSettings)
        .where(eq(storefrontSettings.tenantId, getTenantId()));
      return {
        order: await this.read(tx, id),
        sms:
          shop === undefined
            ? null
            : {
                to: before.phone,
                text: cancelledSms(shop.language, shop.name, numberOf(before), shop.hotline),
              },
      };
    });
    // After the commit: an SMS for a cancel that rolled back would tell the shopper a lie. Never
    // throws (SmsQueue.send): the cancel stands even when Redis is away
    if (sms !== null) await this.sms.send(sms);
    return order;
  }

  // The whole challan back, into the warehouse it left from, at what it cost (15d's rule). Step
  // 28b: Receive the return too, with the member's reason on the return's note
  private async returnChallan(
    tx: Transaction,
    order: OrderRow,
    note: string | null = null,
  ): Promise<string> {
    if (order.deliveryId === null || order.salesOrderId === null) throw stepInvalid();
    const [challan] = await tx
      .select({ customerId: deliveries.customerId, warehouseId: deliveries.warehouseId })
      .from(deliveries)
      .where(and(eq(deliveries.tenantId, getTenantId()), eq(deliveries.id, order.deliveryId)));
    if (!challan) throw new Error(`Challan ${order.deliveryId} is missing`);
    const lines = await tx
      .select()
      .from(deliveryLines)
      .where(
        and(
          eq(deliveryLines.tenantId, getTenantId()),
          eq(deliveryLines.deliveryId, order.deliveryId),
        ),
      )
      .orderBy(asc(deliveryLines.lineNo));
    return this.salesReturns.createIn(tx, {
      customerId: challan.customerId,
      date: await shopToday(tx),
      warehouseId: challan.warehouseId,
      // The return's own list of reasons has no "order cancelled"; the shop order's page says
      // why, and the return's audit row names the order through its challan
      reason: 'other',
      note,
      lines: lines.map((line) => ({
        variantId: line.variantId,
        unitId: line.unitId,
        quantity: line.quantity,
        batchId: line.batchId,
        serialNumbers: line.serialNumbers,
        deliveryLineId: line.id,
      })),
      post: true,
    });
  }

  // A failed retry's reason, in its own transaction: the one that failed has rolled back
  private async keepError(id: string, code: ErrorCode): Promise<void> {
    await this.withTenant(async (tx) => {
      await tx
        .update(storefrontOrders)
        .set({ documentError: code, version: sql`${storefrontOrders.version} + 1` })
        .where(
          and(
            eq(storefrontOrders.tenantId, getTenantId()),
            eq(storefrontOrders.id, id),
            sql`${storefrontOrders.salesOrderId} IS NULL`,
          ),
        );
    });
  }

  // Step 28b: a refused COD receipt's code, kept only while the parcel has no receipt (a second
  // tab's retry may have made it meanwhile)
  private async keepCodError(shipmentId: string, code: ErrorCode): Promise<void> {
    await this.withTenant(async (tx) => {
      await tx
        .update(storefrontShipments)
        .set({ receiptError: code })
        .where(
          and(
            eq(storefrontShipments.tenantId, getTenantId()),
            eq(storefrontShipments.id, shipmentId),
            isNull(storefrontShipments.receiptId),
          ),
        );
    });
  }

  private async challanWarehouse(tx: Transaction, deliveryId: string) {
    const [challan] = await tx
      .select({ id: deliveries.warehouseId })
      .from(deliveries)
      .where(and(eq(deliveries.tenantId, getTenantId()), eq(deliveries.id, deliveryId)));
    if (!challan) throw new Error(`Challan ${deliveryId} is missing`);
    return challan;
  }

  // Step 28b: the challan's lines as the return plan shows them, in the challan's order, each with
  // the order line it was packed for (the sales order's line i + 1 is the order's line i, the
  // maker's rule), what the variant is now and its batch
  private async challanLinesOf(tx: Transaction, order: OrderRow) {
    if (order.deliveryId === null || order.salesOrderId === null) throw stepInvalid();
    const tenantId = getTenantId();
    const rows = await tx
      .select({
        line: deliveryLines,
        lineNo: salesOrderLines.lineNo,
        sku: productVariants.sku,
        unitCode: units.code,
        tracking: products.tracking,
        lotNumber: batches.lotNumber,
        expiresOn: batches.expiresOn,
      })
      .from(deliveryLines)
      .innerJoin(
        salesOrderLines,
        and(
          eq(salesOrderLines.tenantId, deliveryLines.tenantId),
          eq(salesOrderLines.id, deliveryLines.orderLineId),
        ),
      )
      .innerJoin(
        productVariants,
        and(
          eq(productVariants.tenantId, deliveryLines.tenantId),
          eq(productVariants.id, deliveryLines.variantId),
        ),
      )
      .innerJoin(
        products,
        and(
          eq(products.tenantId, productVariants.tenantId),
          eq(products.id, productVariants.productId),
        ),
      )
      .innerJoin(
        units,
        and(eq(units.tenantId, products.tenantId), eq(units.id, products.baseUnitId)),
      )
      .leftJoin(
        batches,
        and(eq(batches.tenantId, deliveryLines.tenantId), eq(batches.id, deliveryLines.batchId)),
      )
      .where(
        and(eq(deliveryLines.tenantId, tenantId), eq(deliveryLines.deliveryId, order.deliveryId)),
      )
      .orderBy(asc(deliveryLines.lineNo));
    const orderLines = new Map(
      (await orderLinesOf(tx, order.id)).map((line) => [line.position, line]),
    );
    return rows.map(({ line, lineNo, sku, unitCode, tracking, lotNumber, expiresOn }) => {
      const ordered = orderLines.get(lineNo);
      if (ordered === undefined) throw new Error(`Challan line ${line.id} has no shop order line`);
      return {
        deliveryLineId: line.id,
        position: ordered.position,
        name: ordered.name,
        packSize: ordered.packSize,
        originCountry: ordered.originCountry,
        sku,
        unitCode,
        // What is still out: a challan line of a shipped order has nothing back yet
        quantity: billableQuantity(line),
        tracking,
        batch: lotNumber === null ? null : { lotNumber, expiresOn },
        serialNumbers: line.serialNumbers,
        // For partlyDeliver's return lines, not the plan's answer
        variantId: line.variantId,
        unitId: line.unitId,
        batchId: line.batchId,
      };
    });
  }

  // Step 28a: Packed books with an active API account only (28a.1's packStorefrontOrderInputSchema):
  // a manual parcel needs the courier's code, which does not exist before the box is handed over
  private async bookableAtPack(tx: Transaction, accountId: string): Promise<void> {
    const [account] = await tx
      .select({ provider: courierAccounts.provider, archivedAt: courierAccounts.archivedAt })
      .from(courierAccounts)
      .where(and(eq(courierAccounts.tenantId, getTenantId()), eq(courierAccounts.id, accountId)));
    if (account === undefined || account.provider === 'manual' || account.archivedAt !== null) {
      throw new AppError(
        422,
        'courier_account_not_bookable',
        'Pick an active courier account that books by API, or Don’t book now.',
        { fieldErrors: { courierAccountId: ['courier_account_not_bookable'] } },
      );
    }
  }

  // FOR UPDATE (order-moves.ts's lockOrder), and the version the page read
  private async lock(tx: Transaction, id: string, version: number): Promise<OrderRow> {
    const order = await lockOrder(tx, id);
    if (order.version !== version) throw versionConflict();
    return order;
  }

  private async find(tx: Transaction, id: string): Promise<OrderRow> {
    const [order] = await tx
      .select()
      .from(storefrontOrders)
      .where(
        and(
          eq(storefrontOrders.tenantId, getTenantId()),
          eq(storefrontOrders.id, id),
          ne(storefrontOrders.status, 'pending'),
        ),
      );
    if (!order) throw notFound('Shop order');
    return order;
  }

  // The order's lines with what the ERP knows of each variant now: its SKU, its base unit's code
  // and how its stock is tracked
  private async linesOf(tx: Transaction, orderId: string) {
    const tenantId = getTenantId();
    const rows = await tx
      .select({
        line: storefrontOrderLines,
        sku: productVariants.sku,
        unitCode: units.code,
        baseUnitId: products.baseUnitId,
        packCode: packUnits.code,
        tracking: products.tracking,
      })
      .from(storefrontOrderLines)
      .innerJoin(
        productVariants,
        and(
          eq(productVariants.tenantId, storefrontOrderLines.tenantId),
          eq(productVariants.id, storefrontOrderLines.variantId),
        ),
      )
      .innerJoin(
        products,
        and(
          eq(products.tenantId, storefrontOrderLines.tenantId),
          eq(products.id, storefrontOrderLines.productId),
        ),
      )
      .innerJoin(
        units,
        and(eq(units.tenantId, products.tenantId), eq(units.id, products.baseUnitId)),
      )
      .leftJoin(
        packUnits,
        and(
          eq(packUnits.tenantId, storefrontOrderLines.tenantId),
          eq(packUnits.id, storefrontOrderLines.unitId),
        ),
      )
      .where(
        and(eq(storefrontOrderLines.tenantId, tenantId), eq(storefrontOrderLines.orderId, orderId)),
      )
      .orderBy(asc(storefrontOrderLines.position));
    return rows;
  }

  // The batches with stock in the warehouse, per variant: earliest expiry first (none last), then
  // the oldest batch, the order FEFO takes them in (contract: storefrontPackPlanSchema)
  private async batchesIn(tx: Transaction, warehouseId: string, variantIds: readonly string[]) {
    const byVariant = new Map<string, StorefrontPackPlan['lines'][number]['batches']>();
    if (variantIds.length === 0) return byVariant;
    const rows = await tx
      .select({
        variantId: stockBalances.variantId,
        batchId: batches.id,
        lotNumber: batches.lotNumber,
        expiresOn: batches.expiresOn,
        available: stockBalances.quantity,
      })
      .from(stockBalances)
      .innerJoin(
        batches,
        and(eq(batches.tenantId, stockBalances.tenantId), eq(batches.id, stockBalances.batchId)),
      )
      .where(
        and(
          eq(stockBalances.tenantId, getTenantId()),
          eq(stockBalances.warehouseId, warehouseId),
          inArray(stockBalances.variantId, [...variantIds]),
          gt(stockBalances.quantity, '0'),
        ),
      )
      .orderBy(sql`${batches.expiresOn} ASC NULLS LAST`, asc(batches.createdAt), asc(batches.id));
    for (const { variantId, ...batch } of rows) {
      byVariant.set(variantId, [...(byVariant.get(variantId) ?? []), batch]);
    }
    return byVariant;
  }

  // Part of the number ("W-000123", "123"), of the name, or of the phone with its spaces and
  // dashes dropped ("01786 120356"). No index helps here (a LIKE is not leakproof under RLS,
  // 27b.2): the list's index narrows to the workspace and the tab first
  private searchFilter(search: string): SQL {
    const pattern = containsPattern(search.normalize('NFC'));
    const digits = search.replace(/[\s-]/g, '');
    const byPhone = /^\d+$/.test(digits)
      ? sql` OR ${storefrontOrders.phone} LIKE ${containsPattern(digits)}`
      : sql``;
    return sql`(lower(${storefrontOrders.orderNo}) LIKE ${pattern}
      OR lower(${storefrontOrders.customerName}) LIKE ${pattern}${byPhone})`;
  }

  private async callerOf(tx: Transaction, order: OrderRow): Promise<string | null> {
    if (order.calledBy === null) return null;
    const [user] = await tx
      .select({ name: users.fullName })
      .from(users)
      .where(eq(users.id, order.calledBy));
    return user?.name ?? null;
  }

  // Step 34a (decision S4): what became of this phone's other orders in this shop. A shopper who
  // sent three parcels back is worth a longer call. Counted in the database: a phone that placed a
  // thousand fake orders is one row here
  private async phoneHistoryOf(
    tx: Transaction,
    order: OrderRow,
  ): Promise<StorefrontOrder['phoneHistory']> {
    const rows = await tx
      .select({ status: storefrontOrders.status, count: sql<number>`count(*)::int` })
      .from(storefrontOrders)
      .where(
        and(
          eq(storefrontOrders.tenantId, getTenantId()),
          eq(storefrontOrders.phone, order.phone),
          ne(storefrontOrders.id, order.id),
          ne(storefrontOrders.status, 'pending'),
        ),
      )
      .groupBy(storefrontOrders.status);
    const of = (...statuses: StorefrontOrderStatus[]) =>
      rows
        .filter((row) => statuses.some((status) => status === row.status))
        .reduce((sum, row) => sum + row.count, 0);
    return {
      open: of('confirmed', 'packed', 'shipped'),
      delivered: of('delivered'),
      cancelled: of('cancelled'),
      returned: of('returned'),
    };
  }

  private async read(tx: Transaction, id: string): Promise<StorefrontOrder> {
    const tenantId = getTenantId();
    const order = await this.find(tx, id);
    const lines = await this.linesOf(tx, id);
    // A photo whose file a clean-up removed since shows no picture, not a broken one
    const imageIds = lines.map(({ line }) => storefrontImageSchema.parse(line.image).id);
    const ready = new Set(
      imageIds.length === 0
        ? []
        : (
            await tx
              .select({ id: storefrontImages.id })
              .from(storefrontImages)
              .where(
                and(
                  eq(storefrontImages.tenantId, tenantId),
                  inArray(storefrontImages.id, imageIds),
                  eq(storefrontImages.status, 'ready'),
                ),
              )
          ).map((row) => row.id),
    );
    const [salesOrder] =
      order.salesOrderId === null
        ? []
        : await tx
            .select({
              id: salesOrders.id,
              number: salesOrders.number,
              customerId: parties.id,
              customerName: parties.name,
            })
            .from(salesOrders)
            .innerJoin(
              parties,
              and(
                eq(parties.tenantId, salesOrders.tenantId),
                eq(parties.id, salesOrders.customerId),
              ),
            )
            .where(and(eq(salesOrders.tenantId, tenantId), eq(salesOrders.id, order.salesOrderId)));
    const ref = async (
      table: typeof deliveries | typeof invoices | typeof salesReturns,
      docId: string | null,
    ): Promise<DocumentRef | null> => {
      if (docId === null) return null;
      const [row] = await tx
        .select({ id: table.id, number: table.number })
        .from(table)
        .where(and(eq(table.tenantId, tenantId), eq(table.id, docId)));
      return row ?? null;
    };
    const documentError = order.documentError;
    // Step 27d: every try, oldest first, with the number of the receipt a paid one made
    const payments = await tx
      .select({ payment: storefrontPayments, receiptNumber: receipts.number })
      .from(storefrontPayments)
      .leftJoin(
        receipts,
        and(
          eq(receipts.tenantId, storefrontPayments.tenantId),
          eq(receipts.id, storefrontPayments.receiptId),
        ),
      )
      .where(and(eq(storefrontPayments.tenantId, tenantId), eq(storefrontPayments.orderId, id)))
      .orderBy(asc(storefrontPayments.tryNo));
    // Step 28a: the parcels, and what the rider collects (decision 20) from the paid tries read
    // above
    const shipments = await shipmentsOf(tx, id);
    const last = shipments.at(-1);
    return {
      ...summaryOf(
        order,
        lines.reduce((count, { line }) => count + line.quantity, 0),
        // Step 28b: or a parcel's COD receipt was refused (parcelNeedsAttention's second half)
        (order.status === 'packed' && last?.status === 'booking_failed') ||
          shipments.some((shipment) => shipment.receiptError !== null),
        last?.status ?? null,
      ),
      address: order.address,
      history: historyOf(order),
      lines: lines.map(({ line, sku, unitCode, packCode }) => {
        const image = storefrontImageSchema.parse(line.image);
        return {
          position: line.position,
          listingId: line.listingId,
          name: line.name,
          packSize: line.packSize,
          originCountry: line.originCountry,
          image: ready.has(image.id)
            ? { ...image, url: shopImage(this.mediaUrl, image, 'small').url }
            : null,
          productId: line.productId,
          variantId: line.variantId,
          sku,
          unitCode: packCode ?? unitCode,
          packed: packCode === null ? null : { quantity: baseQuantityOf(line), unitCode },
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        };
      }),
      subtotal: order.subtotal,
      discount: order.discount,
      couponCode: order.couponCode,
      deliveryCharge: order.deliveryCharge,
      cancelReason: order.cancelReason,
      customer:
        salesOrder === undefined
          ? null
          : { id: salesOrder.customerId, name: salesOrder.customerName },
      salesOrder:
        salesOrder === undefined ? null : { id: salesOrder.id, number: salesOrder.number },
      delivery: await ref(deliveries, order.deliveryId),
      invoice: await ref(invoices, order.invoiceId),
      salesReturn: await ref(salesReturns, order.salesReturnId),
      // Stored only as an error code (storefront_orders_document_error_check); one this API no
      // longer knows reads as none rather than breaking the page
      documentError: isErrorCode(documentError) ? documentError : null,
      payments: payments.map(({ payment, receiptNumber }) => ({
        id: payment.id,
        tranId: payment.tranId,
        status: payment.status,
        channel: payment.channel,
        amount: payment.amount,
        startedAt: payment.startedAt.toISOString(),
        settledAt: payment.settledAt?.toISOString() ?? null,
        cardType: payment.cardType,
        bankTranId: payment.bankTranId,
        storeAmount: payment.storeAmount,
        receipt:
          payment.receiptId === null || receiptNumber === null
            ? null
            : { id: payment.receiptId, number: receiptNumber },
        // Kept as a code only (storefront_payments_receipt_error_check), read like documentError
        receiptError:
          payment.receiptError !== null && isErrorCode(payment.receiptError)
            ? payment.receiptError
            : null,
      })),
      codAmount: codAmountOf(
        order.total,
        payments
          .filter(({ payment }) => payment.status === 'paid')
          .map(({ payment }) => payment.amount),
      ),
      shipments,
      deliverySlot: erpSlotOf(order),
      codCheck: order.codCheck,
      chatId: await chatOf(tx, order),
      calledAt: order.calledAt?.toISOString() ?? null,
      calledBy: await this.callerOf(tx, order),
      phoneHistory: await this.phoneHistoryOf(tx, order),
      version: order.version,
      updatedAt: order.updatedAt.toISOString(),
    };
  }
}

// Step 43: the batches with what these picks leave of each, for the next line of the same variant
function afterPicks(
  available: StorefrontPackPlan['lines'][number]['batches'],
  picks: StorefrontPackPlan['lines'][number]['picks'],
): StorefrontPackPlan['lines'][number]['batches'] {
  const taken = new Map(picks.map((pick) => [pick.batchId, pick.quantity]));
  return available
    .map((batch) => ({
      ...batch,
      available: subtractQuantity(batch.available, taken.get(batch.batchId) ?? '0'),
    }))
    .filter((batch) => compareQuantity(batch.available, '0') > 0);
}

// FEFO over the batches: take from the first until the line is full, then the next. A line the
// batches cannot fill keeps what they have: the dialog shows the shortfall, and the challan's own
// stock check has the last word
function fefo(
  quantity: string,
  available: StorefrontPackPlan['lines'][number]['batches'],
): StorefrontPackPlan['lines'][number]['picks'] {
  const picks: StorefrontPackPlan['lines'][number]['picks'] = [];
  let left = quantity;
  for (const batch of available) {
    if (compareQuantity(left, '0') <= 0) break;
    const take = compareQuantity(batch.available, left) < 0 ? batch.available : left;
    picks.push({ batchId: batch.batchId, quantity: sumQuantity([take]), serialNumbers: [] });
    left = subtractQuantity(left, take);
  }
  return picks;
}

// Step 44b: the conversation an order was placed in
async function chatOf(tx: Transaction, { chatDraftId }: OrderRow): Promise<string | null> {
  if (chatDraftId === null) return null;
  const [draft] = await tx
    .select({ conversationId: chatOrderDrafts.conversationId })
    .from(chatOrderDrafts)
    .where(and(eq(chatOrderDrafts.tenantId, getTenantId()), eq(chatOrderDrafts.id, chatDraftId)));
  return draft?.conversationId ?? null;
}
