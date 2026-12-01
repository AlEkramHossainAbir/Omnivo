import { STAFF_ROLE_PERMISSIONS } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { visibleLinks } from './nav';

const linksOf = (role: keyof typeof STAFF_ROLE_PERMISSIONS) =>
  visibleLinks(STAFF_ROLE_PERMISSIONS[role]).map((link) => link.to);

describe('visibleLinks', () => {
  it('gives each role the pages its permissions open', () => {
    expect(linksOf('super_admin')).toEqual([
      '/plans',
      '/publish',
      '/releases',
      '/team',
      '/audit',
      '/account',
    ]);
    expect(linksOf('catalog_manager')).toEqual(['/plans', '/publish', '/releases', '/account']);
    // Support may see what the next release changes, not publish it (the page says so)
    expect(linksOf('support')).toEqual(['/plans', '/publish', '/releases', '/account']);
    expect(linksOf('finance')).toEqual(['/plans', '/publish', '/releases', '/audit', '/account']);
  });
});
