import type {
  AddStorefrontDomainInput,
  CheckStorefrontDomainInput,
  RemoveStorefrontDomainQuery,
  StorefrontDomain,
  StorefrontDomainCard,
} from '@omnivo/contracts';

import { MockProblem } from './mock';
import { notSetUp, now } from './storefront-data';
import { checkVersion, record, type WorkspaceData } from './workspace-data';

// Step 29f.6: the "Your own domain" card's routes, with the API's rules
// (apps/api/src/storefront/domains/domains.service.ts). The mock has no worker and no Cloudflare:
// "Check again" plays one pass of the worker at once, with the API's fake's endings
// (apps/api/src/domains/fake-hostnames.ts), so `pnpm dev:mock` and the e2e tests can reach every
// state by the name they type:
// - refused.sunanshop.test: Cloudflare will not take it
// - pending.sunanshop.test: its record never comes, so it keeps waiting
// - stopped.sunanshop.test: it worked, then stopped (G6); the fake can't say this by a name, the
//   mock can, so the card's warn notice is seen without the API
// - anything else: active

// The API's fake fallback origin (config.ts: SHOP_FALLBACK_ORIGIN's default with DOMAINS_MODE=fake)
const CNAME_TARGET = 'shops.localhost';

// The mock's shops are on localhost (storefront-data.ts → shopUrl): a name there, or the
// fallback origin itself, is one of ours (own-domain.ts → isOurName)
const OUR_DOMAINS = ['localhost', CNAME_TARGET];

// Another workspace's domain, so storefront_domain_taken can be seen. nirvorshop is 26f's shop
const OTHER_DOMAINS: ReadonlySet<string> = new Set(['www.nirvorshop.com']);

function isOurs(hostname: string): boolean {
  return OUR_DOMAINS.some((ours) => hostname === ours || hostname.endsWith(`.${ours}`));
}

function domainMissing(): MockProblem {
  return new MockProblem(404, 'storefront_domain_missing');
}

export function domainCardOf(data: WorkspaceData): StorefrontDomainCard {
  return { available: true, cnameTarget: CNAME_TARGET, domain: data.storefront.domain };
}

export function addDomain(
  data: WorkspaceData,
  tenantId: string,
  input: AddStorefrontDomainInput,
): StorefrontDomainCard {
  if (isOurs(input.hostname)) {
    throw new MockProblem(422, 'storefront_domain_ours', {
      hostname: ['storefront_domain_ours'],
    });
  }
  if (data.storefront.shop === null) throw notSetUp();
  if (data.storefront.domain !== null) throw new MockProblem(409, 'storefront_domain_exists');
  if (OTHER_DOMAINS.has(input.hostname)) {
    throw new MockProblem(409, 'storefront_domain_taken', {
      hostname: ['storefront_domain_taken'],
    });
  }
  const at = now();
  data.storefront.domain = {
    hostname: input.hostname,
    status: 'pending',
    failure: null,
    detail: null,
    checkedAt: null,
    activeAt: null,
    createdAt: at,
    version: 1,
  };
  record(data, 'storefront.domain_added', 'storefront', tenantId, {
    hostname: { from: null, to: input.hostname },
  });
  return domainCardOf(data);
}

// What the worker's check would find, by the name's first label
function workerPass(domain: StorefrontDomain): StorefrontDomain {
  const at = now();
  const next = { ...domain, checkedAt: at, version: domain.version + 1 };
  switch (domain.hostname.split('.')[0]) {
    case 'refused':
      return {
        ...next,
        status: 'failed',
        failure: 'refused',
        detail: 'The custom hostname is blocked (fake).',
      };
    case 'pending':
      return { ...next, detail: 'custom hostname does not CNAME to this zone (fake).' };
    case 'stopped':
      return {
        ...next,
        status: 'failed',
        failure: 'stopped',
        detail: 'custom hostname does not CNAME to this zone (fake).',
        activeAt: domain.activeAt ?? at,
      };
    default:
      return { ...next, status: 'active', failure: null, detail: null, activeAt: at };
  }
}

export function checkDomain(
  data: WorkspaceData,
  input: CheckStorefrontDomainInput,
): StorefrontDomainCard {
  const before = data.storefront.domain;
  if (before === null) throw domainMissing();
  checkVersion(before.version, input.version);
  // The API: a failed domain waits again (a new version); then the worker's pass
  const waiting: StorefrontDomain =
    before.status === 'failed'
      ? { ...before, status: 'pending', failure: null, detail: null, version: before.version + 1 }
      : before;
  data.storefront.domain = workerPass(waiting);
  return domainCardOf(data);
}

export function removeDomain(
  data: WorkspaceData,
  tenantId: string,
  query: RemoveStorefrontDomainQuery,
): StorefrontDomainCard {
  const before = data.storefront.domain;
  if (before === null) throw domainMissing();
  checkVersion(before.version, query.version);
  data.storefront.domain = null;
  record(data, 'storefront.domain_removed', 'storefront', tenantId, {
    hostname: { from: before.hostname, to: null },
    status: { from: before.status, to: null },
  });
  return domainCardOf(data);
}
