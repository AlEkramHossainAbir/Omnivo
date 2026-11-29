import {
  compareMoney,
  type LocalizedText,
  PLAN_INTERVALS,
  type PlanChange,
  type PlanChangeField,
  type PlanSnapshot,
  type PlanSnapshotProduct,
} from '@omnivo/contracts';

// Step 23a: what Publish would change on the website: the release it shows now (live) against
// the draft, per product. Pure, so its unit test covers every field without a database, and the
// console's change list, the confirm dialog and Publish's "nothing to publish" all read one answer.
//
// Values are compared field by field, never as JSON text: a snapshot read back from jsonb has its
// keys in Postgres's order ({"bn", "en"}), the draft's in ours ({ en, bn }), so the same words
// would look changed.

function sameText(a: LocalizedText, b: LocalizedText): boolean {
  return a.en === b.en && a.bn === b.bn;
}

function sameBadge(a: LocalizedText | null, b: LocalizedText | null): boolean {
  return a === null || b === null ? a === b : sameText(a, b);
}

function sameBullets(a: readonly LocalizedText[], b: readonly LocalizedText[]): boolean {
  return (
    a.length === b.length &&
    a.every((line, index) => {
      const other = b[index];
      return other !== undefined && sameText(line, other);
    })
  );
}

// As a map, not in list order: a release made before a key was added to PLAN_FEATURE_KEYS keeps
// the order of its day, and the same entitlements must still compare equal
function sameEntitlements(
  a: PlanSnapshotProduct['entitlements'],
  b: PlanSnapshotProduct['entitlements'],
): boolean {
  if (a.length !== b.length) return false;
  const limits = new Map(a.map((entitlement) => [entitlement.key, entitlement.limit]));
  return b.every((entitlement) => limits.get(entitlement.key) === entitlement.limit);
}

function amountOf(product: PlanSnapshotProduct | undefined, interval: string): string | null {
  return product?.prices.find((price) => price.interval === interval)?.amount ?? null;
}

// The prices that differ, per interval, from the website's to the draft's. By amount, not by the
// price row's id: "1500" and "1500.0000" are one price, and a price typed back to what the website
// sells is no change
function priceChanges(
  live: PlanSnapshotProduct | undefined,
  draft: PlanSnapshotProduct | undefined,
): PlanChange['prices'] {
  const changes: PlanChange['prices'] = [];
  for (const interval of PLAN_INTERVALS) {
    const from = amountOf(live, interval);
    const to = amountOf(draft, interval);
    const same = from === null || to === null ? from === to : compareMoney(from, to) === 0;
    if (!same) changes.push({ interval, from, to });
  }
  return changes;
}

function changedFields(
  live: PlanSnapshotProduct,
  draft: PlanSnapshotProduct,
  moved: boolean,
): PlanChangeField[] {
  const fields: PlanChangeField[] = [];
  if (live.code !== draft.code) fields.push('code');
  if (!sameText(live.name, draft.name)) fields.push('name');
  if (!sameText(live.audience, draft.audience)) fields.push('audience');
  if (!sameBullets(live.bullets, draft.bullets)) fields.push('bullets');
  if (!sameBadge(live.badge, draft.badge)) fields.push('badge');
  if (live.highlight !== draft.highlight) fields.push('highlight');
  if (live.showOnWebsite !== draft.showOnWebsite) fields.push('showOnWebsite');
  if (live.contactSales !== draft.contactSales) fields.push('contactSales');
  if (priceChanges(live, draft).length > 0) fields.push('prices');
  if (!sameEntitlements(live.entitlements, draft.entitlements)) fields.push('entitlements');
  if (moved) fields.push('order');
  return fields;
}

// The products in both, in each side's order. A product's place counts as moved only against the
// others that are in both: adding a card at the top moves nobody else's place among them, so the
// list does not say "order" on every card
function commonOrder(products: readonly PlanSnapshotProduct[], inBoth: ReadonlySet<string>) {
  return new Map(
    products
      .filter((product) => inBoth.has(product.id))
      .map((product, index) => [product.id, index]),
  );
}

// live = null before the first publish: every draft product is then "added". In the draft's
// order, then the removed ones in the website's order
export function planChanges(live: PlanSnapshot | null, draft: PlanSnapshot): PlanChange[] {
  const liveProducts = live?.products ?? [];
  const liveById = new Map(liveProducts.map((product) => [product.id, product]));
  const draftIds = new Set(draft.products.map((product) => product.id));
  const inBoth = new Set([...draftIds].filter((id) => liveById.has(id)));
  const liveOrder = commonOrder(liveProducts, inBoth);
  const draftOrder = commonOrder(draft.products, inBoth);

  const changes: PlanChange[] = [];
  for (const product of draft.products) {
    const before = liveById.get(product.id);
    if (before === undefined) {
      changes.push({
        productId: product.id,
        code: product.code,
        name: product.name.en,
        kind: 'added',
        fields: [],
        prices: priceChanges(undefined, product),
      });
      continue;
    }
    const moved = liveOrder.get(product.id) !== draftOrder.get(product.id);
    const fields = changedFields(before, product, moved);
    if (fields.length > 0) {
      changes.push({
        productId: product.id,
        code: product.code,
        name: product.name.en,
        kind: 'changed',
        fields,
        prices: priceChanges(before, product),
      });
    }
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
