import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { type CourierHistoryAnswer, courierHistoryAnswerSchema } from '@omnivo/contracts';
import { courierAccounts, storefrontOrders } from '@omnivo/db';
import { and, asc, desc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import type { Redis } from 'ioredis';

import { audit, created } from '../../common/audit/audit.js';
import { AppError, notFound } from '../../common/http/app-error.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { ShippingConfig } from '../../config.js';
import { PHONE_HISTORY, REDIS, SHIPPING_CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import type { PhoneHistoryReader } from '../../shipping/phone-history.js';
import { openPanel } from '../shipping/courier-keys.js';

// P5: a check is kept this long, and the page shows it to everyone who opens the order
const KEPT_SECONDS = 24 * 60 * 60;
// P6: the most checks a workspace makes in one hour, so a stuck script or fast clicks never sign
// in to the shop's Steadfast panel 200 times
export const MAX_CHECKS_PER_HOUR = 30;

interface PanelAccount {
  id: string;
  tenantId: string;
  panelSealed: Buffer | null;
  panelKeyVersion: number | null;
}

function loginFailed(): AppError {
  return new AppError(
    422,
    'courier_panel_login_failed',
    'Steadfast refused the panel sign-in. Check it in Shop couriers.',
  );
}

// Step 39: the Steadfast phone check of a shop order (the guide's P1–P9). The GET reads only what
// is kept; the POST signs in to the panel inside the request (P4), like "Test connection", with no
// row locked while Steadfast thinks. Redis keeps the answer (P5): it is a copy of Steadfast's
// numbers with a short life, not a record of ours, so it gets no table
@Injectable()
export class CourierHistoryService {
  private readonly logger = new Logger(CourierHistoryService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(SHIPPING_CONFIG) private readonly shipping: ShippingConfig,
    @Inject(PHONE_HISTORY) private readonly panel: PhoneHistoryReader,
  ) {}

  // The kept answer, or 'none' / 'unavailable'. Never calls Steadfast, so opening an order costs
  // nothing
  async get(orderId: string): Promise<CourierHistoryAnswer> {
    const { phone, account } = await this.withTenant((tx) => this.read(tx, orderId));
    if (account === null) return { kind: 'unavailable' };
    const kept = await this.redis.get(keyOf(getTenantId(), phone));
    return kept === null ? { kind: 'none' } : parseKept(kept);
  }

  async check(orderId: string): Promise<CourierHistoryAnswer> {
    const tenantId = getTenantId();
    // 1. The order's phone and the account, in a short transaction let go before the call
    const { phone, account } = await this.withTenant((tx) => this.read(tx, orderId));
    if (account === null) return { kind: 'unavailable' };
    // A sign-in this server can't open (no CREDENTIALS_KEY, or sealed by another key) is answered
    // like a refused one: typing it again in Shop couriers seals it with this server's key
    const login = openPanel(this.shipping.credentialsKey, account);
    if (login === null) {
      this.logger.error(
        `The panel sign-in of courier account ${account.id} (tenant ${tenantId}) cannot be opened`,
      );
      throw loginFailed();
    }

    // 2. The hourly limit, counted before the call, so a failing panel counts too
    await this.countCheck(tenantId);

    // 3. Ask the panel
    const answer = await this.panel.check(login, phone);
    if (answer.kind === 'login_failed') throw loginFailed();
    if (answer.kind === 'unreadable') {
      throw new AppError(
        503,
        'courier_panel_unreadable',
        "Steadfast's panel answered in a way Omnivo can't read.",
      );
    }
    if (answer.kind === 'problem') {
      throw new AppError(503, 'courier_panel_unreachable', "Steadfast's panel did not answer.");
    }

    // 4. Keep it 24 hours, and write the audit row without the phone or the numbers (P9)
    const result: CourierHistoryAnswer = {
      kind: 'history',
      courier: 'steadfast',
      history: {
        delivered: answer.delivered,
        cancelled: answer.cancelled,
        total: answer.delivered + answer.cancelled,
      },
      checkedAt: new Date().toISOString(),
    };
    await this.redis.set(keyOf(tenantId, phone), JSON.stringify(result), 'EX', KEPT_SECONDS);
    await this.withTenant((tx) =>
      audit(tx, {
        action: 'storefront_order.courier_history_checked',
        entityType: 'storefront_order',
        entityId: orderId,
        changes: created({ courier: 'steadfast' }),
      }),
    );
    return result;
  }

  // The order in this workspace (a pending one is the shopper's, not the ERP's: 404 like the
  // order page) and the account to sign in with: the default when it is an active Steadfast account
  // with a panel sign-in (the shop ships with it every day), else the oldest such account
  private async read(
    tx: Transaction,
    orderId: string,
  ): Promise<{ phone: string; account: PanelAccount | null }> {
    const tenantId = getTenantId();
    const [order] = await tx
      .select({ phone: storefrontOrders.phone })
      .from(storefrontOrders)
      .where(
        and(
          eq(storefrontOrders.tenantId, tenantId),
          eq(storefrontOrders.id, orderId),
          ne(storefrontOrders.status, 'pending'),
        ),
      );
    if (order === undefined) throw notFound('Shop order');
    const [account] = await tx
      .select({
        id: courierAccounts.id,
        tenantId: courierAccounts.tenantId,
        panelSealed: courierAccounts.panelSealed,
        panelKeyVersion: courierAccounts.panelKeyVersion,
      })
      .from(courierAccounts)
      .where(
        and(
          eq(courierAccounts.tenantId, tenantId),
          eq(courierAccounts.provider, 'steadfast'),
          isNull(courierAccounts.archivedAt),
          isNotNull(courierAccounts.panelSealed),
        ),
      )
      .orderBy(
        desc(courierAccounts.isDefault),
        asc(courierAccounts.createdAt),
        asc(courierAccounts.id),
      )
      .limit(1);
    return { phone: order.phone, account: account ?? null };
  }

  // One counter per workspace and clock hour. INCR first, so two checks at once both count; the
  // expiry is set with the first. Redis down is an error (500): no limit would let a script through
  private async countCheck(tenantId: string): Promise<void> {
    const hour = Math.floor(Date.now() / 3_600_000);
    const key = `t:${tenantId}:courier-history-count:${String(hour)}`;
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 3600);
    if (count > MAX_CHECKS_PER_HOUR) {
      throw new AppError(429, 'courier_history_limit', 'Too many phone checks this hour.');
    }
  }
}

// The workspace is in the key, so two shops never share an answer (each checks with its own
// sign-in). The phone is hashed, so a Redis dump does not list shoppers' phones
export function keyOf(tenantId: string, phone: string): string {
  const hash = createHash('sha256').update(phone).digest('hex');
  return `t:${tenantId}:courier-history:${hash}`;
}

// A kept answer in a shape this build can't read (an older deploy wrote it) is no answer: the
// member just checks again. Only a 'history' answer is ever kept
function parseKept(text: string): CourierHistoryAnswer {
  try {
    const parsed = courierHistoryAnswerSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.kind === 'history' ? parsed.data : { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
}
