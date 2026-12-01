import {
  type LocalizedText,
  PLAN_FEATURE_KEYS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanPrice,
  type PlanProduct,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planEntitlements, planPrices, planProducts, planReleases, users } from '@omnivo/db';
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23a: reading the draft and the releases into the contract's shapes. Shared by the console's
// routes (plans.service.ts, plan-releases.service.ts) and the website's preview
// (public-plans.service.ts); every caller passes its own transaction, so the role it runs as
// (PlatformDb) decides what it may read, not this file.

export type ProductRow = typeof planProducts.$inferSelect;

function localized(en: string, bn: string | null): LocalizedText {
  return { en, bn };
}

// Month first, then the year, whatever order the rows came in
function intervalIndex(price: PlanPrice): number {
  return PLAN_INTERVALS.indexOf(price.interval);
}

// In PLAN_FEATURE_KEYS order, so two reads of the same rows are the same list and the change
// list (plan-changes.ts) can compare them as they are
function keyIndex(entitlement: PlanEntitlement): number {
  return PLAN_FEATURE_KEYS.indexOf(entitlement.key);
}

function toProduct(
  row: ProductRow,
  prices: ReadonlyMap<string, PlanPrice>,
  entitlements: readonly PlanEntitlement[],
): PlanProduct {
  const own: PlanPrice[] = [];
  for (const priceId of [row.monthPriceId, row.yearPriceId]) {
    const price = priceId === null ? undefined : prices.get(priceId);
    if (price) own.push(price);
  }
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    name: localized(row.nameEn, row.nameBn),
    audience: localized(row.audienceEn, row.audienceBn),
    bullets: row.bullets,
    badge: row.badgeEn === null ? null : localized(row.badgeEn, row.badgeBn),
    highlight: row.highlight,
    showOnWebsite: row.showOnWebsite,
    contactSales: row.contactSales,
    prices: own.sort((a, b) => intervalIndex(a) - intervalIndex(b)),
    entitlements: [...entitlements].sort((a, b) => keyIndex(a) - keyIndex(b)),
    sortOrder: row.sortOrder,
    released: row.releasedAt !== null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// The products the condition picks, each with its draft prices and entitlements. Three queries
// for the whole list, never one per product: the list page reads every product at once
export async function readProducts(
  tx: Transaction,
  where: SQL | undefined,
  orderBy: SQL[],
): Promise<PlanProduct[]> {
  const rows = await tx
    .select()
    .from(planProducts)
    .where(where)
    .orderBy(...orderBy);
  if (rows.length === 0) return [];

  const priceIds = rows.flatMap((row) =>
    [row.monthPriceId, row.yearPriceId].filter((id): id is string => id !== null),
  );
  const priceRows =
    priceIds.length === 0
      ? []
      : await tx
          .select({
            id: planPrices.id,
            interval: planPrices.interval,
            currency: planPrices.currency,
            amount: planPrices.amount,
          })
          .from(planPrices)
          .where(inArray(planPrices.id, priceIds));
  const prices = new Map(priceRows.map((price) => [price.id, price]));

  const entitlementRows = await tx
    .select({
      productId: planEntitlements.productId,
      key: planEntitlements.featureKey,
      limit: planEntitlements.limitValue,
    })
    .from(planEntitlements)
    .where(
      inArray(
        planEntitlements.productId,
        rows.map((row) => row.id),
      ),
    );
  const byProduct = new Map<string, PlanEntitlement[]>();
  for (const { productId, key, limit } of entitlementRows) {
    const list = byProduct.get(productId) ?? [];
    list.push({ key, limit });
    byProduct.set(productId, list);
  }

  return rows.map((row) => toProduct(row, prices, byProduct.get(row.id) ?? []));
}

export async function readProduct(tx: Transaction, id: string): Promise<PlanProduct | undefined> {
  const [product] = await readProducts(tx, eq(planProducts.id, id), []);
  return product;
}

// The products on the pricing page, in its order: what Publish would put in a release
export function readCurrentProducts(tx: Transaction): Promise<PlanProduct[]> {
  return readProducts(tx, isNull(planProducts.archivedAt), [asc(planProducts.sortOrder)]);
}

export function readArchivedProducts(tx: Transaction): Promise<PlanProduct[]> {
  return readProducts(tx, isNotNull(planProducts.archivedAt), [
    desc(planProducts.archivedAt),
    desc(planProducts.id),
  ]);
}

// A product as a release keeps it: the draft's fields, without the console's own (the place,
// the version, the days). The place is the list's order instead
export function toSnapshotProduct(product: PlanProduct): PlanSnapshotProduct {
  return {
    id: product.id,
    code: product.code,
    type: product.type,
    name: product.name,
    audience: product.audience,
    bullets: product.bullets,
    badge: product.badge,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: product.prices,
    entitlements: product.entitlements,
  };
}

// The draft as a release would hold it (decision 3). Archived products are left out; hidden ones
// stay (showOnWebsite false), because step 24 sells them by a direct link
export async function readDraftSnapshot(tx: Transaction): Promise<PlanSnapshot> {
  const products = await readCurrentProducts(tx);
  return { format: 1, products: products.map(toSnapshotProduct) };
}

// ---------------------------------------------------------------------------------------------
// Releases

// What a summary needs. The products are counted in SQL, so the release list never reads (and
// parses) every snapshot just to count it
const summaryColumns = {
  id: planReleases.id,
  number: planReleases.number,
  publishedAt: planReleases.publishedAt,
  note: planReleases.note,
  restoredFrom: planReleases.restoredFrom,
  publisherId: planReleases.publishedBy,
  publisherName: users.fullName,
  products: sql<number>`jsonb_array_length(${planReleases.snapshot} -> 'products')`.mapWith(Number),
};

// The publisher's name, or null once the account is gone (deleted, or its row deleted). The
// release stays either way: it is what the website showed
const publisherJoin = and(eq(users.id, planReleases.publishedBy), isNull(users.deletedAt));

interface SummaryRow {
  id: string;
  number: number;
  publishedAt: Date;
  note: string | null;
  restoredFrom: number | null;
  publisherId: string | null;
  publisherName: string | null;
  products: number;
}

function toSummary(row: SummaryRow): PlanReleaseSummary {
  return {
    id: row.id,
    number: row.number,
    publishedAt: row.publishedAt.toISOString(),
    publishedBy:
      row.publisherId === null || row.publisherName === null
        ? null
        : { id: row.publisherId, name: row.publisherName },
    note: row.note,
    restoredFrom: row.restoredFrom,
    products: row.products,
  };
}

export async function readReleaseSummaries(
  tx: Transaction,
  where: SQL | undefined,
  limit: number,
): Promise<PlanReleaseSummary[]> {
  const rows = await tx
    .select(summaryColumns)
    .from(planReleases)
    .leftJoin(users, publisherJoin)
    .where(where)
    .orderBy(desc(planReleases.number))
    .limit(limit);
  return rows.map(toSummary);
}

export interface ReleaseWithSnapshot {
  summary: PlanReleaseSummary;
  snapshot: PlanSnapshot;
}

// One release with its snapshot: by its id, or (no id) the newest, which is the one the website
// shows. The snapshot is parsed, not trusted for its type: a release made by an older shape (a
// later `format`) must fail loudly here, not draw a broken page
export async function readRelease(
  tx: Transaction,
  id?: string,
): Promise<ReleaseWithSnapshot | undefined> {
  const [row] = await tx
    .select({ ...summaryColumns, snapshot: planReleases.snapshot })
    .from(planReleases)
    .leftJoin(users, publisherJoin)
    .where(id === undefined ? undefined : eq(planReleases.id, id))
    .orderBy(desc(planReleases.number))
    .limit(1);
  if (!row) return undefined;
  return { summary: toSummary(row), snapshot: planSnapshotSchema.parse(row.snapshot) };
}
