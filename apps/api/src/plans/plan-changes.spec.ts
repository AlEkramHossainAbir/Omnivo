import type { PlanSnapshot, PlanSnapshotProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { planChanges } from './plan-changes.js';

const STARTER = '0192f0c4-7b6e-7c1a-9d2e-000000000001';
const GROWTH = '0192f0c4-7b6e-7c1a-9d2e-000000000002';
const USERS = '0192f0c4-7b6e-7c1a-9d2e-000000000003';

function product(id: string, code: string, changes: Partial<PlanSnapshotProduct> = {}) {
  return {
    id,
    code,
    type: 'plan',
    name: { en: code, bn: null },
    audience: { en: `For ${code}`, bn: null },
    bullets: [{ en: 'Sales and stock', bn: 'বিক্রি আর স্টক' }],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    prices: [
      { id: `${id.slice(0, -1)}9`, interval: 'month', currency: 'BDT', amount: '1500.0000' },
    ],
    entitlements: [
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 5 },
    ],
    ...changes,
  } satisfies PlanSnapshotProduct;
}

function snapshot(...products: PlanSnapshotProduct[]): PlanSnapshot {
  return { format: 1, products };
}

describe('planChanges', () => {
  it('lists every product as added before the first publish', () => {
    const changes = planChanges(null, snapshot(product(STARTER, 'starter')));
    expect(changes).toEqual([
      {
        productId: STARTER,
        code: 'starter',
        name: 'starter',
        kind: 'added',
        fields: [],
        prices: [{ interval: 'month', from: null, to: '1500.0000' }],
      },
    ]);
  });

  it('says nothing when the draft is the release, whatever order jsonb gave the keys', () => {
    const live = snapshot(product(STARTER, 'starter'));
    // What Postgres hands back: { bn, en }, and the entitlements in another order
    const draft = snapshot(
      product(STARTER, 'starter', {
        bullets: [{ bn: 'বিক্রি আর স্টক', en: 'Sales and stock' }],
        entitlements: [
          { key: 'limit.users', limit: 5 },
          { key: 'feature.pos', limit: null },
        ],
        prices: [{ id: 'other', interval: 'month', currency: 'BDT', amount: '1500' }],
      }),
    );
    expect(planChanges(live, draft)).toEqual([]);
  });

  it('names each changed field and the price from the website to the draft', () => {
    const live = snapshot(product(STARTER, 'starter'));
    const draft = snapshot(
      product(STARTER, 'starter', {
        name: { en: 'starter', bn: 'স্টার্টার' },
        badge: { en: 'Most popular', bn: null },
        prices: [
          { id: 'a', interval: 'month', currency: 'BDT', amount: '1800.0000' },
          { id: 'b', interval: 'year', currency: 'BDT', amount: '18000.0000' },
        ],
        entitlements: [{ key: 'feature.pos', limit: null }],
      }),
    );
    expect(planChanges(live, draft)).toEqual([
      {
        productId: STARTER,
        code: 'starter',
        name: 'starter',
        kind: 'changed',
        fields: ['name', 'badge', 'prices', 'entitlements'],
        prices: [
          { interval: 'month', from: '1500.0000', to: '1800.0000' },
          { interval: 'year', from: null, to: '18000.0000' },
        ],
      },
    ]);
  });

  it('marks a swap as order, but not the cards after a new one at the top', () => {
    const live = snapshot(product(STARTER, 'starter'), product(GROWTH, 'growth'));
    const swapped = planChanges(
      live,
      snapshot(product(GROWTH, 'growth'), product(STARTER, 'starter')),
    );
    expect(swapped.map((change) => [change.code, change.fields])).toEqual([
      ['growth', ['order']],
      ['starter', ['order']],
    ]);

    const added = planChanges(
      live,
      snapshot(
        product(USERS, 'users_addon', { type: 'addon' }),
        product(STARTER, 'starter'),
        product(GROWTH, 'growth'),
      ),
    );
    expect(added.map((change) => [change.code, change.kind])).toEqual([['users_addon', 'added']]);
  });

  it('lists an archived product as removed, after the draft ones', () => {
    const live = snapshot(product(STARTER, 'starter'), product(GROWTH, 'growth'));
    const changes = planChanges(live, snapshot(product(GROWTH, 'growth', { highlight: true })));
    expect(changes.map((change) => [change.code, change.kind, change.fields])).toEqual([
      ['growth', 'changed', ['highlight']],
      ['starter', 'removed', []],
    ]);
    expect(changes[1]?.prices).toEqual([{ interval: 'month', from: '1500.0000', to: null }]);
  });
});
