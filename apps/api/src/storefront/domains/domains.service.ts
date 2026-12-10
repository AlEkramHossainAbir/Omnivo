import { Inject, Injectable } from '@nestjs/common';
import type {
  AddStorefrontDomainInput,
  CheckStorefrontDomainInput,
  RemoveStorefrontDomainQuery,
  StorefrontDomainCard,
} from '@omnivo/contracts';
import { storefrontDomains } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { audit } from '../../common/audit/audit.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { AppError, versionConflict } from '../../common/http/app-error.js';
import { emit } from '../../common/outbox/outbox.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { notSetUp, StorefrontSettingsService } from '../admin/settings.service.js';
import { isOurName } from './own-domain.js';

type DomainRow = typeof storefrontDomains.$inferSelect;

// 503: this stack does not offer own domains (config.ts → domainsConfig is null: the demo, G8).
// The card says so before anyone types; this is for an old tab or a direct call
function domainsOff(): AppError {
  return new AppError(503, 'storefront_domains_off', 'Own domains are not available here.');
}

// The name is under our own domains: another shop's address, the app, the API
function domainOurs(): AppError {
  return new AppError(422, 'storefront_domain_ours', 'That name is one of Omnivo’s own.', {
    fieldErrors: { hostname: ['storefront_domain_ours'] },
  });
}

// Another workspace's domain, pending or once active (G10: a failed one that never worked is
// given up instead). The words never say which workspace
function domainTaken(): AppError {
  return new AppError(409, 'storefront_domain_taken', 'Another shop has this domain.', {
    fieldErrors: { hostname: ['storefront_domain_taken'] },
  });
}

// One domain per shop (the plan): another name is a remove, then an add
function domainExists(): AppError {
  return new AppError(409, 'storefront_domain_exists', 'This shop has a domain already.');
}

// Check again or remove, and there is no domain (removed in another tab)
function domainMissing(): AppError {
  return new AppError(404, 'storefront_domain_missing', 'This shop has no domain.');
}

const releasedSchema = z.object({ released: z.boolean() });

// Step 29f (G1): the "Your own domain" card on Shop settings, behind storefront.manage (the
// contract says so; the guard reads it). No plan gate (G2). The request never calls Cloudflare
// (the plan): it writes the row and an outbox event in one transaction, and the worker does the
// rest (storefront/domains/domain-work.ts). So adding works the same with Cloudflare slow or down,
// and a domain is never made at Cloudflare for a request that rolled back.
@Injectable()
export class StorefrontDomainsService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    private readonly settings: StorefrontSettingsService,
  ) {}

  get(): Promise<StorefrontDomainCard> {
    return this.withTenant(async (tx) => this.card(await this.find(tx, false)));
  }

  add(input: AddStorefrontDomainInput): Promise<StorefrontDomainCard> {
    const domains = this.config.domains;
    if (domains === null) return Promise.reject(domainsOff());
    // Before the transaction: a name of ours is refused whatever the database holds
    if (
      isOurName(input.hostname, {
        baseDomain: this.config.storefront.baseDomain,
        fallbackOrigin: domains.fallbackOrigin,
      })
    ) {
      return Promise.reject(domainOurs());
    }
    return this.withTenant(async (tx) => {
      // The settings row FOR UPDATE: two adds from two tabs wait for each other here, so the
      // second one sees the first one's row and answers "exists", not a unique-key error. A shop
      // not set up has no Shop settings page, so no card (G4 is "before the launch", not before
      // the set-up)
      if ((await this.settings.find(tx, true)) === null) throw notSetUp();
      if ((await this.find(tx, false)) !== null) throw domainExists();

      // G10: another workspace's row for this name that failed without ever being active gives
      // the name up (migration 0110's storefront_domain_release()). In this transaction, just
      // before the INSERT: a request that then rolls back gives nothing up. The answer is not
      // used: the INSERT below is the one word on whether the name is free
      z.array(releasedSchema).parse(
        await tx.execute(sql`SELECT storefront_domain_release(${input.hostname}) AS released`),
      );

      let row: DomainRow | undefined;
      try {
        [row] = await tx
          .insert(storefrontDomains)
          .values({
            tenantId: getTenantId(),
            hostname: input.hostname,
            createdBy: currentPrincipal().userId,
            updatedBy: currentPrincipal().userId,
          })
          .returning();
      } catch (error) {
        if (isUniqueViolation(error, 'storefront_domains_hostname_idx')) throw domainTaken();
        throw error;
      }
      if (row === undefined) throw new Error('The domain was not inserted');
      await emit(tx, 'storefront.domain_requested', { domainId: row.id });
      // The name only: Cloudflare's words come later and belong to the card, not the log
      await audit(tx, {
        action: 'storefront.domain_added',
        entityType: 'storefront',
        entityId: row.tenantId,
        changes: { hostname: { from: null, to: row.hostname } },
      });
      return this.card(row);
    });
  }

  // "Check again": ask Cloudflare now. A failed domain starts waiting again, with a new week
  // (waiting_since); the worker makes a refused one again at Cloudflare. A pending or an active
  // one only gets its answer sooner than the 5-minute check
  check(input: CheckStorefrontDomainInput): Promise<StorefrontDomainCard> {
    if (this.config.domains === null) return Promise.reject(domainsOff());
    return this.withTenant(async (tx) => {
      const before = await this.find(tx, true);
      if (before === null) throw domainMissing();
      if (before.version !== input.version) throw versionConflict();
      let row = before;
      if (before.status === 'failed') {
        const [after] = await tx
          .update(storefrontDomains)
          .set({
            status: 'pending',
            failure: null,
            detail: null,
            waitingSince: sql`now()`,
            version: sql`${storefrontDomains.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(this.mine(before.id))
          .returning();
        if (after === undefined) throw domainMissing();
        row = after;
      }
      await emit(tx, 'storefront.domain_requested', { domainId: row.id });
      return this.card(row);
    });
  }

  // "Remove": the row goes at once (no "removing" status, 29f.1): the shop stops answering on the
  // domain with this commit, and the subdomain stops its 301. The worker then deletes it at
  // Cloudflare. Allowed with own domains off too: a stack whose token was taken away must still
  // let a shop let go of its name
  remove(query: RemoveStorefrontDomainQuery): Promise<StorefrontDomainCard> {
    return this.withTenant(async (tx) => {
      const before = await this.find(tx, true);
      if (before === null) throw domainMissing();
      if (before.version !== query.version) throw versionConflict();
      await tx.delete(storefrontDomains).where(this.mine(before.id));
      // No hostname made at Cloudflare yet: nothing to delete there. A worker job still running
      // for it finds the row gone and deletes what it made itself (domain-work.ts)
      if (before.cfHostnameId !== null) {
        await emit(tx, 'storefront.domain_removed', { cfHostnameId: before.cfHostnameId });
      }
      // The name and how it stood: a shop that removed a working domain is worth knowing about
      await audit(tx, {
        action: 'storefront.domain_removed',
        entityType: 'storefront',
        entityId: before.tenantId,
        changes: {
          hostname: { from: before.hostname, to: null },
          status: { from: before.status, to: null },
        },
      });
      return this.card(null);
    });
  }

  private async find(tx: Transaction, forUpdate: boolean): Promise<DomainRow | null> {
    const query = tx
      .select()
      .from(storefrontDomains)
      .where(eq(storefrontDomains.tenantId, getTenantId()));
    const [row] = forUpdate ? await query.for('update') : await query;
    return row ?? null;
  }

  private mine(id: string) {
    return and(eq(storefrontDomains.tenantId, getTenantId()), eq(storefrontDomains.id, id));
  }

  private card(row: DomainRow | null): StorefrontDomainCard {
    const domains = this.config.domains;
    return {
      available: domains !== null,
      cnameTarget: domains?.fallbackOrigin ?? null,
      domain:
        row === null
          ? null
          : {
              hostname: row.hostname,
              status: row.status,
              failure: row.failure,
              detail: row.detail,
              checkedAt: row.checkedAt?.toISOString() ?? null,
              activeAt: row.activeAt?.toISOString() ?? null,
              createdAt: row.createdAt.toISOString(),
              version: row.version,
            },
    };
  }
}
