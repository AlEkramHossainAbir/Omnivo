import { shopSearchKey } from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 40: the search key has two twins, shop_search_key() in migration 0124 (it fills the
// listings' stored key) and shopSearchKey() in the contracts (it makes the shopper's words into
// keys, and matches the categories and the mock shop). A word only finds a listing when both give
// the same key, so this test runs both on the same texts. A change to one rule and not the other
// fails here. Guide: docs/step-40-shop-fuzzy-search.en.md § 8.
let pg: TestPostgres;
let sql: postgres.Sql;

// The guide's examples, names like the mock shop's and the real shops', and the hard cases: a
// letter typed in its other form, the joiners, accents, digits, punctuation
const TEXTS = [
  'Dano Daily Pushti Milk',
  'Pusti Plus Instant Full Cream Milk Powder',
  'পুষ্টি',
  'চা পাতা',
  'হলুদ গুঁড়া',
  'মধু',
  'মধূ',
  'modhoo',
  'হিমালয়া পিউরিফাইং নিম ফেসওয়াশ',
  'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo, twin pack',
  'TRESemmé HD Hair Fall Defense Shampoo',
  'TRESEMMÉ',
  'Zero Cal Stevia 100 Sachets',
  '১৫০ মিলি',
  'পানীয়',
  'ফুচকা',
  'রং',
  'ব্যাগ',
  'উৎসব',
  'বাড়ি',
  // ড় as one code point (U+09DC) and য় as one (U+09DF): NFC makes both into two
  '\u09AC\u09BE\u09DC\u09BF',
  '\u09A6\u0987\u09DF',
  'ক্\u200Dষ',
  'সরিষার তেল',
  'Cold drinks (Sprite)',
  'Seylon Family Blend Tea Bags',
  '10% off! *Ispahani* Mirzapore_Bestleaf',
  'quick vox zebra wax',
  '',
  // Every letter of the table once, so a pair changed in one twin only always shows here
  'অ আ ই ঈ উ ঊ ঋ এ ঐ ও ঔ',
  'কা খা গা ঘা ঙা চা ছা জা ঝা ঞা টা ঠা ডা ঢা ণা তা থা দা ধা না পা ফা বা ভা মা যা রা লা শা ষা সা হা',
  'কি কী কু কূ কৃ কে কৈ কো কৌ',
  'রং দুঃখ চাঁদ সৎ য়া',
  'kh gh ch jh th dh ph bh sh rh ck x',
];

beforeAll(async () => {
  pg = await startPostgres();
  sql = postgres(pg.superuserUrl, { max: 1 });
}, 240_000);

afterAll(async () => {
  await sql.end();
  await pg.container.stop();
});

describe('the two search key twins', () => {
  it('give the same key for every text', async () => {
    const rows = z.array(z.object({ text: z.string(), key: z.string() })).parse(
      await sql`SELECT t.text, shop_search_key(t.text) AS key
                    FROM unnest(${TEXTS}::text[]) AS t(text)`,
    );
    expect(rows).toHaveLength(TEXTS.length);
    for (const row of rows) expect(row.key, row.text).toBe(shopSearchKey(row.text));
  });

  it('keeps the listings’ stored key in step with the name and the second name', async () => {
    // The generated column of 0124: name, a space, the second name
    const [row] = z
      .array(z.object({ key: z.string() }))
      .parse(await sql`SELECT shop_search_key('Sundarban Honey' || ' ' || 'মধু') AS key`);
    expect(row?.key).toBe(shopSearchKey('Sundarban Honey মধু'));
  });
});
