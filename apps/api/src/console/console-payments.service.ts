import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type AddPaymentNoteInput,
  type ConsolePayment,
  type ConsolePaymentPage,
  type consolePaymentQuerySchema,
  type ConsolePaymentSummary,
  type consolePaymentSummaryQuerySchema,
  platformDayStart,
  SUBSCRIPTION_PAYMENT_METHODS,
  subtractMoney,
  sumMoney,
} from '@omnivo/contracts';
import { subscriptionPaymentNotes, subscriptionPayments, tenants, users } from '@omnivo/db';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, desc, eq, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { containsPattern } from '../common/db/search.js';
import { AppError, notFound } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { CONFIG, PAYMENT_GATEWAY, WITH_TENANT } from '../infra/tokens.js';
import type { PaymentGateway } from '../payments/gateway.js';
import { paymentOf } from '../billing/billing-payments.service.js';
import { asPlatform } from '../billing/billing-roles.js';
import { recordAnswer } from '../billing/billing-settle.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { StorageService } from '../storage/storage.service.js';
import { isoText } from '../storefront/listing-sql.js';

type PaymentQuery = z.output<typeof consolePaymentQuerySchema>;
type SummaryQuery = z.output<typeof consolePaymentSummaryQuerySchema>;

// [created_at as Postgres's own text to the microsecond, id]: newest first (coupons.service.ts)
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

const DAY_MS = 24 * 60 * 60 * 1000;

// Who started a payment, and who typed a bank transfer: two looks at users in one query
const startedBy = alias(users, 'started_by');
const recordedBy = alias(users, 'recorded_by');

// The filters the list and its totals share (D8, D20). The days are the day a payment was made in
// Omnivo's time zone, both included: from the first moment of `from` to the first moment after
// `to` (a day is 24 hours in Dhaka, platformDayStart)
function paymentFilters(query: SummaryQuery): SQL[] {
  const p = subscriptionPayments;
  const filters: SQL[] = [];
  if (query.tenantId !== undefined) filters.push(eq(p.tenantId, query.tenantId));
  if (query.method !== undefined) filters.push(eq(p.method, query.method));
  if (query.from !== undefined) {
    filters.push(sql`${p.createdAt} >= ${platformDayStart(query.from).toISOString()}::timestamptz`);
  }
  if (query.to !== undefined) {
    const end = new Date(platformDayStart(query.to).getTime() + DAY_MS);
    filters.push(sql`${p.createdAt} < ${end.toISOString()}::timestamptz`);
  }
  // A receipt number, a transaction id, or a part of the workspace's name or subdomain: what a
  // bank statement, SSLCommerz's panel or a phone call gives
  if (query.search !== undefined && query.search !== '') {
    const pattern = containsPattern(query.search);
    filters.push(sql`(lower(${p.receiptNo}) LIKE ${pattern}
      OR lower(${p.tranId}) LIKE ${pattern}
      OR lower(${p.bankReference}) LIKE ${pattern}
      OR lower(${tenants.name}) LIKE ${pattern}
      OR lower(${tenants.slug}) LIKE ${pattern})`);
  }
  return filters;
}

function paymentsOff(): AppError {
  return new AppError(503, 'billing_payments_off', 'This server takes no payments for plans yet.');
}

// Step 24d (D7, D8, D22): the console's Payments pages: every workspace's payments, their totals,
// one payment with what only the team sees, "Check with SSLCommerz" and the notes. The reads as
// omnivo_platform (PlatformDb), whose policy sees every workspace's payments (0097) and notes
// (0099); "check" records the gateway's answer in the workspace's own transaction, like 24b's
@Injectable()
export class ConsolePaymentsService {
  private readonly logger = new Logger(ConsolePaymentsService.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly entitlements: EntitlementService,
    private readonly storage: StorageService,
  ) {}

  list(query: PaymentQuery): Promise<ConsolePaymentPage> {
    return this.platformDb.staff(
      async (tx) => {
        const filters = paymentFilters(query);
        if (query.status !== undefined) filters.push(eq(subscriptionPayments.status, query.status));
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
            workspace: { id: tenants.id, name: tenants.name, slug: tenants.slug },
            createdKey: isoText(sql`${subscriptionPayments.createdAt}`).mapWith(String),
          })
          .from(subscriptionPayments)
          .innerJoin(tenants, eq(tenants.id, subscriptionPayments.tenantId))
          .where(and(...filters))
          // subscription_payments_created_idx (0098)
          .orderBy(desc(subscriptionPayments.createdAt), desc(subscriptionPayments.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.payment.id]);
        return {
          items: page.items.map(({ payment, workspace }) => ({
            id: payment.id,
            workspace: { id: workspace.id, name: workspace.name, subdomain: workspace.slug },
            status: payment.status,
            kind: payment.kind,
            method: payment.method,
            plan: {
              code: payment.planCode,
              name: { en: payment.planNameEn, bn: payment.planNameBn },
            },
            interval: payment.interval,
            total: payment.total,
            receiptNo: payment.receiptNo,
            paidAt: payment.paidAt?.toISOString() ?? null,
            createdAt: payment.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  // The KPI strip: the paid payments the filters keep, counted by the database over the whole
  // list, never over the page the console shows (D20)
  summary(query: SummaryQuery): Promise<ConsolePaymentSummary> {
    return this.platformDb.staff(
      async (tx) => {
        const rows = await tx
          .select({
            method: subscriptionPayments.method,
            total: sql<string>`sum(${subscriptionPayments.total})::text`,
            count: sql<number>`count(*)::int`.mapWith(Number),
          })
          .from(subscriptionPayments)
          .innerJoin(tenants, eq(tenants.id, subscriptionPayments.tenantId))
          .where(and(eq(subscriptionPayments.status, 'paid'), ...paymentFilters(query)))
          .groupBy(subscriptionPayments.method);
        // Every method, in the contracts' order, with 0 for the ones nobody paid with: the strip
        // keeps its cells where they were
        const byMethod = SUBSCRIPTION_PAYMENT_METHODS.map((method) => {
          const row = rows.find((candidate) => candidate.method === method);
          return { method, total: row?.total ?? '0', count: row?.count ?? 0 };
        });
        return {
          paidTotal: sumMoney(byMethod.map((row) => row.total)),
          paidCount: byMethod.reduce((sum, row) => sum + row.count, 0),
          byMethod,
        };
      },
      { readOnly: true },
    );
  }

  get(paymentId: string): Promise<ConsolePayment> {
    return this.platformDb.staff((tx) => this.read(tx, paymentId), { readOnly: true });
  }

  // The settle of 24b once more, for a try still started (D8): SSLCommerz is asked by our tran_id
  // outside every transaction, and its answer recorded in the workspace's own transaction. Only
  // the gateway's word moves the payment, so platform.payments.read is enough (D22)
  async check(paymentId: string): Promise<ConsolePayment> {
    const found = await this.platformDb.staff(
      async (tx) => {
        const [row] = await tx
          .select({
            tenantId: subscriptionPayments.tenantId,
            status: subscriptionPayments.status,
            tranId: subscriptionPayments.tranId,
          })
          .from(subscriptionPayments)
          .where(eq(subscriptionPayments.id, paymentId));
        if (row === undefined) throw notFound('Payment');
        return row;
      },
      { readOnly: true },
    );
    if (found.status === 'started' && found.tranId !== null) {
      const store = this.config.payments.billingStore;
      if (store === null) throw paymentsOff();
      const answer = await this.gateway.find(store, found.tranId);
      const result = await runWithTenant(found.tenantId, () =>
        this.withTenant(async (tx) => {
          await asPlatform(tx);
          return recordAnswer(tx, found.tenantId, paymentId, answer, new Date(), this.logger);
        }),
      );
      if (result?.planChanged === true) await this.entitlements.invalidate([found.tenantId]);
    }
    return this.get(paymentId);
  }

  // A note, only ever added (D7): money given back from the bank, a transfer in two parts
  async addNote(paymentId: string, input: AddPaymentNoteInput): Promise<ConsolePayment> {
    await this.platformDb.staff(async (tx) => {
      const [payment] = await tx
        .select({ tenantId: subscriptionPayments.tenantId })
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.id, paymentId));
      if (payment === undefined) throw notFound('Payment');
      await tx.insert(subscriptionPaymentNotes).values({
        tenantId: payment.tenantId,
        paymentId,
        text: input.text,
        createdBy: currentStaffId(),
      });
      await platformAudit(tx, {
        action: 'subscription_payment.noted',
        entityType: 'subscription_payment',
        entityId: paymentId,
        workspaceId: payment.tenantId,
        changes: { note: { from: null, to: input.text } },
      });
    });
    return this.get(paymentId);
  }

  // One payment as the console shows it: the member's answer (24b's paymentOf), with the
  // workspace, the gateway's facts, the bank transfer and the notes
  private async read(tx: Transaction, paymentId: string): Promise<ConsolePayment> {
    const [row] = await tx
      .select({
        payment: subscriptionPayments,
        workspace: { id: tenants.id, name: tenants.name, slug: tenants.slug },
        startedByName: startedBy.fullName,
        recordedByName: recordedBy.fullName,
      })
      .from(subscriptionPayments)
      .innerJoin(tenants, eq(tenants.id, subscriptionPayments.tenantId))
      .leftJoin(startedBy, eq(startedBy.id, subscriptionPayments.createdBy))
      .leftJoin(recordedBy, eq(recordedBy.id, subscriptionPayments.recordedBy))
      .where(eq(subscriptionPayments.id, paymentId));
    if (row === undefined) throw notFound('Payment');
    const { payment } = row;

    const notes = await tx
      .select({
        id: subscriptionPaymentNotes.id,
        text: subscriptionPaymentNotes.text,
        createdAt: subscriptionPaymentNotes.createdAt,
        byId: subscriptionPaymentNotes.createdBy,
        byName: users.fullName,
      })
      .from(subscriptionPaymentNotes)
      .leftJoin(users, eq(users.id, subscriptionPaymentNotes.createdBy))
      .where(
        and(
          eq(subscriptionPaymentNotes.tenantId, payment.tenantId),
          eq(subscriptionPaymentNotes.paymentId, payment.id),
        ),
      )
      // subscription_payment_notes_payment_idx
      .orderBy(asc(subscriptionPaymentNotes.createdAt), asc(subscriptionPaymentNotes.id));

    return {
      ...(await paymentOf(payment, row.startedByName, this.storage)),
      workspace: { id: row.workspace.id, name: row.workspace.name, subdomain: row.workspace.slug },
      gateway:
        payment.tranId === null
          ? null
          : {
              tranId: payment.tranId,
              valId: payment.valId,
              bankTranId: payment.bankTranId,
              storeAmount: payment.storeAmount,
              // What SSLCommerz kept of it, once it paid out (24b's mismatch() refuses a payout
              // above the amount, so this is never below zero)
              fee:
                payment.storeAmount === null
                  ? null
                  : subtractMoney(payment.total, payment.storeAmount),
            },
      bankTransfer:
        payment.receivedOn === null || payment.bankReference === null
          ? null
          : {
              receivedOn: payment.receivedOn,
              reference: payment.bankReference,
              recordedBy:
                payment.recordedBy === null || row.recordedByName === null
                  ? null
                  : { id: payment.recordedBy, fullName: row.recordedByName },
            },
      notes: notes.map((note) => ({
        id: note.id,
        text: note.text,
        createdAt: note.createdAt.toISOString(),
        by: note.byName === null ? null : { id: note.byId, fullName: note.byName },
      })),
    };
  }
}
