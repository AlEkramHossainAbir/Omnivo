import { type ShopCategory, shopSearchWord } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { categoriesMatching, searchWords, subtreeIds } from './categories.js';

function category(id: string, name: string, parentId: string | null = null): ShopCategory {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { id, slug, name, parentId, altName: null, icon: null, tint: null };
}

const TREE = [
  category('c1', 'Cosmetics'),
  category('c2', 'Skin care', 'c1'),
  category('c3', 'Face wash', 'c2'),
  category('c4', 'Beverages'),
  category('c5', 'Tea', 'c4'),
  category('c6', 'চা পাতা', 'c4'),
];

describe('subtreeIds', () => {
  it('takes the category and everything under it', () => {
    expect(subtreeIds('cosmetics', TREE).sort()).toEqual(['c1', 'c2', 'c3']);
    expect(subtreeIds('tea', TREE)).toEqual(['c5']);
  });

  it('gives no ids for an unknown slug, and stops on a loop in the data', () => {
    expect(subtreeIds('toys', TREE)).toEqual([]);
    const loop = [category('a', 'A', 'b'), category('b', 'B', 'a')];
    expect(subtreeIds('a', loop).sort()).toEqual(['a', 'b']);
  });
});

// One word as searchWords() makes it, for the cases that name a single word
const w = (text: string) => shopSearchWord(text);

describe('search words', () => {
  it('splits, folds and drops empty words', () => {
    expect(searchWords('  Neem   FACE ').map((word) => word.text)).toEqual(['neem', 'face']);
    expect(searchWords(null)).toEqual([]);
  });

  // Step 40: each word carries its key and how many letters pass 2 may change
  it('gives each word its search key and its edits', () => {
    expect(searchWords('Pushti dal')).toEqual([
      { text: 'pushti', key: 'pusti', edits: 1 },
      { text: 'dal', key: 'dal', edits: 0 },
    ]);
  });

  it('finds the categories under a matching name, in English and in Bangla', () => {
    expect(categoriesMatching(w('beverages'), TREE, 'exact').sort()).toEqual(['c4', 'c5', 'c6']);
    expect(categoriesMatching(w('চা'), TREE, 'exact')).toEqual(['c6']);
    expect(categoriesMatching(w('toys'), TREE, 'exact')).toEqual([]);
  });

  // Step 29b: a second name finds the category and everything under it, like its name
  it('finds the categories under a matching second name', () => {
    const tree = [
      { ...category('h1', 'Honey'), altName: 'মধু' },
      category('h2', 'Sundarban honey', 'h1'),
      category('h3', 'Oil'),
    ];
    expect(categoriesMatching(w('মধু'), tree, 'exact').sort()).toEqual(['h1', 'h2']);
    // A category with no second name is still found by its name alone
    expect(categoriesMatching(w('oil'), tree, 'exact')).toEqual(['h3']);
  });

  it('matches a Bangla word typed in its other form', () => {
    // য় as one code point (U+09DF) in the name, as য + ় (U+09AF U+09BC) in the search
    const tree = [category('d1', 'মিষ্টি দইয়')];
    const [word] = searchWords('দইয়');
    expect(word).toBeDefined();
    expect(categoriesMatching(word ?? w(''), tree, 'exact')).toEqual(['d1']);
  });

  // Step 40: Banglish finds a Bangla name by its key, in pass 1
  it('finds a Bangla category by a Banglish word', () => {
    expect(categoriesMatching(w('cha'), TREE, 'exact')).toEqual(['c6']);
    expect(categoriesMatching(w('chaa'), TREE, 'exact')).toEqual(['c6']);
  });

  // Step 40: a close word only in pass 2
  it('finds a category by a close word only in pass 2', () => {
    const tree = [{ ...category('p1', 'Drinks'), altName: 'পানীয়' }];
    expect(categoriesMatching(w('paniyo'), tree, 'exact')).toEqual([]);
    expect(categoriesMatching(w('paniyo'), tree, 'similar')).toEqual(['p1']);
  });
});
