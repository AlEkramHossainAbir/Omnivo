import {
  addMoney,
  type AuditValue,
  compareMoney,
  type CreatePlanProductInput,
  type LocalizedText,
  MAX_PLAN_PRODUCTS,
  PLAN_CHANGE_FIELDS,
  PLAN_INTERVALS,
  PLAN_PREVIEW_MINUTES,
  type PlanChange,
  type PlanDraft,
  type PlanEntitlement,
  type PlanInterval,
  type PlanPreviewLink,
  type PlanPriceHistory,
  type PlanProduct,
  type PlanProductType,
  type PlanRelease,
  type PlanReleasePage,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  type PublishPlansInput,
  type UpdatePlanProductInput,
} from '@omnivo/contracts';

import { auditCreated, auditDiff, recordAudit } from './audit-data';
import {
  MOCK_OTHER_PUBLISHER_KEY,
  type MockStaff,
  readMockKey,
  STAFF,
  writeMockKey,
} from './fixtures';
import { MockProblem } from './mock';

// Step 23b.8: the plans, their prices and the releases in mock mode: plans.service.ts and
// plan-releases.service.ts, with the same refusals in the same order. Every list is worked out
// from these three arrays on each request, so a change shows everywhere at once, as the API's
// reads do. A reload starts again from the seed below.

type Actor = Pick<MockStaff, 'userId' | 'fullName'>;

interface MockPrice {
  id: string;
  productId: string;
  interval: PlanInterval;
  amount: string;
  createdAt: string;
  createdBy: Actor | null;
}

interface MockProduct {
  id: string;
  code: string;
  type: PlanProductType;
  name: LocalizedText;
  audience: LocalizedText;
  bullets: LocalizedText[];
  badge: LocalizedText | null;
  highlight: boolean;
  showOnWebsite: boolean;
  contactSales: boolean;
  monthPriceId: string | null;
  yearPriceId: string | null;
  entitlements: PlanEntitlement[];
  sortOrder: number | null;
  releasedAt: string | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface MockRelease extends PlanReleaseSummary {
  snapshot: PlanSnapshot;
}

const products: MockProduct[] = [];
const prices: MockPrice[] = [];
const releases: MockRelease[] = [];

// An amount as Postgres keeps it in numeric(19,4): "1500" is stored and sent back as "1500.0000",
// the shape the console's plainAmount() and useMoney() are written for
function stored(amount: string): string {
  return addMoney(amount, '0');
}

function text(en: string, bn: string | null = null): LocalizedText {
  return { en, bn };
}

// ---------------------------------------------------------------------------------------------
// Reading

function priceRow(id: string | null): MockPrice | undefined {
  return id === null ? undefined : prices.find((price) => price.id === id);
}

// The draft's prices, month first, as the API answers them
function draftPrices(product: MockProduct) {
  return [priceRow(product.monthPriceId), priceRow(product.yearPriceId)].flatMap((price) =>
    price === undefined
      ? []
      : [
          {
            id: price.id,
            interval: price.interval,
            currency: 'BDT' as const,
            amount: price.amount,
          },
        ],
  );
}

function toProduct(product: MockProduct): PlanProduct {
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
    prices: draftPrices(product),
    entitlements: product.entitlements,
    sortOrder: product.sortOrder,
    released: product.releasedAt !== null,
    archivedAt: product.archivedAt,
    version: product.version,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

function toSnapshotProduct(product: MockProduct): PlanSnapshotProduct {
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
    prices: draftPrices(product),
    entitlements: product.entitlements,
  };
}

function currentProducts(): MockProduct[] {
  return products
    .filter((product) => product.archivedAt === null)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

// What Publish copies: the products not archived, in the pricing page's order
function draftSnapshot(): PlanSnapshot {
  return { format: 1, products: currentProducts().map(toSnapshotProduct) };
}

function liveRelease(): MockRelease | undefined {
  return releases.reduce<MockRelease | undefined>(
    (newest, release) =>
      newest === undefined || release.number > newest.number ? release : newest,
    undefined,
  );
}

// Step 24d.6: the release on the website, for the console's bank-transfer quote (console-data.ts):
// its number and products, or null before the first publish. The API prices from the newest
// release too (billing-quote.ts → newestRelease)
export function newestRelease(): { number: number; snapshot: PlanSnapshot } | null {
  const release = liveRelease();
  return release === undefined ? null : { number: release.number, snapshot: release.snapshot };
}

// Step 24d.6: a plan code the team ever made, archived ones too: the coupon service's checkPlans
// asks plan_products the same, so a coupon for an old plan's renewals is fine
export function isPlanCode(code: string): boolean {
  return products.some((product) => product.type === 'plan' && product.code === code);
}

function summaryOf(release: MockRelease): PlanReleaseSummary {
  return {
    id: release.id,
    number: release.number,
    publishedAt: release.publishedAt,
    publishedBy: release.publishedBy,
    note: release.note,
    restoredFrom: release.restoredFrom,
    products: release.products,
  };
}

function mustFind(id: string): MockProduct {
  const product = products.find((candidate) => candidate.id === id);
  if (product === undefined) throw new MockProblem(404, 'not_found');
  return product;
}

export function listProducts(view: 'current' | 'archived'): PlanProduct[] {
  if (view === 'current') return currentProducts().map(toProduct);
  return products
    .filter((product) => product.archivedAt !== null)
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
    .map(toProduct);
}

export function getProduct(id: string): PlanProduct {
  return toProduct(mustFind(id));
}

export function priceHistory(id: string): PlanPriceHistory {
  const product = mustFind(id);
  const liveIds = new Set(
    liveRelease()
      ?.snapshot.products.find((item) => item.id === id)
      ?.prices.map((price) => price.id) ?? [],
  );
  return {
    items: prices
      .filter((price) => price.productId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((price) => ({
        id: price.id,
        interval: price.interval,
        currency: 'BDT',
        amount: price.amount,
        createdAt: price.createdAt,
        createdBy:
          price.createdBy === null
            ? null
            : { id: price.createdBy.userId, name: price.createdBy.fullName },
        draft: price.id === product.monthPriceId || price.id === product.yearPriceId,
        live: liveIds.has(price.id),
      })),
  };
}

// ---------------------------------------------------------------------------------------------
// What Publish would change (plan-changes.ts). The API compares field by field because a jsonb
// snapshot comes back with its keys in another order; here every object is built by the same few
// functions, so their JSON text can be compared as it is. Prices are compared by amount, as there

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function amountOf(product: PlanSnapshotProduct | undefined, interval: PlanInterval) {
  return product?.prices.find((price) => price.interval === interval)?.amount ?? null;
}

function priceChanges(
  live: PlanSnapshotProduct | undefined,
  draft: PlanSnapshotProduct | undefined,
): PlanChange['prices'] {
  return PLAN_INTERVALS.flatMap((interval) => {
    const from = amountOf(live, interval);
    const to = amountOf(draft, interval);
    const unchanged = from === null || to === null ? from === to : compareMoney(from, to) === 0;
    return unchanged ? [] : [{ interval, from, to }];
  });
}

function planChanges(live: PlanSnapshot | null, draft: PlanSnapshot): PlanChange[] {
  const liveProducts = live?.products ?? [];
  const draftIds = new Set(draft.products.map((product) => product.id));
  const inBoth = liveProducts.filter((product) => draftIds.has(product.id)).map((p) => p.id);
  // A place counts as moved only among the products on both sides (plan-changes.ts)
  const draftOrder = draft.products.filter((product) => inBoth.includes(product.id));

  const changes: PlanChange[] = [];
  for (const product of draft.products) {
    const before = liveProducts.find((candidate) => candidate.id === product.id);
    const base = { productId: product.id, code: product.code, name: product.name.en };
    if (before === undefined) {
      changes.push({
        ...base,
        kind: 'added',
        fields: [],
        prices: priceChanges(undefined, product),
      });
      continue;
    }
    const priceDiff = priceChanges(before, product);
    const moved = inBoth.indexOf(product.id) !== draftOrder.indexOf(product);
    // In the contract's order, as the API lists them
    const fields = PLAN_CHANGE_FIELDS.filter((field) => {
      if (field === 'prices') return priceDiff.length > 0;
      if (field === 'order') return moved;
      return !same(before[field], product[field]);
    });
    if (fields.length > 0) changes.push({ ...base, kind: 'changed', fields, prices: priceDiff });
  }
  for (const product of liveProducts) {
    if (draftIds.has(product.id)) continue;
    changes.push({
      productId: product.id,
      code: product.code,
      name: product.name.en,
      kind: 'removed',
      fields: [],
      prices: priceChanges(product, undefined),
    });
  }
  return changes;
}

export function draft(): PlanDraft {
  const live = liveRelease();
  const snapshot = draftSnapshot();
  return {
    live: live === undefined ? null : summaryOf(live),
    snapshot,
    changes: planChanges(live?.snapshot ?? null, snapshot),
  };
}

// ---------------------------------------------------------------------------------------------
// The audit log's values (plans.service.ts → snapshot())

function auditSnapshot(product: MockProduct): Record<string, AuditValue> {
  return {
    code: product.code,
    type: product.type,
    name: product.name.en,
    nameBn: product.name.bn,
    audience: product.audience.en,
    audienceBn: product.audience.bn,
    bullets: product.bullets.map((line) => `${line.en} / ${line.bn ?? ''}`).join('\n'),
    badge: product.badge?.en ?? null,
    badgeBn: product.badge?.bn ?? null,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    monthPrice: priceRow(product.monthPriceId)?.amount ?? null,
    yearPrice: priceRow(product.yearPriceId)?.amount ?? null,
    entitlements: product.entitlements
      .map(({ key, limit }) => (limit === null ? key : `${key}=${String(limit)}`))
      .join(', '),
  };
}

// ---------------------------------------------------------------------------------------------
// Writing

type PlanFields = Omit<CreatePlanProductInput, 'type'>;

function codeTaken(): MockProblem {
  return new MockProblem(409, 'plan_code_taken', { code: ['plan_code_taken'] });
}

// A box per interval: empty = no price, the same amount = the same row, anything else = a new
// row. An old row is never changed (decision 4)
function pricePointers(
  product: MockProduct,
  input: PlanFields['prices'],
  actor: Actor,
  at: string,
) {
  const pointer = (interval: PlanInterval): string | null => {
    const amount = input[interval];
    if (amount === null) return null;
    const now = priceRow(interval === 'month' ? product.monthPriceId : product.yearPriceId);
    if (now !== undefined && compareMoney(now.amount, amount) === 0) return now.id;
    const row: MockPrice = {
      id: crypto.randomUUID(),
      productId: product.id,
      interval,
      amount: stored(amount),
      createdAt: at,
      createdBy: actor,
    };
    prices.push(row);
    return row.id;
  };
  product.monthPriceId = pointer('month');
  product.yearPriceId = pointer('year');
}

function applyFields(product: MockProduct, input: PlanFields, actor: Actor, at: string): void {
  product.code = input.code;
  product.name = text(input.name.en, input.name.bn);
  product.audience = text(input.audience.en, input.audience.bn);
  product.bullets = input.bullets.map((line) => text(line.en, line.bn));
  product.badge = input.badge === null ? null : text(input.badge.en, input.badge.bn);
  product.highlight = input.highlight;
  product.showOnWebsite = input.showOnWebsite;
  product.contactSales = input.contactSales;
  product.entitlements = input.entitlements.map(({ key, limit }) => ({ key, limit }));
  pricePointers(product, input.prices, actor, at);
  product.updatedAt = at;
}

function lastPlace(): number {
  return currentProducts().reduce((last, product) => Math.max(last, product.sortOrder ?? 0), 0);
}

export function createProduct(input: CreatePlanProductInput, actor: Actor): PlanProduct {
  // Archived ones count too, and their codes stay taken: an old link must never reach a new product
  if (products.length >= MAX_PLAN_PRODUCTS) throw new MockProblem(409, 'plan_too_many');
  if (products.some((product) => product.code === input.code)) throw codeTaken();
  const at = new Date().toISOString();
  const product: MockProduct = {
    id: crypto.randomUUID(),
    code: input.code,
    type: input.type,
    name: text(''),
    audience: text(''),
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    monthPriceId: null,
    yearPriceId: null,
    entitlements: [],
    sortOrder: lastPlace() + 1,
    releasedAt: null,
    archivedAt: null,
    version: 1,
    createdAt: at,
    updatedAt: at,
  };
  applyFields(product, input, actor, at);
  products.push(product);
  recordAudit({
    action: 'plan.created',
    entityType: 'plan',
    entityId: product.id,
    actor,
    changes: auditCreated(auditSnapshot(product)),
  });
  return toProduct(product);
}

// The row a change names, after the version check: someone saved it after this form opened
function locked(id: string, version: number): MockProduct {
  const product = mustFind(id);
  if (product.version !== version) throw new MockProblem(409, 'version_conflict');
  return product;
}

export function updateProduct(
  id: string,
  input: UpdatePlanProductInput,
  actor: Actor,
): PlanProduct {
  const product = locked(id, input.version);
  if (product.archivedAt !== null) throw new MockProblem(409, 'plan_archived');
  if (product.releasedAt !== null && product.code !== input.code) {
    throw new MockProblem(409, 'plan_code_locked', { code: ['plan_code_locked'] });
  }
  if (products.some((other) => other !== product && other.code === input.code)) throw codeTaken();
  const before = auditSnapshot(product);
  applyFields(product, input, actor, new Date().toISOString());
  product.version += 1;
  recordAudit({
    action: 'plan.updated',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: auditDiff(before, auditSnapshot(product)),
  });
  return toProduct(product);
}

// One place up or down: it swaps with its neighbour. Only the moved product's version goes up, as
// in the API: a neighbour's open form still saves
export function moveProduct(
  id: string,
  input: { direction: 'up' | 'down'; version: number },
  actor: Actor,
): PlanProduct[] {
  const product = locked(id, input.version);
  if (product.archivedAt !== null || product.sortOrder === null) {
    throw new MockProblem(409, 'plan_archived');
  }
  const current = currentProducts();
  const neighbour = current[current.indexOf(product) + (input.direction === 'up' ? -1 : 1)];
  if (neighbour?.sortOrder == null) throw new MockProblem(409, 'plan_move_edge');
  const from = product.sortOrder;
  product.sortOrder = neighbour.sortOrder;
  neighbour.sortOrder = from;
  product.version += 1;
  product.updatedAt = new Date().toISOString();
  recordAudit({
    action: 'plan.moved',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from, to: product.sortOrder } },
  });
  return currentProducts().map(toProduct);
}

export function archiveProduct(id: string, version: number, actor: Actor): PlanProduct {
  const product = locked(id, version);
  if (product.archivedAt !== null || product.sortOrder === null) {
    throw new MockProblem(409, 'plan_archived');
  }
  const from = product.sortOrder;
  // The ones after it move up one, so the places stay 1, 2, 3… with no gap
  for (const other of currentProducts()) {
    if ((other.sortOrder ?? 0) > from) other.sortOrder = (other.sortOrder ?? 0) - 1;
  }
  const at = new Date().toISOString();
  product.archivedAt = at;
  product.sortOrder = null;
  product.version += 1;
  product.updatedAt = at;
  recordAudit({
    action: 'plan.archived',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from, to: null } },
  });
  return toProduct(product);
}

export function restoreProduct(id: string, version: number, actor: Actor): PlanProduct {
  const product = locked(id, version);
  if (product.archivedAt === null) throw new MockProblem(409, 'plan_not_archived');
  const place = lastPlace() + 1;
  product.archivedAt = null;
  product.sortOrder = place;
  product.version += 1;
  product.updatedAt = new Date().toISOString();
  recordAudit({
    action: 'plan.restored',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from: null, to: place } },
  });
  return toProduct(product);
}

// ---------------------------------------------------------------------------------------------
// Releases

export function listReleases(limit: number, cursor: string | undefined): PlanReleasePage {
  const sorted = [...releases].sort((a, b) => b.number - a.number);
  const start = cursor === undefined ? 0 : Number(cursor);
  const end = start + limit;
  return {
    items: sorted.slice(start, end).map(summaryOf),
    nextCursor: end < sorted.length ? String(end) : null,
  };
}

export function getRelease(id: string): PlanRelease {
  const release = releases.find((candidate) => candidate.id === id);
  if (release === undefined) throw new MockProblem(404, 'not_found');
  return { ...summaryOf(release), snapshot: release.snapshot };
}

function addRelease(
  snapshot: PlanSnapshot,
  input: PublishPlansInput,
  restoredFrom: number | null,
  actor: Actor,
  at: string,
): MockRelease {
  const release: MockRelease = {
    id: crypto.randomUUID(),
    number: (liveRelease()?.number ?? 0) + 1,
    publishedAt: at,
    publishedBy: { id: actor.userId, name: actor.fullName },
    note: input.note,
    restoredFrom,
    products: snapshot.products.length,
    snapshot,
  };
  releases.push(release);
  return release;
}

// The release the person saw is still the one on the website (plan-releases.service.ts)
function checkBasedOn(basedOn: number | null): void {
  if ((liveRelease()?.number ?? null) !== basedOn) {
    throw new MockProblem(409, 'plan_release_conflict');
  }
}

function publishDraft(input: PublishPlansInput, actor: Actor): PlanReleaseSummary {
  checkBasedOn(input.basedOn);
  const snapshot = draftSnapshot();
  if (planChanges(liveRelease()?.snapshot ?? null, snapshot).length === 0) {
    throw new MockProblem(409, 'plan_release_unchanged');
  }
  const at = new Date().toISOString();
  const release = addRelease(snapshot, input, null, actor, at);
  // From now on these products' codes are fixed; released_at keeps the first day
  for (const item of snapshot.products) {
    const product = products.find((candidate) => candidate.id === item.id);
    if (product !== undefined) product.releasedAt ??= at;
  }
  recordAudit({
    action: 'plan_release.published',
    entityType: 'plan_release',
    entityId: release.id,
    actor,
    changes: auditCreated({
      number: release.number,
      products: release.products,
      note: release.note,
    }),
  });
  return summaryOf(release);
}

export function publish(input: PublishPlansInput, actor: Actor): PlanReleaseSummary {
  // A test asked for someone else to publish first (fixtures.ts): Tanvir, at his desk, publishes
  // the draft a moment before this request arrives. Once, so the next try is a normal one
  if (readMockKey(MOCK_OTHER_PUBLISHER_KEY) !== null) {
    writeMockKey(MOCK_OTHER_PUBLISHER_KEY, null);
    const other = STAFF.find((person) => person.role === 'catalog_manager');
    if (other !== undefined)
      publishDraft({ note: null, basedOn: liveRelease()?.number ?? null }, other);
  }
  return publishDraft(input, actor);
}

export function restoreRelease(
  id: string,
  input: PublishPlansInput,
  actor: Actor,
): PlanReleaseSummary {
  const target = releases.find((candidate) => candidate.id === id);
  if (target === undefined) throw new MockProblem(404, 'not_found');
  checkBasedOn(input.basedOn);
  const live = liveRelease();
  if (live !== undefined && planChanges(live.snapshot, target.snapshot).length === 0) {
    throw new MockProblem(409, 'plan_release_unchanged');
  }
  const release = addRelease(
    target.snapshot,
    input,
    target.number,
    actor,
    new Date().toISOString(),
  );
  recordAudit({
    action: 'plan_release.restored',
    entityType: 'plan_release',
    entityId: release.id,
    actor,
    changes: auditCreated({
      number: release.number,
      restoredFrom: target.number,
      products: release.products,
      note: release.note,
    }),
  });
  return summaryOf(release);
}

// Only reached once the console has the website's address (VITE_WEBSITE_URL, step 23c)
export function previewLink(actor: Actor): PlanPreviewLink {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + PLAN_PREVIEW_MINUTES * 60_000).toISOString();
  recordAudit({
    action: 'plan_preview.created',
    entityType: 'plan_preview',
    entityId: id,
    actor,
    changes: auditCreated({ expiresAt }),
  });
  return { token: `mock-preview-${crypto.randomUUID()}`, expiresAt };
}

// ---------------------------------------------------------------------------------------------
// The seed: what Omnivo sold up to today. Release 1 put the first plans on the website; release 2
// took Basic off. Since then Tanvir raised Growth's prices and added Payroll, which nobody has
// published yet: so Publish has two changes to show, and Plans says the draft differs

const [nusrat, tanvir] = STAFF;
if (nusrat === undefined || tanvir === undefined) throw new Error('The mock team is too short');

export const PLAN_IDS = {
  free: 'ac70eb2d-949d-4c0b-8a51-d74250af3ae4',
  basic: 'd7841564-26e4-4163-896c-ca4b196509f1',
  starter: '1a948b79-2eb6-4c11-8634-6c703eafe4b1',
  growth: '06fe7a17-aa99-4243-81e0-13e353101512',
  enterprise: '24ff41af-18cf-4cb9-9ec5-e2827e72f7b8',
  payroll: '4c51acf0-9930-431c-9e25-85c5877761d5',
  extraUsers: 'c68a2e27-bb72-4348-8a45-7e09224ae38b',
} as const;

interface SeedProduct {
  id: string;
  code: string;
  type: PlanProductType;
  name: LocalizedText;
  audience: LocalizedText;
  bullets: LocalizedText[];
  badge?: LocalizedText;
  highlight?: boolean;
  showOnWebsite?: boolean;
  contactSales?: boolean;
  entitlements: PlanEntitlement[];
  // Oldest first: the last one of each interval is the draft's
  prices: { interval: PlanInterval; amount: string; at: string }[];
  createdAt: string;
  createdBy: Actor;
  archivedAt?: string;
}

const RELEASE_1_AT = '2026-10-05T05:00:00.000Z';
const RELEASE_2_AT = '2026-11-02T06:30:00.000Z';

const SEED: SeedProduct[] = [
  {
    id: PLAN_IDS.free,
    code: 'free',
    type: 'plan',
    name: text('Free', 'ফ্রি'),
    audience: text('For a shop that is just starting', 'সবে শুরু করা দোকানের জন্য'),
    bullets: [
      text('Up to 2 users', '২ জন পর্যন্ত ব্যবহারকারী'),
      text('100 invoices a month', 'মাসে ১০০টি ইনভয়েস'),
    ],
    entitlements: [
      { key: 'limit.users', limit: 2 },
      { key: 'limit.branches', limit: 1 },
      { key: 'limit.invoices_per_month', limit: 100 },
    ],
    prices: [{ interval: 'month', amount: '0', at: '2026-10-01T04:00:00.000Z' }],
    createdAt: '2026-10-01T04:00:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.basic,
    code: 'basic',
    type: 'plan',
    name: text('Basic'),
    audience: text('For a small trader'),
    bullets: [text('Up to 3 users')],
    entitlements: [
      { key: 'limit.users', limit: 3 },
      { key: 'limit.branches', limit: 1 },
    ],
    prices: [{ interval: 'month', amount: '500', at: '2026-10-01T04:10:00.000Z' }],
    createdAt: '2026-10-01T04:10:00.000Z',
    createdBy: nusrat,
    archivedAt: '2026-10-28T08:00:00.000Z',
  },
  {
    id: PLAN_IDS.starter,
    code: 'starter',
    type: 'plan',
    name: text('Starter', 'স্টার্টার'),
    audience: text('For a shop or a small trader', 'দোকান বা ছোট ব্যবসায়ীর জন্য'),
    bullets: [
      text('Up to 5 users', '৫ জন পর্যন্ত ব্যবহারকারী'),
      text('Purchase and stock', 'ক্রয় আর স্টক'),
      text('One POS register', 'একটি POS কাউন্টার'),
    ],
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'limit.users', limit: 5 },
      { key: 'limit.branches', limit: 1 },
      { key: 'limit.pos_registers', limit: 1 },
    ],
    prices: [
      { interval: 'month', amount: '900', at: '2026-10-01T04:20:00.000Z' },
      { interval: 'year', amount: '9000', at: '2026-10-01T04:20:00.000Z' },
    ],
    createdAt: '2026-10-01T04:20:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.growth,
    code: 'growth',
    type: 'plan',
    name: text('Growth', 'গ্রোথ'),
    audience: text(
      'For a growing distributor with depots',
      'ডিপো আছে এমন বাড়তে থাকা ডিস্ট্রিবিউটরের জন্য',
    ),
    bullets: [
      text('Up to 15 users', '১৫ জন পর্যন্ত ব্যবহারকারী'),
      text('3 branches and depots', '৩টি শাখা আর ডিপো'),
      text('Online shop', 'অনলাইন শপ'),
      text('Approvals and reports by email', 'অনুমোদন আর ইমেইলে রিপোর্ট'),
    ],
    badge: text('Most popular', 'সবচেয়ে জনপ্রিয়'),
    highlight: true,
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'feature.pos', limit: null },
      { key: 'feature.approvals', limit: null },
      { key: 'feature.storefront', limit: null },
      { key: 'feature.scheduled_reports', limit: null },
      { key: 'limit.users', limit: 15 },
      { key: 'limit.branches', limit: 3 },
      { key: 'limit.pos_registers', limit: 3 },
    ],
    prices: [
      { interval: 'month', amount: '1500', at: '2026-10-01T04:30:00.000Z' },
      { interval: 'year', amount: '15000', at: '2026-10-01T04:30:00.000Z' },
      { interval: 'month', amount: '1800', at: '2026-11-20T09:00:00.000Z' },
      { interval: 'year', amount: '18000', at: '2026-11-20T09:00:00.000Z' },
    ],
    createdAt: '2026-10-01T04:30:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.enterprise,
    code: 'enterprise',
    type: 'plan',
    name: text('Enterprise', 'এন্টারপ্রাইজ'),
    audience: text(
      'For garments, pharma and manufacturing groups',
      'গার্মেন্টস, ফার্মা আর ম্যানুফ্যাকচারিং গ্রুপের জন্য',
    ),
    bullets: [
      text('Users and branches without a limit', 'সীমাহীন ব্যবহারকারী আর শাখা'),
      text('Help moving from another system', 'অন্য সিস্টেম থেকে আসতে সাহায্য'),
    ],
    contactSales: true,
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'feature.pos', limit: null },
      { key: 'feature.approvals', limit: null },
      { key: 'feature.storefront', limit: null },
      { key: 'feature.scheduled_reports', limit: null },
      { key: 'limit.users', limit: null },
      { key: 'limit.branches', limit: null },
      { key: 'limit.pos_registers', limit: null },
      { key: 'limit.invoices_per_month', limit: null },
    ],
    prices: [],
    createdAt: '2026-10-01T04:40:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.extraUsers,
    code: 'extra_users_5',
    type: 'addon',
    name: text('5 more users', 'আরও ৫ জন ব্যবহারকারী'),
    audience: text('For a plan that needs more people', 'যে plan-এ আরও লোক লাগে'),
    bullets: [text('5 more users on any paid plan', 'যেকোনো paid plan-এ আরও ৫ জন')],
    entitlements: [{ key: 'limit.users', limit: 5 }],
    prices: [{ interval: 'month', amount: '300', at: '2026-10-02T05:00:00.000Z' }],
    createdAt: '2026-10-02T05:00:00.000Z',
    createdBy: tanvir,
  },
  {
    id: PLAN_IDS.payroll,
    code: 'payroll',
    type: 'module',
    name: text('Payroll', 'পে-রোল'),
    audience: text('Salaries, attendance and payslips', 'বেতন, হাজিরা আর পে-স্লিপ'),
    bullets: [text('Payslips by email', 'ইমেইলে পে-স্লিপ')],
    entitlements: [],
    prices: [{ interval: 'month', amount: '500', at: '2026-11-24T07:00:00.000Z' }],
    createdAt: '2026-11-24T07:00:00.000Z',
    createdBy: tanvir,
  },
];

// The pricing page's order: Free, Starter, Growth, Enterprise, then the add-on and the module
const ORDER: string[] = [
  PLAN_IDS.free,
  PLAN_IDS.starter,
  PLAN_IDS.growth,
  PLAN_IDS.enterprise,
  PLAN_IDS.extraUsers,
  PLAN_IDS.payroll,
];

for (const seed of SEED) {
  const rows = seed.prices.map((price): MockPrice => ({
    id: crypto.randomUUID(),
    productId: seed.id,
    interval: price.interval,
    amount: stored(price.amount),
    createdAt: price.at,
    // A price typed later is Tanvir's: he looks after the prices
    createdBy: price.at === seed.createdAt ? seed.createdBy : tanvir,
  }));
  prices.push(...rows);
  const last = (interval: PlanInterval) => rows.filter((row) => row.interval === interval).at(-1);
  const updatedAt = [seed.createdAt, seed.archivedAt ?? '', ...rows.map((row) => row.createdAt)]
    .sort()
    .at(-1);
  products.push({
    id: seed.id,
    code: seed.code,
    type: seed.type,
    name: seed.name,
    audience: seed.audience,
    bullets: seed.bullets,
    badge: seed.badge ?? null,
    highlight: seed.highlight ?? false,
    showOnWebsite: seed.showOnWebsite ?? true,
    contactSales: seed.contactSales ?? false,
    monthPriceId: last('month')?.id ?? null,
    yearPriceId: last('year')?.id ?? null,
    entitlements: seed.entitlements,
    sortOrder: seed.archivedAt === undefined ? ORDER.indexOf(seed.id) + 1 : null,
    releasedAt: seed.id === PLAN_IDS.payroll ? null : RELEASE_1_AT,
    archivedAt: seed.archivedAt ?? null,
    // One more for each save since it was made: a later price, an archive
    version:
      1 +
      (rows.some((row) => row.createdAt !== seed.createdAt) ? 1 : 0) +
      (seed.archivedAt === undefined ? 0 : 1),
    createdAt: seed.createdAt,
    updatedAt: updatedAt ?? seed.createdAt,
  });
}

// A product as a release had it on a day: its fields as they are now (nothing but Growth's prices
// changed since), with the prices it had then
function asOf(id: string, at: string): PlanSnapshotProduct {
  const product = mustFind(id);
  const then = (interval: PlanInterval) =>
    prices
      .filter(
        (price) => price.productId === id && price.interval === interval && price.createdAt <= at,
      )
      .at(-1);
  return {
    ...toSnapshotProduct(product),
    prices: [then('month'), then('year')].flatMap((price) =>
      price === undefined
        ? []
        : [
            {
              id: price.id,
              interval: price.interval,
              currency: 'BDT' as const,
              amount: price.amount,
            },
          ],
    ),
  };
}

const SEED_RELEASES = [
  {
    id: 'c241fd0e-370b-4909-8798-fcb474a013e9',
    at: RELEASE_1_AT,
    by: nusrat,
    note: 'The first plans on the website',
    ids: [
      PLAN_IDS.free,
      PLAN_IDS.basic,
      PLAN_IDS.starter,
      PLAN_IDS.growth,
      PLAN_IDS.enterprise,
      PLAN_IDS.extraUsers,
    ],
  },
  {
    id: '5895ceef-b5a6-4764-a2bd-0282eafcf8eb',
    at: RELEASE_2_AT,
    by: tanvir,
    note: 'Basic leaves the pricing page',
    ids: [
      PLAN_IDS.free,
      PLAN_IDS.starter,
      PLAN_IDS.growth,
      PLAN_IDS.enterprise,
      PLAN_IDS.extraUsers,
    ],
  },
];

SEED_RELEASES.forEach((seed, index) => {
  const snapshot: PlanSnapshot = { format: 1, products: seed.ids.map((id) => asOf(id, seed.at)) };
  releases.push({
    id: seed.id,
    number: index + 1,
    publishedAt: seed.at,
    publishedBy: { id: seed.by.userId, name: seed.by.fullName },
    note: seed.note,
    restoredFrom: null,
    products: snapshot.products.length,
    snapshot,
  });
  recordAudit({
    action: 'plan_release.published',
    entityType: 'plan_release',
    entityId: seed.id,
    actor: seed.by,
    changes: auditCreated({
      number: index + 1,
      products: snapshot.products.length,
      note: seed.note,
    }),
    at: seed.at,
  });
});

for (const product of products) {
  const seed = SEED.find((candidate) => candidate.id === product.id);
  if (seed === undefined) continue;
  recordAudit({
    action: 'plan.created',
    entityType: 'plan',
    entityId: product.id,
    actor: seed.createdBy,
    changes: auditCreated({ code: product.code, type: product.type, name: product.name.en }),
    at: seed.createdAt,
  });
}

recordAudit({
  action: 'plan.archived',
  entityType: 'plan',
  entityId: PLAN_IDS.basic,
  actor: nusrat,
  changes: { sortOrder: { from: 2, to: null } },
  at: '2026-10-28T08:00:00.000Z',
});

recordAudit({
  action: 'plan.updated',
  entityType: 'plan',
  entityId: PLAN_IDS.growth,
  actor: tanvir,
  changes: {
    monthPrice: { from: '1500.0000', to: '1800.0000' },
    yearPrice: { from: '15000.0000', to: '18000.0000' },
  },
  at: '2026-11-20T09:00:00.000Z',
});
