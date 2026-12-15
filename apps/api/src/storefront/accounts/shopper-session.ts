import type { ShopAccountAddressInput } from '@omnivo/contracts';
import {
  storefrontSettings,
  storefrontShopperAddresses,
  storefrontShoppers,
  storefrontShopperSessions,
} from '@omnivo/db';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import type { Transaction } from '../../common/tenant/with-tenant.js';
import { tokenHash } from '../orders/order-secrets.js';
import type { ShopScope } from '../shop-db.js';

export type ShopperRow = typeof storefrontShoppers.$inferSelect;

// Step 35a: the signed-in shopper under a session's token, or null: unknown, ended, another shop's,
// or a shop whose owner turned accounts off (the sessions stay, and work again if it is turned
// back on). Runs inside ShopDb.orders, so the tenant is the shop's the host names
export async function shopperOf(
  tx: Transaction,
  shop: ShopScope,
  session: string,
): Promise<ShopperRow | null> {
  const [found] = await tx
    .select({ shopper: storefrontShoppers })
    .from(storefrontShopperSessions)
    .innerJoin(
      storefrontShoppers,
      and(
        eq(storefrontShoppers.tenantId, storefrontShopperSessions.tenantId),
        eq(storefrontShoppers.id, storefrontShopperSessions.shopperId),
      ),
    )
    .innerJoin(
      storefrontSettings,
      and(
        eq(storefrontSettings.tenantId, storefrontShopperSessions.tenantId),
        eq(storefrontSettings.accountsOn, true),
      ),
    )
    .where(
      and(
        eq(storefrontShopperSessions.tenantId, shop.tenantId),
        eq(storefrontShopperSessions.tokenHash, tokenHash(session)),
        gt(storefrontShopperSessions.expiresAt, shop.now),
      ),
    );
  return found?.shopper ?? null;
}

// Takes the shopper's row for this transaction. Every change of their addresses or saved items goes
// through it, so two tabs cannot both make the sixth address or the second default
export async function lockShopper(
  tx: Transaction,
  shop: ShopScope,
  shopperId: string,
): Promise<void> {
  await tx
    .select({ id: storefrontShoppers.id })
    .from(storefrontShoppers)
    .where(
      and(eq(storefrontShoppers.tenantId, shop.tenantId), eq(storefrontShoppers.id, shopperId)),
    )
    .for('update');
}

// What an order teaches the account: the name and the phone while it has none, and the address
// while none is saved. Never more: a gift sent to a friend must not replace the shopper's own
export async function rememberDelivery(
  tx: Transaction,
  shop: ShopScope,
  shopperId: string,
  delivery: ShopAccountAddressInput,
): Promise<void> {
  await lockShopper(tx, shop, shopperId);
  const mine = and(
    eq(storefrontShoppers.tenantId, shop.tenantId),
    eq(storefrontShoppers.id, shopperId),
  );
  await tx
    .update(storefrontShoppers)
    .set({ name: delivery.name })
    .where(and(mine, isNull(storefrontShoppers.name)));
  await tx
    .update(storefrontShoppers)
    .set({ phone: delivery.phone })
    .where(and(mine, isNull(storefrontShoppers.phone)));

  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(storefrontShopperAddresses)
    .where(
      and(
        eq(storefrontShopperAddresses.tenantId, shop.tenantId),
        eq(storefrontShopperAddresses.shopperId, shopperId),
      ),
    );
  if (count > 0) return;
  await tx.insert(storefrontShopperAddresses).values({
    tenantId: shop.tenantId,
    shopperId,
    name: delivery.name,
    phone: delivery.phone,
    address: delivery.address,
    zoneId: delivery.zoneId,
    isDefault: true,
  });
}
