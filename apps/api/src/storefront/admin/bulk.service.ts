import { Inject, Injectable } from '@nestjs/common';
import {
  MAX_BULK_VARIANTS,
  type StorefrontBulkCreated,
  type StorefrontBulkCreateInput,
  type StorefrontBulkPreviewItem,
  type StorefrontProductStatus,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import { audit, created } from '../../common/audit/audit.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { AppError } from '../../common/http/app-error.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../../infra/tokens.js';
import { idIn } from '../listing-sql.js';
import { slugTaken, StorefrontCategoriesService } from './categories.service.js';
import { type ListableVariant, StorefrontListingsService } from './listings.service.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

// Step 32: "Add to shop" for many products at once. It makes the same drafts as the single add
// (StorefrontListingsService.insertDraft), so nothing shows in the shop until each has a photo and
// a price. Showing many at once is in the listings' service, beside the single publish
@Injectable()
export class StorefrontBulkService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly settings: StorefrontSettingsService,
    private readonly categories: StorefrontCategoriesService,
    private readonly listings: StorefrontListingsService,
  ) {}

  // The products list's Shop column. Only variants that are not archived count, as the product's
  // own variant count does
  productStatus(ids: readonly string[]): Promise<StorefrontProductStatus[]> {
    return this.withTenant(async (tx) => {
      // coerce: count(*) is a bigint, which the driver answers as a string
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
                   (array_agg(l.id ORDER BY l.published_at NULLS LAST, l.created_at, l.id))[1]::text
                     AS listing_id
              FROM storefront_listings l
              JOIN product_variants v ON v.tenant_id = l.tenant_id AND v.id = l.variant_id
             WHERE l.tenant_id = ${getTenantId()}::uuid AND ${idIn(sql`l.product_id`, ids)}
               -- Step 43: a bulk add makes base unit listings, so the column counts those. A product
               -- whose only listing is a pack can still be added
               AND v.archived_at IS NULL AND l.unit_id IS NULL
             GROUP BY l.product_id`),
        );
      return rows.map((row) => ({
        id: row.id,
        published: row.published,
        drafts: row.drafts,
        listingId: row.listing_id,
      }));
    });
  }

  // What adding these would do, and the shop category for each (K6): the remembered link, else a
  // shop category of the same name, else none. A product of another workspace is not in the answer
  preview(ids: readonly string[]): Promise<StorefrontBulkPreviewItem[]> {
    return this.withTenant(async (tx) => {
      const rows = z
        .array(
          z.object({
            product_id: z.uuid(),
            name: z.string(),
            product_category_id: z.uuid().nullable(),
            product_category_name: z.string().nullable(),
            new_variants: z.coerce.number().int(),
            listed_variants: z.coerce.number().int(),
            linked_id: z.uuid().nullable(),
            named_id: z.uuid().nullable(),
          }),
        )
        .parse(
          await tx.execute(sql`
            SELECT p.id::text AS product_id, p.name,
                   pc.id::text AS product_category_id, pc.name AS product_category_name,
                   n.new_variants, n.listed_variants,
                   linked.id::text AS linked_id, named.id::text AS named_id
              FROM products p
              LEFT JOIN product_categories pc ON pc.tenant_id = p.tenant_id AND pc.id = p.category_id
              -- "New" is what newVariants() would take: the two must agree, or the dialog's "Add 12
              -- drafts" makes another number
              CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE l.id IS NULL AND p.type = 'goods'
                                          AND p.archived_at IS NULL AND v.archived_at IS NULL)
                         AS new_variants,
                       count(l.id) AS listed_variants
                  FROM product_variants v
                  LEFT JOIN storefront_listings l
                    ON l.tenant_id = v.tenant_id AND l.variant_id = v.id AND l.unit_id IS NULL
                 WHERE v.tenant_id = p.tenant_id AND v.product_id = p.id) n
              -- At most one row: the partial unique index
              LEFT JOIN storefront_categories linked
                ON linked.tenant_id = p.tenant_id AND linked.product_category_id = pc.id
              -- Two shop categories may have one name under different parents; the top one wins, then
              -- the menu's order, then the id, so the answer is the same every time
              LEFT JOIN LATERAL (
                SELECT s.id FROM storefront_categories s
                 WHERE s.tenant_id = p.tenant_id AND lower(btrim(s.name)) = lower(btrim(pc.name))
                 ORDER BY s.parent_id IS NOT NULL, s.position, s.id
                 LIMIT 1) named ON true
             WHERE p.tenant_id = ${getTenantId()}::uuid AND ${idIn(sql`p.id`, ids)}
             ORDER BY lower(p.name), p.id`),
        );
      return rows.map((row) => ({
        productId: row.product_id,
        name: row.name,
        productCategory:
          row.product_category_id === null || row.product_category_name === null
            ? null
            : { id: row.product_category_id, name: row.product_category_name },
        newVariants: row.new_variants,
        listedVariants: row.listed_variants,
        suggestion:
          row.linked_id !== null
            ? { categoryId: row.linked_id, how: 'remembered' }
            : row.named_id !== null
              ? { categoryId: row.named_id, how: 'same_name' }
              : null,
      }));
    });
  }

  // All or nothing, but for a variant listed meanwhile, which is skipped and counted (K2, K4)
  async create(input: StorefrontBulkCreateInput): Promise<StorefrontBulkCreated> {
    try {
      return await this.withTenant(async (tx) => {
        const shop = await this.settings.find(tx, false);
        if (shop === null) throw notSetUp();
        const asked = [
          ...input.items.map((item) => item.categoryId),
          ...input.remember.map((link) => link.categoryId),
        ];
        if (!(await this.categories.allExist(tx, asked))) {
          throw new AppError(409, 'storefront_category_invalid', 'Pick a category.', {
            fieldErrors: { items: ['storefront_category_invalid'] },
          });
        }

        // A product sent twice keeps its last category, as the Map does
        const categoryOf = new Map(input.items.map((item) => [item.productId, item.categoryId]));
        const productIds = [...categoryOf.keys()];
        const variants = await this.newVariants(tx, productIds);
        if (variants.length > MAX_BULK_VARIANTS) {
          throw new AppError(409, 'too_many', 'Too many new variants for one call.', {
            fieldErrors: { items: ['too_many'] },
          });
        }

        // One by one, not one insert of many rows: each looks for a free link among the ones made
        // just before it ("neem-face-wash", "neem-face-wash-2")
        const listings: string[] = [];
        for (const variant of variants) {
          const categoryId = categoryOf.get(variant.productId);
          if (categoryId === undefined) continue;
          const id = await this.listings.insertDraft(tx, variant, categoryId);
          if (id !== null) listings.push(id);
        }
        await this.categories.rememberLinks(tx, input.remember);

        // One row for the click, not one per draft: 500 of them would bury the log. Nothing made,
        // nothing to log
        const [first] = listings;
        if (first !== undefined) {
          await audit(tx, {
            action: 'storefront_listing.bulk_created',
            entityType: 'storefront_listing',
            entityId: first,
            changes: created({
              products: productIds.length,
              drafts: listings.length,
              // Every id, so "how did this draft get here?" has an answer in the log
              listingIds: listings.join(', '),
            }),
          });
        }
        return {
          created: listings.length,
          skipped: (await this.listedCount(tx, productIds)) - listings.length,
        };
      });
    } catch (error) {
      // Another member's add took the same link at the same moment: nothing was added, and a second
      // click finds a free one
      if (isUniqueViolation(error, 'storefront_listings_slug_idx')) throw slugTaken();
      throw error;
    }
  }

  // The variants a bulk add takes: the single add's rule (active goods, not archived, not listed),
  // read in the call's own transaction. In the products' order, and the sizes in theirs
  private async newVariants(
    tx: Transaction,
    productIds: readonly string[],
  ): Promise<ListableVariant[]> {
    const rows = z
      .array(
        z.object({
          id: z.uuid(),
          product_id: z.uuid(),
          product_name: z.string(),
          option_values: z.array(z.string()),
          sku: z.string(),
        }),
      )
      .parse(
        await tx.execute(sql`
          SELECT v.id::text, p.id::text AS product_id, p.name AS product_name, v.option_values, v.sku
            FROM product_variants v
            JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
           WHERE v.tenant_id = ${getTenantId()}::uuid AND ${idIn(sql`p.id`, productIds)}
             AND p.type = 'goods' AND p.archived_at IS NULL AND v.archived_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM storefront_listings l
                              WHERE l.tenant_id = v.tenant_id AND l.variant_id = v.id
                                AND l.unit_id IS NULL)
           ORDER BY lower(p.name), p.id, v.position, v.id
           LIMIT ${MAX_BULK_VARIANTS + 1}`),
      );
    return rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      optionValues: row.option_values,
      sku: row.sku,
    }));
  }

  private async listedCount(tx: Transaction, productIds: readonly string[]): Promise<number> {
    const [row] = z.array(z.object({ total: z.coerce.number().int() })).parse(
      await tx.execute(sql`
        SELECT count(*) AS total FROM storefront_listings l
         WHERE l.tenant_id = ${getTenantId()}::uuid AND ${idIn(sql`l.product_id`, productIds)}
           AND l.unit_id IS NULL`),
    );
    return row?.total ?? 0;
  }
}
