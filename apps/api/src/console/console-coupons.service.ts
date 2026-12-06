import { Injectable } from '@nestjs/common';
import {
  addMoney,
  couponDaysOf,
  couponRangeOf,
  type CreatePlanCouponInput,
  type PlanCoupon,
  type PlanCouponPage,
  type planCouponQuerySchema,
  planCouponLockedChange,
  planCouponStatus,
  type UpdatePlanCouponInput,
} from '@omnivo/contracts';
import { planCoupons, planProducts, subscriptionPayments } from '@omnivo/db';
import { and, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { created, diff } from '../common/audit/audit.js';
import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
import { containsPattern } from '../common/db/search.js';
import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { isoText } from '../storefront/listing-sql.js';

type CouponRow = typeof planCoupons.$inferSelect;
type CouponQuery = z.output<typeof planCouponQuerySchema>;
// What the form saves: the same boxes for a new coupon and a change (less the version)
type CouponFields = Omit<UpdatePlanCouponInput, 'version'>;

// [created_at as Postgres's own text to the microsecond, id]: newest first (coupons.service.ts)
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

// Has any payment named the coupon, even a try that never paid? Then what it takes off stays (D9,
// D25): that payment, its receipt and the console's payment page say it.
// subscription_payments_coupon_idx (0099) makes it one index lookup per row.
//
// Both columns name their table in the text. In a query of one table (every query below reads
// only plan_coupons) Drizzle writes a column without its table, "id", and inside this subquery
// "id" is subscription_payments' own id: the check would compare a payment with itself and never
// find one (part 4's test found it)
const locked = sql<boolean>`EXISTS (SELECT 1 FROM ${subscriptionPayments}
  WHERE ${subscriptionPayments}.coupon_id = ${planCoupons}.id)`;

function codeTaken(): AppError {
  return new AppError(409, 'plan_coupon_code_taken', 'Another coupon has this code.', {
    fieldErrors: { code: ['plan_coupon_code_taken'] },
  });
}

function couponLocked(): AppError {
  return new AppError(
    409,
    'plan_coupon_locked',
    'A payment has named this coupon, so what it takes off can no longer change.',
  );
}

// The database's answers in the form's words. The unique key covers archived coupons too (a code
// is never given to a second coupon). 0100's guard is the net for a payment that names the coupon
// while the form is being saved: the check in update() below gave the same answer a moment before
function mapped(error: unknown): unknown {
  if (isUniqueViolation(error, 'plan_coupons_code_key')) return codeTaken();
  if (isCheckViolation(error, 'plan_coupons_used_fixed')) return couponLocked();
  return error;
}

// The value as the form shows it: a whole percent ("20"), or taka to the paisa ("500.00"). The
// column keeps 4 decimals ("20.0000"); addMoney() writes every amount with exactly 4
function valueOf(row: Pick<CouponRow, 'kind' | 'value'>): string {
  const fixed = addMoney(row.value, '0');
  return row.kind === 'percent' ? fixed.slice(0, -5) : fixed.slice(0, -2);
}

// Plain values only (auditValueSchema), so the plans are one text. The value through addMoney, so
// "20" typed and "20.0000" read back are one value and an unchanged box is no change
function snapshot(coupon: CouponFields) {
  return {
    code: coupon.code,
    kind: coupon.kind,
    value: addMoney(coupon.value, '0'),
    duration: coupon.duration,
    months: coupon.months,
    planCodes: coupon.planCodes.join(', '),
    startsOn: coupon.startsOn,
    lastDay: coupon.lastDay,
    maxUses: coupon.maxUses,
  };
}

function fieldsOf(row: CouponRow): CouponFields {
  return {
    code: row.code,
    kind: row.kind,
    value: valueOf(row),
    duration: row.duration,
    months: row.months,
    planCodes: row.planCodes,
    ...couponDaysOf(row),
    maxUses: row.maxUses,
  };
}

// The columns the form writes. The days become instants in Omnivo's time zone (D14)
function columnsOf(input: CouponFields) {
  return {
    code: input.code,
    kind: input.kind,
    value: input.value,
    duration: input.duration,
    months: input.months,
    planCodes: input.planCodes,
    ...couponRangeOf(input),
    maxUses: input.maxUses,
  };
}

function couponOf(row: CouponRow, isLocked: boolean, now: Date): PlanCoupon {
  return {
    id: row.id,
    ...fieldsOf(row),
    uses: row.uses,
    locked: isLocked,
    status: planCouponStatus(row, now),
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Step 24d (D9): the platform's coupons, which 24b's checkout takes (judgePlanCoupon). As
// omnivo_platform through PlatformDb (0097's grants), never deleted: a payment points at its coupon
@Injectable()
export class ConsoleCouponsService {
  constructor(private readonly platformDb: PlatformDb) {}

  list(query: CouponQuery): Promise<PlanCouponPage> {
    const now = new Date();
    return this.platformDb.staff(
      async (tx) => {
        const filters: SQL[] = [
          query.view === 'archived'
            ? isNotNull(planCoupons.archivedAt)
            : isNull(planCoupons.archivedAt),
        ];
        // Part of the code. The schema upper-cased it like the codes, and containsPattern lower-
        // cases it again, so the column is compared lower-cased too (and LIKE's % and _ are literal)
        if (query.search !== undefined && query.search !== '') {
          filters.push(sql`lower(${planCoupons.code}) LIKE ${containsPattern(query.search)}`);
        }
        const cursor = decodeCursor(query.cursor, cursorSchema);
        if (cursor !== undefined) {
          const [createdAt, id] = cursor;
          filters.push(
            sql`(${planCoupons.createdAt}, ${planCoupons.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
          );
        }
        const rows = await tx
          .select({
            coupon: planCoupons,
            locked,
            createdKey: isoText(sql`${planCoupons.createdAt}`).mapWith(String),
          })
          .from(planCoupons)
          .where(and(...filters))
          .orderBy(desc(planCoupons.createdAt), desc(planCoupons.id))
          .limit(query.limit + 1);
        const page = toPage(rows, query.limit, (last) => [last.createdKey, last.coupon.id]);
        return {
          items: page.items.map((row) => couponOf(row.coupon, row.locked, now)),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }

  async create(input: CreatePlanCouponInput): Promise<PlanCoupon> {
    try {
      return await this.platformDb.staff(async (tx) => {
        await this.checkPlans(tx, input.planCodes);
        const staffId = currentStaffId();
        const [row] = await tx
          .insert(planCoupons)
          .values({ ...columnsOf(input), createdBy: staffId, updatedBy: staffId })
          .returning();
        if (row === undefined) throw new Error('Coupon insert returned no row');
        await platformAudit(tx, {
          action: 'plan_coupon.created',
          entityType: 'plan_coupon',
          entityId: row.id,
          changes: created(snapshot(input)),
        });
        return couponOf(row, false, new Date());
      });
    } catch (error) {
      throw mapped(error);
    }
  }

  async update(id: string, input: UpdatePlanCouponInput): Promise<PlanCoupon> {
    try {
      return await this.platformDb.staff(async (tx) => {
        const before = await this.lock(tx, id);
        if (before.version !== input.version) throw versionConflict();
        // What it takes off stays once a payment named it (D9). Its days, its number of uses and
        // its plans may still change: they only say who may take it from now on
        if ((await this.isLocked(tx, id)) && planCouponLockedChange(before, input)) {
          throw couponLocked();
        }
        await this.checkPlans(tx, input.planCodes);
        await this.write(tx, id, columnsOf(input));
        await platformAudit(tx, {
          action: 'plan_coupon.updated',
          entityType: 'plan_coupon',
          entityId: id,
          changes: diff(snapshot(fieldsOf(before)), snapshot(input)),
        });
        return this.read(tx, id);
      });
    } catch (error) {
      throw mapped(error);
    }
  }

  // Archived: the checkout no longer knows the code (billing_coupon_unknown), and a payment made
  // with it keeps its discount. Restored: taken again from its days and uses, as they are
  setArchived(id: string, version: number, archived: boolean): Promise<PlanCoupon> {
    return this.platformDb.staff(async (tx) => {
      const before = await this.lock(tx, id);
      if (before.version !== version) throw versionConflict();
      if ((before.archivedAt !== null) === archived) {
        throw archived
          ? new AppError(409, 'plan_coupon_archived', 'The coupon is archived already.')
          : new AppError(409, 'plan_coupon_not_archived', 'The coupon is not archived.');
      }
      await this.write(tx, id, { archivedAt: archived ? new Date() : null });
      await platformAudit(tx, {
        action: archived ? 'plan_coupon.archived' : 'plan_coupon.restored',
        entityType: 'plan_coupon',
        entityId: id,
      });
      return this.read(tx, id);
    });
  }

  // A plan code the platform has never had would make a coupon nobody can take, without a word.
  // The plans the team made (plan_products, archived ones too: a coupon for an old plan's renewals
  // is fine); its draft codes become a release's when published
  private async checkPlans(tx: Transaction, codes: readonly string[]): Promise<void> {
    if (codes.length === 0) return;
    const known = await tx
      .select({ code: planProducts.code })
      .from(planProducts)
      .where(and(eq(planProducts.type, 'plan'), inArray(planProducts.code, [...codes])));
    if (known.length !== codes.length) {
      throw new AppError(422, 'plan_coupon_plan_unknown', 'A plan code is not one of the plans.', {
        fieldErrors: { planCodes: ['plan_coupon_plan_unknown'] },
      });
    }
  }

  // FOR UPDATE: two saves of one coupon take turns, and the version check sees the first one's. A
  // payment that is paid counts its use under the same lock (24b's afterPaid)
  private async lock(tx: Transaction, id: string): Promise<CouponRow> {
    const [row] = await tx.select().from(planCoupons).where(eq(planCoupons.id, id)).for('update');
    if (row === undefined) throw notFound('Coupon');
    return row;
  }

  private async isLocked(tx: Transaction, id: string): Promise<boolean> {
    const [row] = await tx.select({ locked }).from(planCoupons).where(eq(planCoupons.id, id));
    return row?.locked ?? false;
  }

  // Every change moves the version, so a form open elsewhere reloads first. A paid payment's use
  // (24b) does not: the form may still save, and the count it shows was only ever a moment's
  private async write(
    tx: Transaction,
    id: string,
    columns: Partial<ReturnType<typeof columnsOf>> & { archivedAt?: Date | null },
  ): Promise<void> {
    await tx
      .update(planCoupons)
      .set({
        ...columns,
        updatedAt: new Date(),
        updatedBy: currentStaffId(),
        version: sql`${planCoupons.version} + 1`,
      })
      .where(eq(planCoupons.id, id));
  }

  private async read(tx: Transaction, id: string): Promise<PlanCoupon> {
    const [row] = await tx
      .select({ coupon: planCoupons, locked })
      .from(planCoupons)
      .where(eq(planCoupons.id, id));
    if (row === undefined) throw notFound('Coupon');
    return couponOf(row.coupon, row.locked, new Date());
  }
}
