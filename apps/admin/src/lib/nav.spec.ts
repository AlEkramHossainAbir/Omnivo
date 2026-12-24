import { STAFF_ROLE_PERMISSIONS } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { landingFor, visibleLinks } from './nav';

const linksOf = (role: keyof typeof STAFF_ROLE_PERMISSIONS) =>
  visibleLinks(STAFF_ROLE_PERMISSIONS[role]).map((link) => link.to);

describe('visibleLinks', () => {
  it('gives each role the pages its permissions open', () => {
    // Step 24d.5 (D11): the workspaces, the payments and the coupons first
    expect(linksOf('super_admin')).toEqual([
      '/workspaces',
      // Step 31a (P1): People is the super admin's alone; the other lists stay as they were
      '/people',
      // Step 42: only a super admin picks a shop's template
      '/templates',
      // Step 41 (41.5): the cleanup, with the workspaces' key
      '/cleanup',
      '/payments',
      '/coupons',
      '/plans',
      '/publish',
      '/releases',
      '/team',
      '/audit',
      '/account',
    ]);
    // A catalog manager sells: the coupons and the plans, never a workspace or a payment (D2)
    expect(linksOf('catalog_manager')).toEqual([
      '/coupons',
      '/plans',
      '/publish',
      '/releases',
      '/account',
    ]);
    // Support may see what the next release changes, not publish it (the page says so), and the
    // payments, to answer "did my payment go through?" (D2), but not the coupons
    expect(linksOf('support')).toEqual([
      '/workspaces',
      '/cleanup',
      '/payments',
      '/plans',
      '/publish',
      '/releases',
      '/account',
    ]);
    expect(linksOf('finance')).toEqual([
      '/workspaces',
      '/cleanup',
      '/payments',
      '/coupons',
      '/plans',
      '/publish',
      '/releases',
      '/audit',
      '/account',
    ]);
  });

  it('opens each role on its first page', () => {
    expect(landingFor(STAFF_ROLE_PERMISSIONS.super_admin)).toBe('/workspaces');
    expect(landingFor(STAFF_ROLE_PERMISSIONS.catalog_manager)).toBe('/coupons');
    expect(landingFor(STAFF_ROLE_PERMISSIONS.support)).toBe('/workspaces');
    // No permission at all: Your account, which needs none
    expect(landingFor([])).toBe('/account');
  });
});
