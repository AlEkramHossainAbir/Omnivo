import { shopPhoneSchema } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { withCountryCode } from './phone';

describe('withCountryCode', () => {
  it('puts +880 before a number typed after the box’s prefix', () => {
    expect(withCountryCode('1786120356')).toBe('+8801786120356');
    expect(withCountryCode('1786-120 356')).toBe('+8801786120356');
    expect(withCountryCode('১৭৮৬১২০৩৫৬')).toBe('+8801786120356');
  });

  it('leaves every other way of typing it as it was', () => {
    for (const typed of ['01786120356', '+880 1786-120356', '8801786120356', '', '12345']) {
      expect(withCountryCode(typed)).toBe(typed);
    }
  });

  it('gives the shared check the number it already takes', () => {
    expect(shopPhoneSchema.parse(withCountryCode('1786120356'))).toBe('01786120356');
    // Not a mobile number (the operator digit is 2): still the check's error, not a fixed number
    expect(shopPhoneSchema.safeParse(withCountryCode('1286120356')).success).toBe(false);
  });
});
