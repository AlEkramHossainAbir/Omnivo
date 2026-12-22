// Step 40: the shop's search key, and the small rules both passes of the search share. Guide:
// docs/step-40-shop-fuzzy-search.en.md (§ 3 and § 5).
//
// shopSearchKey() has the same rules, in the same order, as shop_search_key() in migration 0124.
// The parity test (apps/api/src/storefront/shop-search-key.int.spec.ts) runs both on the same
// texts; a change to one is a change to the other, and the migration that changes the SQL also runs
// UPDATE storefront_listings SET name = name, so every stored key is made again.
//
// No zod and nothing of the browser: only the API and the shop's server (its mock) import it.

// Step 7's table. য় first, because it starts with য. Pairs, not a Map, so the order is the SQL's
const BANGLA_LETTERS: readonly (readonly [string, string])[] = [
  ['\u09AF\u09BC', 'y'],
  ['অ', 'o'],
  ['আ', 'a'],
  ['া', 'a'],
  ['ই', 'i'],
  ['ঈ', 'i'],
  ['ি', 'i'],
  ['ী', 'i'],
  ['উ', 'u'],
  ['ঊ', 'u'],
  ['ু', 'u'],
  ['ূ', 'u'],
  ['ঋ', 'ri'],
  ['ৃ', 'ri'],
  ['এ', 'e'],
  ['ে', 'e'],
  ['ঐ', 'oi'],
  ['ৈ', 'oi'],
  ['ও', 'o'],
  ['ো', 'o'],
  ['ঔ', 'ou'],
  ['ৌ', 'ou'],
  ['ক', 'k'],
  ['খ', 'kh'],
  ['গ', 'g'],
  ['ঘ', 'gh'],
  ['ঙ', 'ng'],
  ['ং', 'ng'],
  ['চ', 'ch'],
  ['ছ', 'ch'],
  ['জ', 'j'],
  ['য', 'j'],
  ['ঝ', 'jh'],
  ['ঞ', 'n'],
  ['ট', 't'],
  ['ত', 't'],
  ['ৎ', 't'],
  ['ঠ', 'th'],
  ['থ', 'th'],
  ['ড', 'd'],
  ['ঢ', 'dh'],
  ['দ', 'd'],
  ['ধ', 'dh'],
  ['ন', 'n'],
  ['ণ', 'n'],
  ['প', 'p'],
  ['ফ', 'ph'],
  ['ব', 'b'],
  ['ভ', 'bh'],
  ['ম', 'm'],
  ['র', 'r'],
  ['ল', 'l'],
  ['শ', 'sh'],
  ['ষ', 'sh'],
  ['স', 's'],
  ['হ', 'h'],
];

// Step 8: pairs of Latin letters that make one sound
const LATIN_PAIRS: readonly (readonly [string, string])[] = [
  ['kh', 'k'],
  ['gh', 'g'],
  ['ch', 'c'],
  ['jh', 'j'],
  ['th', 't'],
  ['dh', 'd'],
  ['ph', 'f'],
  ['bh', 'b'],
  ['sh', 's'],
  ['rh', 'r'],
  ['ck', 'k'],
  ['x', 'ks'],
];

const ACCENTED = 'àáâãäåèéêëìíîïòóôõöùúûüñçÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÑÇ';
const PLAIN = 'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc';

// SQL's translate(): each character of `from` becomes the one at the same place in `to`.
// Array.from by code points, not split(''), so a character outside the Basic Multilingual Plane
// stays one character, as in SQL. A search key never needs a whole emoji kept together
function translateChars(text: string, from: string, to: string): string {
  const target = Array.from(to);
  const map = new Map(Array.from(from).map((char, index) => [char, target[index] ?? '']));
  return Array.from(text)
    .map((char) => map.get(char) ?? char)
    .join('');
}

// A text's search key: a short Latin spelling of how it sounds, so "pushti", "pusti" and "পুষ্টি"
// are all "pusti". Pair by pair with replaceAll, never one regex with alternatives: the SQL replaces
// in this order, and a regex could pick another pair first
export function shopSearchKey(text: string): string {
  // 1. 'en' fixes the lower-case rules, so a server set to Turkish would not turn "I" into "ı".
  // The zero-width joiners some Bangla keyboards add go; Bangla digits become ASCII
  let s = text.normalize('NFC').toLocaleLowerCase('en');
  s = s.replace(/[\u200C\u200D]/gu, '');
  s = translateChars(s, '০১২৩৪৫৬৭৮৯', '0123456789');
  // 2. Latin accents (TRESemmé)
  s = translateChars(s, ACCENTED, PLAIN);
  // 3. ড় and ঢ় (after NFC, the letter and the nukta) sound like র. 4. The ya-phala (ব্যাগ = bag)
  s = s
    .replaceAll('\u09A1\u09BC', '\u09B0')
    .replaceAll('\u09A2\u09BC', '\u09B0')
    .replaceAll('\u09CD\u09AF', '');
  // 5. The hidden vowel: a consonant (with its nukta, for য়) followed by a consonant, ং or ৎ gets
  // অ. The look-ahead does not use up the next consonant, so in কখগ both ক and খ get it. ং comes
  // first in the class: after a consonant it would read as one combined character to a linter
  s = s.replace(/([\u0995-\u09B9]\u09BC?)(?=[\u0982\u09CE\u0995-\u09B9])/gu, '$1\u0985');
  // 6. Hasanta, chandrabindu, visarga: no sound of their own in Latin
  s = s.replace(/[\u09CD\u0981\u0983]/gu, '');
  // 7, 8
  for (const [from, to] of BANGLA_LETTERS) s = s.replaceAll(from, to);
  for (const [from, to] of LATIN_PAIRS) s = s.replaceAll(from, to);
  // 9. Letters people swap; e and i one sound, o and u one (Q6)
  s = translateChars(s, 'zqvwyeo', 'jkbuiiu');
  // 10. Anything else is one space. 11. A doubled letter is one; letters only, so 100 stays 100
  return s
    .replace(/[^a-z0-9]+/gu, ' ')
    .replace(/([a-z])\1+/gu, '$1')
    .trim();
}

// Q4: how many letters may differ in pass 2, by the key's length. 0 = this word must match in
// pass 1. The key is ASCII, so its length counts letters
export function shopSearchEdits(key: string): 0 | 1 | 2 {
  if (key.length < 4) return 0;
  return key.length <= 6 ? 1 : 2;
}

// Pass 2 runs only for a short search: each word with edits is one more scan of the shop's keys
export const SHOP_SIMILAR_MAX_WORDS = 5;

// Which pass found a page: 'exact' (pass 1, every search that worked before step 40) or 'similar'
// (pass 2, close words, only when pass 1 found nothing)
export const SHOP_SEARCH_MATCHES = ['exact', 'similar'] as const;
export type ShopSearchMatch = (typeof SHOP_SEARCH_MATCHES)[number];

// One word of a search, ready for both passes. `text` is folded (NFC, lower case) the way the
// search compared words before step 40. `key` may be '' (the word was only punctuation): then only
// the plain text is compared
export interface ShopSearchWord {
  text: string;
  key: string;
  edits: 0 | 1 | 2;
}

export function shopSearchWord(text: string): ShopSearchWord {
  const key = shopSearchKey(text);
  return { text, key, edits: shopSearchEdits(key) };
}

// Whether two keys are at most `max` letters apart (Levenshtein: a letter changed, added or removed
// counts one). The same answer as Postgres's levenshtein_less_equal(a, b, max) <= max. It stops
// once every way through a row is over `max`
export function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      // Never undefined (both rows have b.length + 1 items); infinity keeps the types honest
      const value = Math.min(
        (previous[j] ?? Infinity) + 1,
        (current[j - 1] ?? Infinity) + 1,
        (previous[j - 1] ?? Infinity) + cost,
      );
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > max) return false;
    previous = current;
  }
  return (previous[b.length] ?? Infinity) <= max;
}

// How a word's key is looked for in a text's key, in pass 1. Not "anywhere", like the plain text:
// a key is short and made of few letters, so "ca" (চা, cha) would be found inside "skin cari" (Skin
// care). A key of 3 letters or more must start one of the text's words ("pusti" in "danu daili
// pusti milk"); a shorter one must be a whole word ("ca" is the word চা). The plain text is still
// looked for anywhere, as before step 40
export const SHOP_KEY_WORD_START_FROM = 3;

export function shopKeyFinds(wordKey: string, textKey: string): boolean {
  if (wordKey === '') return false;
  return wordKey.length < SHOP_KEY_WORD_START_FROM
    ? ` ${textKey} `.includes(` ${wordKey} `)
    : ` ${textKey}`.includes(` ${wordKey}`);
}

// A text, ready to be searched: as the search compared it before step 40 (`fold`), and its key
export interface ShopSearchText {
  fold: string;
  key: string;
}

export function shopSearchText(text: string): ShopSearchText {
  return { fold: text.normalize('NFC').toLocaleLowerCase('en'), key: shopSearchKey(text) };
}

// Whether one word finds a text. Pass 1: the word in the text, or its key in the key (at a word's
// start, shopKeyFinds). Pass 2 also:
// one of the key's words is close enough. A word key with a space ("a-b") is compared as one token
// in pass 2, so it finds nothing there; pass 1 still finds it
export function shopWordFinds(
  word: ShopSearchWord,
  text: ShopSearchText,
  match: ShopSearchMatch,
): boolean {
  if (text.fold.includes(word.text)) return true;
  if (shopKeyFinds(word.key, text.key)) return true;
  if (match === 'exact' || word.edits === 0) return false;
  return text.key.split(' ').some((token) => withinEdits(token, word.key, word.edits));
}

// Q2: whether a search that pass 1 found nothing for goes on to pass 2
export function shopSearchMaySimilar(words: readonly ShopSearchWord[]): boolean {
  return (
    words.length > 0 &&
    words.length <= SHOP_SIMILAR_MAX_WORDS &&
    words.some((word) => word.edits > 0)
  );
}
