# Step 32: Add many products to the shop at once

Status: built on 2026-12-13. Sections 1–13 are the design as agreed; § 14 says what was built differently and why,
and which checks ran. Where they differ, § 14 and the code are right. Pictures of the screens are on the design canvas
"Add products to the shop: switch vs bulk select" (https://claude.ai/artifact/QSpFD12XG9ygLzoE43rp5r, private to
the owner). This guide is the source of truth; the canvas only shows the idea.

## 1. The problem

A product is made once in the ERP (Stock → Products). To sell it in the online shop, a member opens Shop → Catalog,
clicks "Add to shop", picks one variant and one shop category, and gets one draft. Then they add a photo and click
"Show in the shop". With 200 products that is 200 dialogs, and the shop category is picked by hand every time, even
when the ERP already says the product is "Skin care".

The listing itself is not a copy for nothing. It holds what only a shop needs: photos, the shop price, a sale,
badges, the description, SEO and the draft / published state (`storefront_listings`). Not every product is for
sale online either (packaging, raw material). So the two records stay. What goes away is the one-at-a-time work.

## 2. What we build

1. **Products list:** a checkbox on each row and in the header, a "Shop" column (In the shop / Draft / none), and a
   bar "3 selected · Add to shop" that shows only when something is selected, the person has `storefront.manage`
   and the browser is online.
2. **"Add to shop" dialog:** each selected product goes to a shop category found by a rule (a remembered link, else
   the same name). Only the products with no match ask for one, and the answer can be remembered. Every variant
   becomes a **draft**.
3. **Catalog → Drafts:** each draft says what it still needs ("Needs a photo", "Needs a price", "Ready to show"),
   has "Add photo" / "Set price" on its row, and a selection bar "Show 2 in the shop" that publishes only the ready
   ones and says what it skipped.
4. **Listing editor:** "Show in the shop" is disabled with the reason, instead of failing after the click.

## 3. Decisions

| # | Decision | Why |
|---|---|---|
| K1 | No switch in the products table. | A switch promises "it is in the shop now", but a listing with no photo can't be shown, and the switch has nowhere to ask for the shop category. It also works offline-looking on a list that is read from the device, while every shop action is online only. One wrong click would take a product out of the shop. |
| K2 | A selected product adds **every** active goods variant that is not in the shop yet. | The products list shows products, not variants. Bento draws a product's variants as size chips, so a shop wants them all. A variant already listed is skipped, not an error. |
| K3 | Bulk add makes **drafts only**. Publishing stays a separate step. | The rule "no photo, no price → not in the shop" is kept in three places today (the publish route, the update route, and the table's check `storefront_listings_published_check`). Bulk add must not invent a way around it. |
| K4 | At most 100 products per call, and at most 500 variants. | The same page size as the product costs (`MAX_COST_IDS`). One transaction with 500 inserts stays short. The dialog says so when more are selected. |
| K5 | A shop category may remember one ERP category (`storefront_categories.product_category_id`). | The second bulk add then asks nothing. One ERP category maps to at most one shop category, so the rule never has to choose. |
| K6 | The match order: the remembered link, else the same name (case and spaces ignored, at any level), else no match. | Most shops name their shop categories like their ERP ones. A name match is a suggestion the dialog shows; the member can change it before saving. |
| K7 | Bulk publish skips what is not ready and answers what it skipped and why. | A member selects 4 drafts, 2 have photos. Failing the whole call would make them hunt for the 2 bad ones; publishing 2 and saying "2 still need a photo" lets them go on. |
| K8 | The new create and publish routes are plan gated like the single ones (`feature.storefront`). | They start work. The status read is not gated (a read). |

## 4. Files touched

| Area | File |
|---|---|
| Migration | `packages/db/migrations/0115_storefront-category-link.sql` (new) |
| DB schema | `packages/db/src/schema/storefront.ts` (`storefrontCategories`) |
| Contracts | `packages/contracts/src/storefront-bulk.ts` (new), `packages/contracts/src/index.ts`, `packages/contracts/src/gating.ts`, `packages/contracts/src/storefront-admin.ts` (category input) |
| API | `apps/api/src/storefront/admin/listings.service.ts`, `apps/api/src/storefront/admin/listings-bulk.service.ts` (new), `apps/api/src/storefront/admin/categories.service.ts`, `apps/api/src/storefront/admin/storefront-admin.controller.ts` |
| UI package | `packages/ui/src/components/data-table.tsx` (row selection) |
| App | `apps/app/src/routes/products.tsx`, `apps/app/src/components/add-to-shop-dialog.tsx` (new, lazy), `apps/app/src/routes/storefront-catalog.tsx`, `apps/app/src/routes/storefront-listing.tsx`, `apps/app/src/routes/storefront-categories.tsx`, `apps/app/src/lib/queries.ts` |
| Words | `packages/i18n/src/locales/en.ts`, `bn.ts` |

Nothing is removed. The single "Add to shop" dialog in the Catalog stays, for adding one product.

## 5. Migration `0115_storefront-category-link.sql`

```sql
-- A shop category may remember one ERP product category, so a bulk "Add to shop" can put
-- that category's products here without asking (step 32, K5)
ALTER TABLE storefront_categories
  ADD COLUMN product_category_id uuid
  REFERENCES product_categories (id) ON DELETE SET NULL;

-- One ERP category points to at most one shop category in a workspace
CREATE UNIQUE INDEX storefront_categories_product_category_idx
  ON storefront_categories (tenant_id, product_category_id)
  WHERE product_category_id IS NOT NULL;
```

Why it is written this way:

- **Additive and nullable.** Migrations run on production while the old API still serves requests. The old code
  never names the column, so it keeps working, and every old row is "no link".
- **`ON DELETE SET NULL`.** Deleting an ERP category must not delete or block a shop category. The link simply goes
  away and the next bulk add falls back to the name match.
- **A partial unique index.** Without `WHERE … IS NOT NULL` it would still allow many NULLs (Postgres never treats
  two NULLs as equal), but writing it says plainly what is unique. With `tenant_id` first, the index also serves the
  lookup "which shop category does this ERP category fill" inside one workspace.
- **No cross-tenant check in SQL.** The foreign key only checks that the ERP category exists. The API reads it
  inside the workspace's transaction, under RLS, before it saves a link, so a workspace can never point at another
  workspace's category (see § 7.4).
- **No new grant.** `omnivo_app` already has its grants on the table, and they cover a new column. `omnivo_public`
  has `SELECT` on the table too, but the shop's queries name their columns and never this one.

After the SQL, run `pnpm db:generate` so `meta/0115_snapshot.json` matches, then `pnpm db:migrate` on the dev
database.

In `packages/db/src/schema/storefront.ts`, inside `storefrontCategories`:

```ts
// Step 32 (K5): the ERP product category this shop category takes in a bulk "Add to shop".
// NULL = none; the name match is tried instead
productCategoryId: uuid('product_category_id').references(() => productCategories.id, {
  onDelete: 'set null',
}),
```

and in its index list:

```ts
uniqueIndex('storefront_categories_product_category_idx')
  .on(table.tenantId, table.productCategoryId)
  .where(sql`${table.productCategoryId} IS NOT NULL`),
```

The Drizzle schema must say the same as the SQL, or the next `db:generate` writes a migration that drops the index.

## 6. Contracts: `packages/contracts/src/storefront-bulk.ts`

A new file, not more lines in `storefront-admin.ts`. The products page imports the status route, and the products
page must not load the whole storefront contract (its chunk would grow by every storefront schema).

```ts
import { z } from 'zod';

import { errorCode } from './errors.js';
import { defineRoute } from './http.js';
import { versionSchema } from './common.js';

// K4: one call takes this many products (and their variants)
export const MAX_BULK_PRODUCTS = 100;
export const MAX_BULK_VARIANTS = 500;

const productIdsSchema = z
  .array(z.uuid())
  .min(1, errorCode('required'))
  .max(MAX_BULK_PRODUCTS, errorCode('too_many'));
```

`errorCode()` and not a message: the API never writes words for people (CLAUDE.md → Language). `too_many` is not in
`ERROR_CODES` yet (`packages/contracts/src/errors.ts`; only `email_too_many` and
`report_schedule_recipients_too_many` are). Add it there, with its text in `errors.*` (§ 9).

### 6.1 The Shop column: where each product is

```ts
// Up to 100 product ids in the address, like /product-costs
export const storefrontProductStatusQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).min(1).max(MAX_BULK_PRODUCTS)),
});

// One row per product that has at least one listing. A product with none is left out: the
// column shows "—"
export const storefrontProductStatusSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      published: z.number().int(), // listings of its variants in the shop
      drafts: z.number().int(), // listings still drafts
      // The first listing, for the pill's link to its editor
      listingId: z.uuid(),
    }),
  ),
});
```

- **Ids in the query, not a body.** It is a read, so it is a `GET`, and TanStack Query can cache it by its key.
  The products list already asks `/product-costs` the same way, in groups of 100, so the page reuses its `chunksOf`.
- **Counts, not a single status.** A product with 3 variants may have 2 in the shop and 1 draft. The column shows
  "In the shop" when `published > 0`, else "Draft". The counts let the pill's accessible name say "2 of 3 sizes in
  the shop" later without a new route.
- **Products with no listing are left out.** The answer stays small, and "missing from the map" already means "—"
  in the cost column, so the page treats both the same way.

### 6.2 The dialog's first question: what would happen

```ts
export const storefrontBulkPreviewInputSchema = z.object({ productIds: productIdsSchema });

export const storefrontBulkPreviewSchema = z.object({
  items: z.array(
    z.object({
      productId: z.uuid(),
      name: z.string(),
      // The ERP category, for "No shop category matches Snacks"; null = the product has none
      productCategory: z.object({ id: z.uuid(), name: z.string() }).nullable(),
      // Variants that a call would add now (active goods, not in the shop yet)
      newVariants: z.number().int(),
      // Variants already in the shop (any state): skipped
      listedVariants: z.number().int(),
      // K6: the shop category the rule found, and how; null = no match
      suggestion: z
        .object({ categoryId: z.uuid(), how: z.enum(['remembered', 'same_name']) })
        .nullable(),
    }),
  ),
});
```

- **A `POST`, not a `GET`.** 100 ids are 3,700 characters; a body has no length problem, and nothing is cached.
  It changes nothing, so it is not plan gated (K8).
- **Why the server suggests, not the browser.** The browser would need every shop category and every ERP category
  to match names, and the ERP's categories on the device are sealed in the copy. The server has both in one query.
- **`how`.** The dialog shows a remembered link without any note, and a name match with "Matched by name", so the
  member knows which ones to look at.
- **`newVariants` 0.** A product whose every variant is listed (or a service, or archived) stays in the answer
  with 0, so the dialog can say "Already in the shop" instead of the product silently vanishing.

### 6.3 Adding the drafts

```ts
export const storefrontBulkCreateInputSchema = z.object({
  items: z
    .array(z.object({ productId: z.uuid(), categoryId: z.uuid(errorCode('required')) }))
    .min(1)
    .max(MAX_BULK_PRODUCTS, errorCode('too_many')),
  // K5: links to save, from the dialog's "Remember" box. ERP category → shop category
  remember: z
    .array(z.object({ productCategoryId: z.uuid(), categoryId: z.uuid() }))
    .max(MAX_BULK_PRODUCTS)
    .default([]),
});

export const storefrontBulkCreateSchema = z.object({
  created: z.number().int(),
  skipped: z.number().int(), // variants already in the shop
});
```

- **The browser sends product ids and categories, never variant ids.** The server reads the variants again in its
  own transaction. Between the preview and the click, someone may have archived a variant or listed it in another
  tab. The answer's `skipped` count tells the toast.
- **`categoryId` per product.** "Put them all in one category" is the same body with one id repeated. One shape
  for both modes keeps the API simple.

### 6.4 Publishing many

```ts
export const storefrontBulkPublishInputSchema = z.object({
  items: z
    .array(z.object({ id: z.uuid(), version: versionSchema }))
    .min(1)
    .max(MAX_BULK_PRODUCTS, errorCode('too_many')),
});

export const STOREFRONT_PUBLISH_SKIPS = [
  'needs_photo',
  'needs_price',
  'archived', // the product or variant is archived in the ERP
  'changed', // someone saved it since the list was read (version)
] as const;

export const storefrontBulkPublishSchema = z.object({
  published: z.array(z.uuid()),
  skipped: z.array(z.object({ id: z.uuid(), reason: z.enum(STOREFRONT_PUBLISH_SKIPS) })),
});
```

- **Each item has its version**, like the single publish. Without it, a listing whose last photo was removed in
  another tab a second ago would be checked against a stale page. Here a changed version is a skip (`changed`),
  not a 409 for the whole call (K7).
- **A listing already published is not a skip.** It is "what they wanted", the same as the single route's second
  click, and goes into `published`.

### 6.5 The routes

```ts
export const storefrontBulkRoutes = {
  productStatus: defineRoute({
    method: 'GET',
    path: '/storefront/product-status',
    summary: 'Whether each of up to 100 products has listings in the shop',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    query: storefrontProductStatusQuerySchema,
    response: storefrontProductStatusSchema,
  }),
  previewListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/bulk-preview',
    summary: 'What adding these products to the shop would do, and the shop category for each',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: storefrontBulkPreviewInputSchema,
    response: storefrontBulkPreviewSchema,
  }),
  createListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/bulk',
    summary: "Put every new variant of up to 100 products in the shop as drafts",
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: storefrontBulkCreateInputSchema,
    response: storefrontBulkCreateSchema,
  }),
  publishListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/publish-many',
    summary: 'Show up to 100 listings in the shop; the ones not ready are skipped',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: storefrontBulkPublishInputSchema,
    response: storefrontBulkPublishSchema,
  }),
} as const;
```

- **`/storefront/product-status`, not `/storefront/products/status`.** A path under `/storefront/listings/:id`
  would read "bulk" or "status" as an id. `bulk-preview`, `bulk` and `publish-many` are fixed words the router
  matches before `:id`; check the controller's order (§ 7.5).
- **`createListings` answers 200, not 201.** It may create nothing (every variant listed already), and it does not
  return one new resource.
- **Permission `storefront.manage` on all four.** The Shop column is only for people who can do something about
  it. Without the permission, the products page never asks, and the column is left out.

Export the file from `packages/contracts/src/index.ts`, and add the routes to the routes object the app's `call()`
reads (the same place `storefrontRoutes` is spread).

In `packages/contracts/src/gating.ts`, add to `'feature.storefront'`:

```ts
storefrontBulkRoutes.createListings,
storefrontBulkRoutes.publishListings,
```

`gating.spec.ts` fails if a create route is in neither the gated list nor `FINISHING`, so this is not optional. The
two read-like routes (`productStatus`, `previewListings`) are not "starting work" and stay open, so a workspace in
read only can still see where its products are.

In `storefront-admin.ts`, the category create and update inputs get one more optional field:

```ts
// Step 32 (K5): the ERP category this one takes in a bulk "Add to shop"; null = none
productCategoryId: z.uuid().nullable().default(null),
```

`.default(null)` keeps an old client (an open tab with the old app) valid: it sends no field, and the field means
"none". But an old client's save would also clear a link set in a new tab. The update must therefore treat a
missing field as "keep" (see § 7.4).

## 7. API

### 7.1 One place for "can this listing be published?"

In `listings.service.ts`, take the three checks out of `setPublished()` into a pure function, so the single
publish and the bulk publish can never disagree:

```ts
type PublishBlocker = 'archived' | 'needs_photo' | 'needs_price';

// Why a listing can't be shown in the shop, or null when it can. The single publish turns the
// answer into its 409, the bulk publish into a skip (K7)
export function publishBlocker(row: {
  archived: boolean;
  images: readonly unknown[];
  price_override: string | null;
  sale_price: string | null;
}): PublishBlocker | null {
  if (row.archived) return 'archived';
  if (row.images.length === 0) return 'needs_photo';
  if (regularOf(row.price_override, row.sale_price) === null) return 'needs_price';
  return null;
}
```

The order matters: an archived product with no photo says "archived", because adding a photo would not help.
Then in `setPublished()`:

```ts
if (on) {
  const blocker = publishBlocker(before);
  if (blocker !== null) throw publishError(blocker);
}
```

with `publishError()` mapping to the three existing errors (`storefront_variant_archived`,
`storefront_listing_needs_photo`, `storefront_listing_no_price`) and their 409. The single route's answers do not
change, so its tests (`storefront-admin.int.spec.ts`, around line 852) still pass as they are.

### 7.2 One place to insert a draft

Take the insert out of `create()` into a private method that both the single and the bulk create call:

```ts
private async insertDraft(
  tx: Transaction,
  variant: { id: string; productId: string; productName: string; optionValues: string[]; sku: string },
  categoryId: string,
): Promise<string | null> {
  const name = [variant.productName, optionsText(variant.optionValues)]
    .filter(Boolean)
    .join(' · ')
    .normalize('NFC');
  const [row] = await tx
    .insert(storefrontListings)
    .values({
      tenantId: getTenantId(),
      productId: variant.productId,
      variantId: variant.id,
      categoryId,
      slug: await this.freeSlug(tx, name, variant.sku),
      name,
      updatedBy: currentPrincipal().userId,
    })
    // The variant was listed by someone else since we read it: skip it, never fail the call
    .onConflictDoNothing({ target: [storefrontListings.tenantId, storefrontListings.variantId] })
    .returning({ id: storefrontListings.id });
  return row?.id ?? null;
}
```

- **`onConflictDoNothing()`** instead of the single create's catch of `storefront_listings_variant_idx`. In one
  transaction, a unique violation would abort everything after it (Postgres marks the transaction failed). With
  "do nothing" the row is simply not returned, and the caller counts it as skipped. The single `create()` keeps its
  own catch: there a second click must say `storefront_variant_listed` under the box.
- **The target is named.** `storefront_listings_variant_idx` is a plain index on `(tenant_id, variant_id)`
  (`packages/db/src/schema/storefront.ts:389`), so Postgres can use it as the conflict target. Without a target,
  "do nothing" would also swallow a clash on `storefront_listings_slug_idx`, and a draft would vanish with no
  reason. With the target, only "this variant is listed already" is skipped. A slug clash still fails the call:
  `freeSlug()` reads the table inside the same transaction, so slugs made earlier in this call are visible, and a
  clash can only come from another member's insert at the same moment (rare; the member clicks again).

### 7.3 `listings-bulk.service.ts`

A new service, so `listings.service.ts` (already long) does not grow by another 300 lines. It takes
`StorefrontListingsService` for `insertDraft()` and `publishBlocker()`; make `insertDraft()` public (or move it to a
small shared helper) for that.

**Product status:**

```ts
productStatus(ids: readonly string[]) {
  return this.withTenant(async (tx) => {
    const rows = z
      .array(
        z.object({
          id: z.uuid(),
          published: z.coerce.number().int(),
          drafts: z.coerce.number().int(),
          listing_id: z.uuid(),
        }),
      )
      .parse(
        await tx.execute(sql`
          SELECT l.product_id::text AS id,
                 count(*) FILTER (WHERE l.published_at IS NOT NULL) AS published,
                 count(*) FILTER (WHERE l.published_at IS NULL) AS drafts,
                 (array_agg(l.id ORDER BY l.published_at NULLS LAST, l.created_at))[1]::text
                   AS listing_id
            FROM storefront_listings l
           WHERE ${idIn(sql`l.product_id`, ids)}
           GROUP BY l.product_id`),
      );
    return { items: rows.map((row) => ({ ...row, listingId: row.listing_id })) };
  });
}
```

- **`z.coerce.number()`.** Postgres returns `count(*)` as `bigint`, which the driver gives as a string. Parsing it
  with `z.number()` would fail on every row.
- **No `tenant_id` filter.** RLS adds it; `withTenant` runs the query as `omnivo_app` with the tenant set. Adding it
  by hand is not wrong, but the other reads in this service rely on RLS too, so stay the same.
- **`listing_id` prefers a published listing.** The pill links to the listing that is in the shop, which is the one
  a member most likely wants to look at.

**Preview:** one query reads the products, their ERP category, the variant counts and the suggestion:

```sql
SELECT p.id::text AS product_id, p.name,
       pc.id::text AS pc_id, pc.name AS pc_name,
       count(v.id) FILTER (WHERE v.archived_at IS NULL AND l.id IS NULL
                           AND p.type = 'goods' AND p.archived_at IS NULL) AS new_variants,
       count(l.id) AS listed_variants,
       linked.id::text AS linked_id,
       named.id::text AS named_id
  FROM products p
  LEFT JOIN product_categories pc ON pc.tenant_id = p.tenant_id AND pc.id = p.category_id
  LEFT JOIN product_variants v ON v.tenant_id = p.tenant_id AND v.product_id = p.id
  LEFT JOIN storefront_listings l ON l.tenant_id = v.tenant_id AND l.variant_id = v.id
  LEFT JOIN storefront_categories linked
         ON linked.tenant_id = p.tenant_id AND linked.product_category_id = pc.id
  LEFT JOIN LATERAL (
         SELECT s.id FROM storefront_categories s
          WHERE s.tenant_id = p.tenant_id
            AND lower(btrim(s.name)) = lower(btrim(pc.name))
          ORDER BY s.parent_id NULLS FIRST, s.position
          LIMIT 1) named ON true
 WHERE <idIn(p.id, productIds)>
 GROUP BY p.id, p.name, pc.id, pc.name, linked.id, named.id
```

- **The rule of `candidates()`, in one place.** "Active goods, not archived, not listed" is the same rule the single
  dialog's search uses (`listings.service.ts:297`). Keep the two in step; if the rule changes, change both, or move
  it to one SQL fragment both use.
- **`LATERAL … LIMIT 1` for the name match.** Two shop categories may share a name at different levels ("Lip care"
  under Skin care and under Gifts). The sibling index only stops two with one name under the same parent. The top
  level wins, then the first by position, so the answer is the same every time.
- **`lower(btrim(...))`.** "Skin Care " and "skin care" are the same category to a person. Unicode case folding of
  Bangla is not needed: Bangla has no case.
- **Check the column names** (`p.category_id`, `p.type`) against `packages/db/src/schema/products.ts` before
  writing this; the sketch follows `candidates()`, which uses `p.type` and `archived_at`.

Then map each row: `suggestion` is `{ categoryId: linked_id, how: 'remembered' }` when `linked_id` is set, else
`{ categoryId: named_id, how: 'same_name' }` when `named_id` is set, else `null`. Products asked for but not found
(another workspace's id, or deleted) are simply not in the answer.

**Create:**

```ts
createMany(input: z.output<typeof storefrontBulkCreateInputSchema>) {
  return this.withTenant(async (tx) => {
    const shop = await this.settings.find(tx, false);
    if (shop === null) throw notSetUp();

    // 1. Every category named must be this workspace's (RLS hides the others, so "not found")
    const categoryIds = [...new Set(input.items.map((item) => item.categoryId))];
    if (!(await this.categories.allExist(tx, categoryIds))) {
      throw fieldError('storefront_category_invalid', 'items', 'Pick a category.');
    }

    // 2. The variants, read again here (K2): active goods, not listed yet
    const variants = await this.newVariantsOf(tx, input.items.map((item) => item.productId));
    if (variants.length > MAX_BULK_VARIANTS) {
      throw fieldError('too_many', 'items', 'Too many variants in one go.');
    }

    // 3. One draft per variant, in the product's category
    const categoryOf = new Map(input.items.map((item) => [item.productId, item.categoryId]));
    const createdIds: string[] = [];
    for (const variant of variants) {
      const categoryId = categoryOf.get(variant.productId);
      if (categoryId === undefined) continue; // unreachable: newVariantsOf reads only these products
      const id = await this.listings.insertDraft(tx, variant, categoryId);
      if (id !== null) createdIds.push(id);
    }
    const created = createdIds.length;

    // 4. K5: remember the links the member asked for
    await this.categories.rememberLinks(tx, input.remember);

    // 5. One audit row for the call, not one per draft. Nothing made, nothing to log
    const [first] = createdIds;
    if (first !== undefined) {
      await audit(tx, {
        action: 'storefront_listing.bulk_created',
        entityType: 'storefront_listing',
        entityId: first,
        changes: { created, products: input.items.length, listings: createdIds },
      });
    }

    const listed = await this.listedCount(tx, input.items.map((item) => item.productId));
    return { created, skipped: listed - created };
  });
}
```

- **The shop must be set up** (`notSetUp()`, the same as the single create). The products page shows the bar only
  when the shop exists (§ 8.2), but the API is the guard.
- **All or nothing, except clashes.** One transaction: if the category check or the variant limit fails, nothing is
  added. Only a variant listed by someone else in the meantime is skipped (§ 7.2).
- **A loop of inserts, not one multi-row insert.** `freeSlug()` must see the slugs made just before, so "Neem face
  wash · 50 ml" and "Neem face wash · 150 ml" both get a free slug. 500 small inserts in one transaction take well
  under a second.
- **One audit row.** 500 audit rows for one click would bury the log. If the owner wants each listing traceable,
  change it to one `storefront_listing.created` per draft with `bulk: true`; decide before writing.
- **`entityId: first`.** `audit()` takes a `string`, never `null` (`apps/api/src/common/audit/audit.ts:12`). The
  first new listing's id is the row the log links to, and `changes.listings` keeps every id, so a later question
  "how did this draft get here?" can still be answered by a search of the log. `first` is `string | undefined`
  (`noUncheckedIndexedAccess`), and the `if` narrows it to `string`.
- **`skipped`** is "variants of these products in the shop now" minus "made by this call", so it counts both the
  ones listed before and the ones another member listed during the call.
- **The plan's limits:** a listing has no plan limit (`assertWithinLimit()` is not called by the single create
  either), so none here.

`categories.allExist()` is a new small method in `categories.service.ts`: one `SELECT count(*)` with `idIn()`,
compared with the number of distinct ids.

**Remembering links** (`categories.service.ts`):

```ts
async rememberLinks(
  tx: Transaction,
  links: readonly { productCategoryId: string; categoryId: string }[],
): Promise<void> {
  for (const link of links) {
    // The ERP category must be this workspace's: RLS hides another workspace's, so the
    // SELECT finds nothing and the link is refused
    if (!(await this.productCategoryExists(tx, link.productCategoryId))) {
      throw fieldError('product_category_invalid', 'remember', 'Pick a category.');
    }
    // K5: one ERP category points to one shop category. Free it first, then set it
    await tx
      .update(storefrontCategories)
      .set({ productCategoryId: null })
      .where(eq(storefrontCategories.productCategoryId, link.productCategoryId));
    await tx
      .update(storefrontCategories)
      .set({ productCategoryId: link.productCategoryId })
      .where(eq(storefrontCategories.id, link.categoryId));
  }
}
```

- **Free it first.** If "Snacks" was linked to "Sweets" and the member now picks "Chocolates", a plain update would
  hit the unique index. Clearing the old link in the same transaction moves it.
- **No version bump on the category.** The link is a setting of the bulk add, not an edit of the category's name or
  place. If the Shop categories dialog is open in another tab, its save must not be refused for it. That is why the
  update route treats a missing `productCategoryId` as "keep" (below).

**Publish many:**

```ts
publishMany(input: z.output<typeof storefrontBulkPublishInputSchema>) {
  return this.withTenant(async (tx) => {
    const shop = await this.settings.find(tx, false);
    if (shop === null) throw notSetUp();
    // FOR UPDATE: two members clicking at once publish each listing once
    const rows = await this.listings.loadMany(tx, input.items.map((item) => item.id), true);
    const versionOf = new Map(input.items.map((item) => [item.id, item.version]));
    const published: string[] = [];
    const skipped: { id: string; reason: (typeof STOREFRONT_PUBLISH_SKIPS)[number] }[] = [];

    for (const row of rows) {
      if (row.published_at !== null) {
        published.push(row.id); // already so: what they wanted
        continue;
      }
      if (row.version !== versionOf.get(row.id)) {
        skipped.push({ id: row.id, reason: 'changed' });
        continue;
      }
      const blocker = publishBlocker(row);
      if (blocker !== null) {
        skipped.push({ id: row.id, reason: blocker });
        continue;
      }
      await this.listings.markPublished(tx, row.id);
      published.push(row.id);
    }
    // one audit row per listing published, as the single route writes
    return { published, skipped };
  });
}
```

- **`loadMany(…, true)`** is the multi-id form of the existing `load(tx, id, warehouse, lock)`: the same columns,
  `FOR UPDATE`. Ids that are not found (deleted, or another workspace's) are just missing; the answer leaves them
  out, and the page drops them from its selection.
- **`markPublished()`** is the update part of today's `setPublished()` (set `published_at`, bump `version`, audit
  `storefront_listing.published`). Take it out so both routes call it.
- **One audit row per listing** here, unlike the bulk create, because publishing is what shoppers see and the
  single route already writes one each. A support question "when did this go live?" must find it.
- **The shop's cache.** The single publish does nothing extra for the shop's answer cache (it expires within a
  minute); neither does this.

### 7.4 Category create and update

In `categories.service.ts`, the create saves `productCategoryId` after `productCategoryExists()` (refused like
`rememberLinks`) and after freeing an old link. The update does the same, but only when the body names the field:

```ts
// Step 32: an old client sends no productCategoryId; keep the link then (§ 6.5)
if (raw.productCategoryId !== undefined) { … }
```

`raw` is the body before Zod's default filled in `null`. If the controller only has the parsed body, change the
schema to `.optional()` on the update (and keep `.default(null)` on the create) so the service can tell "not sent"
from "none".

### 7.5 Controller

In `storefront-admin.controller.ts`, four handlers, each one line into the bulk service, like the others. Declare
the `bulk-preview`, `bulk` and `publish-many` handlers **before** the `:id` handlers, or check that the router
matches fixed paths first: a `POST /storefront/listings/:id/publish` must never catch `publish-many`, and a `GET
/storefront/listings/:id` route must never read "bulk" as an id (it would answer a 400 for a bad uuid, which hides
the bug).

## 8. App

### 8.1 Row selection in `DataTable` (`packages/ui/src/components/data-table.tsx`)

The table has no selection today. Add it as two optional props, not TanStack's row selection feature: the feature
would add code to every page that shows a table, and the page already has the ids.

```ts
// Step 32: a checkbox column first. The page keeps the selected ids; the table only draws them
selection?: {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  // A row that can't be selected (in the shop already): its box is disabled
  canSelect?: (row: TData) => boolean;
  // The box's accessible name, "Select Neem face wash"
  rowLabel: (row: TData) => string;
};
```

How the table draws it:

- A first `<th>` with a header checkbox labelled "Select all". It selects the rows that are loaded and selectable,
  not every product in the workspace (the list loads 100 at a time). It is `indeterminate` when some are selected.
  `indeterminate` is a DOM property, not an attribute, so set it in a `ref` callback.
- A first `<td>` per row with the row's checkbox. Its `onClick` calls `event.stopPropagation()`. Without it, the
  click also reaches the `<tr>`'s `onClick` and opens the product's page (`data-table.tsx:270`). Its `onKeyDown`
  stops the event too, because the row's `activateOnKey` opens it on Enter and Space, and Space is how a keyboard
  ticks a box.
- The phone cards (`RowCard`, line 414) get the box at the top-left, with the same `stopPropagation`. The card is a
  `role="button"`; a checkbox inside a button-like element is announced badly, so give the card's own label
  `aria-describedby` nothing new and keep the box outside the card's clickable area (a flex row: box, then the
  card).
- `columnCount` (used by the virtual padding rows) grows by one when `selection` is set, or the spacer rows are one
  cell short.
- A selected row gets `bg-brand-soft`, the same as a selected card (CLAUDE.md → Selectable card).

Every other table passes no `selection`, so nothing changes for them.

### 8.2 Products page (`apps/app/src/routes/products.tsx`)

```ts
const canShop = can('storefront.manage');
const shopReady = useQuery({ ...storefrontSettingsQuery(tenantId), enabled: canShop && online });
// The bar and the column only where they can do something (K1)
const shopTools = canShop && online && !archived && shopReady.data !== null;
const [picked, setPicked] = useState<Set<string>>(new Set());
```

- **`!archived`.** An archived product can't be added (the API skips it), so the Archived tab has no boxes.
- **`shopReady.data !== null`.** Before the shop is set up, there is nothing to add to. Check what the settings
  query returns for "not set up" (the Catalog's empty state "Set up the shop first" reads it) and use the same test.
- **Clear the selection when the filter changes.** Keep it with its filter key, the way the page keeps `grown`
  (line 134), instead of an effect that resets it: an effect would render once with a selection the rows no longer
  show.

The Shop column, beside the cost column and built the same way:

```ts
const shopStatus = useQueries({
  queries: chunksOf(summaries?.map((product) => product.id) ?? []).map((ids) => ({
    ...storefrontProductStatusQuery(tenantId, ids),
    enabled: shopTools,
  })),
  combine: combineShopStatus,
});
```

The cell: `In the shop` (`good`, `Store04`) when `published > 0`, `Draft` (neutral, `FileEdit`) when only drafts,
else `—` in `ink-3`. The pill is a `<Link>` to `/storefront/listings/$listingId` with `onClick` that stops the row's
click. Card slot `detail`. Leave the column out when `shopTools` is false, like the cost column without its
permission, so a stock clerk's list does not change at all.

`canSelect` is "not fully in the shop": a product whose status says `published + drafts` covers all its variants
is disabled. The status does not know the variant count, so use the row's `variantCount` (`ProductSummary` has
it).

The bar, above the table, only when `picked.size > 0`:

```tsx
<div role="region" aria-label={t('products.bulk.label')} className="… shadow-md rounded-control …">
  <span className="text-body-sm font-medium">{t('products.bulk.selected', { count: picked.size })}</span>
  <Button variant="link" onClick={() => setPicked(new Set())}>{t('products.bulk.clear')}</Button>
  <Button className="ml-auto" onClick={() => setAdding(true)}>
    <HugeiconsIcon icon={Store04Icon} size={17} strokeWidth={1.5} />
    {t('products.bulk.addToShop')}
  </Button>
</div>
```

It is the page's one primary button while it shows. "New product" stays primary in the header, so while the bar
is open there are two; make the header's "New product" secondary while `picked.size > 0` (CLAUDE.md: one primary
per view).

More than 100 selected: the button stays, and the dialog says "Add up to 100 products at a time" with the first
100 (K4). Do not disable the button with no reason.

### 8.3 The dialog (`apps/app/src/components/add-to-shop-dialog.tsx`, lazy)

Its own lazy chunk (`lazy(() => import(...))`), loaded the first time the bar's button is clicked. The products page
is opened all day by stock clerks who never see it.

Flow:

1. On open, `POST bulk-preview` with the selected ids. While it works, the dialog body is the `role="status"` line
   "Finding shop categories…".
2. The form: a radio group "Match each product's category" (default) / "Put them all in one category" (then one
   category select). Under it, one row per product with `newVariants > 0`: the name, the ERP category in caption
   `ink-3`, and a shop category select (`categoryOptions` of the shop's tree) starting at `suggestion.categoryId`;
   "Matched by name" in caption `ink-3` when `how` is `same_name`. A row with no suggestion has a `warn` caption
   "No shop category matches Snacks" and an empty select, which is required.
3. Under an unmatched row's select, when the product has an ERP category: a checkbox "Remember: Snacks → this
   category", ticked by default. Ticked rows go into `remember`.
4. Products with `newVariants === 0` are one neutral line under the list: "3 are already in the shop", not rows.
5. A neutral document notice: "They are added as drafts. Nothing shows in the shop until it has a photo and a
   price."
6. Footer: Cancel, and "Add 12 drafts" (the sum of `newVariants`), primary, disabled while a required select is
   empty.

The form is React Hook Form with a Zod resolver built from `storefrontBulkCreateInputSchema`, so the browser and
the API refuse the same things. On success: the toast "12 drafts added. Add photos, then show them in the shop."
with an "Open drafts" action to `/storefront/listings?status=draft`, clear the selection, and invalidate the status
queries (`['storefront', tenantId]` prefix) so the column changes at once.

On `too_many`, `storefront_category_invalid` or `storefront_not_set_up`, show the error text at the top of the
dialog (they name no single box).

### 8.4 Catalog's Drafts (`apps/app/src/routes/storefront-catalog.tsx`)

- **What it still needs** comes from the summary the list already has: `image === null` → "Needs a photo",
  `price === null` → "Needs a price", else "Ready to show" (`good`, `CheckmarkCircle02`); the two `warn` pills use
  `Alert02`. No API change. A new column "Before it can show", shown on the Drafts tab only.
- **Row actions:** "Add photo" (secondary `sm`, `ImageAdd01`) opens the file picker; it runs the same upload and
  image job as the editor's photo card (`storefront_image` upload, then a 2-second ask until ready), then saves the
  listing with the photo added (`GET` the listing, append, `PUT` with its version) and the alt text set to the
  listing's name. "Set price" opens the editor at its price card. Both stop the row's click.
- **Selection:** the same `DataTable` selection, on the Drafts tab only. The bar says "4 selected · 2 ready · 2 need
  a photo" and its button "Show 2 in the shop" counts only the ready ones; with none ready it is disabled with
  "None of these has a photo and a price yet" beside it.
- **After the call:** the toast "2 shown in the shop. 2 still need a photo." (or "…changed since you opened the
  list" for `changed`). The published ones leave the Drafts tab; the skipped ones stay selected, so after adding a
  photo the member clicks again.

### 8.5 Listing editor (`apps/app/src/routes/storefront-listing.tsx`)

"Show in the shop" is disabled while the saved listing has no photo or no price, with a 13px `warn` line "Add a
photo first" / "Set a price first" beside it (the same words as the API's errors). Use `publishBlocker()`'s rule on
the saved values, not the form's: a photo added but not saved is not in the shop's data yet. The existing "Save your
changes first…" rule stays and wins when both apply.

### 8.6 Shop categories (`apps/app/src/routes/storefront-categories.tsx`)

The category dialog gets a "Fills from" select (optional, `FolderLibrary`): "None" first, then the ERP's product
categories (`productCategoriesQuery`), with the hint "A bulk Add to shop puts this category's products here." A
category with a link shows "From Snacks" in caption `ink-3` on its row. The Appearance chunk budget does not apply
here, but check the categories route's chunk in `pnpm test:bundle-size`.

## 9. Words

New keys in `en.ts` first, then `bn.ts` (the type check fails without them):

| Key | English |
|---|---|
| `products.bulk.label` | Selected products |
| `products.bulk.selected` | {{count}} selected |
| `products.bulk.clear` | Clear |
| `products.bulk.addToShop` | Add to shop |
| `products.columns.shop` | Shop |
| `products.shop.published` | In the shop |
| `products.shop.draft` | Draft |
| `storefront.bulk.title` | Add {{count}} products to the shop |
| `storefront.bulk.description` | They are added as drafts. Nothing shows in the shop until it has a photo and a price. |
| `storefront.bulk.matchEach` | Match each product's category |
| `storefront.bulk.oneCategory` | Put them all in one category |
| `storefront.bulk.byName` | Matched by name |
| `storefront.bulk.noMatch` | No shop category matches {{name}} |
| `storefront.bulk.remember` | Remember: {{from}} → this category |
| `storefront.bulk.alreadyIn` | {{count}} are already in the shop |
| `storefront.bulk.tooMany` | Add up to 100 products at a time. The first 100 are here. |
| `storefront.bulk.submit` | Add {{count}} drafts |
| `storefront.bulk.done` | {{count}} drafts added. Add photos, then show them in the shop. |
| `storefront.bulk.openDrafts` | Open drafts |
| `storefront.listings.needs.photo` | Needs a photo |
| `storefront.listings.needs.price` | Needs a price |
| `storefront.listings.needs.ready` | Ready to show |
| `storefront.listings.publishMany` | Show {{count}} in the shop |
| `storefront.listings.publishedMany` | {{published}} shown in the shop. {{skipped}} still need a photo. |
| `errors.too_many` | Too many at once. Pick fewer and try again. |

Use i18next's plural forms (`_one` / `_other`) where a count is in the sentence.

## 10. Tests

API (`apps/api/src/storefront/admin/listings-bulk.int.spec.ts`, its own workspace per test):

- bulk add makes one draft per active goods variant; an archived variant, a service and a listed variant are
  skipped and counted;
- the suggestion: a remembered link beats a name match; the name match ignores case and spaces and prefers the top
  level; no match is `null`;
- `remember` moves a link from one shop category to another without a unique error;
- a category or a product category of another workspace is refused (tenant leak spec,
  `listings-bulk.tenant-leak.int.spec.ts`);
- 101 products, or more than 500 variants, is `too_many` and adds nothing;
- publish-many publishes the ready ones and skips `needs_photo`, `needs_price`, `archived` and `changed`; a second
  call is all "published";
- the single publish still answers its three 409s (the existing spec, unchanged);
- the plan gate: in a workspace without `feature.storefront`, both bulk writes are 403 `plan_feature_missing`, the
  two reads are 200.

Contracts: `gating.spec.ts` passes with the two routes in the list.

App e2e (`apps/app/e2e/storefront-bulk-add.e2e.ts`, mock mode): select 3 products, the bar appears, the dialog
suggests categories, an unmatched one blocks the button until picked, the toast's "Open drafts" lands on Drafts;
there, select 4, the button says "Show 2", the toast says 2 skipped. Offline: no boxes, no Shop column. A role
without `storefront.manage`: the products list looks as before.

The mock (`apps/app/src/mocks/storefront-data.ts`) needs the four routes, with the same skip rules as the API.

## 11. Break it on purpose

Before calling the step done, try these by hand on the dev stack and see each one refused or handled:

1. Open the dialog, then archive one of the products in another tab, then click Add: the toast's skipped count
   includes it, nothing fails.
2. Remove the only photo of a draft in another tab, then "Show in the shop" from the Drafts list opened before: it
   is skipped as `changed`.
3. Send `publish-many` by hand with a listing with no photo and a wrong version: skipped, and the table's check is
   never reached.
4. Click a row's checkbox with the keyboard (Space): it ticks, it does not open the product.
5. Select 150 products: the dialog takes 100 and says so.

## 12. Checks (CLAUDE.md rule 8)

Run here: `pnpm typecheck`, the unit tests, `pnpm format`, the two new integration specs and the new e2e file by
name, `pnpm test:bundle-size` (the products page must not grow by the dialog), OpenAPI and boundaries, and
`pnpm db:migrate`. Left to CI: lint, the full integration and tenant-leak suites, every e2e suite, the build. The
Classic guard is not needed: nothing in `apps/shop` changes.

## 13. Open points

- Closed: one audit row per bulk add, with every draft's id (§ 7.3). Publishing many writes one per listing.
- Later, not in this step: a photo on the ERP product itself, so the shop, the POS tiles and printed documents could
  share it. Today the ERP's product has no image field, so every photo lives on the listing.

## 14. As built (2026-12-13)

### 14.1 What differs from the design above

| Where | Built | Why |
|---|---|---|
| § 4, § 7.3, § 7.5 | The API files are `bulk.service.ts` and `storefront-bulk.controller.ts`. `publishMany()` is in `listings.service.ts`. | A controller of its own keeps the long one as it was. Publishing many uses the private parts of the single publish, so it sits beside it. |
| § 5 | The foreign key is on `(tenant_id, product_category_id)`, with `ON DELETE SET NULL (product_category_id)`, written by hand in the SQL. | The database itself then refuses another workspace's category, not only the API. Drizzle cannot write a column list after `SET NULL`, and a plain one would also clear `tenant_id`. |
| § 6.1 | The status counts only variants that are not archived. | Its two numbers are compared with the product's own variant count, which leaves archived ones out. |
| § 6.2 | The preview is a POST that changes nothing, so a read-only workspace gets 423 for it. | 100 ids do not fit well in an address. A read-only workspace could not add the drafts anyway. |
| § 6.4 | A listing's summary has its `version`. | The Drafts tab must send the version it showed. |
| § 7.3 | `publishMany()` locks the rows in the order of their ids. | Two members who show overlapping lists wait for each other instead of a deadlock. |
| § 7.4 | The category form sends the link only when the member changed it. | A bulk add may have remembered a link while the form was open. That changes no version, so the form's save would silently undo it. |
| § 8.2 | The Shop column is right after the product, not beside the cost. The name has a least width. | On a 1280px screen the last columns are scrolled out of view, and the names were cut to "Kids polo …", all alike. |
| § 8.2 | The bar is sticky at the bottom (`SelectionBar`). | Above the table, the first tick would push every row down under the pointer. |
| § 8.3 | The dialog uses plain state and a segmented control ("Match each product" / "One for all"), with the rules in `lib/bulk-add.ts`. | The rows depend on each other: two "Snacks" products share one "Remember". Plain functions are easy to test. |
| § 8.3 | "Remember" shows only when it takes no link away. | A shop category holds one link (K5). Without this, two product categories sent to one shop category would fight over it. |
| § 8.4 | A draft that needs both a photo and a price shows both pills. The "Changed" day is not on the Drafts tab. | One pill would hide the second problem until the first was solved. The day's place is needed for the row's buttons. |

### 14.2 A bug found on the way

The products list asks for 100 more rows when its end comes into view. While the device was still reading them, the
page asked again on every render, and each ask started the read over: one scroll could grow the list by thousands
of rows. "Select every product shown" would have ticked them all. The page now waits for the rows it asked for
(`arrived` in `products.tsx`). `customers.tsx` has the same code and is not changed here.

### 14.3 A limit to know

One shop category remembers one product category. If "Snacks" and "Biscuits" should both go to "Dry food", only one
can be remembered; the other is picked in the dialog each time. Lifting this needs a table of links in place of the
column.

### 14.4 Checks

Ran here: the type check, all unit tests, `pnpm format`, the two new API specs and `storefront-admin`'s two, the new
`storefront-bulk-add.e2e.ts` with the other app e2e files that open these pages, bundle size, OpenAPI and boundaries.

From § 11, these are covered by the tests above: 2 and 3 (`changed` and `needs_photo`, in the API spec), 4 (Space) and
5 (over 100 products). Number 1 (a product archived while the dialog is open) was not tried by hand.

Not run here: `pnpm db:migrate` on the dev database (this machine has no `.env`; the migration ran in the API specs'
own databases). Left to CI: lint, the full integration and tenant-leak suites, the other e2e suites and the build.
