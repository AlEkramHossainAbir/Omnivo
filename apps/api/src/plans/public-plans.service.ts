import { Injectable } from '@nestjs/common';
import {
  type PlanSnapshot,
  type PublicPlan,
  type PublicPlanCatalog,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planPreviewTokens, planReleases } from '@omnivo/db';
import { and, desc, eq, gt, sql } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { PlatformDb } from '../platform/platform-db.js';
import { readDraftSnapshot } from './plan-read.js';
import { hashPreviewToken } from './preview-token.js';

// What the pricing page shows of a release: the products on the website, in its order, without
// what only the console and step 24 read (the ids, the entitlements, showOnWebsite)
function publicProducts(snapshot: PlanSnapshot): PublicPlan[] {
  return snapshot.products
    .filter((product) => product.showOnWebsite)
    .map((product) => ({
      code: product.code,
      type: product.type,
      name: product.name,
      audience: product.audience,
      bullets: product.bullets,
      badge: product.badge,
      highlight: product.highlight,
      contactSales: product.contactSales,
      prices: product.prices,
    }));
}

// One answer for a token that is wrong, ended or deleted: telling them apart would help nobody
// but someone guessing
function previewInvalid(): AppError {
  return new AppError(404, 'plan_preview_invalid', 'The preview link is not valid any more.');
}

// Step 23a: the website's side (publicPlans in the contracts, decision 13). No sign-in: the
// prices are on the website for anyone. 23c's website calls it on its server and caches the page.
@Injectable()
export class PublicPlansService {
  constructor(private readonly platformDb: PlatformDb) {}

  // The newest release, as omnivo_public: it may read only a release's number, snapshot and day
  plans(): Promise<PublicPlanCatalog> {
    return this.platformDb.publicRead(async (tx) => {
      const [release] = await tx
        .select({
          number: planReleases.number,
          snapshot: planReleases.snapshot,
          publishedAt: planReleases.publishedAt,
        })
        .from(planReleases)
        .orderBy(desc(planReleases.number))
        .limit(1);
      // Before the first publish: the website hides its pricing section
      if (!release) return { release: null, publishedAt: null, preview: false, products: [] };
      return {
        release: release.number,
        publishedAt: release.publishedAt.toISOString(),
        preview: false,
        products: publicProducts(planSnapshotSchema.parse(release.snapshot)),
      };
    });
  }

  // The draft, as the pricing page would show it once published, for whoever holds a preview
  // token. Read only as omnivo_platform (PlatformDb.previewRead): the draft is closed to
  // omnivo_public, and a public route must never hold the console's right to write
  preview(token: string): Promise<PublicPlanCatalog> {
    return this.platformDb.previewRead(async (tx) => {
      const [found] = await tx
        .select({ id: planPreviewTokens.id })
        .from(planPreviewTokens)
        .where(
          and(
            eq(planPreviewTokens.tokenHash, hashPreviewToken(token)),
            gt(planPreviewTokens.expiresAt, sql`now()`),
          ),
        );
      if (!found) throw previewInvalid();
      const snapshot = await readDraftSnapshot(tx);
      // No release number: the draft is no release yet. preview: true tells the website not to
      // cache the page and to say it is a preview
      return {
        release: null,
        publishedAt: null,
        preview: true,
        products: publicProducts(snapshot),
      };
    });
  }
}
