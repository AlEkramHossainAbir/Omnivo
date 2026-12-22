-- Step 40 (Q1, Q3): the shop's search key. fuzzystrmatch has levenshtein_less_equal() for pass 2.
-- Like pg_trgm (0020), it is a "trusted" extension: the database owner (omnivo_migrator) may create
-- it without being a superuser. The column, its index and the function live here and not in the
-- Drizzle schema: drizzle-kit would make the column before the function exists. Drizzle never sees
-- them, so it never tries to drop them.
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;
--> statement-breakpoint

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
  -- 3. ড় and ঢ় (the letter and the nukta, as NFC leaves them) sound like র
  s := replace(s, U&'\09A1\09BC', U&'\09B0');
  s := replace(s, U&'\09A2\09BC', U&'\09B0');
  -- 4. The ya-phala
  s := replace(s, U&'\09CD\09AF', '');
  -- 5. The hidden vowel: a consonant (with its nukta, for য়) followed by a consonant, ং or ৎ
  s := regexp_replace(s, U&'([\0995-\09B9]\09BC?)(?=[\0995-\09B9\0982\09CE])', '\1' || U&'\0985', 'g');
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
  -- 10. Anything else is one space; 11. a doubled letter is one (letters only: 100 stays 100); 12.
  s := regexp_replace(s, '[^a-z0-9]+', ' ', 'g');
  s := regexp_replace(s, '([a-z])\1+', '\1', 'g');
  RETURN btrim(s);
END
$$;
--> statement-breakpoint

-- The key of the name and the second name. STORED: Postgres writes it on every insert and every
-- update of the row, so no write path can forget it. Adding it rewrites the table under a short
-- lock; a shop's listings are a few thousand rows, so it takes milliseconds. The old code never
-- names the column, so it keeps working while the migration runs. coalesce: without it a listing
-- with no second name would have name || ' ' || NULL, which is NULL. omnivo_public already reads
-- the whole table (0064), so it needs no grant.
ALTER TABLE storefront_listings
  ADD COLUMN search_key text
  GENERATED ALWAYS AS (shop_search_key(name || ' ' || coalesce(alt_name, ''))) STORED;
--> statement-breakpoint

-- Pass 1 is a LIKE '%…%' on the key, like 0064's index on lower(name)
CREATE INDEX storefront_listings_search_key_trgm_idx
  ON storefront_listings USING gin (search_key gin_trgm_ops);
