import { randomUUID } from 'node:crypto';

import type {
  CreateAnswer,
  CustomHostname,
  CustomHostnames,
  HostnameState,
} from './custom-hostnames.js';

// Step 29f (G8): Cloudflare for SaaS as this process plays it, for development, CI and the tests
// (DOMAINS_MODE=fake; config.ts refuses it in production). The domain's first label says how it
// goes, so a person trying the card and a test can both pick an ending:
// - refused.sunanshop.test: Cloudflare will not take it (the card's "refused")
// - pending.sunanshop.test: it never gets its CNAME (waits, then "timed out" after 7 days)
// - anything else (www.sunanshop.test): active at once, the next check finds it so
// The hostnames live in this process's memory, so a restarted worker forgets them: the next check
// then finds none and makes it again, as after a hostname deleted at Cloudflare by hand.
// set() is for the tests: a hostname that stops working (G6) is not something a name can say.
export class FakeHostnames implements CustomHostnames {
  private readonly byId = new Map<string, CustomHostname>();

  create(hostname: string): Promise<CreateAnswer> {
    const label = hostname.split('.')[0];
    if (label === 'refused') {
      return Promise.resolve({ kind: 'refused', detail: 'The custom hostname is blocked (fake).' });
    }
    // Cloudflare's own rule: one custom hostname per name in a zone
    if ([...this.byId.values()].some((made) => made.hostname === hostname)) {
      return Promise.resolve({ kind: 'refused', detail: 'Duplicate custom hostname found.' });
    }
    const state: HostnameState =
      label === 'pending'
        ? { kind: 'pending', detail: 'custom hostname does not CNAME to this zone (fake).' }
        : { kind: 'active' };
    const made = { id: randomUUID(), hostname, state };
    this.byId.set(made.id, made);
    return Promise.resolve({ kind: 'made', hostname: made });
  }

  find(hostname: string): Promise<CustomHostname | null> {
    const found = [...this.byId.values()].find((made) => made.hostname === hostname);
    return Promise.resolve(found ?? null);
  }

  get(id: string): Promise<CustomHostname | null> {
    return Promise.resolve(this.byId.get(id) ?? null);
  }

  remove(id: string): Promise<void> {
    this.byId.delete(id);
    return Promise.resolve();
  }

  // Tests only: move a made hostname to another state (an active one that stops working)
  set(hostname: string, state: HostnameState): void {
    for (const made of this.byId.values()) {
      if (made.hostname === hostname) made.state = state;
    }
  }
}
