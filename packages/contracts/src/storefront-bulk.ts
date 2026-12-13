import { z } from 'zod';

import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';

// Step 32: many products into the shop at once, as drafts, and many drafts shown at once. Its own
// file, kept out of storefront-admin.ts: the products page asks the status route, and it must not
// load every storefront schema for one column

// Decision K4: one call takes this many products, and this many new variants of them
export const MAX_BULK_PRODUCTS = 100;
export const MAX_BULK_VARIANTS = 500;

const productIdsSchema = z
  .array(z.uuid())
  .min(1, errorCode('required'))
  .max(MAX_BULK_PRODUCTS, errorCode('too_many'));

// The products list's Shop column: up to 100 product ids in the address, like /product-costs
export const storefrontProductStatusQuerySchema = z.object({
  ids: z
    .string()
    .transform((value) => value.split(','))
    .pipe(productIdsSchema),
});

// One row per product with at least one listing. A product with none is left out, and the column
// shows a dash. Only listings of variants that are not archived count, so the two numbers can be
// compared with the product's own variant count
export const storefrontProductStatusSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      // Listings of its variants in the shop, and the ones still drafts
      published: z.number().int(),
      drafts: z.number().int(),
      // The listing the pill opens: one that is in the shop, else the oldest draft
      listingId: z.uuid(),
    }),
  ),
});
export type StorefrontProductStatus = z.infer<
  typeof storefrontProductStatusSchema
>['items'][number];

// The dialog's first question: what adding these would do. A POST for its body (100 ids are 3,700
// characters), though it changes nothing
export const storefrontBulkPreviewInputSchema = z.object({ productIds: productIdsSchema });

// How a shop category was found (K6): the link a member saved, else a category of the same name
export const STOREFRONT_SUGGESTIONS = ['remembered', 'same_name'] as const;

export const storefrontBulkPreviewSchema = z.object({
  items: z.array(
    z.object({
      productId: z.uuid(),
      name: z.string(),
      // The ERP's category, for "No shop category matches Snacks"; null = the product has none
      productCategory: z.object({ id: z.uuid(), name: z.string() }).nullable(),
      // Variants a call would add now: active goods, not in the shop yet. 0 is in the answer too,
      // so the dialog can say "already in the shop" where a product would otherwise vanish
      newVariants: z.number().int(),
      // Variants with a listing already, drafts too
      listedVariants: z.number().int(),
      suggestion: z
        .object({ categoryId: z.uuid(), how: z.enum(STOREFRONT_SUGGESTIONS) })
        .nullable(),
    }),
  ),
});
export type StorefrontBulkPreview = z.infer<typeof storefrontBulkPreviewSchema>;
export type StorefrontBulkPreviewItem = StorefrontBulkPreview['items'][number];

// The products, never their variants: the API reads the variants again in its own transaction, so
// one archived or listed since the preview is simply left out
export const storefrontBulkCreateInputSchema = z.object({
  items: z
    .array(z.object({ productId: z.uuid(), categoryId: z.uuid(errorCode('required')) }))
    .min(1, errorCode('required'))
    .max(MAX_BULK_PRODUCTS, errorCode('too_many')),
  // K5: the links to save, from the dialog's "Remember" boxes
  remember: z
    .array(z.object({ productCategoryId: z.uuid(), categoryId: z.uuid() }))
    .max(MAX_BULK_PRODUCTS, errorCode('too_many'))
    .default([]),
});
export type StorefrontBulkCreateInput = z.output<typeof storefrontBulkCreateInputSchema>;

export const storefrontBulkCreateSchema = z.object({
  created: z.number().int(),
  // Variants of these products that were in the shop already
  skipped: z.number().int(),
});
export type StorefrontBulkCreated = z.infer<typeof storefrontBulkCreateSchema>;

// Each with the version the list showed: a listing changed since is skipped, not shown on the word
// of an old page
export const storefrontBulkPublishInputSchema = z.object({
  items: z
    .array(z.object({ id: z.uuid(), version: versionSchema }))
    .min(1, errorCode('required'))
    .max(MAX_BULK_PRODUCTS, errorCode('too_many')),
});
export type StorefrontBulkPublishInput = z.output<typeof storefrontBulkPublishInputSchema>;

// Why a draft was left out (K7): the call shows the ready ones and says this about the others
export const STOREFRONT_PUBLISH_SKIPS = [
  'needs_photo',
  'needs_price',
  // The product or its variant is archived in the ERP
  'archived',
  // Someone saved it since the list was read
  'changed',
] as const;
export type StorefrontPublishSkip = (typeof STOREFRONT_PUBLISH_SKIPS)[number];

// A listing that was in the shop already is in `published`: it is what the member wanted. One that
// is gone (deleted) is in neither
export const storefrontBulkPublishSchema = z.object({
  published: z.array(z.uuid()),
  skipped: z.array(z.object({ id: z.uuid(), reason: z.enum(STOREFRONT_PUBLISH_SKIPS) })),
});
export type StorefrontBulkPublished = z.infer<typeof storefrontBulkPublishSchema>;

export const storefrontBulkRoutes = {
  productStatus: defineRoute({
    method: 'GET',
    path: '/storefront/product-status',
    summary: 'Which of up to 100 products have listings in the shop',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    query: storefrontProductStatusQuerySchema,
    response: storefrontProductStatusSchema,
  }),
  previewListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/bulk-preview',
    summary: 'What adding these products to the shop would do, with a shop category for each',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: storefrontBulkPreviewInputSchema,
    response: storefrontBulkPreviewSchema,
  }),
  createListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/bulk',
    summary: 'Put every new variant of up to 100 products in the shop as drafts',
    auth: 'bearer',
    permission: 'storefront.manage',
    // Not 201: it may add nothing (every variant listed already), and it answers counts
    status: 200,
    body: storefrontBulkCreateInputSchema,
    response: storefrontBulkCreateSchema,
  }),
  publishListings: defineRoute({
    method: 'POST',
    path: '/storefront/listings/publish-many',
    summary: 'Show up to 100 drafts in the shop; the ones not ready are skipped with the reason',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: storefrontBulkPublishInputSchema,
    response: storefrontBulkPublishSchema,
  }),
} as const;
