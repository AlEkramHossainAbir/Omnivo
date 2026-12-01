import { Injectable } from '@nestjs/common';
import {
  PLAN_PREVIEW_MINUTES,
  type PlanDraft,
  type PlanPreviewLink,
  type PlanRelease,
  type PlanReleasePage,
  type planReleaseQuerySchema,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PublishPlansInput,
  type RestorePlanReleaseInput,
} from '@omnivo/contracts';
import { planPreviewTokens, planProducts, planReleases } from '@omnivo/db';
import { and, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import { z } from 'zod';

import { created } from '../common/audit/audit.js';
import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
import { AppError, notFound } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { WebsitePurgeQueue } from '../website/website-purge-queue.js';
import { planChanges } from './plan-changes.js';
import { lockDraft } from './plan-draft-lock.js';
import { readDraftSnapshot, readRelease, readReleaseSummaries } from './plan-read.js';
import { newPreviewToken } from './preview-token.js';

type ReleaseQuery = z.output<typeof planReleaseQuerySchema>;

// [number]: newest first. The number is unique and only goes up, so it alone is a full keyset
const cursorSchema = z.tuple([z.number().int().min(1)]);

function conflict(): AppError {
  return new AppError(
    409,
    'plan_release_conflict',
    'Someone published after this page was loaded. Reload it and publish again.',
  );
}

function unchanged(): AppError {
  return new AppError(409, 'plan_release_unchanged', 'The website shows this already.');
}

// The release's two guards in the person's words. The draft's lock makes both unreachable from
// this API (the second publisher waits, then fails the basedOn check below), so they are the
// net under it: a publish made another way, or a lock that a later change forgets to take
function mapped(error: unknown): unknown {
  if (
    isUniqueViolation(error, 'plan_releases_number_key') ||
    isCheckViolation(error, 'plan_releases_number_next')
  ) {
    return conflict();
  }
  return error;
}

// Step 23a: the draft as a whole, its preview, and the releases (adminPlanReleases in the
// contracts). Publish and restore make a release; nothing here changes a product's fields.
@Injectable()
export class PlanReleasesService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly website: WebsitePurgeQueue,
  ) {}

  // The draft as Publish would copy it, the release on the website now, and what would change
  draft(): Promise<PlanDraft> {
    return this.platformDb.staff(
      async (tx) => {
        const live = await readRelease(tx);
        const snapshot = await readDraftSnapshot(tx);
        return {
          live: live?.summary ?? null,
          snapshot,
          changes: planChanges(live?.snapshot ?? null, snapshot),
        };
      },
      { readOnly: true },
    );
  }

  // A link that lets the website draw the draft for PLAN_PREVIEW_MINUTES (public-plans.service
  // .ts). The ended links are deleted here, so the table holds only the few that still work
  previewLink(): Promise<PlanPreviewLink> {
    return this.platformDb.staff(async (tx) => {
      await tx.delete(planPreviewTokens).where(lte(planPreviewTokens.expiresAt, sql`now()`));

      const { token, hash } = newPreviewToken();
      // The database's clock for both days, so expires_at > created_at holds exactly
      const [row] = await tx
        .insert(planPreviewTokens)
        .values({
          tokenHash: hash,
          expiresAt: sql`now() + make_interval(mins => ${PLAN_PREVIEW_MINUTES})`,
          createdBy: currentStaffId(),
        })
        .returning({ id: planPreviewTokens.id, expiresAt: planPreviewTokens.expiresAt });
      if (!row) throw new Error('The preview token insert returned no row');

      const expiresAt = row.expiresAt.toISOString();
      // Never the token itself: the log is read by more people than may open a preview
      await platformAudit(tx, {
        action: 'plan_preview.created',
        entityType: 'plan_preview',
        entityId: row.id,
        changes: created({ expiresAt }),
      });
      return { token, expiresAt };
    });
  }

  listReleases(query: ReleaseQuery): Promise<PlanReleasePage> {
    const cursor = decodeCursor(query.cursor, cursorSchema);
    return this.platformDb.staff(
      async (tx) => {
        const rows = await readReleaseSummaries(
          tx,
          cursor === undefined ? undefined : lt(planReleases.number, cursor[0]),
          query.limit + 1,
        );
        return toPage(rows, query.limit, (last) => [last.number]);
      },
      { readOnly: true },
    );
  }

  getRelease(id: string): Promise<PlanRelease> {
    return this.platformDb.staff(
      async (tx) => {
        const release = await readRelease(tx, id);
        if (!release) throw notFound('Plan release');
        return { ...release.summary, snapshot: release.snapshot };
      },
      { readOnly: true },
    );
  }

  // The draft, whole, as the next release (decision 3). Step 23c: once it has committed, the
  // website's page is cleared from the CDN, so the new prices show within seconds
  async publish(input: PublishPlansInput): Promise<PlanReleaseSummary> {
    const published = await this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const live = await readRelease(tx);
      checkBasedOn(live?.summary.number ?? null, input.basedOn);

      const snapshot = await readDraftSnapshot(tx);
      if (planChanges(live?.snapshot ?? null, snapshot).length === 0) throw unchanged();

      const release = await insertRelease(tx, {
        number: (live?.summary.number ?? 0) + 1,
        snapshot,
        note: input.note,
        restoredFrom: null,
      });
      // From now on these products' codes are fixed: the website's links name them. Only the
      // ones no release had before: released_at keeps the first day (0091's guard)
      const ids = snapshot.products.map((product) => product.id);
      if (ids.length > 0) {
        await tx
          .update(planProducts)
          .set({ releasedAt: new Date(release.publishedAt) })
          .where(and(inArray(planProducts.id, ids), isNull(planProducts.releasedAt)));
      }

      await platformAudit(tx, {
        action: 'plan_release.published',
        entityType: 'plan_release',
        entityId: release.id,
        changes: created({
          number: release.number,
          products: release.products,
          note: release.note,
        }),
      });
      return release;
    });
    await this.website.released(published.number);
    return published;
  }

  // An earlier release's snapshot again, as the next release. The draft does not change: the
  // console then shows the draft's own changes against the release put back
  async restore(id: string, input: RestorePlanReleaseInput): Promise<PlanReleaseSummary> {
    const restored = await this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const target = await readRelease(tx, id);
      if (!target) throw notFound('Plan release');
      const live = await readRelease(tx);
      checkBasedOn(live?.summary.number ?? null, input.basedOn);
      // The one on the website, or one that shows the same: a new number for no change would
      // only make the list longer
      if (live && planChanges(live.snapshot, target.snapshot).length === 0) throw unchanged();

      // No released_at to set: every product in it was in a release already, this one
      const release = await insertRelease(tx, {
        number: (live?.summary.number ?? 0) + 1,
        snapshot: target.snapshot,
        note: input.note,
        restoredFrom: target.summary.number,
      });

      await platformAudit(tx, {
        action: 'plan_release.restored',
        entityType: 'plan_release',
        entityId: release.id,
        changes: created({
          number: release.number,
          restoredFrom: target.summary.number,
          products: release.products,
          note: release.note,
        }),
      });
      return release;
    });
    // As after a publish: the website shows the release put back within seconds
    await this.website.released(restored.number);
    return restored;
  }
}

// The release the person saw is still the one on the website. Two people looking at the same
// draft: the first publishes, the second's Publish is refused instead of publishing over a
// release they never saw. Under the draft's lock, so nobody can publish between this check and
// the insert
function checkBasedOn(liveNumber: number | null, basedOn: number | null): void {
  if (liveNumber !== basedOn) throw conflict();
}

async function insertRelease(
  tx: Transaction,
  values: {
    number: number;
    snapshot: PlanSnapshot;
    note: string | null;
    restoredFrom: number | null;
  },
): Promise<PlanReleaseSummary> {
  try {
    const [row] = await tx
      .insert(planReleases)
      .values({ ...values, publishedBy: currentStaffId() })
      .returning({ id: planReleases.id });
    if (!row) throw new Error('The release insert returned no row');
    // Read back with the publisher's name, as the list shows it
    const release = await readRelease(tx, row.id);
    if (!release) throw new Error('The new release cannot be read back');
    return release.summary;
  } catch (error) {
    throw mapped(error);
  }
}
