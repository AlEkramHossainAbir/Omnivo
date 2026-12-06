import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BILLING_APP_PATH,
  BILLING_FAKE_GATEWAY_APP_PATH,
  BILLING_NOTICE_PATH,
  BILLING_RETURN_PATH,
  type BillingCheckout,
  type BillingCheckoutInput,
  type billingGatewayPostSchema,
  type BillingChoice,
  type BillingQuote,
  billingTranIdSchema,
  compareMoney,
  isZeroMoney,
  type pageQuerySchema,
  type Redirect,
  type SubscriptionPayment,
  type SubscriptionPaymentPage,
} from '@omnivo/contracts';
import { subscriptionPayments, tenants, tenantSettings, users } from '@omnivo/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { audit } from '../common/audit/audit.js';
import { AppError, notFound } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { currentPrincipal, getTenantId, runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { CONFIG, PAYMENT_GATEWAY, WITH_TENANT } from '../infra/tokens.js';
import type { GatewayAccount, GatewayAnswer, PaymentGateway } from '../payments/gateway.js';
import { newTranId } from '../storefront/orders/payment-pages.js';
import { isoText } from '../storefront/listing-sql.js';
import { PlatformDb } from '../platform/platform-db.js';
import { StorageService } from '../storage/storage.service.js';
import { couponRefused, lockSubscription, type PaymentRow, priceChoice } from './billing-quote.js';
import { asApp, asPlatform } from './billing-roles.js';
import {
  receiptNumberFor,
  recordAnswer,
  settleFreePayment,
  startDuePeriod,
} from './billing-settle.js';
import { EntitlementService } from './entitlement.service.js';

type GatewayPost = z.output<typeof billingGatewayPostSchema>;

// The list's order: newest first, by when the try was made and then its id. The time as text with
// its microseconds, because a JavaScript Date keeps milliseconds only (coupons.service.ts)
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

function paymentsOff(): AppError {
  return new AppError(503, 'billing_payments_off', 'This server takes no payments for plans yet.');
}

// A payment's row (and the name of who started it) as the API answers it. The receipt's link is
// made per answer: a signed address that works for two hours. Step 24d: the console's payment page
// starts from the same answer (console-payments.service.ts)
export async function paymentOf(
  row: PaymentRow,
  createdByName: string | null,
  storage: StorageService,
): Promise<SubscriptionPayment> {
  let receipt: SubscriptionPayment['receipt'] = null;
  if (row.receiptNo !== null) {
    const signed =
      row.receiptFileKey === null
        ? null
        : await storage.downloadUrl(row.receiptFileKey, 'application/pdf', `${row.receiptNo}.pdf`);
    receipt = {
      number: row.receiptNo,
      download:
        signed === null ? null : { url: signed.url, expiresAt: signed.expiresAt.toISOString() },
    };
  }
  return {
    id: row.id,
    status: row.status,
    kind: row.kind,
    method: row.method,
    release: row.releaseNumber,
    plan: { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
    interval: row.interval,
    // The line as the person was shown it: BillingLine's fields, not what applying it needs
    lines: row.lines.map((line) => ({
      code: line.code,
      type: line.type,
      name: line.name,
      interval: line.interval,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      amount: line.amount,
      prorated: line.prorated,
    })),
    subtotal: row.subtotal,
    discount: row.discount,
    couponCode: row.couponCode,
    credit: row.credit,
    total: row.total,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    appliedAt: row.appliedAt?.toISOString() ?? null,
    paidWith: row.cardType,
    receipt,
    createdAt: row.createdAt.toISOString(),
    createdBy:
      row.createdBy === null || createdByName === null
        ? null
        : { id: row.createdBy, name: createdByName },
  };
}

// Step 24b: paying for the plan. Five routes for a member with core.billing.manage (the quote,
// the checkout, the list, one payment, and "check again") and the two of SSLCommerz (its return and
// its notice, 'public'). The gateway is asked outside every transaction, so no lock ever waits for
// SSLCommerz; what it answered is then recorded in a short transaction of its own
// (billing-settle.ts), under the subscription's lock.
@Injectable()
export class BillingPaymentsService {
  private readonly logger = new Logger(BillingPaymentsService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly platformDb: PlatformDb,
    private readonly entitlements: EntitlementService,
    private readonly storage: StorageService,
  ) {}

  // Omnivo's own store, or 503 when the server has none (config.ts)
  private store(): GatewayAccount {
    const store = this.config.payments.billingStore;
    if (store === null) throw paymentsOff();
    return store;
  }

  // Read only in effect, but in a transaction as the platform's role: the release and the coupon
  // are the platform's rows, and the subscription is read under its lock so the quote sees the
  // same days the checkout will. Nothing is written but a period that was due to start anyway
  async quote(choice: BillingChoice): Promise<BillingQuote> {
    this.store();
    const tenantId = getTenantId();
    const now = new Date();
    const priced = await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const { subscription, started } = await startDuePeriod(
        tx,
        await lockSubscription(tx, tenantId),
        now,
      );
      return { ...(await priceChoice(tx, subscription, choice, now)), started };
    });
    // After the commit: the period that started changed the plan the guard reads
    if (priced.started) await this.entitlements.invalidate([tenantId]);
    return priced.quote;
  }

  // The quote again, under the subscription's lock, and a payment for it. A total of ৳0 is paid at
  // once (B4); anything else opens Omnivo's SSLCommerz page after the commit
  async checkout(input: BillingCheckoutInput): Promise<BillingCheckout> {
    const store = this.store();
    const tenantId = getTenantId();
    const userId = currentPrincipal().userId;
    const now = new Date();

    const made = await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const { subscription, started } = await startDuePeriod(
        tx,
        await lockSubscription(tx, tenantId),
        now,
      );
      const priced = await priceChoice(tx, subscription, input, now);
      const { quote } = priced;
      // A coupon typed and not taken: the quote showed why, and paying without it is a new
      // choice the person makes by removing it
      if (quote.couponProblem !== null) throw couponRefused(quote.couponProblem);
      // Decision 46: the amount the person agreed to, or nothing. A newer release, the coupon's
      // last use or the clock (fewer days left, less credit) may have moved it since the quote
      if (compareMoney(input.total, quote.total) !== 0) {
        throw new AppError(409, 'billing_quote_changed', 'The price changed. Look at it again.');
      }

      const free = isZeroMoney(quote.total);
      const [payment] = await tx
        .insert(subscriptionPayments)
        .values({
          tenantId,
          status: free ? 'paid' : 'started',
          kind: quote.kind,
          method: free ? 'none' : 'sslcommerz',
          tranId: free ? null : newTranId(),
          releaseNumber: quote.release,
          planProductId: priced.plan.id,
          planPriceId: priced.planPriceId,
          planCode: priced.plan.code,
          planNameEn: priced.plan.name.en,
          planNameBn: priced.plan.name.bn,
          interval: input.interval,
          planRank: priced.planRank,
          lines: priced.lines,
          subtotal: quote.subtotal,
          discount: priced.discount,
          credit: quote.credit,
          total: quote.total,
          couponId: priced.coupon?.id ?? null,
          couponCode: priced.coupon?.code ?? null,
          couponMonths: priced.coupon?.months ?? 0,
          startsAt: priced.startsAt,
          endsAt: priced.endsAt,
          paidAt: free ? now : null,
          receiptNo: free ? await receiptNumberFor(tx, now) : null,
          createdBy: userId,
        })
        .returning();
      if (payment === undefined) throw new Error('The subscription payment was not written');

      await asApp(tx, () =>
        audit(tx, {
          action: 'subscription_payment.started',
          entityType: 'subscription_payment',
          entityId: payment.id,
          changes: {
            plan: { from: null, to: payment.planCode },
            interval: { from: null, to: payment.interval },
            kind: { from: null, to: payment.kind },
            total: { from: null, to: payment.total },
          },
        }),
      );
      if (free) await settleFreePayment(tx, subscription, payment, now, this.logger);
      return { payment, free, started, ...(await this.payerOf(tx, tenantId)) };
    });

    // After the commit: the plan may have changed this second (an upgrade covered by the credit,
    // or a waiting period that started first)
    if (made.free || made.started) await this.entitlements.invalidate([tenantId]);
    if (made.free) return { payment: await this.answerOf(made.payment.id), url: null };

    const { payment } = made;
    // newTranId() above; the column is NULL only for method none
    const tranId = payment.tranId ?? '';
    const page = await this.gateway.openPage(store, {
      tranId,
      amount: payment.total,
      returnUrl: new URL(BILLING_RETURN_PATH, this.config.apiBaseUrl).toString(),
      noticeUrl: new URL(BILLING_NOTICE_PATH, this.config.apiBaseUrl).toString(),
      customer: made.customer,
      description: `Omnivo ${payment.planNameEn} (${payment.interval === 'year' ? 'yearly' : 'monthly'})`,
      items: payment.lines.length,
      fakePageUrl: new URL(BILLING_FAKE_GATEWAY_APP_PATH, this.config.appOrigin).toString(),
    });
    if (!page.ok) {
      // The gateway refused Omnivo's store or did not answer: no page, so the try is over, and the
      // person may start another at once (a not_opened try waits for nothing). Logged, because
      // it is Omnivo's own store that failed, not the workspace
      this.logger.error(
        `SSLCommerz opened no page for subscription payment ${tranId}: ${page.problem}`,
      );
      await this.withTenant(async (tx) => {
        await asPlatform(tx);
        await tx
          .update(subscriptionPayments)
          .set({ status: 'not_opened', updatedAt: new Date() })
          .where(
            and(
              eq(subscriptionPayments.tenantId, tenantId),
              eq(subscriptionPayments.id, payment.id),
              eq(subscriptionPayments.status, 'started'),
            ),
          );
      });
      return { payment: await this.answerOf(payment.id), url: null };
    }
    return { payment: await this.answerOf(payment.id), url: page.url };
  }

  // The workspace's payments, newest first. As omnivo_app: it may read them (0097), and RLS keeps
  // them to this workspace
  list(query: z.output<typeof pageQuerySchema>): Promise<SubscriptionPaymentPage> {
    return this.withTenant(async (tx) => {
      const filters = [eq(subscriptionPayments.tenantId, getTenantId())];
      const cursor = decodeCursor(query.cursor, cursorSchema);
      if (cursor !== undefined) {
        const [createdAt, id] = cursor;
        filters.push(
          sql`(${subscriptionPayments.createdAt}, ${subscriptionPayments.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
        );
      }
      const rows = await tx
        .select({
          payment: subscriptionPayments,
          createdByName: users.fullName,
          createdKey: isoText(sql`${subscriptionPayments.createdAt}`).mapWith(String),
        })
        .from(subscriptionPayments)
        .leftJoin(users, eq(users.id, subscriptionPayments.createdBy))
        .where(and(...filters))
        // subscription_payments_tenant_created_idx
        .orderBy(desc(subscriptionPayments.createdAt), desc(subscriptionPayments.id))
        .limit(query.limit + 1);
      const page = toPage(rows, query.limit, (last) => [last.createdKey, last.payment.id]);
      return {
        items: await Promise.all(
          page.items.map((row) => paymentOf(row.payment, row.createdByName, this.storage)),
        ),
        nextCursor: page.nextCursor,
      };
    });
  }

  get(paymentId: string): Promise<SubscriptionPayment> {
    return this.answerOf(paymentId);
  }

  // "Check again": the gateway is asked by our tran_id about a try that is still started. Any
  // other try is answered as it is: paid is final, and an ended one has nothing to ask
  async check(paymentId: string): Promise<SubscriptionPayment> {
    const store = this.store();
    const tenantId = getTenantId();
    const payment = await this.withTenant(async (tx) => this.rowOf(tx, paymentId));
    if (payment.status === 'started' && payment.tranId !== null) {
      const answer = await this.gateway.find(store, payment.tranId);
      await this.record(tenantId, payment.id, answer);
    }
    return this.answerOf(paymentId);
  }

  // SSLCommerz's return (B10's fake page posts the same). Settled first when the try is known and
  // the server takes payments, then the browser goes to the Plan and billing page, which shows the
  // payment it names. Every failure ends on that page too: a browser is never left on an API error
  async gatewayReturn(post: GatewayPost): Promise<Redirect> {
    const target = new URL(BILLING_APP_PATH, this.config.appOrigin);
    try {
      const paymentId = await this.settleFromGateway(post);
      if (paymentId !== null) target.searchParams.set('payment', paymentId);
    } catch (error) {
      this.logger.error(`The billing return failed: ${String(error)}`);
    }
    return { url: target.toString() };
  }

  // SSLCommerz's own server (its IPN). Always { received: true }: an answer it does not like makes
  // it post again and again, and what it posts is only a reason to ask it ourselves
  async gatewayNotice(post: GatewayPost): Promise<{ received: true }> {
    try {
      await this.settleFromGateway(post);
    } catch (error) {
      this.logger.error(`The billing notice failed: ${String(error)}`);
    }
    return { received: true };
  }

  // The try a gateway's post names, settled: the payment's id, or null when the post names no
  // try of ours. Nothing in the post is believed but the two ids: the gateway is asked itself, by
  // the val_id when there is one (the paid case), else by our tran_id
  private async settleFromGateway(post: GatewayPost): Promise<string | null> {
    const tranId = billingTranIdSchema.safeParse(post.tran_id);
    if (!tranId.success) return null;
    // Before anyone knows the workspace: as omnivo_platform, whose policy sees every payment
    // (0097). Read only: this read decides nothing
    const [found] = await this.platformDb.staff(
      (tx) =>
        tx
          .select({
            id: subscriptionPayments.id,
            tenantId: subscriptionPayments.tenantId,
            status: subscriptionPayments.status,
          })
          .from(subscriptionPayments)
          .where(eq(subscriptionPayments.tranId, tranId.data)),
      { readOnly: true },
    );
    if (found === undefined) {
      // Made up, or another system's id. Logged, so money that arrived for it can be found in
      // SSLCommerz's panel
      this.logger.warn(`SSLCommerz came back for an unknown billing tran_id ${tranId.data}`);
      return null;
    }
    const store = this.config.payments.billingStore;
    if (found.status === 'paid' || store === null) return found.id;

    let answer: GatewayAnswer = { kind: 'none' };
    if (post.val_id !== null) answer = await this.gateway.validate(store, post.val_id);
    if (answer.kind === 'none') answer = await this.gateway.find(store, tranId.data);
    await this.record(found.tenantId, found.id, answer);
    return found.id;
  }

  // An answer recorded in the workspace's own transaction (its audit row and its outbox event need
  // its tenant context), then the plan's cache cleared once it is committed
  private async record(tenantId: string, paymentId: string, answer: GatewayAnswer): Promise<void> {
    const result = await runWithTenant(tenantId, () =>
      this.withTenant(async (tx) => {
        await asPlatform(tx);
        return recordAnswer(tx, tenantId, paymentId, answer, new Date(), this.logger);
      }),
    );
    if (result?.planChanged === true) await this.entitlements.invalidate([tenantId]);
  }

  private async rowOf(tx: Transaction, paymentId: string): Promise<PaymentRow> {
    const [row] = await tx
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.tenantId, getTenantId()),
          eq(subscriptionPayments.id, paymentId),
        ),
      );
    if (row === undefined) throw notFound('Payment');
    return row;
  }

  // One payment as the routes answer it, read after the commit as omnivo_app
  private answerOf(paymentId: string): Promise<SubscriptionPayment> {
    return this.withTenant(async (tx) => {
      const row = await this.rowOf(tx, paymentId);
      const [person] =
        row.createdBy === null
          ? []
          : await tx
              .select({ name: users.fullName })
              .from(users)
              .where(eq(users.id, row.createdBy));
      return paymentOf(row, person?.name ?? null, this.storage);
    });
  }

  // What SSLCommerz asks about the customer, from the workspace's settings. Its page wants a
  // phone and an address; a workspace that has typed none sends a placeholder, because the
  // receipt (ours) is what counts, not the gateway's copy. Read as omnivo_app (the settings are
  // the workspace's), in the checkout's transaction
  private async payerOf(
    tx: Transaction,
    tenantId: string,
  ): Promise<{ customer: { name: string; phone: string; address: string; area: string } }> {
    return asApp(tx, async () => {
      const [row] = await tx
        .select({
          name: tenants.name,
          legalName: tenantSettings.legalName,
          phone: tenantSettings.phone,
          address: tenantSettings.address,
        })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      return {
        customer: {
          name: row?.legalName ?? row?.name ?? 'Omnivo workspace',
          phone: row?.phone ?? 'Not given',
          address: row?.address ?? 'Bangladesh',
          area: 'Bangladesh',
        },
      };
    });
  }
}
