import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { addressKey } from '@omnivo/contracts';
import type { Redis } from 'ioredis';

import { REDIS } from '../infra/tokens.js';

// Step 30 (decision H6): how often "Forgot password?" sends an email. It needs only an address, so
// without a limit a script could fill a stranger's inbox with reset emails. Per email: one a
// minute and five an hour, like "Send the link again" (verification-limits.ts). Per client address
// (an IPv6 /64, like the shop's /track): twenty an hour, so one place can't walk through a list of
// addresses.
const LIMITS = {
  emailMinute: { max: 1, seconds: 60 },
  emailHour: { max: 5, seconds: 60 * 60 },
  addressHour: { max: 20, seconds: 60 * 60 },
} as const;

type Counter = keyof typeof LIMITS;

// Hashed, like every limit's key: Redis has to tell two emails apart, not to read them, and a dump
// of it should not list who asked for a new password
function keyOf(counter: Counter, value: string): string {
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 32);
  return `password-reset:${counter}:${digest}`;
}

// The count a MULTI reply holds at this position, narrowed instead of cast (as in
// verification-limits.ts)
function countAt(replies: [Error | null, unknown][] | null, index: number): number {
  const reply = replies?.[index];
  if (reply?.[0] !== null || typeof reply[1] !== 'number') {
    throw new Error('Redis did not count the password reset');
  }
  return reply[1];
}

@Injectable()
export class PasswordResetLimits {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  // true = send now. Counts every request, for an email with an account or not: the counting must
  // look the same either way, so a limit reached tells nobody whether the address has an account.
  // A request with no client address (never on a real HTTP request) is counted under one key,
  // never "no limit".
  //
  // The email's counters can be used up by a stranger who types someone's address five times; that
  // person then waits up to an hour for a link. The same is true of every per-email limit, and the
  // other way (no per-email limit) lets anyone fill the inbox.
  //
  // Redis down is an error (500), as for "Send the link again": letting emails through without a
  // limit would let a script through too.
  async take(email: string, address: string | null): Promise<boolean> {
    const keys: Record<Counter, string> = {
      emailMinute: keyOf('emailMinute', email),
      emailHour: keyOf('emailHour', email),
      addressHour: keyOf('addressHour', address === null ? 'unknown' : addressKey(address)),
    };
    // INCR first, so two requests at the same moment cannot both see "0 so far". EXPIRE … NX
    // starts each window at its first count, and later counts do not move its end
    const replies = await this.redis
      .multi()
      .incr(keys.emailMinute)
      .expire(keys.emailMinute, LIMITS.emailMinute.seconds, 'NX')
      .incr(keys.emailHour)
      .expire(keys.emailHour, LIMITS.emailHour.seconds, 'NX')
      .incr(keys.addressHour)
      .expire(keys.addressHour, LIMITS.addressHour.seconds, 'NX')
      .exec();
    return (
      countAt(replies, 0) <= LIMITS.emailMinute.max &&
      countAt(replies, 2) <= LIMITS.emailHour.max &&
      countAt(replies, 4) <= LIMITS.addressHour.max
    );
  }
}
