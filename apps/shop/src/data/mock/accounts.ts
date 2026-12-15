import {
  SHOP_ACCOUNT_ADDRESSES_MAX,
  SHOP_ACCOUNT_CODE_MINUTES,
  SHOP_ACCOUNT_CODE_TRIES,
  SHOP_ACCOUNT_SESSION_DAYS,
  SHOP_SAVED_MAX,
  type ShopAccount,
  type ShopAccountAddress,
  type ShopAccountAddressInput,
  type ShopDeliveryZone,
} from '@omnivo/contracts';

import type { AccountResult, ShopAccountSource } from '../types';
import { type createOrderBook, newToken } from './orders';

// Step 35a: the mock's shoppers, in memory like its orders, with the API's rules
// (apps/api/src/storefront/accounts/shop-account.service.ts). It has no limit on codes: a test signs
// in many times from one address, and the API's tests check the limits.

// The sign-in code the mock takes. It sends no email, so the page shows it
// (ShopAccountSource.testCode). Not the phone's 123456, so a test that mixes the two up fails
export const MOCK_ACCOUNT_CODE = '654321';

interface MockShopper {
  email: string;
  name: string | null;
  phone: string | null;
  marketing: boolean;
  addresses: ShopAccountAddress[];
  // Order number → added by number and phone (decision A2: without its name, phone and address)
  orders: Map<string, boolean>;
  saved: string[];
}

type OrderBook = ReturnType<typeof createOrderBook>;

export function createMockAccounts(
  now: () => Date,
  orders: OrderBook,
  zones: readonly ShopDeliveryZone[],
) {
  const shoppers = new Map<string, MockShopper>();
  const sessions = new Map<string, { email: string; endsAt: number }>();
  const codes = new Map<string, { email: string; endsAt: number; triesLeft: number }>();

  function shopperOf(session: string): MockShopper | null {
    const found = sessions.get(session);
    if (found === undefined || found.endsAt <= now().getTime()) return null;
    return shoppers.get(found.email) ?? null;
  }

  function as<T>(session: string, fn: (shopper: MockShopper) => AccountResult<T>) {
    const shopper = shopperOf(session);
    return Promise.resolve<AccountResult<T>>(
      shopper === null ? { ok: false, code: 'shop_account_signed_out' } : fn(shopper),
    );
  }

  function viewOf({ email, name, phone, marketing, addresses }: MockShopper): ShopAccount {
    const sorted = [...addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    return structuredClone({ email, name, phone, marketing, addresses: sorted });
  }

  // What an order teaches a new account (the API's rememberDelivery)
  function remember(shopper: MockShopper, delivery: ShopAccountAddressInput): void {
    shopper.name ??= delivery.name;
    shopper.phone ??= delivery.phone;
    if (shopper.addresses.length > 0) return;
    const { name, phone, address, zoneId } = delivery;
    const id = crypto.randomUUID();
    shopper.addresses.push({ id, name, phone, address, zoneId, isDefault: true });
  }

  function takenByAnother(orderNo: string, shopper: MockShopper): boolean {
    return [...shoppers.values()].some((other) => other !== shopper && other.orders.has(orderNo));
  }

  const source: ShopAccountSource = {
    testCode: MOCK_ACCOUNT_CODE,

    requestCode({ email }) {
      const token = newToken();
      codes.set(token, {
        email,
        endsAt: now().getTime() + SHOP_ACCOUNT_CODE_MINUTES * 60 * 1000,
        triesLeft: SHOP_ACCOUNT_CODE_TRIES,
      });
      return Promise.resolve({ ok: true, value: { token } });
    },

    signIn({ token, code, orders: placed }) {
      const asked = codes.get(token);
      if (asked === undefined || asked.endsAt <= now().getTime()) {
        return Promise.resolve({ ok: false, code: 'shop_account_code_ended' });
      }
      if (code !== MOCK_ACCOUNT_CODE) {
        asked.triesLeft -= 1;
        if (asked.triesLeft > 0) {
          return Promise.resolve({
            ok: false,
            code: 'shop_account_code_wrong',
            params: { triesLeft: asked.triesLeft },
          });
        }
        codes.delete(token);
        return Promise.resolve({ ok: false, code: 'shop_account_code_ended' });
      }
      codes.delete(token);
      const shopper = shoppers.get(asked.email) ?? {
        email: asked.email,
        name: null,
        phone: null,
        marketing: false,
        addresses: [],
        orders: new Map<string, boolean>(),
        saved: [],
      };
      shoppers.set(asked.email, shopper);
      let linkedOrders = 0;
      for (const pair of placed) {
        const order = orders.find(pair.orderNo, pair.token);
        if (order === null || takenByAnother(order.orderNo, shopper)) continue;
        if (shopper.orders.get(order.orderNo) === false) continue;
        shopper.orders.set(order.orderNo, false);
        linkedOrders += 1;
        const zone = zones.find((candidate) => candidate.name === order.zoneName);
        if (zone !== undefined) remember(shopper, { ...order, zoneId: zone.id });
      }
      const session = newToken();
      const endsAt = now().getTime() + SHOP_ACCOUNT_SESSION_DAYS * 24 * 60 * 60 * 1000;
      sessions.set(session, { email: shopper.email, endsAt });
      return Promise.resolve({ ok: true, value: { session, linkedOrders } });
    },

    signOut(session) {
      sessions.delete(session);
      return Promise.resolve();
    },

    view: (session) => as(session, (shopper) => ({ ok: true, value: viewOf(shopper) })),

    update: (session, { name, phone, marketing }) =>
      as(session, (shopper) => {
        shopper.name = name === '' ? null : name;
        shopper.phone = phone === '' ? null : phone;
        shopper.marketing = marketing;
        return { ok: true, value: viewOf(shopper) };
      }),

    saveAddress: (session, { id, isDefault, ...address }) =>
      as(session, (shopper) => {
        if (!zones.some((zone) => zone.id === address.zoneId)) {
          return { ok: false, code: 'shop_zone_unknown' };
        }
        const before = shopper.addresses.find((saved) => saved.id === id);
        if (id !== undefined && before === undefined) return { ok: false, code: 'not_found' };
        if (before === undefined && shopper.addresses.length >= SHOP_ACCOUNT_ADDRESSES_MAX) {
          return {
            ok: false,
            code: 'shop_account_addresses_full',
            params: { max: SHOP_ACCOUNT_ADDRESSES_MAX },
          };
        }
        const first = isDefault || shopper.addresses.length === 0 || before?.isDefault === true;
        if (first) for (const saved of shopper.addresses) saved.isDefault = false;
        const { name, phone, address: street, zoneId } = address;
        const next = { name, phone, address: street, zoneId, isDefault: first };
        if (before === undefined) shopper.addresses.unshift({ id: crypto.randomUUID(), ...next });
        else Object.assign(before, next);
        return { ok: true, value: viewOf(shopper) };
      }),

    deleteAddress: (session, id) =>
      as(session, (shopper) => {
        shopper.addresses = shopper.addresses.filter((saved) => saved.id !== id);
        const next = shopper.addresses[0];
        if (next !== undefined && !shopper.addresses.some((saved) => saved.isDefault)) {
          next.isDefault = true;
        }
        return { ok: true, value: viewOf(shopper) };
      }),

    // One page: a mock shopper never has the API's 21 orders
    orders: (session) =>
      as(session, (shopper) => {
        const items = [...shopper.orders.keys()]
          .flatMap((orderNo) => orders.shown(orderNo)?.order ?? [])
          .sort(
            (a, b) => b.placedAt.localeCompare(a.placedAt) || b.orderNo.localeCompare(a.orderNo),
          )
          .flatMap((order) => {
            const first = order.lines[0];
            if (first === undefined) return [];
            return {
              orderNo: order.orderNo,
              placedAt: order.placedAt,
              status: order.status,
              waitsForCall: order.waitsForCall,
              paymentMethod: order.paymentMethod,
              itemCount: order.lines.reduce((count, line) => count + line.quantity, 0),
              total: order.total,
              image: first.image,
              firstItem: first.name,
            };
          });
        return { ok: true, value: { items, nextCursor: null } };
      }),

    order: (session, orderNo) =>
      as(session, (shopper) => {
        const added = shopper.orders.get(orderNo);
        const found = added === undefined ? null : orders.shown(orderNo);
        if (found === null) return { ok: false, code: 'not_found' };
        return {
          ok: true,
          value: {
            ...found.order,
            ...(added === true && { name: null, phone: null, address: null }),
            shipments: found.shipments,
          },
        };
      }),

    addOrder: (session, request) =>
      as(session, (shopper) => {
        if (orders.track(request) === null) return { ok: false, code: 'shop_track_not_found' };
        if (takenByAnother(request.orderNo, shopper)) {
          return { ok: false, code: 'shop_account_order_taken' };
        }
        if (!shopper.orders.has(request.orderNo)) shopper.orders.set(request.orderNo, true);
        return { ok: true, value: { orderNo: request.orderNo } };
      }),

    saved: (session, { add, remove }) =>
      as(session, (shopper) => {
        const gone = new Set(remove);
        const kept = shopper.saved.filter((id) => !gone.has(id));
        shopper.saved = [...new Set([...add, ...kept])].slice(0, SHOP_SAVED_MAX);
        return { ok: true, value: { ids: [...shopper.saved] } };
      }),

    deleteAccount: (session) =>
      as(session, (shopper) => {
        shoppers.delete(shopper.email);
        for (const [token, { email }] of sessions) {
          if (email === shopper.email) sessions.delete(token);
        }
        return { ok: true, value: undefined };
      }),
  };

  return {
    source,
    // An order placed with a session (mock-source.ts → placeOrder)
    ordered(session: string, token: string, delivery: ShopAccountAddressInput): void {
      const shopper = shopperOf(session);
      const orderNo = orders.numberUnder(token);
      if (shopper === null || orderNo === null) return;
      shopper.orders.set(orderNo, false);
      remember(shopper, delivery);
    },
  };
}
