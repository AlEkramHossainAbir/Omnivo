import { describe, expect, it } from 'vitest';

import { consolePersonActionInputSchema, consolePersonQuerySchema } from './console-people.js';
import { STAFF_ROLES, staffRoleCan } from './platform.js';

describe('the People action input', () => {
  it('wants a reason of 10 to 500 characters, not counting the spaces around it', () => {
    const short = consolePersonActionInputSchema.safeParse({ reason: '123456789', version: 1 });
    expect(short.success).toBe(false);
    expect(short.error?.issues[0]?.message).toBe('console_reason_short');

    const spaces = consolePersonActionInputSchema.safeParse({ reason: ' '.repeat(10), version: 1 });
    expect(spaces.success).toBe(false);

    expect(
      consolePersonActionInputSchema.safeParse({ reason: '1234567890', version: 1 }).success,
    ).toBe(true);
    expect(
      consolePersonActionInputSchema.safeParse({ reason: 'x'.repeat(501), version: 1 }).success,
    ).toBe(false);
  });
});

describe('the People list query', () => {
  it('trims the search and keeps the filter', () => {
    const parsed = consolePersonQuerySchema.parse({ search: ' rahman ', filter: 'disabled' });
    expect(parsed.search).toBe('rahman');
    expect(parsed.filter).toBe('disabled');
  });

  it('refuses an unknown filter', () => {
    expect(consolePersonQuerySchema.safeParse({ filter: 'everyone' }).success).toBe(false);
  });
});

describe('who may use People (P1)', () => {
  it('is the super admin alone', () => {
    for (const role of STAFF_ROLES) {
      const expected = role === 'super_admin';
      expect(staffRoleCan(role, 'platform.accounts.read')).toBe(expected);
      expect(staffRoleCan(role, 'platform.accounts.manage')).toBe(expected);
    }
  });
});
