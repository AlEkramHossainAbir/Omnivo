import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SUBSCRIPTION_PERIOD_KINDS,
  localizedTextSchema,
  PLAN_INTERVALS,
  workspaceEntitlementsSchema,
} from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import { z } from 'zod';

import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { REDIS, WITH_TENANT } from '../infra/tokens.js';
import { readWorkspacePlan, type TenantPlan } from './workspace-plan.js';

// The guard reads this on every member request, so it lives in Redis like the permissions. The
// row changes only when a plan is bought or moved (24b, 24d, the trial-to-Free sweep), and each of
// those deletes the key after its commit. Five minutes is how long a key an invalidation missed
// (Redis down at that moment) can stay wrong; the dates in it never go stale, because the status
// is worked out from them on every request.
const CACHE_TTL_SECONDS = 300;

// What Redis gives back is data from outside this process: parsed, never cast. A shape that no
// longer parses (an older deploy wrote it) is read again from the database. Step 24c's two fields
// are required, so a key 24b's API wrote is such a key: the first read after the deploy goes to
// the database instead of answering without the waiting period
const cachedPlanSchema = z.object({
  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
  plan: z.object({ code: z.string(), name: localizedTextSchema }).nullable(),
  interval: z.enum(PLAN_INTERVALS).nullable(),
  nextPeriod: z
    .object({
      plan: z.object({ code: z.string(), name: localizedTextSchema }),
      interval: z.enum(PLAN_INTERVALS),
      startsAt: z.iso.datetime(),
    })
    .nullable(),
  accessEndsAt: z.iso.datetime().nullable(),
  graceEndsAt: z.iso.datetime().nullable(),
  chosenPlanCode: z.string().nullable(),
  entitlements: workspaceEntitlementsSchema,
});

// system-design §4.5's key format: every Redis key starts with the tenant
export function planCacheKey(tenantId: string): string {
  return `t:${tenantId}:plan`;
}

// Step 24a: a workspace's plan for the code that must not touch the database on every request:
// the EntitlementGuard, the sync push and the shop's checkout. A check that decides inside a
// transaction (a limit, an approval) reads the row itself with readWorkspacePlan instead, so it
// sees the row as it is under that transaction's locks.
@Injectable()
export class EntitlementService {
  private readonly logger = new Logger(EntitlementService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
  ) {}

  async forTenant(tenantId: string): Promise<TenantPlan> {
    const key = planCacheKey(tenantId);
    const cached = await this.readCache(key);
    if (cached) return cached;
    const plan = await runWithTenant(tenantId, () => this.withTenant(readWorkspacePlan));
    await this.writeCache(key, plan);
    return plan;
  }

  // After the commit of every change to a subscription, never before: a request between the
  // delete and the commit would read the old row and keep it for five minutes
  async invalidate(tenantIds: readonly string[]): Promise<void> {
    if (tenantIds.length === 0) return;
    try {
      await this.redis.del(...tenantIds.map(planCacheKey));
    } catch (error) {
      this.logger.warn(`plan cache invalidation failed: ${String(error)}`);
    }
  }

  // Redis down: read the database. The cache is speed, not the truth
  private async readCache(key: string): Promise<TenantPlan | null> {
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      const parsed = cachedPlanSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.logger.warn(`plan cache read failed: ${String(error)}`);
      return null;
    }
  }

  private async writeCache(key: string, plan: TenantPlan): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(plan), 'EX', CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`plan cache write failed: ${String(error)}`);
    }
  }
}
