import { describe, expect, it } from 'vitest';

import { addressWithoutAdd } from './add-from-link';

describe('addressWithoutAdd', () => {
  it('takes only `add` out', () => {
    expect(addressWithoutAdd('https://shop.test/p/neem?add=1')).toBe('/p/neem');
    expect(addressWithoutAdd('https://shop.test/p/neem?fbclid=x&add=1#photos')).toBe(
      '/p/neem?fbclid=x#photos',
    );
  });

  it('is null when the link does not ask for an add', () => {
    expect(addressWithoutAdd('https://shop.test/p/neem')).toBeNull();
    expect(addressWithoutAdd('https://shop.test/p/neem?add=0')).toBeNull();
  });
});
