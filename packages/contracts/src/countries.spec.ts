import { describe, expect, it } from 'vitest';

import { COUNTRY_CODES, countryName } from './countries.js';
import { countriesMatching } from './country-search.js';
import { productInputSchema } from './products.js';
import { shopSearchKey } from './shop-search-key.js';

const find = (word: string) => countriesMatching(shopSearchKey(word));

describe('countryName', () => {
  it('names every code in both languages, never by its code', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    for (const code of COUNTRY_CODES) {
      expect(countryName(code, 'en'), code).toMatch(/^[\p{L}\p{M}]/u);
      expect(countryName(code, 'en')).not.toBe(code);
      expect(countryName(code, 'bn'), code).toMatch(/\p{Script=Bengali}/u);
    }
  });

  it('names the countries as a label', () => {
    expect(countryName('IN', 'en')).toBe('India');
    expect(countryName('IN', 'bn')).toBe('ভারত');
    expect(countryName('HK', 'en')).toBe('Hong Kong');
  });

  it('gives back a code it does not know, never an error', () => {
    expect(countryName('QQ', 'en')).toBeTypeOf('string');
    expect(countryName('nowhere', 'en')).toBe('nowhere');
    expect(countryName('', 'bn')).toBe('');
  });
});

describe('countriesMatching', () => {
  it.each([
    ['india', 'IN'],
    ['Indian', 'IN'],
    ['ভারত', 'IN'],
    ['ভারতীয়', 'IN'],
    ['thailand', 'TH'],
    ['Thai', 'TH'],
    ['থাই', 'TH'],
    ['বাংলাদেশ', 'BD'],
    ['usa', 'US'],
  ])('%s finds %s', (word, code) => {
    expect(find(word)).toContain(code);
  });

  it('takes a whole word only, so a product word never finds a country', () => {
    // "cini" and China's "cina" are one letter apart
    for (const word of ['চিনি', 'chini', 'ind', 'soap', 'oil', 'milk', 'tea', 'and', 'of', '']) {
      expect(find(word), word).toEqual([]);
    }
  });
});

describe('the product form’s country', () => {
  const input = {
    code: '',
    name: 'Bright Beauty',
    type: 'goods',
    categoryId: '',
    description: '',
    baseUnitId: '0193a000-0000-7000-8000-000000000001',
    salesUnitId: '',
    purchaseUnitId: '',
    tracking: 'none',
    hasExpiry: false,
    taxRateId: '',
    options: [],
    variants: [
      { id: null, sku: '', optionValues: [], barcode: '', salePrice: '20', archived: false },
    ],
    units: [],
    customFields: {},
  };
  const parse = (fields: object) => productInputSchema.safeParse({ ...input, ...fields });

  it('tells "not sent" (an old tab) from "none"', () => {
    expect(parse({}).data?.originCountry).toBeUndefined();
    expect(parse({ originCountry: '' }).data?.originCountry).toBeNull();
    expect(parse({ originCountry: 'TH' }).data?.originCountry).toBe('TH');
    expect(parse({ originCountry: 'Thailand' }).success).toBe(false);
  });
});
