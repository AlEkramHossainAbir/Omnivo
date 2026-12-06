import '@omnivo/i18n/admin';

import { PLATFORM_AUDIT_ACTIONS } from '@omnivo/contracts';
import { i18n } from '@omnivo/i18n';
import { describe, expect, it } from 'vitest';

import { ACTION_NAMES, auditSearch, auditValueText, isAuditField } from './audit';

const PLAN_ID = '0193a8c2-7c1e-7000-8000-000000000001';
const formats = {
  dateTime: (iso: string) => `at ${iso}`,
  date: (day: string) => `on ${day}`,
  money: (amount: string) => `৳${amount}`,
};

describe('auditSearch', () => {
  it('keeps a kind and an id the API takes', () => {
    expect(auditSearch({ entityType: 'plan', entityId: PLAN_ID })).toEqual({
      entityType: 'plan',
      entityId: PLAN_ID,
    });
    expect(auditSearch({ entityType: 'staff' })).toEqual({
      entityType: 'staff',
      entityId: undefined,
    });
  });

  it('drops what the API would refuse, so a typed address never shows an error page', () => {
    const none = { entityType: undefined, entityId: undefined };
    // Step 24d.5: 'workspace' is a kind since 24d.1, so the kind nobody logs is a customer
    expect(auditSearch({ entityType: 'customer', entityId: 'x' })).toStrictEqual(none);
    expect(auditSearch({ entityType: 'plan', entityId: 'growth' })).toStrictEqual({
      entityType: 'plan',
      entityId: undefined,
    });
    // An id means nothing without its kind
    expect(auditSearch({ entityId: PLAN_ID })).toStrictEqual(none);
  });

  it('names both keys, so the router never keeps a wrong value from the address', () => {
    // The router lays the answer over the raw search ({ ...raw, ...validated })
    const raw = { entityType: 'customer', entityId: 'x' };
    expect({ ...raw, ...auditSearch(raw) }).toStrictEqual({
      entityType: undefined,
      entityId: undefined,
    });
  });
});

describe('auditValueText', () => {
  it('says nothing, yes, no and a role in words', () => {
    expect(auditValueText('badge', null, formats)).toBe('—');
    expect(auditValueText('badgeBn', '', formats)).toBe('—');
    expect(auditValueText('highlight', true, formats)).toBe('Yes');
    expect(auditValueText('showOnWebsite', false, formats)).toBe('No');
    expect(auditValueText('role', 'catalog_manager', formats)).toBe('Catalog manager');
    expect(auditValueText('expiresAt', '2026-11-30T09:15:00.000Z', formats)).toBe(
      'at 2026-11-30T09:15:00.000Z',
    );
  });

  it('writes a price in taka, whichever way the API wrote it', () => {
    expect(auditValueText('monthPrice', '1500.0000', formats)).toBe('৳1500.0000');
    expect(auditValueText('yearPrice', '15000', formats)).toBe('৳15000');
    // Not an amount (a newer API's text): as it is
    expect(auditValueText('yearPrice', 'on request', formats)).toBe('on request');
  });

  it('writes the console’s own values as it writes them everywhere (24d.5)', () => {
    expect(auditValueText('graceEndsAt', '2026-12-10T18:00:00.000Z', formats)).toBe(
      'at 2026-12-10T18:00:00.000Z',
    );
    expect(auditValueText('receivedOn', '2026-12-03', formats)).toBe('on 2026-12-03');
    expect(auditValueText('lastDay', '2026-12-31', formats)).toBe('on 2026-12-31');
    expect(auditValueText('total', '1250.0000', formats)).toBe('৳1250.0000');
    expect(auditValueText('interval', 'year', formats)).toBe('By the year');
    expect(auditValueText('kind', 'percent', formats)).toBe('Percent off');
    expect(auditValueText('duration', 'first_months', formats)).toBe('First months');
    // A coupon's value is a percent or taka by its kind: as written
    expect(auditValueText('value', '20.0000', formats)).toBe('20.0000');
    // A value a newer API writes stays as it is
    expect(auditValueText('interval', 'week', formats)).toBe('week');
  });

  it('shows any other value as the API wrote it', () => {
    expect(auditValueText('bullets', 'Up to 5 users', formats)).toBe('Up to 5 users');
    expect(auditValueText('sortOrder', 3, formats)).toBe('3');
    // A role field with a value the console does not know (a newer API's role) is not dropped
    expect(auditValueText('role', 'auditor', formats)).toBe('auditor');
  });
});

describe('the words of an entry', () => {
  it('has words for every action', () => {
    for (const action of PLATFORM_AUDIT_ACTIONS) {
      expect(i18n.exists(`admin.audit.actions.${ACTION_NAMES[action]}`)).toBe(true);
    }
  });

  it('names the fields it knows and leaves a new one as it is', () => {
    expect(isAuditField('monthPrice')).toBe(true);
    expect(isAuditField('restoredFrom')).toBe(true);
    expect(isAuditField('discountRate')).toBe(false);
  });
});
