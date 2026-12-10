import { Injectable } from '@nestjs/common';

import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { DomainWork } from './domain-work.js';

// Step 29f: a domain was added, or "Check again" was pressed: make it at Cloudflare (or find it
// there) and write where it stands. The jobs queue's five tries over about 30 seconds ride out a
// Cloudflare hiccup; after them nothing is lost, because the 5-minute check asks again
@Injectable()
export class DomainRequestHandler implements EventHandler<'storefront.domain_requested'> {
  constructor(private readonly work: DomainWork) {}

  handle(event: OutboxEvent<'storefront.domain_requested'>): Promise<void> {
    return this.work.run(event.payload.domainId);
  }
}
