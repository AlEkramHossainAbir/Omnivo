import { z } from 'zod';

import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';

// Step 29f: a shop on its own domain (docs/step-29-storefront-designs.en.md § 15). The workspace
// types www.sunanshop.com on Shop settings' "Your own domain" card (decision G1), adds one CNAME
// record at its DNS (G3), and Cloudflare for SaaS makes the certificate. Once the domain is active,
// the shop answers there and its omnivosoft.com address sends shoppers on with a 301 (G5).
//
// Its own file, like storefront-design-choice.ts: only the card (a lazy chunk) imports it, so
// Shop settings' first load does not carry its zod calls.

// ---------------------------------------------------------------------------------------------
// The rules

// pending: waiting for the CNAME and the certificate. active: the shop answers on it. failed:
// Cloudflare refused it, it waited too long, or an active domain stopped working (G6). There is
// no "removing": a removed domain's row goes at once, and the worker deletes it at Cloudflare
export const STOREFRONT_DOMAIN_STATUSES = ['pending', 'active', 'failed'] as const;
export type StorefrontDomainStatus = (typeof STOREFRONT_DOMAIN_STATUSES)[number];

// Why a domain is failed, so the card can say what to do:
// - refused: Cloudflare would not take the name (it belongs to another Cloudflare account, or it
//   is blocked). Its own words are in `detail`.
// - timed_out: still pending after STOREFRONT_DOMAIN_PENDING_DAYS. The CNAME was never added, or
//   points somewhere else.
// - stopped: it was active, and the daily check found it is not any more (G6). The shop answers on
//   its omnivosoft.com address again until it is fixed.
export const STOREFRONT_DOMAIN_FAILURES = ['refused', 'timed_out', 'stopped'] as const;
export type StorefrontDomainFailure = (typeof STOREFRONT_DOMAIN_FAILURES)[number];

// How long a new domain may wait for its DNS record. A week covers a registrar that is slow to
// publish, and a client who adds the record on the next working day
export const STOREFRONT_DOMAIN_PENDING_DAYS = 7;

// How often the worker asks Cloudflare about a pending domain. An active one is asked once a day
export const STOREFRONT_DOMAIN_CHECK_MINUTES = 5;

// A host name as typed: www.sunanshop.com, shop.sunan.com.bd. Each label is 1–63 letters, digits
// or hyphens, never starting or ending with a hyphen; at least two labels; the last one (the top
// level domain) starts with a letter, so an IP address never passes. "xn--" labels (a name in
// Bangla letters, as the browser sends it) pass as they are.
//
// Not refused here: a bare domain (sunanshop.com). Nothing in the name says it is one (sunan.com.bd
// has three labels and is bare too), so the card only recommends www. (the plan's "bare domain"
// point). Not refused here either: our own domains, because the shops' base domain is the API's
// setting (SHOP_BASE_DOMAIN); the API refuses them with storefront_domain_ours
// Exported for the database's check on storefront_domains.hostname (migration 0109), so the two can
// never disagree
export const STOREFRONT_DOMAIN_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// Typed by a person, so it forgives what a person adds: spaces around it, capitals (DNS names
// have none), and the final dot of a fully qualified name. It does not cut "https://" or a path
// off: a name the API would store must be exactly what the person sees, so those are an error
// whose words say to type the name alone
export const storefrontDomainNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .overwrite((name) => name.replace(/\.$/, ''))
  .min(1, errorCode('required'))
  // 253: the longest name DNS allows
  .max(253, errorCode('too_long'))
  .regex(STOREFRONT_DOMAIN_PATTERN, errorCode('storefront_domain_format'));

// ---------------------------------------------------------------------------------------------
// The card

export const storefrontDomainSchema = z.object({
  hostname: z.string(),
  status: z.enum(STOREFRONT_DOMAIN_STATUSES),
  // Only on a failed domain
  failure: z.enum(STOREFRONT_DOMAIN_FAILURES).nullable(),
  // Cloudflare's own words about the problem ("custom hostname does not CNAME to this zone"), in
  // English, as the courier's error on a parcel. null when Cloudflare said nothing
  detail: z.string().nullable(),
  // When the worker last asked Cloudflare. null until the first answer
  checkedAt: z.iso.datetime().nullable(),
  // When it went active (the last time, after a "stopped" was fixed)
  activeAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  version: z.number().int(),
});
export type StorefrontDomain = z.infer<typeof storefrontDomainSchema>;

// The card's one read, and the answer of every change
export const storefrontDomainCardSchema = z.object({
  // false when the API has no Cloudflare for SaaS settings (development without the fake, the
  // demo): the card says own domains are not available, and adding answers 503
  available: z.boolean(),
  // The CNAME's target, the same for every shop: our fallback origin ("shops.omnivosoft.com").
  // null when not available
  cnameTarget: z.string().nullable(),
  // The shop's domain, or null when it has none. One per shop (the plan: "one active domain per
  // shop at first"); a new one means removing the old one first
  domain: storefrontDomainSchema.nullable(),
});
export type StorefrontDomainCard = z.infer<typeof storefrontDomainCardSchema>;

export const addStorefrontDomainInputSchema = z.object({ hostname: storefrontDomainNameSchema });
export type AddStorefrontDomainInput = z.infer<typeof addStorefrontDomainInputSchema>;

// "Check again": a pending or failed domain is asked about now, and a failed one starts waiting
// again (a refused one is made again at Cloudflare). The version, because a remove and a check
// from two tabs must not cross: a check of a domain that was removed and added again would act on
// the new one
export const checkStorefrontDomainInputSchema = z.object({ version: versionSchema });
export type CheckStorefrontDomainInput = z.infer<typeof checkStorefrontDomainInputSchema>;

// "Remove": the version in the query, as every other storefront DELETE (a DELETE has no body). Its
// own copy of storefront-admin.ts's deleteStorefrontVersionQuerySchema: importing that file would
// bring all of it into the card's chunk
export const removeStorefrontDomainQuerySchema = z.object({
  version: z.coerce.number<number>().int().min(1),
});
export type RemoveStorefrontDomainQuery = z.infer<typeof removeStorefrontDomainQuerySchema>;

// ---------------------------------------------------------------------------------------------
// The routes (routes.ts: storefrontDomain, in 29f.3 with their handlers)

export const storefrontDomainRoutes = {
  getDomain: defineRoute({
    method: 'GET',
    path: '/storefront/domain',
    summary: "The shop's own domain, and the DNS record it needs",
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    response: storefrontDomainCardSchema,
  }),
  // "add", not "create": decision G2, no plan gate. gating.spec asks about create… and restore…
  // routes only, so this name keeps it out of PLAN_GATED_ROUTES on purpose
  addDomain: defineRoute({
    method: 'POST',
    path: '/storefront/domain',
    summary: 'Add the shop’s own domain; Cloudflare is asked by the worker, never in the request',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 201,
    body: addStorefrontDomainInputSchema,
    response: storefrontDomainCardSchema,
  }),
  checkDomain: defineRoute({
    method: 'POST',
    path: '/storefront/domain/check',
    summary: 'Ask Cloudflare about the domain now, and wait for a failed one again',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    body: checkStorefrontDomainInputSchema,
    response: storefrontDomainCardSchema,
  }),
  // The shop answers on its omnivosoft.com address again at once
  removeDomain: defineRoute({
    method: 'DELETE',
    path: '/storefront/domain',
    summary: 'Remove the shop’s own domain',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    query: removeStorefrontDomainQuerySchema,
    response: storefrontDomainCardSchema,
  }),
};
