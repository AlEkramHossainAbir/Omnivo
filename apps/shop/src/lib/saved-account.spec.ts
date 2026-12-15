import { describe, expect, it } from 'vitest';

import { isReorder } from './reorder';
import { savedChange } from './saved-account';

describe('savedChange', () => {
  it('is what was added and what was taken out', () => {
    expect(savedChange(['a', 'b'], ['c', 'a'])).toEqual({ add: ['c'], remove: ['b'] });
    expect(savedChange(['a'], ['a'])).toEqual({ add: [], remove: [] });
  });
});

describe('isReorder', () => {
  it('takes our answer and nothing else', () => {
    expect(isReorder({ lines: [{ listingId: 'a', quantity: 2 }], missing: ['Neem'] })).toBe(true);
    expect(isReorder({ lines: [{ listingId: 'a' }], missing: [] })).toBe(false);
    expect(isReorder({ code: 'not_found' })).toBe(false);
    expect(isReorder(null)).toBe(false);
  });
});
