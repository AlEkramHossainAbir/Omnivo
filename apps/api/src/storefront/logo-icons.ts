import { Inject, Injectable, Logger } from '@nestjs/common';
import { attachments, type Db, storefrontImages, storefrontSettings } from '@omnivo/db';
import { and, eq, isNotNull } from 'drizzle-orm';

import { getTenantId, runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { RELAY_DB, WITH_TENANT } from '../infra/tokens.js';
import { StorageService } from '../storage/storage.service.js';
import { makeShopIcon } from './image-files.js';
import { shopIconKey } from './media.js';

// The same as the image job's files: a picture's id never gets other content
const IMMUTABLE = 'public, max-age=31536000, immutable';

// Shop favicons: makes the square icon.png of every shop logo that has none yet. A logo uploaded
// before the image job made icons has none, and the shop's favicon then points to a missing file.
// The worker runs it once at start-up (JobRunner), never on a request, and it costs one HEAD per
// logo when there is nothing to do. Two halves on two roles, like the domains' check:
// 1. as omnivo_worker (RELAY_DB): which workspaces have a logo, and its picture's id. Migration
//    0121 lets it read those two columns of a shop with a logo, nothing else
// 2. as omnivo_app, inside that workspace: the original's storage key, then the icon
// Provided by WorkerModule only.
@Injectable()
export class LogoIcons {
  private readonly logger = new Logger(LogoIcons.name);

  constructor(
    @Inject(RELAY_DB) private readonly relayDb: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly storage: StorageService,
  ) {}

  // The number of icons made
  async run(): Promise<number> {
    const logos = await this.relayDb
      .select({ tenantId: storefrontSettings.tenantId, imageId: storefrontSettings.logoImageId })
      .from(storefrontSettings)
      .where(isNotNull(storefrontSettings.logoImageId));

    let made = 0;
    for (const { tenantId, imageId } of logos) {
      // isNotNull in the WHERE does not narrow the column's type for TypeScript
      if (imageId === null) continue;
      try {
        if ((await this.storage.head(shopIconKey(imageId))) !== null) continue;
        if (await runWithTenant(tenantId, () => this.make(imageId))) made += 1;
      } catch (error) {
        // One shop's failure must not stop the others; the next start tries again. Meanwhile the
        // browser shows no icon for that shop, which breaks nothing
        this.logger.warn(`logo icon (tenant ${tenantId}): ${String(error)}`);
      }
    }
    return made;
  }

  // false: the picture is not ready (the image job makes the icon itself when it is), or its
  // original is gone, or it can't be read
  private async make(imageId: string): Promise<boolean> {
    const [picture] = await this.withTenant((tx) =>
      tx
        .select({ status: storefrontImages.status, storageKey: attachments.storageKey })
        .from(storefrontImages)
        .innerJoin(
          attachments,
          and(
            eq(attachments.tenantId, storefrontImages.tenantId),
            eq(attachments.id, storefrontImages.id),
          ),
        )
        .where(and(eq(storefrontImages.tenantId, getTenantId()), eq(storefrontImages.id, imageId))),
    );
    if (picture?.status !== 'ready') return false;
    const original = await this.storage.get(picture.storageKey);
    if (!original) return false;
    const icon = await makeShopIcon(original);
    if (icon === null) return false;
    await this.storage.put(shopIconKey(imageId), icon, 'image/png', IMMUTABLE);
    return true;
  }
}
