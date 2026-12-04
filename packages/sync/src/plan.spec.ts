import 'fake-indexeddb/auto';

import { subscriptionStatus, type WorkspacePlan } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { keepPlan, keptPlan, planNow } from './plan.js';
import { newCopy } from './test-fixtures.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// A trial that ends on 10 Dec 2026 at 18:00 UTC (midnight in Dhaka), with its 7 grace days after
const ENDS = '2026-12-10T18:00:00.000Z';
const GRACE = '2026-12-17T18:00:00.000Z';

function answer(serverTime: string, fields: Partial<WorkspacePlan> = {}): WorkspacePlan {
  return {
    status: 'trialing',
    periodKind: 'trial',
    plan: null,
    interval: null,
    accessEndsAt: ENDS,
    graceEndsAt: GRACE,
    chosenPlanCode: 'growth',
    entitlements: { features: [], limits: {} },
    nextPeriod: null,
    serverTime,
    ...fields,
  };
}

const PAID: Partial<WorkspacePlan> = {
  status: 'active',
  periodKind: 'paid',
  plan: { code: 'growth', name: { en: 'Growth', bn: 'গ্রোথ' } },
  interval: 'month',
  accessEndsAt: '2027-01-10T18:00:00.000Z',
  graceEndsAt: '2027-01-17T18:00:00.000Z',
};

describe('the kept plan (step 24c)', () => {
  it('has nothing before the app ever asked online', async () => {
    expect(await keptPlan(await newCopy())).toBeNull();
  });

  it('keeps the newest answer, sealed, with the time it arrived', async () => {
    const copy = await newCopy();
    const arrived = Date.parse('2026-12-02T10:00:03.000Z');
    await keepPlan(copy, answer('2026-12-02T09:00:00.000Z'), arrived - HOUR);
    await keepPlan(copy, answer('2026-12-02T10:00:00.000Z', PAID), arrived);

    expect(await keptPlan(copy)).toEqual({
      plan: answer('2026-12-02T10:00:00.000Z', PAID),
      receivedAt: arrived,
    });
    // One row; the key and the answer's time are clear, the plan is in the box
    const rows = await copy.db.plan.toArray();
    expect(rows.map((row) => Object.keys(row).sort())).toEqual([['box', 'key', 'serverTime']]);
    const clear = new TextDecoder().decode(rows[0]?.box);
    expect(clear).not.toContain('growth');
    expect(clear).not.toContain('2027-01-10');
  });

  it('keeps the newer answer when an older one arrives after it', async () => {
    // Two tabs asked at once: the answer after the payment arrived first
    const copy = await newCopy();
    await keepPlan(copy, answer('2026-12-02T10:00:05.000Z', PAID), 2);
    await keepPlan(copy, answer('2026-12-02T10:00:01.000Z'), 3);

    expect((await keptPlan(copy))?.plan.periodKind).toBe('paid');
  });

  it('treats a row changed on the disk as nothing kept', async () => {
    const copy = await newCopy();
    await keepPlan(copy, answer('2026-12-02T10:00:00.000Z'));
    const row = await copy.db.plan.get('plan');
    if (!row) throw new Error('No row');
    // One byte of the sealed body changed: AES-GCM's check fails, so the box does not open
    const changed = row.box.slice();
    changed[changed.length - 1] = (changed[changed.length - 1] ?? 0) ^ 1;
    await copy.db.plan.put({ ...row, box: changed });

    expect(await keptPlan(copy)).toBeNull();
  });
});

describe('planNow (step 24c)', () => {
  const serverTime = '2026-12-09T18:00:00.000Z';
  const server = Date.parse(serverTime);

  it('moves the device clock by how far it was from the server', () => {
    // The device's clock is a day slow: it said 8 Dec when the server said 9 Dec
    const kept = { plan: answer(serverTime), receivedAt: server - DAY };
    // A day and a half later: the device says 10 Dec, 06:00, the server's time is 11 Dec, 06:00
    const device = server - DAY + 36 * HOUR;
    const now = planNow(kept, device);

    expect(now.toISOString()).toBe('2026-12-11T06:00:00.000Z');
    // So the trial has ended offline, as it has on the server, though the device's own clock is
    // still inside it
    expect(subscriptionStatus(kept.plan, now)).toBe('past_due');
    expect(subscriptionStatus(kept.plan, new Date(device))).toBe('trialing');
  });

  it('does not end the days early on a device whose clock is fast', () => {
    const kept = { plan: answer(serverTime), receivedAt: server + DAY };
    // The device says 11 Dec; the server's time is 10 Dec, 17:00, an hour before the trial ends
    const now = planNow(kept, server + DAY + 23 * HOUR);

    expect(subscriptionStatus(kept.plan, now)).toBe('trialing');
  });

  it('never goes back before the answer, when the clock is set back after it', () => {
    const kept = { plan: answer('2026-12-18T00:00:00.000Z'), receivedAt: server + 8 * DAY };
    // The clock set back nine days, to win the grace days back
    const now = planNow(kept, server - DAY);

    expect(now.toISOString()).toBe('2026-12-18T00:00:00.000Z');
    expect(subscriptionStatus(kept.plan, now)).toBe('read_only');
  });
});
