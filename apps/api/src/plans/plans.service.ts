import { Injectable } from '@nestjs/common';
import {
  type AuditValue,
  compareMoney,
  type CreatePlanProductInput,
  MAX_PLAN_PRODUCTS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanInterval,
  type PlanPriceHistory,
  type PlanProduct,
  type PlanProductList,
  type planProductQuerySchema,
  type UpdatePlanProductInput,
} from '@omnivo/contracts';
import { planEntitlements, planPrices, planProducts, users } from '@omnivo/db';
import { and, asc, count, desc, eq, gt, isNull, lt, max, sql } from 'drizzle-orm';
import type { z } from 'zod';

import { created, diff } from '../common/audit/audit.js';
import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { lockDraft } from './plan-draft-lock.js';
import {
  type ProductRow,
  readArchivedProducts,
  readCurrentProducts,
  readProduct,
  readRelease,
} from './plan-read.js';

type ProductQuery = z.output<typeof planProductQuerySchema>;
// What the form saves, for a new product and a change alike (the type is chosen once, the
// version is the change's own)
type PlanFields = Omit<CreatePlanProductInput, 'type'>;

// ---------------------------------------------------------------------------------------------
// The errors

function codeTaken(): AppError {
  return new AppError(409, 'plan_code_taken', 'Another product has this code.', {
    fieldErrors: { code: ['plan_code_taken'] },
  });
}

function codeLocked(): AppError {
  return new AppError(409, 'plan_code_locked', 'A release has had this product.', {
    fieldErrors: { code: ['plan_code_locked'] },
  });
}

function archived(): AppError {
  return new AppError(409, 'plan_archived', 'The product is archived.');
}

// The database's answers in the form's words. The code's unique key covers archived products too
// (an old link to "growth" must never reach a new product of that name). The locked code is
// checked in TypeScript first; 0091's trigger is the guard for a bug that skips that check
function mapped(error: unknown): unknown {
  if (isUniqueViolation(error, 'plan_products_code_key')) return codeTaken();
  if (isCheckViolation(error, 'plan_products_code_locked')) return codeLocked();
  return error;
}

// ---------------------------------------------------------------------------------------------
// The audit log's values: plain strings, numbers and booleans (auditValueSchema)

function bulletsText(product: PlanProduct): string {
  return product.bullets.map((line) => `${line.en} / ${line.bn ?? ''}`).join('\n');
}

function entitlementsText(entitlements: readonly PlanEntitlement[]): string {
  return entitlements
    .map(({ key, limit }) => (limit === null ? key : `${key}=${String(limit)}`))
    .join(', ');
}

// Both sides of a change are read back from the database, so an amount is always "1500.0000" and
// an unchanged box is no change
function priceText(product: PlanProduct, interval: PlanInterval): string | null {
  return product.prices.find((price) => price.interval === interval)?.amount ?? null;
}

function snapshot(product: PlanProduct): Record<string, AuditValue> {
  return {
    code: product.code,
    type: product.type,
    name: product.name.en,
    nameBn: product.name.bn,
    audience: product.audience.en,
    audienceBn: product.audience.bn,
    bullets: bulletsText(product),
    badge: product.badge?.en ?? null,
    badgeBn: product.badge?.bn ?? null,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    monthPrice: priceText(product, 'month'),
    yearPrice: priceText(product, 'year'),
    entitlements: entitlementsText(product.entitlements),
  };
}

// ---------------------------------------------------------------------------------------------
// Writing

// The columns the form writes, from the checked input
function columnsOf(input: PlanFields) {
  return {
    code: input.code,
    nameEn: input.name.en,
    nameBn: input.name.bn,
    audienceEn: input.audience.en,
    audienceBn: input.audience.bn,
    bullets: input.bullets,
    badgeEn: input.badge?.en ?? null,
    badgeBn: input.badge?.bn ?? null,
    highlight: input.highlight,
    showOnWebsite: input.showOnWebsite,
    contactSales: input.contactSales,
  };
}

// A box per interval. Empty = no price; the same amount as now = the same row (no new id, so a
// "Save" with nothing changed makes no price); anything else = a new row (decision 4). An old row
// is never changed: from step 24 a subscription keeps the id of the price it bought
async function pricePointers(
  tx: Transaction,
  productId: string,
  input: PlanFields['prices'],
  current: PlanProduct | undefined,
  staffId: string,
): Promise<{ monthPriceId: string | null; yearPriceId: string | null }> {
  const pointers: Record<PlanInterval, string | null> = { month: null, year: null };
  for (const interval of PLAN_INTERVALS) {
    const amount = input[interval];
    if (amount === null) continue;
    const now = current?.prices.find((price) => price.interval === interval);
    if (now !== undefined && compareMoney(now.amount, amount) === 0) {
      pointers[interval] = now.id;
      continue;
    }
    const [row] = await tx
      .insert(planPrices)
      .values({ productId, interval, currency: 'BDT', amount, createdBy: staffId })
      .returning({ id: planPrices.id });
    if (!row) throw new Error('The price insert returned no row');
    pointers[interval] = row.id;
  }
  return { monthPriceId: pointers.month, yearPriceId: pointers.year };
}

// Replaced whole: the form sends the full list, and a key left out is a key taken away
async function replaceEntitlements(
  tx: Transaction,
  productId: string,
  entitlements: readonly PlanEntitlement[],
): Promise<void> {
  await tx.delete(planEntitlements).where(eq(planEntitlements.productId, productId));
  if (entitlements.length === 0) return;
  await tx
    .insert(planEntitlements)
    .values(
      entitlements.map(({ key, limit }) => ({ productId, featureKey: key, limitValue: limit })),
    );
}

// The product's row, locked until the transaction ends, after the version check: someone saved it
// after this form opened, so this save would undo their change
async function lockProduct(tx: Transaction, id: string, version: number): Promise<ProductRow> {
  const [row] = await tx.select().from(planProducts).where(eq(planProducts.id, id)).for('update');
  if (!row) throw notFound('Plan product');
  if (row.version !== version) throw versionConflict();
  return row;
}

// The last place on the pricing page now (0 when nothing is on it)
async function lastPlace(tx: Transaction): Promise<number> {
  const [row] = await tx
    .select({ last: max(planProducts.sortOrder) })
    .from(planProducts)
    .where(isNull(planProducts.archivedAt));
  return row?.last ?? 0;
}

async function mustRead(tx: Transaction, id: string): Promise<PlanProduct> {
  const product = await readProduct(tx, id);
  if (!product) throw notFound('Plan product');
  return product;
}

// Step 23a: the console's plans, modules and add-ons (adminPlans in the contracts). Every change
// is one transaction as omnivo_platform (PlatformDb.staff), under the draft's lock (lockDraft),
// with its audit row inside it. Nothing here touches a release: the website changes only on
// Publish (plan-releases.service.ts).
@Injectable()
export class PlansService {
  constructor(private readonly platformDb: PlatformDb) {}

  list(query: ProductQuery): Promise<PlanProductList> {
    return this.platformDb.staff(
      async (tx) => ({
        items:
          query.view === 'current' ? await readCurrentProducts(tx) : await readArchivedProducts(tx),
      }),
      { readOnly: true },
    );
  }

  get(id: string): Promise<PlanProduct> {
    return this.platformDb.staff((tx) => mustRead(tx, id), { readOnly: true });
  }

  // Every price the product ever had, newest first: which one the draft has now, and which one
  // the website sells (the newest release's)
  priceHistory(id: string): Promise<PlanPriceHistory> {
    return this.platformDb.staff(
      async (tx) => {
        const [product] = await tx
          .select({ month: planProducts.monthPriceId, year: planProducts.yearPriceId })
          .from(planProducts)
          .where(eq(planProducts.id, id));
        if (!product) throw notFound('Plan product');

        const live = await readRelease(tx);
        const liveIds = new Set(
          live?.snapshot.products.find((item) => item.id === id)?.prices.map((price) => price.id) ??
            [],
        );

        const rows = await tx
          .select({
            id: planPrices.id,
            interval: planPrices.interval,
            currency: planPrices.currency,
            amount: planPrices.amount,
            createdAt: planPrices.createdAt,
            creatorId: planPrices.createdBy,
            creatorName: users.fullName,
          })
          .from(planPrices)
          .leftJoin(users, and(eq(users.id, planPrices.createdBy), isNull(users.deletedAt)))
          .where(eq(planPrices.productId, id))
          .orderBy(desc(planPrices.createdAt), desc(planPrices.id));

        return {
          items: rows.map((row) => ({
            id: row.id,
            interval: row.interval,
            currency: row.currency,
            amount: row.amount,
            createdAt: row.createdAt.toISOString(),
            createdBy:
              row.creatorId === null || row.creatorName === null
                ? null
                : { id: row.creatorId, name: row.creatorName },
            draft: row.id === product.month || row.id === product.year,
            live: liveIds.has(row.id),
          })),
        };
      },
      { readOnly: true },
    );
  }

  // A new product goes last on the pricing page. Three steps in one transaction, because each
  // needs the one before: the product (a price points at it), its prices, then the product's
  // pointers to them
  create(input: CreatePlanProductInput): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();

      // Archived ones count too: they stay in the table for good
      const [total] = await tx.select({ value: count() }).from(planProducts);
      if ((total?.value ?? 0) >= MAX_PLAN_PRODUCTS) {
        throw new AppError(409, 'plan_too_many', 'The console keeps 100 products at most.');
      }

      try {
        const [row] = await tx
          .insert(planProducts)
          .values({
            ...columnsOf(input),
            type: input.type,
            sortOrder: (await lastPlace(tx)) + 1,
            createdBy: staffId,
            updatedBy: staffId,
          })
          .returning({ id: planProducts.id });
        if (!row) throw new Error('The product insert returned no row');

        const pointers = await pricePointers(tx, row.id, input.prices, undefined, staffId);
        if (pointers.monthPriceId !== null || pointers.yearPriceId !== null) {
          await tx.update(planProducts).set(pointers).where(eq(planProducts.id, row.id));
        }
        await replaceEntitlements(tx, row.id, input.entitlements);

        const product = await mustRead(tx, row.id);
        await platformAudit(tx, {
          action: 'plan.created',
          entityType: 'plan',
          entityId: product.id,
          changes: created(snapshot(product)),
        });
        return product;
      } catch (error) {
        throw mapped(error);
      }
    });
  }

  update(id: string, input: UpdatePlanProductInput): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();
      const row = await lockProduct(tx, id, input.version);
      if (row.archivedAt !== null) throw archived();
      // Before any write, so the answer is the box's own error, not the trigger's
      if (row.releasedAt !== null && row.code !== input.code) throw codeLocked();

      const before = await mustRead(tx, id);
      try {
        const pointers = await pricePointers(tx, id, input.prices, before, staffId);
        await replaceEntitlements(tx, id, input.entitlements);
        // One UPDATE for the fields and the pointers together, so "Talk to us" and its emptied
        // prices change at once (plan_products_contact_sales_check holds after every statement)
        await tx
          .update(planProducts)
          .set({
            ...columnsOf(input),
            ...pointers,
            updatedBy: staffId,
            version: sql`${planProducts.version} + 1`,
          })
          .where(eq(planProducts.id, id));
      } catch (error) {
        throw mapped(error);
      }

      const after = await mustRead(tx, id);
      await platformAudit(tx, {
        action: 'plan.updated',
        entityType: 'plan',
        entityId: id,
        changes: diff(snapshot(before), snapshot(after)),
      });
      return after;
    });
  }

  // One place up or down the pricing page: the product swaps places with its neighbour in one
  // UPDATE. Two UPDATEs would fail on the first, because for a moment both would have one place;
  // one statement works because the unique key is deferrable (0091's step 5).
  //
  // Only the moved product's version goes up. The place is not a field of the form, so a
  // neighbour that moved a place is not a changed product: its open form still saves
  move(id: string, input: { direction: 'up' | 'down'; version: number }): Promise<PlanProductList> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();
      const row = await lockProduct(tx, id, input.version);
      if (row.archivedAt !== null || row.sortOrder === null) throw archived();

      const up = input.direction === 'up';
      const [neighbour] = await tx
        .select({ id: planProducts.id, sortOrder: planProducts.sortOrder })
        .from(planProducts)
        .where(
          and(
            isNull(planProducts.archivedAt),
            up
              ? lt(planProducts.sortOrder, row.sortOrder)
              : gt(planProducts.sortOrder, row.sortOrder),
          ),
        )
        .orderBy(up ? desc(planProducts.sortOrder) : asc(planProducts.sortOrder))
        .limit(1);
      if (neighbour?.sortOrder == null) {
        throw new AppError(409, 'plan_move_edge', 'The product is at that end already.');
      }

      const moved = sql`${planProducts.id} = ${row.id}`;
      await tx
        .update(planProducts)
        .set({
          sortOrder: sql`CASE WHEN ${moved} THEN ${neighbour.sortOrder}::int ELSE ${row.sortOrder}::int END`,
          version: sql`CASE WHEN ${moved} THEN ${planProducts.version} + 1 ELSE ${planProducts.version} END`,
          updatedBy: sql`CASE WHEN ${moved} THEN ${staffId}::uuid ELSE ${planProducts.updatedBy} END`,
        })
        .where(sql`${planProducts.id} IN (${row.id}, ${neighbour.id})`);

      await platformAudit(tx, {
        action: 'plan.moved',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: row.sortOrder, to: neighbour.sortOrder } },
      });
      return { items: await readCurrentProducts(tx) };
    });
  }

  // Off the pricing page at the next publish. The product keeps its row, prices and entitlements
  // (a subscriber of it keeps them too, from step 24); its place goes, and the ones after it move
  // up one, so the places stay 1, 2, 3… with no gap
  archive(id: string, version: number): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const row = await lockProduct(tx, id, version);
      if (row.archivedAt !== null || row.sortOrder === null) throw archived();

      await tx
        .update(planProducts)
        .set({
          archivedAt: sql`now()`,
          sortOrder: null,
          updatedBy: currentStaffId(),
          version: sql`${planProducts.version} + 1`,
        })
        .where(eq(planProducts.id, id));
      // Every later one minus 1 in one statement: the deferrable key checks the end result
      await tx
        .update(planProducts)
        .set({ sortOrder: sql`${planProducts.sortOrder} - 1` })
        .where(and(isNull(planProducts.archivedAt), gt(planProducts.sortOrder, row.sortOrder)));

      await platformAudit(tx, {
        action: 'plan.archived',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: row.sortOrder, to: null } },
      });
      return mustRead(tx, id);
    });
  }

  // Back in the draft, last on the pricing page. No count check: an archived product was counted
  // all along
  restore(id: string, version: number): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const row = await lockProduct(tx, id, version);
      if (row.archivedAt === null) {
        throw new AppError(409, 'plan_not_archived', 'The product is not archived.');
      }

      const place = (await lastPlace(tx)) + 1;
      await tx
        .update(planProducts)
        .set({
          archivedAt: null,
          sortOrder: place,
          updatedBy: currentStaffId(),
          version: sql`${planProducts.version} + 1`,
        })
        .where(eq(planProducts.id, id));

      await platformAudit(tx, {
        action: 'plan.restored',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: null, to: place } },
      });
      return mustRead(tx, id);
    });
  }
}
