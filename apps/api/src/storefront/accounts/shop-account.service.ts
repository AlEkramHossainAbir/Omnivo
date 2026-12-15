import { Inject, Injectable } from '@nestjs/common';
import {
  SHOP_ACCOUNT_ADDRESSES_MAX,
  SHOP_ACCOUNT_CODE_MINUTES,
  SHOP_ACCOUNT_SESSION_DAYS,
  SHOP_SAVED_MAX,
  type ShopAccount,
  type ShopAccountAddressInput,
  type ShopAccountCodeRequest,
  type ShopAccountCodeSent,
  type ShopAccountOrder,
  type ShopAccountOrderPage,
  type ShopAccountSaved,
  type ShopAccountSavedChange,
  type ShopAccountSignedIn,
  type ShopAccountSignInRequest,
  type ShopAccountUpdate,
  type ShopTrackRequest,
  storefrontImageSchema,
} from '@omnivo/contracts';
import {
  storefrontListings,
  storefrontOrderLines,
  storefrontOrders,
  storefrontSettings,
  storefrontShopperAddresses,
  storefrontShopperCodes,
  storefrontShopperSaved,
  storefrontShoppers,
  storefrontShopperSessions,
} from '@omnivo/db';
import { and, asc, desc, eq, inArray, isNull, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { AppError, notFound } from '../../common/http/app-error.js';
import { decodeCursor, toPage } from '../../common/pagination/cursor.js';
import type { Transaction } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG } from '../../infra/tokens.js';
import { ShopperMailQueue } from '../../shopper-mail/shopper-mail-queue.js';
import { shopImage } from '../media.js';
import { codeHash, codeMatches, newCode, newToken, tokenHash } from '../orders/order-secrets.js';
import { numberOf, orderOf, shopView } from '../orders/order-view.js';
import { ShopLimits } from '../orders/shop-limits.js';
import { minutesAfter, refused, shopWords } from '../orders/shop-orders.service.js';
import { shopShipmentsOf } from '../shipping/shop-shipments.js';
import { ShopDb, type ShopScope } from '../shop-db.js';
import { lockShopper, rememberDelivery, shopperOf, type ShopperRow } from './shopper-session.js';

const ORDERS_PAGE_SIZE = 20;
const orderCursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

// A wrong code is written down (one try less) and then refused, so its transaction must commit
// before the refusal is thrown, as for an order's phone code (shop-orders.service.ts → CodeCheck)
type SignInCheck = { ok: false; error: AppError } | ({ ok: true } & ShopAccountSignedIn);

function codeEnded(): AppError {
  return refused(422, 'shop_account_code_ended', 'This sign-in code has ended. Ask for a new one.');
}

// Step 35a: the shoppers' accounts of one shop (docs/step-35a-shop-accounts.en.md). Every method
// runs inside ShopDb.orders, as omnivo_shop in the workspace of the shop the host names, and only
// the shop's server may call it (auth: 'shop').
@Injectable()
export class ShopAccountService {
  private readonly mediaUrl: string;

  constructor(
    private readonly shopDb: ShopDb,
    private readonly limits: ShopLimits,
    private readonly mail: ShopperMailQueue,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.mediaUrl = config.storefront.mediaUrl;
  }

  // "Send me a code". The same answer whether the email has an account or not
  async requestCode(
    host: string | undefined,
    client: string,
    { email }: ShopAccountCodeRequest,
  ): Promise<ShopAccountCodeSent> {
    const wait = await this.limits.codeWait(email, client);
    if (wait > 0) {
      throw refused(
        429,
        'shop_account_code_limit',
        'Too many codes for this email or connection.',
        {
          minutes: wait,
        },
      );
    }
    const token = newToken();
    const hash = tokenHash(token);
    const code = newCode();
    const shop = await this.shopDb.orders(host, async (tx, scope) => {
      await this.mustHaveAccounts(tx, scope);
      // The ended codes go here, with the next one asked for: no job is needed for rows this small
      await tx
        .delete(storefrontShopperCodes)
        .where(
          and(
            eq(storefrontShopperCodes.tenantId, scope.tenantId),
            lte(storefrontShopperCodes.expiresAt, scope.now),
          ),
        );
      await tx.insert(storefrontShopperCodes).values({
        tenantId: scope.tenantId,
        tokenHash: hash,
        email,
        codeHash: codeHash(this.config.storefront.codeKey, hash, code),
        expiresAt: minutesAfter(scope.now, SHOP_ACCOUNT_CODE_MINUTES),
      });
      return shopWords(tx, scope);
    });
    // Committed: now it counts, and the email goes
    await this.limits.countCode(email, client);
    await this.mail.sendCode({ to: email, shopName: shop.name, language: shop.language, code });
    return { token };
  }

  async signIn(
    host: string | undefined,
    request: ShopAccountSignInRequest,
  ): Promise<ShopAccountSignedIn> {
    const result = await this.shopDb.orders(host, (tx, shop) =>
      this.checkSignIn(tx, shop, request),
    );
    if (!result.ok) throw result.error;
    return { session: result.session, linkedOrders: result.linkedOrders };
  }

  private async checkSignIn(
    tx: Transaction,
    shop: ShopScope,
    { token, code, orders }: ShopAccountSignInRequest,
  ): Promise<SignInCheck> {
    await this.mustHaveAccounts(tx, shop);
    const hash = tokenHash(token);
    const mine = and(
      eq(storefrontShopperCodes.tenantId, shop.tenantId),
      eq(storefrontShopperCodes.tokenHash, hash),
    );
    // FOR UPDATE: two codes typed at once are checked one after the other, so five tries stay five
    const [row] = await tx.select().from(storefrontShopperCodes).where(mine).for('update');
    if (row === undefined || row.expiresAt <= shop.now) return { ok: false, error: codeEnded() };
    if (!codeMatches(this.config.storefront.codeKey, hash, code, row.codeHash)) {
      const triesLeft = row.triesLeft - 1;
      if (triesLeft === 0) {
        await tx.delete(storefrontShopperCodes).where(mine);
        return { ok: false, error: codeEnded() };
      }
      await tx.update(storefrontShopperCodes).set({ triesLeft }).where(mine);
      return {
        ok: false,
        error: refused(422, 'shop_account_code_wrong', 'The code is wrong.', { triesLeft }),
      };
    }
    // Right: it works once
    await tx.delete(storefrontShopperCodes).where(mine);

    // The account, made now if this email has none. ON CONFLICT: two browsers that sign in with a
    // new email at once get one account
    const [shopper] = await tx
      .insert(storefrontShoppers)
      .values({ tenantId: shop.tenantId, email: row.email, lastSignedInAt: shop.now })
      .onConflictDoUpdate({
        target: [storefrontShoppers.tenantId, storefrontShoppers.email],
        set: { lastSignedInAt: shop.now },
      })
      .returning();
    if (shopper === undefined) throw new Error('The shopper was not written');

    // This shopper's ended sign-ins go with the new one
    await tx
      .delete(storefrontShopperSessions)
      .where(
        and(
          eq(storefrontShopperSessions.tenantId, shop.tenantId),
          eq(storefrontShopperSessions.shopperId, shopper.id),
          lte(storefrontShopperSessions.expiresAt, shop.now),
        ),
      );
    const session = newToken();
    await tx.insert(storefrontShopperSessions).values({
      tenantId: shop.tenantId,
      shopperId: shopper.id,
      tokenHash: tokenHash(session),
      expiresAt: minutesAfter(shop.now, SHOP_ACCOUNT_SESSION_DAYS * 24 * 60),
    });
    return { ok: true, session, linkedOrders: await this.linkOrders(tx, shop, shopper, orders) };
  }

  // Decision A2: the orders this browser's cookie opens join the account. Each with its own token,
  // as on /order/<no>; one that is wrong, or in another account, is skipped
  private async linkOrders(
    tx: Transaction,
    shop: ShopScope,
    shopper: ShopperRow,
    orders: ShopAccountSignInRequest['orders'],
  ): Promise<number> {
    if (orders.length === 0) return 0;
    const linked = await tx
      .update(storefrontOrders)
      // No `version`: to the ERP nothing about the order changed, and a member with its page open
      // must not be told that someone else edited it
      .set({ shopperId: shopper.id, shopperAdded: false })
      .where(
        and(
          eq(storefrontOrders.tenantId, shop.tenantId),
          ne(storefrontOrders.status, 'pending'),
          or(
            isNull(storefrontOrders.shopperId),
            // Added by number and phone before: this browser placed it, so its address shows now
            and(
              eq(storefrontOrders.shopperId, shopper.id),
              eq(storefrontOrders.shopperAdded, true),
            ),
          ),
          or(
            ...orders.map((order) =>
              and(
                eq(storefrontOrders.orderNo, order.orderNo),
                eq(storefrontOrders.orderTokenHash, tokenHash(order.token)),
              ),
            ),
          ),
        ),
      )
      .returning({
        name: storefrontOrders.customerName,
        phone: storefrontOrders.phone,
        address: storefrontOrders.address,
        zoneId: storefrontOrders.zoneId,
        createdAt: storefrontOrders.createdAt,
      });
    const newest = linked.reduce<(typeof linked)[number] | undefined>(
      (best, order) => (best === undefined || order.createdAt > best.createdAt ? order : best),
      undefined,
    );
    if (newest !== undefined) await rememberDelivery(tx, shop, shopper.id, newest);
    return linked.length;
  }

  // A session that is gone already is signed out too: no error to show for it
  async signOut(host: string | undefined, session: string): Promise<void> {
    await this.shopDb.orders(host, async (tx, shop) => {
      await tx
        .delete(storefrontShopperSessions)
        .where(
          and(
            eq(storefrontShopperSessions.tenantId, shop.tenantId),
            eq(storefrontShopperSessions.tokenHash, tokenHash(session)),
          ),
        );
    });
  }

  account(host: string | undefined, session: string): Promise<ShopAccount> {
    return this.as(host, session, (tx, shop, shopper) => this.viewOf(tx, shop, shopper), {
      readOnly: true,
    });
  }

  update(
    host: string | undefined,
    session: string,
    { name, phone, marketing }: ShopAccountUpdate,
  ): Promise<ShopAccount> {
    return this.as(host, session, async (tx, shop, shopper) => {
      const [changed] = await tx
        .update(storefrontShoppers)
        .set({
          name: name === '' ? null : name,
          phone: phone === '' ? null : phone,
          // The moment of the first "yes" is kept while the box stays ticked
          marketingConsentAt: marketing ? (shopper.marketingConsentAt ?? shop.now) : null,
        })
        .where(this.own(shop, shopper))
        .returning();
      return this.viewOf(tx, shop, changed ?? shopper);
    });
  }

  saveAddress(
    host: string | undefined,
    session: string,
    input: ShopAccountAddressInput & { id?: string | undefined; isDefault: boolean },
  ): Promise<ShopAccount> {
    return this.as(host, session, async (tx, shop, shopper) => {
      await lockShopper(tx, shop, shopper.id);
      const [settings] = await tx
        .select({ zones: storefrontSettings.deliveryZones })
        .from(storefrontSettings)
        .where(eq(storefrontSettings.tenantId, shop.tenantId));
      if (settings?.zones.some((zone) => zone.id === input.zoneId) !== true) {
        throw refused(422, 'shop_zone_unknown', 'The delivery zone is not one the shop has.');
      }
      const saved = await this.addressesOf(tx, shop, shopper);
      const before = saved.find((address) => address.id === input.id);
      if (input.id !== undefined && before === undefined) throw notFound('Address');
      if (before === undefined && saved.length >= SHOP_ACCOUNT_ADDRESSES_MAX) {
        throw refused(422, 'shop_account_addresses_full', 'The account has all its addresses.', {
          max: SHOP_ACCOUNT_ADDRESSES_MAX,
        });
      }
      // One is always the default: the first one, and the default stays it until another takes over
      const isDefault = input.isDefault || saved.length === 0 || before?.isDefault === true;
      if (isDefault) {
        // Before the write: the unique index allows one default at every moment
        await tx
          .update(storefrontShopperAddresses)
          .set({ isDefault: false })
          .where(
            and(this.ownAddresses(shop, shopper), eq(storefrontShopperAddresses.isDefault, true)),
          );
      }
      const values = {
        name: input.name,
        phone: input.phone,
        address: input.address,
        zoneId: input.zoneId,
        isDefault,
      };
      if (before === undefined) {
        await tx
          .insert(storefrontShopperAddresses)
          .values({ tenantId: shop.tenantId, shopperId: shopper.id, ...values });
      } else {
        await tx
          .update(storefrontShopperAddresses)
          .set(values)
          .where(
            and(this.ownAddresses(shop, shopper), eq(storefrontShopperAddresses.id, before.id)),
          );
      }
      return this.viewOf(tx, shop, shopper);
    });
  }

  deleteAddress(host: string | undefined, session: string, id: string): Promise<ShopAccount> {
    return this.as(host, session, async (tx, shop, shopper) => {
      await lockShopper(tx, shop, shopper.id);
      const [gone] = await tx
        .delete(storefrontShopperAddresses)
        .where(and(this.ownAddresses(shop, shopper), eq(storefrontShopperAddresses.id, id)))
        .returning({ wasDefault: storefrontShopperAddresses.isDefault });
      const next = (await this.addressesOf(tx, shop, shopper))[0];
      if (gone?.wasDefault === true && next !== undefined) {
        await tx
          .update(storefrontShopperAddresses)
          .set({ isDefault: true })
          .where(and(this.ownAddresses(shop, shopper), eq(storefrontShopperAddresses.id, next.id)));
      }
      return this.viewOf(tx, shop, shopper);
    });
  }

  orders(
    host: string | undefined,
    session: string,
    cursor: string | undefined,
  ): Promise<ShopAccountOrderPage> {
    const after = decodeCursor(cursor, orderCursorSchema);
    return this.as(
      host,
      session,
      async (tx, shop, shopper) => {
        const at = after === undefined ? undefined : new Date(after[0]);
        const rows = await tx
          .select()
          .from(storefrontOrders)
          .where(
            and(
              this.ownOrders(shop, shopper),
              at === undefined || after === undefined
                ? undefined
                : or(
                    lt(storefrontOrders.createdAt, at),
                    and(eq(storefrontOrders.createdAt, at), lt(storefrontOrders.id, after[1])),
                  ),
            ),
          )
          .orderBy(desc(storefrontOrders.createdAt), desc(storefrontOrders.id))
          .limit(ORDERS_PAGE_SIZE + 1);
        const page = toPage(rows, ORDERS_PAGE_SIZE, (row) => [row.createdAt.toISOString(), row.id]);
        const lines =
          page.items.length === 0
            ? []
            : await tx
                .select()
                .from(storefrontOrderLines)
                .where(
                  and(
                    eq(storefrontOrderLines.tenantId, shop.tenantId),
                    inArray(
                      storefrontOrderLines.orderId,
                      page.items.map((order) => order.id),
                    ),
                  ),
                )
                .orderBy(asc(storefrontOrderLines.position));
        return {
          items: page.items.map((order) => {
            const own = lines.filter((line) => line.orderId === order.id);
            const first = own[0];
            // An order is written with its lines in one transaction
            if (first === undefined) throw new Error(`Order ${order.id} has no line`);
            const { status, waitsForCall } = shopView(order);
            return {
              orderNo: numberOf(order),
              placedAt: order.createdAt.toISOString(),
              status,
              waitsForCall,
              paymentMethod: order.paymentMethod,
              itemCount: own.reduce((count, line) => count + line.quantity, 0),
              total: order.total,
              image: shopImage(this.mediaUrl, storefrontImageSchema.parse(first.image), 'small'),
              firstItem: first.name,
            };
          }),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  order(host: string | undefined, session: string, orderNo: string): Promise<ShopAccountOrder> {
    return this.as(
      host,
      session,
      async (tx, shop, shopper) => {
        const [order] = await tx
          .select()
          .from(storefrontOrders)
          .where(and(this.ownOrders(shop, shopper), eq(storefrontOrders.orderNo, orderNo)));
        if (order === undefined) throw notFound('Order');
        const lines = await tx
          .select()
          .from(storefrontOrderLines)
          .where(
            and(
              eq(storefrontOrderLines.tenantId, shop.tenantId),
              eq(storefrontOrderLines.orderId, order.id),
            ),
          );
        const shown = orderOf(order, lines, this.mediaUrl);
        return {
          ...shown,
          // Decision A2: someone who knows a number and its phone can add the order to their own
          // account, so it must not tell them where the parcel went
          ...(order.shopperAdded && { name: null, phone: null, address: null }),
          shipments: await shopShipmentsOf(tx, shop.tenantId, order.id),
        };
      },
      { readOnly: true },
    );
  }

  // "Add an older order": the /track form's pair, with the /track form's own limit
  async addOrder(
    host: string | undefined,
    client: string,
    session: string,
    { phone, orderNo }: ShopTrackRequest,
  ): Promise<{ orderNo: string }> {
    const wait = await this.limits.trackWait(client);
    if (wait > 0) {
      throw refused(429, 'shop_track_too_many', 'Too many tries from this connection.', {
        minutes: wait,
      });
    }
    const found = await this.as(host, session, async (tx, shop, shopper) => {
      const pair = and(
        eq(storefrontOrders.tenantId, shop.tenantId),
        eq(storefrontOrders.orderNo, orderNo),
        eq(storefrontOrders.phone, phone),
        ne(storefrontOrders.status, 'pending'),
      );
      // FOR UPDATE: two accounts that add one order at once are put in a line
      const [order] = await tx
        .select({ id: storefrontOrders.id, shopperId: storefrontOrders.shopperId })
        .from(storefrontOrders)
        .where(pair)
        .for('update');
      if (order === undefined) return false;
      if (order.shopperId === shopper.id) return true;
      if (order.shopperId !== null) {
        throw refused(409, 'shop_account_order_taken', 'The order is in another account.');
      }
      await tx
        .update(storefrontOrders)
        .set({ shopperId: shopper.id, shopperAdded: true })
        .where(
          and(eq(storefrontOrders.tenantId, shop.tenantId), eq(storefrontOrders.id, order.id)),
        );
      return true;
    });
    if (!found) {
      await this.limits.trackMiss(client);
      throw refused(404, 'shop_track_not_found', 'No order has this number and mobile number.');
    }
    return { orderNo };
  }

  saved(
    host: string | undefined,
    session: string,
    change: ShopAccountSavedChange,
  ): Promise<ShopAccountSaved> {
    // An id that is no uuid is no listing: skipped, or Postgres would refuse the whole change
    const uuids = (ids: string[]) => ids.filter((id) => z.uuid().safeParse(id).success);
    const add = uuids(change.add);
    const remove = uuids(change.remove);
    return this.as(host, session, async (tx, shop, shopper) => {
      const own = and(
        eq(storefrontShopperSaved.tenantId, shop.tenantId),
        eq(storefrontShopperSaved.shopperId, shopper.id),
      );
      // The listings this role may see: the published ones (the policy on storefront_listings). So
      // an id that is not this shop's, or a draft's, is never saved and never answered
      const read = async (): Promise<string[]> =>
        (
          await tx
            .select({ id: storefrontShopperSaved.listingId })
            .from(storefrontShopperSaved)
            .innerJoin(
              storefrontListings,
              and(
                eq(storefrontListings.tenantId, storefrontShopperSaved.tenantId),
                eq(storefrontListings.id, storefrontShopperSaved.listingId),
              ),
            )
            .where(own)
            .orderBy(desc(storefrontShopperSaved.createdAt), desc(storefrontShopperSaved.listingId))
            .limit(SHOP_SAVED_MAX)
        ).map((row) => row.id);
      if (add.length === 0 && remove.length === 0) return { ids: await read() };

      await lockShopper(tx, shop, shopper.id);
      if (remove.length > 0) {
        await tx
          .delete(storefrontShopperSaved)
          .where(and(own, inArray(storefrontShopperSaved.listingId, remove)));
      }
      if (add.length > 0) {
        const shown = await tx
          .select({ id: storefrontListings.id })
          .from(storefrontListings)
          .where(
            and(
              eq(storefrontListings.tenantId, shop.tenantId),
              inArray(storefrontListings.id, add),
            ),
          );
        const known = new Set(shown.map((listing) => listing.id));
        const rows = [...new Set(add)]
          .filter((id) => known.has(id))
          // The device sends its newest first; a millisecond apart keeps that order
          .map((listingId, index) => ({
            tenantId: shop.tenantId,
            shopperId: shopper.id,
            listingId,
            createdAt: new Date(shop.now.getTime() - index),
          }));
        if (rows.length > 0) {
          await tx.insert(storefrontShopperSaved).values(rows).onConflictDoNothing();
        }
      }
      const ids = await read();
      // Past the limit the oldest go, as on the device
      if (ids.length === SHOP_SAVED_MAX) {
        await tx
          .delete(storefrontShopperSaved)
          .where(and(own, notInArray(storefrontShopperSaved.listingId, ids)));
      }
      return { ids };
    });
  }

  // Decision A4. The sessions, addresses and saved items go by CASCADE
  async deleteAccount(host: string | undefined, session: string): Promise<void> {
    await this.as(host, session, async (tx, shop, shopper) => {
      await tx
        .update(storefrontOrders)
        .set({ shopperId: null, shopperAdded: false })
        .where(
          and(
            eq(storefrontOrders.tenantId, shop.tenantId),
            eq(storefrontOrders.shopperId, shopper.id),
          ),
        );
      await tx
        .delete(storefrontShopperCodes)
        .where(
          and(
            eq(storefrontShopperCodes.tenantId, shop.tenantId),
            eq(storefrontShopperCodes.email, shopper.email),
          ),
        );
      await tx.delete(storefrontShoppers).where(this.own(shop, shopper));
    });
  }

  // One transaction as the signed-in shopper, or the refusal the shop's server drops its cookie for
  private as<T>(
    host: string | undefined,
    session: string,
    fn: (tx: Transaction, shop: ShopScope, shopper: ShopperRow) => Promise<T>,
    options: { readOnly?: boolean } = {},
  ): Promise<T> {
    return this.shopDb.orders(
      host,
      async (tx, shop) => {
        const shopper = await shopperOf(tx, shop, session);
        if (shopper === null) {
          throw refused(404, 'shop_account_signed_out', 'Nobody is signed in with this session.');
        }
        return fn(tx, shop, shopper);
      },
      options,
    );
  }

  private async mustHaveAccounts(tx: Transaction, shop: ShopScope): Promise<void> {
    const [settings] = await tx
      .select({ on: storefrontSettings.accountsOn })
      .from(storefrontSettings)
      .where(eq(storefrontSettings.tenantId, shop.tenantId));
    if (settings?.on !== true) {
      throw refused(404, 'shop_accounts_off', 'This shop has no accounts.');
    }
  }

  private own(shop: ShopScope, shopper: ShopperRow) {
    return and(
      eq(storefrontShoppers.tenantId, shop.tenantId),
      eq(storefrontShoppers.id, shopper.id),
    );
  }

  private ownAddresses(shop: ShopScope, shopper: ShopperRow) {
    return and(
      eq(storefrontShopperAddresses.tenantId, shop.tenantId),
      eq(storefrontShopperAddresses.shopperId, shopper.id),
    );
  }

  // A pending order is not an order yet: it waits for its code or its payment
  private ownOrders(shop: ShopScope, shopper: ShopperRow) {
    return and(
      eq(storefrontOrders.tenantId, shop.tenantId),
      eq(storefrontOrders.shopperId, shopper.id),
      ne(storefrontOrders.status, 'pending'),
    );
  }

  private addressesOf(tx: Transaction, shop: ShopScope, shopper: ShopperRow) {
    return tx
      .select()
      .from(storefrontShopperAddresses)
      .where(this.ownAddresses(shop, shopper))
      .orderBy(
        desc(storefrontShopperAddresses.isDefault),
        desc(storefrontShopperAddresses.createdAt),
        sql`${storefrontShopperAddresses.id} DESC`,
      );
  }

  private async viewOf(
    tx: Transaction,
    shop: ShopScope,
    shopper: ShopperRow,
  ): Promise<ShopAccount> {
    const addresses = await this.addressesOf(tx, shop, shopper);
    return {
      email: shopper.email,
      name: shopper.name,
      phone: shopper.phone,
      marketing: shopper.marketingConsentAt !== null,
      addresses: addresses.map(({ id, name, phone, address, zoneId, isDefault }) => ({
        id,
        name,
        phone,
        address,
        zoneId,
        isDefault,
      })),
    };
  }
}
