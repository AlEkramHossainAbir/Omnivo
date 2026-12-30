import {
  countriesMatching,
  isMoneyAmount,
  listingPricing,
  plainQuantity,
  SHOP_BADGES,
  SHOP_LISTING_OPTIONS_MAX,
  SHOP_KEY_WORD_START_FROM,
  SHOP_PAGE_SIZE,
  SHOP_SORTS,
  shopSearchMaySimilar,
  STOREFRONT_SALE_KINDS,
  storefrontImagesSchema,
  storefrontSectionsSchema,
  type ShopCategory,
  type ShopImage,
  type ShopListing,
  type ShopListingOption,
  type ShopListingPage,
  type ShopListingQuery,
  type ShopPack,
  type ShopSearchMatch,
  type ShopSearchWord,
  type ShopSort,
  type StorefrontSale,
} from '@omnivo/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { containsPattern } from '../common/db/search.js';
import { AppError } from '../common/http/app-error.js';
import { decodeCursor, encodeCursor } from '../common/pagination/cursor.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { categoriesMatching, searchWords, subtreeIds } from './categories.js';
import { shopImage } from './media.js';
import type { ShopScope } from './shop-db.js';

// Step 26f: the listings the shop shows, as one SQL subquery every public read starts from (the
// cards, the product page, the collections, the quote). One place, so a rule like "an archived
// product leaves the shop" can never hold on the cards and not in the cart.
//
// A listing is shown when it is published (also omnivo_public's policy), its product and variant
// are not archived, and it has a price (its own, or the variant's sale price; a variant may have
// none, decision 2). Its price now comes from the same rules as listingPricing() in the contracts:
// the SQL needs it to filter and sort by the price the shopper pays, and the TypeScript to build
// the card. The integration test (26f.4) checks that the two agree for every kind of sale.
function shownListings(shop: ShopScope): SQL {
  const now = sql`${shop.now.toISOString()}::timestamptz`;
  return sql`
    SELECT l.id, l.slug, l.name, l.alt_name, l.search_key, l.pack_size, p.origin_country,
           l.category_id, l.badges, l.images,
           l.published_at, l.updated_at,
           l.description_sections, l.seo_title, l.seo_description,
           l.sale_kind, l.sale_value, l.sale_starts_at, l.sale_ends_at,
           l.product_id, l.variant_id,
           v.sku, v.position AS variant_position, v.option_values,
           l.unit_id, k.factor, pu.name AS pack_unit_name,
           u.name AS base_unit_name, r.regular, s.on_sale,
           CASE WHEN s.on_sale THEN r.regular - o.off ELSE r.regular END AS price,
           -- Step 43: a pack is in stock while a whole one is free. The base unit keeps "more than
           -- nothing": 0.5 m of a cloth sold by the metre is still something to sell
           f.free, f.free > 0 AND (l.unit_id IS NULL OR f.free >= k.factor) AS in_stock,
           l.unit_id IS NULL OR f.free >= k.factor AS offered
      FROM storefront_listings l
      JOIN product_variants v ON v.tenant_id = l.tenant_id AND v.id = l.variant_id
      JOIN products p ON p.tenant_id = l.tenant_id AND p.id = l.product_id
      JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.base_unit_id
      -- Step 43: the pack a listing sells. The foreign key keeps it one of the product's own
      LEFT JOIN product_units pk
        ON pk.tenant_id = l.tenant_id AND pk.product_id = l.product_id AND pk.unit_id = l.unit_id
      LEFT JOIN units pu ON pu.tenant_id = pk.tenant_id AND pu.id = pk.unit_id
      CROSS JOIN LATERAL (SELECT coalesce(pk.factor, 1) AS factor) k
      -- A pack's price: the listing's own, else the pack's, else the piece's × what the pack holds
      -- (to the 4 decimals a price keeps, like priceInUnit)
      CROSS JOIN LATERAL (
        SELECT coalesce(l.price_override, pk.sale_price, round(v.sale_price * k.factor, 4)) AS regular
      ) r
      -- What the sale takes off, and whether it runs now. round(…, 2) is half away from zero,
      -- which for a positive amount is percentOfMoney's half up, to the paisa. The end is
      -- exclusive (decision 11)
      CROSS JOIN LATERAL (
        SELECT CASE l.sale_kind
                 WHEN 'percent' THEN round(r.regular * l.sale_value / 100, 2)
                 WHEN 'amount' THEN l.sale_value
                 WHEN 'price' THEN r.regular - l.sale_value
               END AS off,
               l.sale_kind IS NOT NULL
                 AND (l.sale_starts_at IS NULL OR l.sale_starts_at <= ${now})
                 AND (l.sale_ends_at IS NULL OR ${now} < l.sale_ends_at) AS running
      ) o
      -- Decision 9: a sale that takes nothing off, or everything, is no sale
      CROSS JOIN LATERAL (
        SELECT coalesce(o.running AND o.off > 0 AND r.regular - o.off > 0, false) AS on_sale
      ) s
      -- 26f's decision 3: in stock = more than nothing in the shop's warehouse. Summed over the
      -- batches, so a batch below zero (step 20a's sold-short) takes from the others. Step 27a:
      -- minus what orders hold there (27a's decision 6). A waiting order's hold counts until its
      -- expires_at, a confirmed order's (NULL) until its challan. Same clock as the price: one
      -- answer never shows a hold as both on and over
      CROSS JOIN LATERAL (
        SELECT (SELECT coalesce(sum(b.quantity), 0) FROM stock_balances b
                 WHERE b.tenant_id = l.tenant_id AND b.variant_id = l.variant_id
                   AND b.warehouse_id = ${shop.warehouseId}::uuid)
             - (SELECT coalesce(sum(h.quantity), 0) FROM storefront_stock_holds h
                 WHERE h.tenant_id = l.tenant_id AND h.variant_id = l.variant_id
                   AND h.warehouse_id = ${shop.warehouseId}::uuid
                   AND (h.expires_at IS NULL OR h.expires_at > ${now})) AS free
      ) f
     WHERE l.tenant_id = ${shop.tenantId}::uuid
       AND l.published_at IS NOT NULL
       AND v.archived_at IS NULL AND p.archived_at IS NULL
       AND r.regular IS NOT NULL`;
}

// Raw queries leave timestamps as Postgres's own text, which is not ISO (products.service.ts has
// the same helper). Microseconds, not milliseconds: published_at is a cursor key, and a key cut to
// the millisecond would skip a listing published in the same millisecond as the last card
export function isoText(column: SQL): SQL {
  return sql`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}

// The columns every read selects from the subquery, as text where Postgres would send its own types
const LISTING_COLUMNS = sql`
  shown.id::text, shown.slug, shown.name, shown.alt_name, shown.pack_size,
  shown.origin_country, shown.category_id::text,
  shown.badges,
  shown.images, shown.sku, shown.unit_id::text, shown.factor::text, shown.pack_unit_name,
  shown.base_unit_name, shown.offered, shown.description_sections, shown.seo_title,
  shown.seo_description, shown.regular::text, shown.sale_kind, shown.sale_value::text,
  ${isoText(sql`shown.sale_starts_at`)} AS sale_starts_at,
  ${isoText(sql`shown.sale_ends_at`)} AS sale_ends_at,
  ${isoText(sql`shown.published_at`)} AS published_at, shown.price::text, shown.in_stock,
  shown.product_id::text, shown.variant_id::text, shown.free::text`;

const isoSchema = z.iso.datetime();

// The jsonb columns are checked like everything else from the database: they are the API's own
// writing (step 26g), but a row from a hand-made fix must not reach the shop half broken
const listingRowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  // Step 29b (alt_names): NULL = none. Never '' (storefront_listings_alt_name_check: 1 to 80)
  alt_name: z.string().min(1).nullable(),
  pack_size: z.string(),
  origin_country: z.string().nullable(),
  category_id: z.uuid(),
  badges: z.array(z.enum(SHOP_BADGES)),
  // At least one: storefront_listings_published_check
  images: storefrontImagesSchema.min(1),
  sku: z.string().nullable(),
  // Step 43: the pack it sells and how many base units one holds. NULL and 1 = the base unit
  unit_id: z.uuid().nullable(),
  factor: z.string(),
  pack_unit_name: z.string().nullable(),
  base_unit_name: z.string(),
  // Whether the lists show it: a pack only while a whole one is free (agreed 2026-11-29). Its own
  // page, a cart line and a saved item still read it, as out of stock
  offered: z.boolean(),
  description_sections: storefrontSectionsSchema,
  seo_title: z.string().nullable(),
  seo_description: z.string().nullable(),
  regular: z.string(),
  sale_kind: z.enum(STOREFRONT_SALE_KINDS).nullable(),
  sale_value: z.string().nullable(),
  sale_starts_at: isoSchema.nullable(),
  sale_ends_at: isoSchema.nullable(),
  published_at: isoSchema,
  price: z.string(),
  in_stock: z.boolean(),
  // Step 27a: the stock item and how much of it is free (on hand minus held), for the quote and
  // the order. Never on a card: the shop says only "in stock", not how many (26f's decision 3)
  product_id: z.uuid(),
  variant_id: z.uuid(),
  free: z.string(),
});

export type ListingRow = z.infer<typeof listingRowSchema>;

// Run a query on the subquery: `shown` is its name, so `rest` (the WHERE, ORDER BY, LIMIT) reads
// like a query on a table
export async function selectListings(
  tx: Transaction,
  shop: ShopScope,
  rest: SQL,
): Promise<ListingRow[]> {
  return z.array(listingRowSchema).parse(await tx.execute(listingsSql(shop, sql``, rest)));
}

// `extra` adds columns to the select list (the page's sort key). `from` is what `shown` is: the
// shown listings, or (step 29b.4) one face per product of them (facesOf). Both have the same
// columns, so LISTING_COLUMNS and every ORDER BY read either one
function listingsSql(shop: ShopScope, extra: SQL, rest: SQL, from: SQL = shownListings(shop)): SQL {
  return sql`SELECT ${LISTING_COLUMNS}${extra} FROM (${from}) shown ${rest}`;
}

function saleOf(row: ListingRow): StorefrontSale | null {
  if (row.sale_kind === null || row.sale_value === null) return null;
  // A percent comes as "10.0000" (numeric(19,4)); listingPricing reads it as a number
  return {
    kind: row.sale_kind,
    value: row.sale_value,
    startsAt: row.sale_starts_at,
    endsAt: row.sale_ends_at,
  };
}

// Step 43: the pack a listing sells, or null for the base unit
export function packOf(row: ListingRow): ShopPack | null {
  return row.pack_unit_name === null
    ? null
    : {
        unitName: row.pack_unit_name,
        baseUnitName: row.base_unit_name,
        quantity: plainQuantity(row.factor),
      };
}

// A card. Only its first photo, small: the card draws one (ProductCard.astro), and a page of 20
// cards stays light. The product page asks for its photos itself (productOf)
export function listingOf(row: ListingRow, shop: ShopScope, mediaUrl: string): ShopListing {
  const [first] = row.images;
  return listingWith(row, shop, first === undefined ? [] : [shopImage(mediaUrl, first, 'small')]);
}

export function listingWith(row: ListingRow, shop: ShopScope, images: ShopImage[]): ShopListing {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    // Step 29b: every card sends it; only a design with alt_names draws it, and the ERP offers the
    // box only to such a shop, so a Classic shop's column stays NULL
    altName: row.alt_name,
    packSize: row.pack_size,
    originCountry: row.origin_country,
    images,
    ...listingPricing(row.regular, saleOf(row), shop.now),
    badges: row.badges,
    inStock: row.in_stock,
    categoryId: row.category_id,
    // Step 29b: none here. The reads that group (a page with group=product, a grouped collection,
    // the product page) put the sizes in with optionsFor, so every other read stays as it was
    options: [],
  };
}

// ---------------------------------------------------------------------------------------------
// Step 29b.4 (variant_chips): a product's sizes. A size is a sibling listing (same product_id),
// read through `shown` like every card, so a draft size, an archived variant or one with no price
// is never a chip

// The columns a chip needs on top of a card's: its place among the variants, and the words that
// name it when the listing has no pack size
const optionRowSchema = listingRowSchema.extend({
  variant_position: z.number().int(),
  option_values: z.array(z.string()),
});

type OptionRow = z.infer<typeof optionRowSchema>;

// Every shown listing of these products, in each product's variant order. One query for a whole
// page (or a home page's rows), never one per card. The id breaks a tie: two variants can share a
// position after an edit in the ERP, and the chips must never swap places between two calls
export async function siblingsOf(
  tx: Transaction,
  shop: ShopScope,
  productIds: readonly string[],
): Promise<Map<string, OptionRow[]>> {
  const rows = z.array(optionRowSchema).parse(
    await tx.execute(
      listingsSql(
        shop,
        sql`, shown.variant_position, shown.option_values`,
        sql`WHERE ${idIn(sql`shown.product_id`, [...new Set(productIds)])}
            ORDER BY shown.product_id, shown.variant_position, shown.factor, shown.id`,
      ),
    ),
  );
  const byProduct = new Map<string, OptionRow[]>();
  for (const row of rows) {
    const list = byProduct.get(row.product_id);
    if (list === undefined) byProduct.set(row.product_id, [row]);
    else list.push(row);
  }
  return byProduct;
}

// A card's chips: its product's shown listings, this one included, in the variants' order.
// [] for a product with one listing: one chip is no choice, and the design draws the pack size
// as it always did. At most SHOP_LISTING_OPTIONS_MAX, and the card's own listing is always one of
// them (a chip row without the size the card shows would be wrong), so with more sizes than that
// the last ones in the order give way
export function optionsFor(
  card: ListingRow,
  siblings: readonly OptionRow[] | undefined,
  shop: ShopScope,
): ShopListingOption[] {
  // Step 43: a pack with no whole one left is no chip, except on its own page
  const sizes = (siblings ?? []).filter((row) => row.offered || row.id === card.id);
  if (sizes.length < 2) return [];
  const others = sizes
    .filter((row) => row.id !== card.id)
    .slice(0, SHOP_LISTING_OPTIONS_MAX - 1)
    .map((row) => row.id);
  const kept = new Set([card.id, ...others]);
  // filter, not a sort: it keeps the order the query gave
  return sizes.filter((row) => kept.has(row.id)).map((row) => optionOf(row, shop));
}

function optionOf(row: OptionRow, shop: ShopScope): ShopListingOption {
  // The same price rules as the card (listingPricing), so a chip and the card it turns into
  // never show two prices
  const { price, compareAtPrice, discount } = listingPricing(row.regular, saleOf(row), shop.now);
  return {
    listingId: row.id,
    slug: row.slug,
    label: chipLabel(row),
    price,
    compareAtPrice,
    discount,
    inStock: row.in_stock,
  };
}

// The chip's words: the pack size the tenant typed ("500 g"), else the variant's option values
// ("Red / XL"), else the listing's name. The contract wants a label that is never empty: the
// pack size defaults to '' (0063), and a simple product has no option values. Empty values are
// left out, so a variant with a blank second option is "Red", not "Red / "
function chipLabel(row: OptionRow): string {
  const pack = row.pack_size.trim();
  if (pack !== '') return pack;
  const values = row.option_values
    .map((value) => value.trim())
    .filter((value) => value !== '')
    .join(' / ');
  // Step 43: a pack with no pack size typed still says what it is ("Box × 42"), so it never has
  // the same words as the piece's chip
  const box = packOf(row);
  if (box !== null) {
    const name = `${box.unitName} × ${box.quantity}`;
    return values !== '' ? `${values} · ${name}` : name;
  }
  return values !== '' ? values : row.name;
}

// Cards with their chips, for a list of rows that already holds one row per product
export async function cardsWithOptions(
  tx: Transaction,
  shop: ShopScope,
  rows: readonly ListingRow[],
  cardOf: (row: ListingRow) => ShopListing,
): Promise<ShopListing[]> {
  const siblings = await siblingsOf(
    tx,
    shop,
    rows.map((row) => row.product_id),
  );
  return rows.map((row) => ({
    ...cardOf(row),
    options: optionsFor(row, siblings.get(row.product_id), shop),
  }));
}

// One face per product among the listings that pass the filters: in stock before out of stock,
// then on sale before not, then the lowest variant position, then the piece before its packs, then the
// id (two variants can share a position). The filters run first (inside), so a price filter of ৳100 to ৳500 on a honey sold at
// ৳650 (1 kg) and ৳340 (500 g) picks the 500 g listing, and a product with no matching size has no
// row at all. The sort, the cursor and the limit run after (outside, on the faces), so "Price: low
// to high" sorts by the price the card shows, and a page of 20 is 20 products.
// `SELECT shown.*`: the same columns as shownListings plus face_rank, so the caller's `shown`
// reads it like the plain subquery
function facesOf(shop: ShopScope, filters: SQL): SQL {
  return sql`
    SELECT ranked.* FROM (
      SELECT shown.*,
             row_number() OVER (
               PARTITION BY shown.product_id
               ORDER BY shown.in_stock DESC, shown.on_sale DESC, shown.variant_position ASC,
                        shown.factor ASC, shown.id ASC
             ) AS face_rank
        FROM (${shownListings(shop)}) shown
       WHERE ${filters}
    ) ranked
    WHERE ranked.face_rank = 1`;
}

// ---------------------------------------------------------------------------------------------
// The category and search pages

// Each sort: the key it orders by and which way. A Record, so a sort added to SHOP_SORTS without
// a line here fails the type check. Ties go by id, so the order is total and a cursor is exact.
// "name" orders by the first 60 characters: the key goes into the cursor, and a cursor is at most
// 512 characters (publicListingParamsSchema); 60 Bangla letters are 180 bytes, safely under it.
// Two names with the same first 60 characters go by id, which is still one fixed order
const ORDERS: Record<ShopSort, { key: SQL; desc: boolean; cast: SQL }> = {
  newest: { key: sql`shown.published_at`, desc: true, cast: sql`timestamptz` },
  price_asc: { key: sql`shown.price`, desc: false, cast: sql`numeric` },
  price_desc: { key: sql`shown.price`, desc: true, cast: sql`numeric` },
  name: { key: sql`left(lower(shown.name), 60)`, desc: false, cast: sql`text` },
};

// The sort's key as text, for the next cursor, written by Postgres itself: the same lower() and
// left() as the ORDER BY, so the key is exactly what the next page compares with. JavaScript's
// toLowerCase() and slice() differ from them on some letters (and slice counts UTF-16 units)
function sortKeyText(sort: ShopSort): SQL {
  return sort === 'newest' ? isoText(ORDERS.newest.key) : sql`${ORDERS[sort].key}::text`;
}

// A cursor is [sort, key, id]. The sort is in it, so a cursor from "Price: low to high" sent with
// "Newest" is refused instead of landing in the middle of another order. Step 29b.4: a grouped
// page's cursor ends with 'product'. Its key and id are a face's, and a face is not a row of the
// plain list (the plain list has the product's other sizes before and after it), so each kind of
// cursor is refused by the other kind of page. The plain cursor keeps its three items: a shop's
// cached "Load More" link from before 29b.4 still works
// Step 40: a last 'similar' marks a cursor of the search's pass 2, so Load More stays in pass 2 even
// when a product that matches exactly is added in between, and never asks pass 1 again. The three
// and four item cursors stay valid, so a cached "Load More" link from before step 40 still works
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

const pageRowSchema = z.object({ sort_key: z.string() });

function invalidCursor(): AppError {
  return new AppError(400, 'invalid_cursor', 'The cursor is not valid for this list.');
}

interface Cursor {
  key: string;
  id: string;
  similar: boolean;
}

function readCursor(cursor: string | null, sort: ShopSort, group: boolean): Cursor | null {
  const decoded = decodeCursor(cursor ?? undefined, cursorSchema);
  if (decoded === undefined) return null;
  const [cursorSort, key, id] = decoded;
  // Widened to string[], so includes() takes both marks without a cast
  const marks: readonly string[] = decoded.slice(3);
  if (cursorSort !== sort || marks.includes('product') !== group) throw invalidCursor();
  // The key goes into SQL with a cast: a bad one would be Postgres's cast error, a 500
  const valid =
    sort === 'newest' ? isoSchema.safeParse(key).success : sort === 'name' || isMoneyAmount(key);
  if (!valid) throw invalidCursor();
  return { key, id, similar: marks.includes('similar') };
}

// `id IN (…)`, or false for an empty list (Postgres has no empty IN ()). Each id is cast, so a
// caller passes only uuids (the quote checks its ids first)
export function idIn(column: SQL, ids: readonly string[]): SQL {
  if (ids.length === 0) return sql`false`;
  return sql`${column} IN (${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )})`;
}

// A LIKE pattern of text typed by nobody: a search key holds only a-z, 0-9 and spaces, but the
// escape keeps it right if a rule ever lets % or _ through
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// shopKeyFinds() in SQL: a key of 3 letters or more starts one of the key's words, a shorter one is
// a whole word. The two LIKEs of the first form both use the key's trigram index (0124); a key of
// one or two letters has no trigram, so the second form gives up nothing
function keyCondition(key: string): SQL {
  const escaped = escapeLike(key);
  return key.length < SHOP_KEY_WORD_START_FROM
    ? sql`(' ' || shown.search_key || ' ') LIKE ${`% ${escaped} %`}`
    : sql`(shown.search_key LIKE ${`${escaped}%`} OR shown.search_key LIKE ${`% ${escaped}%`})`;
}

// One search word, in one pass of the search (step 40). Pass 1 ('exact'): the name, the second
// name, the SKU and the category trail as before step 40, plus the search key ("pusti" finds
// "Pushti"). Pass 2 ('similar') also: one of the key's words is at most `edits` letters away
// ("dalo" finds "Dano"). Pass 2 keeps every part of pass 1, so a search of two words may find one
// exactly and the other by a close word ("neem fase")
function wordCondition(
  word: ShopSearchWord,
  categories: readonly ShopCategory[],
  match: ShopSearchMatch,
): SQL {
  const pattern = containsPattern(word.text);
  // lower(name) LIKE: the trigram index of 0064. A SKU is looked for anywhere in it, like the
  // ERP's product search. Step 29b: the second name too ("মধু" finds the honey), written as
  // lower(alt_name) to match 0102's index. No coalesce: a NULL second name makes its LIKE NULL,
  // and NULL OR true is true, NULL OR false is not true, so the other fields decide alone
  const parts: SQL[] = [
    sql`lower(shown.name) LIKE ${pattern}`,
    sql`lower(shown.alt_name) LIKE ${pattern}`,
    sql`lower(coalesce(shown.sku, '')) LIKE ${pattern}`,
    idIn(sql`shown.category_id`, categoriesMatching(word, categories, match)),
  ];
  if (word.key !== '') parts.push(keyCondition(word.key));
  // Step 46: "indian" and "ভারত" find what was made in India. A whole word in both passes
  const countries = countriesMatching(word.key);
  if (countries.length > 0) {
    parts.push(
      sql`shown.origin_country IN (${sql.join(
        countries.map((code) => sql`${code}`),
        sql`, `,
      )})`,
    );
  }
  // levenshtein_less_equal() (fuzzystrmatch, 0124) stops counting past the limit, so a long name
  // costs little. ::text and ::int: Postgres can't tell a parameter's type in a call by itself
  if (match === 'similar' && word.edits > 0) {
    parts.push(sql`EXISTS (
      SELECT 1 FROM unnest(string_to_array(shown.search_key, ' ')) AS t(token)
       WHERE levenshtein_less_equal(t.token, ${word.key}::text, ${word.edits}::int)
             <= ${word.edits}::int)`);
  }
  return sql`(${sql.join(parts, sql` OR `)})`;
}

// One page of cards: the shop's category and search pages, and the home page's grid (its first
// page). The same filters as the shop's mock (browse.ts), so its pages need no change:
// - a category and every category under it; an unknown slug finds nothing
// - every search word in the name, the SKU or the category trail
// - the price the shopper pays, in stock, on sale
// Step 29b adds the second names to the search and a badge. The mock learns both in 29b.6, with
// the shop's badge= query; until then no mock listing has a second name, and nothing sends a badge.
// Step 40: a search runs in two passes (wordCondition), the second only when the first found
// nothing (decision Q2), and the page says which one found it (`match`)
export async function listingPage(
  tx: Transaction,
  shop: ShopScope,
  query: ShopListingQuery,
  categories: readonly ShopCategory[],
  mediaUrl: string,
): Promise<ShopListingPage> {
  const order = ORDERS[query.sort];
  const after = readCursor(query.cursor, query.sort, query.group);
  const words = searchWords(query.q);
  // Step 43: a pack is in no list while no whole one is free. Always there, so `base` is never empty
  const base: SQL[] = [sql`shown.offered`];

  if (query.category !== null) {
    base.push(idIn(sql`shown.category_id`, subtreeIds(query.category, categories)));
  }
  if (query.minPrice !== null) base.push(sql`shown.price >= ${query.minPrice}::numeric`);
  if (query.maxPrice !== null) base.push(sql`shown.price <= ${query.maxPrice}::numeric`);
  if (query.inStock) base.push(sql`shown.in_stock`);
  // On sale: a ribbon or a struck-out price, which listingPricing gives exactly when on_sale
  if (query.offer) base.push(sql`shown.on_sale`);
  // Step 29b (extra_badges): a design's "Organic" chip. The value comes parsed (z.enum(SHOP_BADGES))
  // and goes in as a parameter; ::text because Postgres cannot tell the type of a parameter on the
  // left of = ANY by itself
  if (query.badge !== null) base.push(sql`${query.badge}::text = ANY(shown.badges)`);
  // Step 29b.4: the cursor compares with what the page is sorted by. On a grouped page that is the
  // faces, so it goes outside facesOf with the ORDER BY, never in with the filters: inside, it
  // would drop the earlier sizes of a product and make a later size its face on the next page
  const cursorCondition =
    after === null
      ? sql`true`
      : sql`(${order.key}, shown.id) ${order.desc ? sql`<` : sql`>`} (${after.key}::${order.cast}, ${after.id}::uuid)`;

  const direction = order.desc ? sql`DESC` : sql`ASC`;
  const orderAndLimit = sql`ORDER BY ${order.key} ${direction}, shown.id ${direction}
            LIMIT ${SHOP_PAGE_SIZE + 1}`;
  const sortKey = sql`, ${sortKeyText(query.sort)} AS sort_key`;
  const rowsSchema = z.array(listingRowSchema.extend(pageRowSchema.shape));
  // One more than a page: if it comes, there is a next page (toPage in pagination/cursor.ts)
  const run = async (match: ShopSearchMatch) => {
    const filters = sql.join(
      [...base, ...words.map((word) => wordCondition(word, categories, match))],
      sql` AND `,
    );
    return rowsSchema.parse(
      await tx.execute(
        query.group
          ? listingsSql(
              shop,
              sortKey,
              sql`WHERE ${cursorCondition} ${orderAndLimit}`,
              facesOf(shop, filters),
            )
          : listingsSql(
              shop,
              sortKey,
              sql`WHERE ${filters} AND ${cursorCondition} ${orderAndLimit}`,
            ),
      ),
    );
  };

  // Q2: a pass 2 cursor stays in pass 2. Otherwise pass 1; and only when its first page is empty
  // (no cursor, so it starts at the beginning: it found nothing at all), the search is short
  // enough and one word may change, pass 2. Without words (the home grid, a category) this is
  // always pass 1 alone, the answer of before step 40
  let match: ShopSearchMatch = after?.similar === true ? 'similar' : 'exact';
  let rows = await run(match);
  if (match === 'exact' && after === null && rows.length === 0 && shopSearchMaySimilar(words)) {
    match = 'similar';
    rows = await run(match);
  }

  const items = rows.slice(0, SHOP_PAGE_SIZE);
  const last = items.at(-1);
  const cardOf = (row: ListingRow) => listingOf(row, shop, mediaUrl);
  const marks = [
    ...(query.group ? ['product' as const] : []),
    ...(match === 'similar' ? ['similar' as const] : []),
  ];
  return {
    // Not grouped: no chips, and no second query, so a Classic shop's page costs what it did
    items: query.group ? await cardsWithOptions(tx, shop, items, cardOf) : items.map(cardOf),
    nextCursor:
      rows.length > SHOP_PAGE_SIZE && last !== undefined
        ? encodeCursor([query.sort, last.sort_key, last.id, ...marks])
        : null,
    match,
  };
}

// ---------------------------------------------------------------------------------------------
// Step 36: the sitemap

const sitemapRowSchema = z.object({ slug: z.string(), updated_at: isoSchema });

// Every shown listing's slug and its last change, newest change first. `grouped` (a design with
// variant_chips, decision O3): one row per product, the first variant's, because every size's page
// names that one as its canonical (siblingsOf keeps the variants' order). A sitemap that listed the
// other sizes would list pages that say "the real page is another one"
export async function sitemapListings(
  tx: Transaction,
  shop: ShopScope,
  grouped: boolean,
  max: number,
): Promise<{ slug: string; updatedAt: string }[]> {
  const shown = shownListings(shop);
  // The same order as siblingsOf(), so the row kept here is the canonical's. Not facesOf(): the
  // card's face changes with stock during the day, the canonical never does
  const from = grouped
    ? sql`(SELECT DISTINCT ON (s.product_id) s.*
             FROM (${shown}) s
            ORDER BY s.product_id, s.variant_position, s.factor, s.id) shown`
    : sql`(${shown}) shown`;
  // Newest change first, with the id as a tie-break, so a shop past the cap keeps its newest
  // changes and two calls give the same answer
  const rows = z.array(sitemapRowSchema).parse(
    await tx.execute(sql`
      SELECT shown.slug, ${isoText(sql`shown.updated_at`)} AS updated_at
        FROM ${from}
       ORDER BY shown.updated_at DESC, shown.id
       LIMIT ${max}`),
  );
  return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
}
