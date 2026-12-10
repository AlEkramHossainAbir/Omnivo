import { Inject, Injectable, Logger } from '@nestjs/common';

import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import type { CustomHostnames } from '../../domains/custom-hostnames.js';
import { CUSTOM_HOSTNAMES } from '../../infra/tokens.js';

// Step 29f: a removed domain's custom hostname, deleted at Cloudflare by its id. The row is gone
// already (the shop stopped answering on the name at the remove's commit), so this only tidies
// the zone. One already gone is done (custom-hostnames.ts).
// If another shop added the same name in the meantime and its job found this hostname by the name
// and kept it, this deletes it from under that shop: its next check finds none and makes it again,
// within 5 minutes. Rare, and it heals by itself, so no lock across workspaces for it
@Injectable()
export class DomainRemoveHandler implements EventHandler<'storefront.domain_removed'> {
  private readonly logger = new Logger(DomainRemoveHandler.name);

  constructor(@Inject(CUSTOM_HOSTNAMES) private readonly hostnames: CustomHostnames | null) {}

  async handle(event: OutboxEvent<'storefront.domain_removed'>): Promise<void> {
    if (this.hostnames === null) {
      // Own domains off here since the domain was made: the hostname stays in the zone. Logged
      // with its id, so it can be deleted in Cloudflare's dashboard
      this.logger.warn(`custom hostname ${event.payload.cfHostnameId} left at Cloudflare`);
      return;
    }
    await this.hostnames.remove(event.payload.cfHostnameId);
  }
}
