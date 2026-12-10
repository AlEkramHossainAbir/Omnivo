import type { DomainsConfig } from '../config.js';
import { CloudflareSaas } from './cloudflare-saas.js';
import type { CustomHostnames } from './custom-hostnames.js';
import { FakeHostnames } from './fake-hostnames.js';

// Step 29f: the adapter of this process, by DOMAINS_MODE (config.ts → domainsConfig), like
// shipping/create-couriers.ts. null where own domains are off (the demo): the worker's jobs then
// leave every domain as it is, and the API refuses to add one
export function createHostnames(config: DomainsConfig): CustomHostnames | null {
  if (config === null) return null;
  return config.mode === 'fake'
    ? new FakeHostnames()
    : new CloudflareSaas({ zoneId: config.zoneId, token: config.token });
}
