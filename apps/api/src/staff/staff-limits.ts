import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { addressKey, STAFF_SIGN_IN_LIMITS } from '@omnivo/contracts';
import type { Redis } from 'ioredis';

import { REDIS } from '../infra/tokens.js';

type Counter = 'email' | 'address';

const MAX: Record<Counter, number> = {
  email: STAFF_SIGN_IN_LIMITS.perEmail,
  address: STAFF_SIGN_IN_LIMITS.perAddress,
};

// Hashed, like the shop's limits (storefront/orders/shop-limits.ts): Redis has to tell two emails
// apart, not to read them, and a dump of it should not list who tried to sign in to the console
function keyOf(counter: Counter, value: string): string {
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 32);
  return `staff-sign-in:${counter}:${digest}`;
}

// A request with no address (no socket address at all, which a real HTTP request always has) is
// counted under one key: never "no limit"
function addressOf(address: string | null): string {
  return address === null ? 'unknown' : addressKey(address);
}

// Step 23b (decision 5): wrong passwords and wrong codes for the Admin console, in Redis so every
// API process counts together. Only the misses count: a person who signs in five times a day is
// never stopped. Both counters together: per email, so one account can't be guessed at slowly from
// many places; per address (an IPv6 /64, like the shop's /track), so one place can't try many
// accounts. Each window starts at its first miss and ends STAFF_SIGN_IN_LIMITS.windowMinutes later.
//
// Redis down is an error (500), like the shop's limits: a sign-in that skipped its limit would let
// a guesser through, and the console is the door to every workspace's billing.
@Injectable()
export class StaffLimits {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  // The minutes to wait, 0 when there is none: the problem's params.minutes. Asked before the
  // password or the code is checked, so a guesser over the limit learns nothing from the answer,
  // not even a right password
  async wait(email: string, address: string | null): Promise<number> {
    const waits = await Promise.all([
      this.waitOf('email', email),
      this.waitOf('address', addressOf(address)),
    ]);
    return Math.max(...waits);
  }

  async miss(email: string, address: string | null): Promise<void> {
    await Promise.all([this.count('email', email), this.count('address', addressOf(address))]);
  }

  private async waitOf(counter: Counter, value: string): Promise<number> {
    const key = keyOf(counter, value);
    const count = Number((await this.redis.get(key)) ?? 0);
    if (count < MAX[counter]) return 0;
    // -1 or -2 (no expiry, or the key went since the get) wait one minute: never "wait 0 minutes"
    const seconds = await this.redis.ttl(key);
    return Math.max(1, Math.ceil(seconds / 60));
  }

  // INCR then EXPIRE … NX in one round trip, like ShopLimits: the first miss starts the window,
  // and later misses do not move its end
  private async count(counter: Counter, value: string): Promise<void> {
    const key = keyOf(counter, value);
    await this.redis
      .multi()
      .incr(key)
      .expire(key, STAFF_SIGN_IN_LIMITS.windowMinutes * 60, 'NX')
      .exec();
  }
}
