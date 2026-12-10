import {
  STOREFRONT_DOMAIN_FAILURES,
  STOREFRONT_DOMAIN_PATTERN,
  STOREFRONT_DOMAIN_STATUSES,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { check, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { uuidv7 } from 'uuidv7';
import { tenants } from './tenants.js';

// Step 29f: a shop on its own domain (docs/step-29-storefront-designs.en.md § 15). One row per
// workspace that typed a domain on Shop settings' "Your own domain" card. Cloudflare for SaaS
// makes the certificate once the domain's CNAME points at us (G3); the worker asks Cloudflare and
// moves the row from pending to active, or to failed. Migration 0110 gives the table its rules.

// A list from the contracts as SQL ('pending', 'active', …). Written by code only, never by a
// person, so sql.raw is safe here
function sqlList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

export const storefrontDomains = pgTable(
  'storefront_domains',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // The whole host, as the browser sends it: www.sunanshop.com. Lower case, no final dot (the
    // contract's storefrontDomainNameSchema makes it so before it gets here)
    hostname: text('hostname').notNull(),
    status: text('status', { enum: STOREFRONT_DOMAIN_STATUSES }).notNull().default('pending'),
    // Why it failed (refused, timed_out, stopped); only on a failed row
    failure: text('failure', { enum: STOREFRONT_DOMAIN_FAILURES }),
    // Cloudflare's own words about the problem, as it sent them. Not shown as a field error, only
    // as a line on the card, so it is kept as it came
    detail: text('detail'),
    // Cloudflare's id of the custom hostname. NULL until the worker made it there: the request
    // never calls Cloudflare (the plan: "in the worker, on a queue, never in the request")
    cfHostnameId: text('cf_hostname_id'),
    // When the worker last had Cloudflare's answer
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    // When it went active, the last time
    activeAt: timestamp('active_at', { withTimezone: true }),
    // Since when it waits for its CNAME: its add, or the last "Check again" of a failed one. The
    // worker fails a domain still pending STOREFRONT_DOMAIN_PENDING_DAYS after it (timed_out).
    // Not created_at: the trigger keeps that one fixed, and "Check again" must give a domain whose
    // DNS was fixed late a new week
    waitingSince: timestamp('waiting_since', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    updatedBy: uuid('updated_by'),
    version: integer('version').notNull().default(1),
    // No deleted_at: a removed domain's row goes at once, so its name is free for its real owner
    // (an archived row would hold the unique name below)
  },
  (table) => [
    // One domain per shop (the plan: "one active domain per shop at first"). A new one means
    // removing the old one first, so a shop never has two addresses to redirect between
    uniqueIndex('storefront_domains_tenant_idx').on(table.tenantId),
    // One shop per domain, across every workspace: the host lookup reads this index. Cloudflare
    // keeps one custom hostname per name in our zone anyway, so a second workspace's row could
    // never work
    uniqueIndex('storefront_domains_hostname_idx').on(table.hostname),
    // The contract's pattern, so a row the API would refuse can't come in another way. It asks for
    // lower case, so "WWW.sunanshop.com" and "www.sunanshop.com" can never be two rows. 253: the
    // longest name DNS allows
    check(
      'storefront_domains_hostname_check',
      sql`${table.hostname} ~ ${sql.raw(`'${STOREFRONT_DOMAIN_PATTERN.source}'`)} AND length(${table.hostname}) <= 253`,
    ),
    check(
      'storefront_domains_status_check',
      sql`${table.status} IN (${sqlList(STOREFRONT_DOMAIN_STATUSES)})`,
    ),
    // A failure only on a failed row, and every failed row says why: the card picks its words by it
    check(
      'storefront_domains_failure_check',
      sql`(${table.status} = 'failed') = (${table.failure} IS NOT NULL) AND coalesce(${table.failure} IN (${sqlList(STOREFRONT_DOMAIN_FAILURES)}), true)`,
    ),
    // An active domain was made at Cloudflare and went active at some time: the shop's 301 and the
    // daily check both need it
    check(
      'storefront_domains_active_check',
      sql`${table.status} <> 'active' OR (${table.cfHostnameId} IS NOT NULL AND ${table.activeAt} IS NOT NULL)`,
    ),
  ],
);
