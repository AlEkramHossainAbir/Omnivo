# Step 40: Shop search that forgives spelling, in English and Bangla

Status: built 2026-12-22. The decisions marked "proposed" in § 2 were built as written; the owner may still change
them. What changed while building is in § 11: read it before the code sections, which show the plan.

## 1. What this step does

Today the shop's search finds a product only when the shopper types a part of its name exactly. Some searches that
find nothing today:

| The shopper types | They want | Why it fails today |
|---|---|---|
| `dalo` | Dano Daily Pushti Milk | A typo: one letter is wrong. |
| `pusti` | Dano Daily **Pushti** Milk | "Pushti" and "Pusti" are two spellings of one word. |
| `মধূ` | মধু (honey) | ূ and ু are different letters, but people mix them up. |
| `cha` | the teas (category "চা") | The category's second name is in Bangla, the shopper typed Banglish. |
| `holud` | হলুদ গুঁড়া | Banglish against a Bangla name. |

After this step, the search works in two passes:

1. **The same sound.** Every name gets a "search key": a short Latin spelling of how it sounds. The words the
   shopper types get a key by the same rules. `pusti`, `pushti` and `পুষ্টি` all become `pusti`. `cha`, `chaa` and
   `চা` all become `ca`. This pass runs on every search.
2. **Close words.** Only when pass 1 finds nothing at all, the search looks for words that are one or two letters
   away. `dalo` then finds `Dano`. The page says so: "Nothing has “dalo”. These are close to it."

The header's search suggestions (`/search/suggest`) use the same route, so they get both passes with no extra work.
It works in every design (Classic and Bento).

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| Q1 | **Everything runs inside Postgres.** No search server (Meilisearch, Typesense, Elasticsearch). | A shop has hundreds or a few thousand listings. Postgres already has `pg_trgm`, and `fuzzystrmatch` ships with it. A search server would mean a new service on the VPS, a copy of the data to keep in sync, and a second place to enforce tenant isolation. |
| Q2 | **Proposed: close words only when the exact search finds nothing** (a fallback, not a mixed list ranked by how close each one is). | The list is sorted by Newest, Price or Name, and Load More pages with a cursor on that sort. A list ranked by closeness would need its own sort and its own cursor, and it would show "close" products above exact ones. With a fallback, every search that works today gives the same answer as today. |
| Q3 | **The search key is a stored generated column** `storefront_listings.search_key`, made by a SQL function `shop_search_key()`. | Listings are written from many places: the editor, `insertDraft()`, bulk add (step 32), `followProductInShop()`. A generated column is filled by Postgres on every insert and update, so no write path can forget it. The migration fills the old rows. |
| Q4 | **Proposed: how many letters may be wrong** depends on the key's length: fewer than 4 letters, none; 4 to 6, one; 7 or more, two. | A 3-letter word with one change allowed matches almost anything (`dal` would find `dab`, `pal`, `del`). Two changes in a 4-letter word is half the word. |
| Q5 | **The same rules are also written in TypeScript** (`shopSearchKey()` in the contracts), with a test that checks both give the same key. | The categories are matched in TypeScript (`categoriesMatching()`), the API turns the shopper's words into keys in TypeScript, and the mock shop has no database. |
| Q6 | **Vowels are grouped, not dropped.** `e` and `i` are one sound, `o` and `u` are one, `a` is its own. | Banglish spells vowels in many ways (`neem` / `nim`, `modhu` / `modhoo`). Dropping all vowels would make keys so short that wrong products match (`nim` and `name` would both be `nm`). |
| Q7 | **Nothing new in the ERP.** The shop owner does not set up anything. | The keys come from the names already typed. |
| Q8 | **Proposed, not in this step: the second name box for Classic shops.** | The key turns Bangla sounds into Latin, so `dal` finds `ডাল`. It can't know that "Lentil" means `ডাল`. For that the listing needs a second name (`alt_name`), and today only designs with `alt_names` (Bento) show its box. Opening the box for Classic, for search only, is a small step of its own. |
| Q9 | **Proposed: the shop only.** The ERP's product search and the POS keep their search. | The POS searches the sealed copy on the device, so it needs its own work. The ERP's lists are used by staff who type exact names and SKUs. |

### What is not built

- Ranking by how close a product is, or by how often it sells.
- Synonyms ("Lentil" = "ডাল") other than the second name.
- A "Did you mean …?" link. The page shows the close products directly.
- Close matching of a SKU. A SKU stays exact (contains), as today.

### Known limits of the sound rules

- Bangla often does not say the hidden vowel in the middle of a word (ফুচকা is "fuchka", not "phuchoka"). The rules
  add it after every consonant that is followed by another consonant, so the key is `fucuka`, not `fucka`. Pass 2
  repairs most of these (one letter away).
- `c` alone stays `c`, so "coffee" (`cufi`) and কফি (`kufi`) are one letter apart, found only by pass 2.
- Pass 2 runs only when pass 1 finds nothing. If `dalo` also matched one unrelated product exactly, the shopper
  would see only that one.

## 3. The search key

The same steps, in this order, for a name and for each word the shopper types. The order matters: each step expects
what the step before left.

1. **Normalize.** NFC, lower case, remove the zero-width joiner and non-joiner (`U+200C`, `U+200D`; some Bangla
   keyboards add them), Bangla digits to ASCII (`১৫০` → `150`).
2. **Latin accents off.** `é` → `e`, `ñ` → `n` and so on (TRESemmé), both lower and upper case.
3. **Bangla letters that sound like others.** `ড়` and `ঢ়` become `র`. After NFC they are two code points each (the
   letter plus the nukta `U+09BC`), so the rule replaces the pair.
4. **The ya-phala** (`্য`, as in ব্যাগ) is removed. It changes the vowel, not the consonants: ব্যাগ is "bag".
5. **The hidden vowel.** A consonant directly followed by another consonant gets `অ` after it. হলুদ becomes
   হঅলুদ ("holud"). A consonant before a hasanta (`্`) does not get it, so পুষ্টি stays "pushti". `ং` and `ৎ` count as
   consonants for this test, so রং is "rong".
6. **Signs that make no sound in Latin** are removed: hasanta `্`, chandrabindu `ঁ`, visarga `ঃ`.
7. **Bangla to Latin**, one letter at a time, with the table below. `য়` (two code points) goes first, before `য`.
8. **Latin pairs that make one sound** become one letter: `kh` → `k`, `gh` → `g`, `ch` → `c`, `jh` → `j`, `th` → `t`,
   `dh` → `d`, `ph` → `f`, `bh` → `b`, `sh` → `s`, `rh` → `r`, `ck` → `k`, then `x` → `ks`.
9. **Letters people swap:** `z` → `j`, `q` → `k`, `v` → `b`, `w` → `u`, `y` → `i`, `e` → `i`, `o` → `u`.
10. **Anything not `a-z` or `0-9`** becomes one space.
11. **A doubled letter** becomes one (`ee` → `e`, `pp` → `p`). Only letters: `100` stays `100`, so "100 sachets" never
    matches "10 pcs".
12. Trim.

The Bangla table (step 7):

| Bangla | Latin | Bangla | Latin | Bangla | Latin |
|---|---|---|---|---|---|
| `য়` | `y` | `ক` | `k` | `দ` | `d` |
| `অ` | `o` | `খ` | `kh` | `ধ` | `dh` |
| `আ` `া` | `a` | `গ` | `g` | `ন` `ণ` `ঞ` | `n` |
| `ই` `ঈ` `ি` `ী` | `i` | `ঘ` | `gh` | `প` | `p` |
| `উ` `ঊ` `ু` `ূ` | `u` | `ঙ` `ং` | `ng` | `ফ` | `ph` |
| `ঋ` `ৃ` | `ri` | `চ` `ছ` | `ch` | `ব` | `b` |
| `এ` `ে` | `e` | `জ` `য` | `j` | `ভ` | `bh` |
| `ঐ` `ৈ` | `oi` | `ঝ` | `jh` | `ম` | `m` |
| `ও` `ো` | `o` | `ট` `ত` `ৎ` | `t` | `র` | `r` |
| `ঔ` `ৌ` | `ou` | `ঠ` `থ` | `th` | `ল` | `l` |
| | | `ড` | `d` | `শ` `ষ` | `sh` |
| | | `ঢ` | `dh` | `স` | `s` |
| | | | | `হ` | `h` |

Why `ছ` is `ch` like `চ`, and `শ`/`ষ` like `স` after step 8: in Banglish nobody keeps them apart, and a shopper never
knows which one the shop typed.

Worked examples (these are also the unit test's cases, § 8):

| Text | Key | Matches |
|---|---|---|
| `Dano Daily Pushti Milk` | `danu daili pusti milk` | |
| `pusti`, `pushti`, `পুষ্টি` | `pusti` | pass 1 |
| `dalo` | `dalu` | `danu` in pass 2 (one letter) |
| `চা`, `cha`, `chaa` | `ca` | the "চা" category, pass 1 |
| `হলুদ`, `holud` | `hulud` | pass 1 |
| `মধু`, `মধূ`, `modhu`, `modhoo` | `mudu` | pass 1 |
| `madhu` | `madu` | `mudu` in pass 2 |
| `নিম`, `neem`, `nim` | `nim` | pass 1 |
| `Himalaya` | `himalaia` | |
| `হিমালয়` | `himalui` | `himalaia` in pass 2 (two letters) |
| `TRESemmé` | `trisimi` | |
| `১৫০ মিলি` | `150 mili` | |
| `Zero Cal Stevia 100 Sachets` | `jiru cal stibia 100 sacits` | |

## 4. Data and migration

### 4.1 Migration `packages/db/migrations/0124_shop-search-key.sql`

A custom migration, like 31b's:

```sh
pnpm --filter @omnivo/db generate --custom --name shop-search-key
```

Write it as:

```sql
-- Step 40 (Q1, Q3): the shop's search key. fuzzystrmatch has levenshtein_less_equal() for pass 2.
-- Like pg_trgm (0020), it is a "trusted" extension: the database owner (omnivo_migrator) may create
-- it without being a superuser. The column, its index and the function live here and not in the
-- Drizzle schema: drizzle-kit would make the column before the function exists. Drizzle never sees
-- them, so it never tries to drop them.
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

-- The same rules as shopSearchKey() in packages/contracts/src/shop-search-key.ts. A change here is
-- a change there too, and the parity test (shop-search-key.int.spec.ts) fails until both agree.
-- IMMUTABLE: a generated column may only call immutable functions, and the same text must always
-- give the same key. Every function it calls (normalize, lower, translate, replace, regexp_replace)
-- is immutable in Postgres 17. search_path is fixed, so a table or function named like a builtin
-- can never change what it does.
CREATE FUNCTION shop_search_key(input text) RETURNS text
  LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE
  SET search_path = pg_catalog
AS $$
DECLARE
  s text;
  pair text[];
BEGIN
  -- 1. Normalize
  s := lower(normalize(input, NFC));
  s := translate(s, U&'\200C\200D', '');
  s := translate(s, '০১২৩৪৫৬৭৮৯', '0123456789');
  -- 2. Accents, both cases: lower() may leave É as it is when the database's collation is C
  s := translate(s,
    'àáâãäåèéêëìíîïòóôõöùúûüñçÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÑÇ',
    'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc');
  -- 3. ড় and ঢ় (the letter and the nukta) sound like র
  s := replace(s, U&'\09A1\09BC', 'র');
  s := replace(s, U&'\09A2\09BC', 'র');
  -- 4. The ya-phala
  s := replace(s, U&'\09CD\09AF', '');
  -- 5. The hidden vowel: a consonant (with its nukta, for য়) followed by a consonant, ং or ৎ
  s := regexp_replace(s, U&'([\0995-\09B9]\09BC?)(?=[\0995-\09B9\0982\09CE])', '\1অ', 'g');
  -- 6. Hasanta, chandrabindu, visarga
  s := translate(s, U&'\09CD\0981\0983', '');
  -- 7. Bangla to Latin. য় first: it starts with য
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    [U&'\09AF\09BC', 'y'],
    ['অ', 'o'], ['আ', 'a'], ['া', 'a'], ['ই', 'i'], ['ঈ', 'i'], ['ি', 'i'], ['ী', 'i'],
    ['উ', 'u'], ['ঊ', 'u'], ['ু', 'u'], ['ূ', 'u'], ['ঋ', 'ri'], ['ৃ', 'ri'], ['এ', 'e'], ['ে', 'e'],
    ['ঐ', 'oi'], ['ৈ', 'oi'], ['ও', 'o'], ['ো', 'o'], ['ঔ', 'ou'], ['ৌ', 'ou'],
    ['ক', 'k'], ['খ', 'kh'], ['গ', 'g'], ['ঘ', 'gh'], ['ঙ', 'ng'], ['ং', 'ng'],
    ['চ', 'ch'], ['ছ', 'ch'], ['জ', 'j'], ['য', 'j'], ['ঝ', 'jh'], ['ঞ', 'n'],
    ['ট', 't'], ['ত', 't'], ['ৎ', 't'], ['ঠ', 'th'], ['থ', 'th'], ['ড', 'd'], ['ঢ', 'dh'],
    ['দ', 'd'], ['ধ', 'dh'], ['ন', 'n'], ['ণ', 'n'], ['প', 'p'], ['ফ', 'ph'], ['ব', 'b'],
    ['ভ', 'bh'], ['ম', 'm'], ['র', 'r'], ['ল', 'l'], ['শ', 'sh'], ['ষ', 'sh'], ['স', 's'],
    ['হ', 'h']
  ] LOOP
    s := replace(s, pair[1], pair[2]);
  END LOOP;
  -- 8. Pairs that make one sound
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['kh', 'k'], ['gh', 'g'], ['ch', 'c'], ['jh', 'j'], ['th', 't'], ['dh', 'd'],
    ['ph', 'f'], ['bh', 'b'], ['sh', 's'], ['rh', 'r'], ['ck', 'k'], ['x', 'ks']
  ] LOOP
    s := replace(s, pair[1], pair[2]);
  END LOOP;
  -- 9. Letters people swap
  s := translate(s, 'zqvwyeo', 'jkbuiiu');
  -- 10, 11, 12
  s := regexp_replace(s, '[^a-z0-9]+', ' ', 'g');
  s := regexp_replace(s, '([a-z])\1+', '\1', 'g');
  RETURN btrim(s);
END
$$;

-- The key of the name and the second name. STORED: Postgres writes it on every insert and every
-- update of the row, so no write path can forget it. Adding it rewrites the table under a short
-- lock; a shop's listings are a few thousand rows, so it takes milliseconds. The old code never
-- names the column, so it keeps working while the migration runs.
ALTER TABLE storefront_listings
  ADD COLUMN search_key text
  GENERATED ALWAYS AS (shop_search_key(name || ' ' || coalesce(alt_name, ''))) STORED;

-- Pass 1 is a LIKE '%…%' on the key, like 0064's index on lower(name)
CREATE INDEX storefront_listings_search_key_trgm_idx
  ON storefront_listings USING gin (search_key gin_trgm_ops);
```

Notes on the lines:

- **`coalesce(alt_name, '')`**: without it, a listing with no second name would have `name || ' ' || NULL`, which is
  `NULL`, and its key would be empty.
- **`STRICT`**: a `NULL` input gives `NULL` without running the body. It never happens here (`name` is `NOT NULL`),
  but it keeps the function safe for other callers.
- **`U&'\09A1\09BC'`** in place of typing `ড়`: an editor or a copy and paste may turn the typed letter into the
  single code point `U+09DC`, which never appears after NFC, and the rule would silently do nothing.
- **The regex in step 5** uses a look-ahead `(?=…)`, so the next consonant is not used up by the match. In `কখগ` both
  `ক` and `খ` then get their vowel.
- **No grant is needed.** `omnivo_public` already has `SELECT` on the whole table (0064), so it reads the new column.
  New functions are executable by `PUBLIC` by default, and this one reads no table, so there is nothing to protect
  (unlike the `SECURITY DEFINER` functions, whose `EXECUTE` we revoke). `fuzzystrmatch`'s functions are the same.
- **Categories get no column.** The shop's categories are loaded as a list and matched in TypeScript (§ 6.2).

**If the rules change later**, a stored key does not change by itself. The migration that changes the function also
runs `UPDATE storefront_listings SET name = name;` so every row is written again with the new key.

### 4.2 `packages/db/src/schema/storefront.ts`

No column. Add one comment in `storefrontListings`, after `altName`, so the next reader knows the column exists:

```ts
    // Step 40: the table also has `search_key` (shop_search_key(name, alt_name), generated and
    // stored) and its trigram index, made in migration 0124 and not here: drizzle-kit would make the
    // column before its function exists. Read only by the shop's search (listing-sql.ts)
```

## 5. Contracts

### 5.1 New file `packages/contracts/src/shop-search-key.ts`

The TypeScript twin of the SQL function, plus the small rules both passes need. Export it from
`packages/contracts/src/index.ts`. It must stay free of `zod` and of anything that touches the browser: only the API
and the shop's server (the mock) import it, never `src/lib/search-suggest.ts`.

```ts
// Step 40: the shop's search key. The same rules, in the same order, as shop_search_key() in
// migration 0124. The parity test (apps/api/src/storefront/shop-search-key.int.spec.ts) runs both
// on the same texts; a change to one is a change to the other.

// Step 7's table. য় first, because it starts with য. Pairs, not a Map, so the order is the SQL's
const BANGLA_LETTERS: readonly (readonly [string, string])[] = [
  ['\u09AF\u09BC', 'y'],
  ['অ', 'o'], ['আ', 'a'], ['া', 'a'], ['ই', 'i'], ['ঈ', 'i'], ['ি', 'i'], ['ী', 'i'],
  ['উ', 'u'], ['ঊ', 'u'], ['ু', 'u'], ['ূ', 'u'], ['ঋ', 'ri'], ['ৃ', 'ri'], ['এ', 'e'], ['ে', 'e'],
  ['ঐ', 'oi'], ['ৈ', 'oi'], ['ও', 'o'], ['ো', 'o'], ['ঔ', 'ou'], ['ৌ', 'ou'],
  ['ক', 'k'], ['খ', 'kh'], ['গ', 'g'], ['ঘ', 'gh'], ['ঙ', 'ng'], ['ং', 'ng'],
  ['চ', 'ch'], ['ছ', 'ch'], ['জ', 'j'], ['য', 'j'], ['ঝ', 'jh'], ['ঞ', 'n'],
  ['ট', 't'], ['ত', 't'], ['ৎ', 't'], ['ঠ', 'th'], ['থ', 'th'], ['ড', 'd'], ['ঢ', 'dh'],
  ['দ', 'd'], ['ধ', 'dh'], ['ন', 'n'], ['ণ', 'n'], ['প', 'p'], ['ফ', 'ph'], ['ব', 'b'],
  ['ভ', 'bh'], ['ম', 'm'], ['র', 'r'], ['ল', 'l'], ['শ', 'sh'], ['ষ', 'sh'], ['স', 's'],
  ['হ', 'h'],
];

// Step 8
const LATIN_PAIRS: readonly (readonly [string, string])[] = [
  ['kh', 'k'], ['gh', 'g'], ['ch', 'c'], ['jh', 'j'], ['th', 't'], ['dh', 'd'],
  ['ph', 'f'], ['bh', 'b'], ['sh', 's'], ['rh', 'r'], ['ck', 'k'], ['x', 'ks'],
];

// SQL's translate(): each character of `from` becomes the one at the same place in `to`
function translateChars(text: string, from: string, to: string): string {
  const map = new Map([...from].map((char, index) => [char, [...to][index] ?? '']));
  return [...text].map((char) => map.get(char) ?? char).join('');
}

export function shopSearchKey(text: string): string {
  // 1. 'en' fixes the lower-case rules, so a server set to Turkish would not turn "I" into "ı"
  let s = text.normalize('NFC').toLocaleLowerCase('en');
  s = s.replace(/[\u200C\u200D]/gu, '');
  s = translateChars(s, '০১২৩৪৫৬৭৮৯', '0123456789');
  // 2
  s = translateChars(
    s,
    'àáâãäåèéêëìíîïòóôõöùúûüñçÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÑÇ',
    'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc',
  );
  // 3, 4
  s = s.replaceAll('\u09A1\u09BC', 'র').replaceAll('\u09A2\u09BC', 'র').replaceAll('\u09CD\u09AF', '');
  // 5. The same look-ahead as the SQL; $1 is SQL's \1
  s = s.replace(/([\u0995-\u09B9]\u09BC?)(?=[\u0995-\u09B9\u0982\u09CE])/gu, '$1অ');
  // 6
  s = s.replace(/[\u09CD\u0981\u0983]/gu, '');
  // 7, 8
  for (const [from, to] of BANGLA_LETTERS) s = s.replaceAll(from, to);
  for (const [from, to] of LATIN_PAIRS) s = s.replaceAll(from, to);
  // 9
  s = translateChars(s, 'zqvwyeo', 'jkbuiiu');
  // 10, 11, 12
  return s
    .replace(/[^a-z0-9]+/gu, ' ')
    .replace(/([a-z])\1+/gu, '$1')
    .trim();
}
```

Why `translateChars()` spreads with `[...text]` and not `text.split('')`: `split('')` cuts by UTF-16 units. All the
characters here are in the Basic Multilingual Plane, so both work today, but the spread is right for every character
and costs nothing here.

Why `replaceAll` with plain strings and not one big regex: the SQL replaces pair by pair in this order, and the twin
must do exactly the same. One regex with alternatives could pick a different pair first.

Then the rules both passes share:

```ts
// Q4: how many letters may differ in pass 2, by the key's length. 0 = this word must match in
// pass 1. The length is of the key (ASCII), so it counts letters, not UTF-16 units of Bangla
export function shopSearchEdits(key: string): 0 | 1 | 2 {
  if (key.length < 4) return 0;
  return key.length <= 6 ? 1 : 2;
}

// Pass 2 runs only for a short search: each word with edits is one more scan of the shop's keys
export const SHOP_SIMILAR_MAX_WORDS = 5;

export const SHOP_SEARCH_MATCHES = ['exact', 'similar'] as const;
export type ShopSearchMatch = (typeof SHOP_SEARCH_MATCHES)[number];

// One word of a search, ready for both passes. `key` may be '' (the word was only punctuation):
// then only the plain text is compared
export type ShopSearchWord = { text: string; key: string; edits: 0 | 1 | 2 };

// Whether two keys are at most `max` letters apart (Levenshtein: a letter changed, added or
// removed counts one). The same answer as Postgres's levenshtein_less_equal(a, b, max) <= max.
// It stops early once every way through is over `max`, like the Postgres one
export function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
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

// Whether one word finds a text. `fold` is the text as today's search compares it (NFC, lower
// case), `key` its search key. Pass 1: the word in the text, or its key in the key. Pass 2 also:
// one of the key's words is close enough
export function shopWordFinds(
  word: ShopSearchWord,
  text: { fold: string; key: string },
  match: ShopSearchMatch,
): boolean {
  if (text.fold.includes(word.text)) return true;
  if (word.key !== '' && text.key.includes(word.key)) return true;
  if (match === 'exact' || word.edits === 0) return false;
  return text.key.split(' ').some((token) => withinEdits(token, word.key, word.edits));
}
```

Types: `previous[j]` is `number | undefined` under `noUncheckedIndexedAccess`, so each read has `?? Infinity`. It is
never `undefined` at run time (both arrays have `b.length + 1` items), but the fallback is right if it ever were: an
impossible path costs infinity.

Why a word key with a space is fine: `pass 1` is a "contains" on the whole key, so `a-b` (key `a b`) finds `a b`. In
pass 2 it is compared as one token, which simply finds nothing. Nobody types punctuation inside one word on purpose.

### 5.2 `packages/contracts/src/storefront.ts`

Add the field to the page answer, at `shopListingPageSchema` (line 1127):

```ts
export const shopListingPageSchema = pageOf(shopListingSchema).extend({
  items: z.array(shopListingSchema).max(SHOP_PAGE_SIZE),
  // Step 40: 'similar' when the exact search found nothing and these are close words (pass 2).
  // .catch: a shop server newer than its API, or older, reads a missing or unknown value as
  // 'exact', never as a failed answer (the "tolerant enums" rule of step 29)
  match: z.enum(SHOP_SEARCH_MATCHES).catch('exact'),
});
```

`ShopListingPage` then has `match: 'exact' | 'similar'`. Every place that builds a page must set it; the type check
lists them (the API's `listingPage()`, the mock's `listListings()`).

### 5.3 `packages/contracts/src/shop-search-key.spec.ts`

A table test of § 3's examples: each text and its key, and `withinEdits()` against a few hand-checked pairs
(`dalu`/`danu` 1, `himalui`/`himalaia` 2, `dal`/`dab` refused with max 0).

## 6. The API

### 6.1 `apps/api/src/storefront/categories.ts`

`searchWords()` (line 37) returns ready words instead of strings:

```ts
// A search's words: every one must be found, in any field and in any order. Empty: no search.
// Step 40: each word also carries its search key and how many letters pass 2 may change
export function searchWords(q: string | null): ShopSearchWord[] {
  if (q === null) return [];
  return fold(q)
    .split(/\s+/u)
    .filter((text) => text !== '')
    .map((text) => {
      const key = shopSearchKey(text);
      return { text, key, edits: shopSearchEdits(key) };
    });
}
```

`categoriesMatching()` (line 48) takes the word and the pass, and asks `shopWordFinds()` for the name and the second
name:

```ts
export function categoriesMatching(
  word: ShopSearchWord,
  categories: readonly ShopCategory[],
  match: ShopSearchMatch,
): string[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const finds = (name: string) =>
    shopWordFinds(word, { fold: fold(name), key: shopSearchKey(name) }, match);
  return categories
    .filter((category) => {
      const seen = new Set<string>();
      let current: ShopCategory | undefined = category;
      while (current !== undefined && !seen.has(current.id)) {
        if (finds(current.name)) return true;
        if (current.altName !== null && finds(current.altName)) return true;
        seen.add(current.id);
        current = current.parentId === null ? undefined : byId.get(current.parentId);
      }
      return false;
    })
    .map((category) => category.id);
}
```

The keys are worked out on every call. A shop has at most a few hundred categories and a search a few words, so it
is a few thousand short string operations. Do not cache them across requests: a renamed category must match at once.

### 6.2 `apps/api/src/storefront/listing-sql.ts`

**a) `shownListings()` (line 43):** add `l.search_key` to the `SELECT` list, after `l.alt_name`. The filters read
`shown.search_key`, and `facesOf()` uses `shown.*`, so the grouped list gets it too. Do not add it to
`LISTING_COLUMNS`: the card never needs it, and the answer stays the same size.

**b) One word's condition.** Replace the loop body at lines 421–430 with a helper:

```ts
// One search word, in one pass. Pass 1 ('exact'): today's four fields (the name, the second name,
// the SKU, the category trail), plus the search key. Pass 2 ('similar') also: one of the key's
// words is at most `edits` letters away. levenshtein_less_equal() stops counting past the limit,
// so a long name costs little. ::text and ::int because Postgres can't tell a parameter's type
// inside a function call by itself
function wordCondition(
  word: ShopSearchWord,
  categories: readonly ShopCategory[],
  match: ShopSearchMatch,
): SQL {
  const pattern = containsPattern(word.text);
  const parts: SQL[] = [
    sql`lower(shown.name) LIKE ${pattern}`,
    sql`lower(shown.alt_name) LIKE ${pattern}`,
    sql`lower(coalesce(shown.sku, '')) LIKE ${pattern}`,
    idIn(sql`shown.category_id`, categoriesMatching(word, categories, match)),
  ];
  if (word.key !== '') parts.push(sql`shown.search_key LIKE ${containsPattern(word.key)}`);
  if (match === 'similar' && word.edits > 0) {
    parts.push(sql`EXISTS (
      SELECT 1 FROM unnest(string_to_array(shown.search_key, ' ')) AS t(token)
       WHERE levenshtein_less_equal(t.token, ${word.key}::text, ${word.edits}::int) <= ${word.edits}::int)`);
  }
  return sql`(${sql.join(parts, sql` OR `)})`;
}
```

Keep the old comment about `NULL OR true` next to the `alt_name` line: it is still why there is no `coalesce`.

Why `containsPattern(word.key)` and not a bare `%key%`: the key holds only `a-z`, `0-9` and spaces, so there is
nothing to escape today. Using the same helper keeps it right if a rule ever lets `%` or `_` through.

Why pass 2 keeps all of pass 1's parts: a search of two words may have one exact word and one typo (`neem fase`).
Each word must still be found, but each may be found its own way.

**c) The cursor** (line 363). A page of pass 2 must stay in pass 2 on Load More, even if a product that matches
exactly is added in between; and asking pass 1 again on every page would cost one empty query each time. So the
cursor remembers the pass with a last `'similar'`:

```ts
// Step 40: a last 'similar' marks a cursor of pass 2. The three and four item cursors stay valid,
// so a shop's cached "Load More" link from before step 40 still works
const cursorSchema = z.union([
  z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid()]),
  z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid(), z.literal('product')]),
  z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid(), z.literal('similar')]),
  z.tuple([
    z.enum(SHOP_SORTS),
    z.string().max(300),
    z.uuid(),
    z.literal('product'),
    z.literal('similar'),
  ]),
]);
```

`readCursor()` then returns `{ key, id, similar }`:

```ts
type Cursor = { key: string; id: string; similar: boolean };

function readCursor(cursor: string | null, sort: ShopSort, group: boolean): Cursor | null {
  const decoded = decodeCursor(cursor ?? undefined, cursorSchema);
  if (decoded === undefined) return null;
  const [cursorSort, key, id] = decoded;
  const marks: readonly string[] = decoded.slice(3);
  if (cursorSort !== sort || marks.includes('product') !== group) throw invalidCursor();
  const valid =
    sort === 'newest' ? isoSchema.safeParse(key).success : sort === 'name' || isMoneyAmount(key);
  if (!valid) throw invalidCursor();
  return { key, id, similar: marks.includes('similar') };
}
```

`decoded.slice(3)` has the type `("product" | "similar")[]`; widening it to `readonly string[]` lets `includes()`
take both strings without a cast. The old check `(decoded.length === 4) !== group` would now be wrong for a
four-item `'similar'` cursor, which is why it changes to `includes('product')`.

**d) `listingPage()`** (line 407). The filters that are not words stay as they are. The words and the query move into
a local `run(match)`, called once or twice:

```ts
  const words = searchWords(query.q);
  const after = readCursor(query.cursor, query.sort, query.group);
  // ...the category, price, stock, offer and badge conditions, as today, in `base`...

  const run = async (match: ShopSearchMatch) => {
    const conditions = [...base, ...words.map((word) => wordCondition(word, categories, match))];
    // ...the existing cursorCondition / filters / rows code, with `conditions`...
    return rows;
  };

  // Q2: a pass 2 cursor stays in pass 2. Otherwise pass 1; and only when its first page is empty
  // (so it found nothing at all), the search is short enough and one word may change, pass 2
  let match: ShopSearchMatch = after?.similar === true ? 'similar' : 'exact';
  let rows = await run(match);
  if (
    match === 'exact' &&
    after === null &&
    rows.length === 0 &&
    words.length > 0 &&
    words.length <= SHOP_SIMILAR_MAX_WORDS &&
    words.some((word) => word.edits > 0)
  ) {
    match = 'similar';
    rows = await run(match);
  }
```

and the answer adds the pass to the cursor and the page:

```ts
  const marks = [...(query.group ? ['product' as const] : []), ...(match === 'similar' ? ['similar' as const] : [])];
  return {
    items: …,
    nextCursor:
      rows.length > SHOP_PAGE_SIZE && last !== undefined
        ? encodeCursor([query.sort, last.sort_key, last.id, ...marks])
        : null,
    match,
  };
```

`encodeCursor()` takes `unknown` (check its signature in `common/pagination/cursor.ts`); if it is typed tighter, build
the tuple with a small `switch` so every shape is one of `cursorSchema`'s.

Why "first page empty" means "found nothing at all": the first page has no cursor and starts at the beginning of
the list. If it is empty, the whole list is empty.

Why pass 2 never runs for the home page's grid or a category with no search: `words` is empty there, so the `if` is
false and the answer is exactly today's, plus `match: 'exact'`.

### 6.3 `apps/api/src/storefront/public-storefront.service.ts`

Lines 210 and 236 call `listingPage()`. Nothing changes there: the page now carries `match`, and the route's answer
schema (5.2) passes it on.

## 7. The shop

### 7.1 `apps/shop/src/data/mock/browse.ts`

The mock must give the same answers. Delete its own `fold()`'s twin search logic for words and use the contracts:

- `searchWords()` (line 101) returns `ShopSearchWord[] | null` the same way as the API's.
- `matches()` (line 132) builds the text once per listing (the name, second name, category trail and SKU, joined
  with `\n` as today) and asks `words.every((word) => shopWordFinds(word, { fold: fold(text), key: shopSearchKey(text) }, match))`.
- `listListings()` (line 157) filters with `'exact'`; when that finds nothing and the same conditions as the API's
  hold, it filters again with `'similar'`. It returns `match`.

The mock's cursor is an offset and its catalog never changes while it runs, so it needs no `'similar'` mark: asking
pass 1 again on Load More always gives the same empty answer.

Joining the fields with `\n` still matters: `\n` becomes a space in the key, so a key never runs across two fields
either.

### 7.2 The note on the list page

Shown only when `page.match === 'similar'`, right under the title, on `/search` and its Load More:

- Classic, `apps/shop/src/components/ListingView.astro` under the `<h1>` (line 62): a `<p>` in 16px/24px `muted`, 12px
  under the title (8px on a phone), with a 16px `InformationCircle` icon in `muted` before it, 8px apart.
- Bento, `apps/shop/src/designs/bento/ListBody.astro` under its `<h1>` (line 93): the same sentence in 15px/500
  `muted`, the same icon.

Words: `shop.listing.similarNote`: "Nothing has “{{q}}”. These are close to it." It is a plain sentence, not
`role="status"`: it is there when the page loads, not a change on the page.

The empty state (`noResultsTitle`) is still shown when pass 2 also finds nothing.

### 7.3 The suggestions

`apps/shop/src/components/SearchSuggestions.astro` gets `match` from `load.page.match` (pass it as a prop from
`apps/shop/src/pages/search/suggest.astro`). With `'similar'`, a 14px `muted` line above the rows: "Close to
“{{q}}”" (`shop.header.suggestSimilar`). The rows and "See all results" stay as they are; "See all results" opens
`/search`, which shows the same close products with its note.

### 7.4 Words

`packages/i18n/src/locales/shop/en.ts` first, then `bn.ts`:

| Key | English | Bangla |
|---|---|---|
| `shop.listing.similarNote` | Nothing has “{{q}}”. These are close to it. | “{{q}}” দিয়ে কিছু পাওয়া যায়নি। এগুলো কাছাকাছি। |
| `shop.header.suggestSimilar` | Close to “{{q}}” | “{{q}}”-এর কাছাকাছি |

## 8. Tests

- **Unit, contracts:** `packages/contracts/src/shop-search-key.spec.ts` (5.3).
- **Unit, API:** `apps/api/src/storefront/categories.spec.ts` (new or extended): `cha` finds a category whose second
  name is `চা`; `paniyo` finds `পানীয়` only with `'similar'`.
- **Parity (integration):** new `apps/api/src/storefront/shop-search-key.int.spec.ts`. For each text in a list (§ 3's
  examples, every mock listing and category name, and a few hard cases: `য়` typed as one code point, `ড়`, a
  ZWJ inside a word, `É`), `SELECT shop_search_key($1)` must equal `shopSearchKey()`. This is the test that keeps the
  two twins together.
- **Integration:** `apps/api/src/storefront/public-storefront.int.spec.ts`, new cases:
  - `pusti` finds both "Pushti" and "Pusti" listings, `match: 'exact'`.
  - `dalo` finds "Dano …" with `match: 'similar'`, and its Load More cursor stays `'similar'`.
  - A search that finds one exact product never shows close ones (Q2).
  - `dal` (3 letters) never runs pass 2.
  - A cursor from before step 40 (three items) still works.
  - A listing renamed in the ERP gets its new key at once (the generated column).
- **Tenant leak:** in `storefront.tenant-leak.int.spec.ts`, a pass 2 search never returns another workspace's listing
  that is one letter away.
- **Shop e2e:** `apps/shop/e2e/search-suggest.e2e.ts` and `e2e/bento/search-suggest.e2e.ts`: type `dalo`, see "Close
  to “dalo”" and Dano. A new `apps/shop/e2e/search-close.e2e.ts` (both projects): `/search?q=dalo` shows the note and
  the card; `/search?q=cha` shows the teas and no note; `/search?q=হলুদ` shows the turmeric.

## 9. Checks

Run here (rule 8):

- `pnpm typecheck`, the unit tests, `pnpm format`.
- `pnpm db:migrate` on the dev database, then `SELECT name, search_key FROM storefront_listings LIMIT 20;` by eye.
- The step's own tests by name: the parity spec, the new `public-storefront` cases, the tenant leak spec, the shop's
  `search-close.e2e.ts` and both `search-suggest` files.
- Bundle size: nothing new reaches the browser; `pnpm test:bundle-size` should not move.
- The Classic guard (`pnpm --filter @omnivo/shop test:guard`): no page it draws changes.
- **Break it on purpose:**
  1. Change one pair in `BANGLA_LETTERS` only (`['ষ', 's']`). The parity spec must fail.
  2. Change `shopSearchEdits()` to allow one edit for 3 letters. The `dal` case must fail.
  3. Remove `'similar'` from the cursor in `listingPage()`. The Load More case must fail.
- `EXPLAIN ANALYZE` of `/public/v1/listings?q=pusti` on a copy of nirvorshop's size: pass 1 should use
  `storefront_listings_search_key_trgm_idx` or stay under a few milliseconds without it.

Left to CI: lint, the full integration and tenant leak suites, every e2e project, the build.

## 10. After it is built

- On the demo, search for real Sunan Mart and nirvorshop words in Banglish and Bangla, and note any that should
  match and don't. Each one is either a new pair in the rules (and both twins, and `UPDATE … SET name = name` in its
  migration), or a reason to build Q8 (the second name box for Classic).
- Update CLAUDE.md with a short "Shop search (step 40)" section: the two passes, the key's two twins and the parity
  test, and that a rule change needs the `UPDATE` to refill the keys.

## 11. What was built differently

The code is the source of truth. These are the places where it differs from §§ 4–8 above.

### 11.1 The key is matched at the start of a word, not anywhere (the important change)

§ 5.1 and § 6.2 looked for the word's key anywhere in the name's key (`LIKE '%key%'`). The first unit test showed
why that is wrong: `cha` has the key `ca`, and `ca` is inside `skin cari` (Skin care), so a search for tea found
the skin care products. A key is short and uses few letters, so "anywhere" matches far too much.

So pass 1 now matches a key like this (`shopKeyFinds()` in the contracts, `keyCondition()` in `listing-sql.ts`):

- **A key of 3 letters or more must start one of the name's words.** `pusti` finds `danu daili pusti milk`;
  `usti` does not. In SQL that is `search_key LIKE 'pusti%' OR search_key LIKE '% pusti%'`. Both forms still use the
  trigram index.
- **A key of 1 or 2 letters must be a whole word.** `ca` finds `ca pata` (চা পাতা) but not `skin cari`. In SQL that
  is `(' ' || search_key || ' ') LIKE '% ca %'`. A key this short has no trigram, so it gives up no index.
- **The plain text is still looked for anywhere**, as before step 40, so every search that worked before gives the
  same answer.

The limit is `SHOP_KEY_WORD_START_FROM = 3` in `packages/contracts/src/shop-search-key.ts`.

### 11.2 Smaller differences

- **The SQL function writes its Bangla replacement letters as `U&'\09B0'` and `U&'\0985'`**, not as typed `র` and
  `অ`, for the same reason as the patterns (§ 4.1): an editor can never change them unseen.
- **The migration has `--> statement-breakpoint` lines**, so each statement runs on its own.
- **The contracts have three more small helpers**: `shopSearchWord()` (one word with its key and edits),
  `shopSearchText()` (a name, folded and as a key) and `shopSearchMaySimilar()` (the rule for running pass 2). The
  API and the mock use the same ones, so they decide in the same way.
- **The suggestions' words are `shop.header.suggestSimilar`**, next to the other `suggest*` words, not
  `shop.search.*`.
- **`openapi.json` was made again** (`pnpm gen:openapi`): the page answer has the new `match` field.
- **The parity test's texts include every letter of the Bangla table and every Latin pair.** The first "break it on
  purpose" check (change `ষ` to `s` in the TypeScript only) did not fail, because step 8 turns `sh` into `s` anyway,
  so both keys stayed the same. A real break (`ছ` to `j`) did not fail either, because no test text had `ছ`. With
  every letter in the texts, it fails.
- **Bento's e2e tests the sound (`pusti`), not a Banglish category.** Bento's mock adds its Bangla second names to the
  answer after the search has run, so its search never sees them (this was already so before step 40). A category's
  Bangla second name found by Banglish (`moshla` finds মশলা) is tested on the API.
- **Changed expectations in older tests.** In the mock, `NEEM` now also finds the listing named in Bangla
  (হিমালয়া … নিম ফেসওয়াশ), and `নিম` finds the English "Neem" listings. Both are the new search working as intended.
  The second-name test now searches `গুঁড়া` (not `হলুদ`), because `হলুদ` now also finds every "Turmeric (Holud)".

### 11.3 Checks run here (2026-12-22)

- Type check: contracts, db, i18n, API, shop (with `astro check`), app, admin, website.
- Unit tests: contracts (984), API (409), shop (511).
- `pnpm db:migrate` on the dev database, and `shop_search_key()` there by hand against the TypeScript keys.
- The step's own integration specs: `shop-search-key.int.spec.ts`, `public-storefront.int.spec.ts` (38, the old
  cases too), `storefront.tenant-leak.int.spec.ts` (12).
- The step's own e2e: `search-close.e2e.ts` and `search-suggest.e2e.ts` in `desktop`, `phone`, `bento` and
  `bento-phone`, plus `browse`, `navigation` and Bento's `list`. One phone test in `browse.e2e.ts` (the list that loads
  as it scrolls, on `/c/all`, with no search) failed once and passed when run again by itself.
- `pnpm boundaries`, `test:openapi` (after `gen:openapi`), `pnpm test:bundle-size` (every chunk under its budget), `pnpm format`. `pnpm format` warns only on files in
  `.playwright-mcp/`, a local folder that git does not track.
- **Break it on purpose:** `ছ` changed in the TypeScript only fails the parity test; one edit allowed at 3 letters fails
  two contracts unit tests; the `'similar'` mark removed from the cursor fails the Load More case. Each was put back.
- Not run here (left to CI): lint, the full integration and tenant leak suites, every other e2e project, the build.

