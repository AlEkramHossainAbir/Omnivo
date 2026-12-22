import { describe, expect, it } from 'vitest';

import {
  shopKeyFinds,
  shopSearchEdits,
  shopSearchKey,
  shopSearchMaySimilar,
  shopSearchText,
  shopSearchWord,
  shopWordFinds,
  withinEdits,
} from './shop-search-key.js';

// Step 40, guide § 3: the worked examples. The parity test in the API checks the SQL twin gives
// the same keys (apps/api/src/storefront/shop-search-key.int.spec.ts)
const SHOP_SEARCH_KEY_CASES: readonly (readonly [string, string])[] = [
  ['Dano Daily Pushti Milk', 'danu daili pusti milk'],
  ['pusti', 'pusti'],
  ['pushti', 'pusti'],
  ['পুষ্টি', 'pusti'],
  ['dalo', 'dalu'],
  ['চা', 'ca'],
  ['cha', 'ca'],
  ['chaa', 'ca'],
  ['হলুদ', 'hulud'],
  ['holud', 'hulud'],
  ['হলুদ গুঁড়া', 'hulud gura'],
  ['মধু', 'mudu'],
  ['মধূ', 'mudu'],
  ['modhu', 'mudu'],
  ['modhoo', 'mudu'],
  ['madhu', 'madu'],
  ['নিম', 'nim'],
  ['neem', 'nim'],
  ['Himalaya', 'himalaia'],
  ['হিমালয়', 'himalui'],
  ['TRESemmé', 'trisimi'],
  ['১৫০ মিলি', '150 mili'],
  ['Zero Cal Stevia 100 Sachets', 'jiru cal stibia 100 sacits'],
  ['পানীয়', 'pani'],
  ['ফুচকা', 'fucuka'],
  ['রং', 'rung'],
  ['ব্যাগ', 'bag'],
  ['উৎসব', 'utsub'],
  ['বাড়ি', 'bari'],
  // ড় typed as one code point (U+09DC): NFC makes it ড + nukta first
  ['\u09AC\u09BE\u09DC\u09BF', 'bari'],
  // A zero-width joiner inside a word, as some Bangla keyboards add it
  ['ক্\u200Dষ', 'ks'],
  ['10% off!', '10 uf'],
  ['', ''],
];

describe('shopSearchKey', () => {
  it.each(SHOP_SEARCH_KEY_CASES)('%s → %s', (text, key) => {
    expect(shopSearchKey(text)).toBe(key);
  });
});

describe('shopSearchEdits', () => {
  it('allows none under 4 letters, one up to 6, two from 7', () => {
    expect(shopSearchEdits('dal')).toBe(0);
    expect(shopSearchEdits('dalu')).toBe(1);
    expect(shopSearchEdits('himalu')).toBe(1);
    expect(shopSearchEdits('himalui')).toBe(2);
  });
});

describe('withinEdits', () => {
  it('counts a change, an addition and a removal as one each', () => {
    expect(withinEdits('dalu', 'danu', 1)).toBe(true);
    expect(withinEdits('dalu', 'dal', 1)).toBe(true);
    expect(withinEdits('himalui', 'himalaia', 2)).toBe(true);
    expect(withinEdits('himalui', 'himalaia', 1)).toBe(false);
    expect(withinEdits('dal', 'dab', 0)).toBe(false);
    expect(withinEdits('dal', 'dal', 0)).toBe(true);
    expect(withinEdits('', 'ab', 2)).toBe(true);
    expect(withinEdits('milk', 'pusti', 2)).toBe(false);
  });
});

describe('shopKeyFinds', () => {
  it('finds a key of 3 letters or more at the start of a word', () => {
    expect(shopKeyFinds('pusti', 'danu daili pusti milk')).toBe(true);
    expect(shopKeyFinds('dan', 'danu daili pusti milk')).toBe(true);
    // Inside a word is the plain text's job, never the key's
    expect(shopKeyFinds('usti', 'danu daili pusti milk')).toBe(false);
  });

  it('finds a shorter key only as a whole word', () => {
    expect(shopKeyFinds('ca', 'ca pata')).toBe(true);
    expect(shopKeyFinds('ca', 'skin cari')).toBe(false);
    expect(shopKeyFinds('', 'anything')).toBe(false);
  });
});

describe('shopWordFinds', () => {
  const dano = shopSearchText('Dano Daily Pushti Milk');

  it('finds by the plain text or the key in pass 1', () => {
    expect(shopWordFinds(shopSearchWord('ushti'), dano, 'exact')).toBe(true);
    expect(shopWordFinds(shopSearchWord('pusti'), dano, 'exact')).toBe(true);
    expect(shopWordFinds(shopSearchWord('পুষ্টি'), dano, 'exact')).toBe(true);
  });

  it('finds a close word only in pass 2, and never for a short word', () => {
    expect(shopWordFinds(shopSearchWord('dalo'), dano, 'exact')).toBe(false);
    expect(shopWordFinds(shopSearchWord('dalo'), dano, 'similar')).toBe(true);
    expect(shopWordFinds(shopSearchWord('dab'), dano, 'similar')).toBe(false);
  });
});

describe('shopSearchMaySimilar', () => {
  it('needs a word that may change, and at most 5 words', () => {
    expect(shopSearchMaySimilar([])).toBe(false);
    expect(shopSearchMaySimilar([shopSearchWord('dal')])).toBe(false);
    expect(shopSearchMaySimilar([shopSearchWord('dal'), shopSearchWord('dalo')])).toBe(true);
    expect(shopSearchMaySimilar(['a', 'b', 'c', 'd', 'e', 'dalo'].map(shopSearchWord))).toBe(false);
  });
});
