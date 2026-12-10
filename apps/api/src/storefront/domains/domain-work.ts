import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { STOREFRONT_DOMAIN_PENDING_DAYS } from '@omnivo/contracts';
import { storefrontDomains } from '@omnivo/db';
import { and, eq, type SQL, sql } from 'drizzle-orm';

import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type {
  CustomHostname,
  CustomHostnames,
  HostnameState,
} from '../../domains/custom-hostnames.js';
import { CUSTOM_HOSTNAMES, WITH_TENANT } from '../../infra/tokens.js';
import { notify } from '../../notifications/notify.js';
import { membersWhoMay } from '../../notifications/recipients.js';

type DomainRow = typeof storefrontDomains.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;

// What every answer writes, whatever it says: when it came, the custom hostname it is about, and a
// new version (the card's "Check again" and "Remove" send the version they saw)
interface Kept {
  checkedAt: Date;
  cfHostnameId: string | null;
  version: SQL;
}

// What Cloudflare said about one domain: its state, and the custom hostname it said it about
// (null when there is none: a create Cloudflare refused)
interface Answer {
  state: HostnameState;
  cfHostnameId: string | null;
}

// Step 29f: the worker's half of a shop's own domain, for one row. The outbox handler (after an
// add or a "Check again") and the 5-minute check (domain-check.ts) both come here. Two steps, and
// no lock held while Cloudflare thinks, like 28a's parcel booking:
// 1. ask Cloudflare (ask()): make the custom hostname if the row has none, else read it
// 2. write the answer (write()), in its own transaction with the row locked. Every move starts
//    from the row's status as it is then, so two runs at once (the job and the check) move it once
//    and ring the bell once.
// A call that goes wrong throws (custom-hostnames.ts): the row stays as it is and the next run
// asks again. Provided by WorkerModule only; never in a request (the plan).
@Injectable()
export class DomainWork {
  private readonly logger = new Logger(DomainWork.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CUSTOM_HOSTNAMES) private readonly hostnames: CustomHostnames | null,
  ) {}

  // The row's domain, made or asked about, and its answer written. Nothing for a row that is gone
  // (removed), or failed (only "Check again" starts one again: it moves it to pending first)
  async run(domainId: string): Promise<void> {
    // Own domains off in this process (no token): every domain stays as it is. The API refuses
    // to add one; a row from before the token was taken away waits for it to come back
    if (this.hostnames === null) return;
    const row = await this.read(domainId);
    if (row === null || row.status === 'failed') return;
    const answer = await this.ask(this.hostnames, row);
    const kept = await this.withTenant((tx) => this.write(tx, domainId, answer));
    // Removed (or removed and added again) while Cloudflare was asked: a custom hostname this run
    // made is nobody's now, and the remove's own event did not know its id. Deleted here, so the
    // zone keeps no name for a shop that let it go
    if (!kept && answer.cfHostnameId !== null && answer.cfHostnameId !== row.cfHostnameId) {
      await this.hostnames.remove(answer.cfHostnameId);
    }
  }

  private async read(domainId: string): Promise<DomainRow | null> {
    const [row] = await this.withTenant((tx) =>
      tx
        .select()
        .from(storefrontDomains)
        .where(
          and(eq(storefrontDomains.tenantId, getTenantId()), eq(storefrontDomains.id, domainId)),
        ),
    );
    return row ?? null;
  }

  private async ask(hostnames: CustomHostnames, row: DomainRow): Promise<Answer> {
    // By its id when the row has one; else by its name, so a create whose answer was lost (the
    // worker died after Cloudflare made it), or a name taken over from another workspace (G10),
    // finds the one that is there instead of making a second (Cloudflare refuses a second anyway)
    let found: CustomHostname | null =
      row.cfHostnameId === null
        ? await hostnames.find(row.hostname)
        : await hostnames.get(row.cfHostnameId);

    if (row.status === 'active') {
      // An active domain is only asked about. Not there any more (deleted at Cloudflare by hand)
      // is the same as gone: it stopped (G6)
      return found === null
        ? { state: { kind: 'gone', detail: null }, cfHostnameId: row.cfHostnameId }
        : { state: found.state, cfHostnameId: found.id };
    }

    // A pending domain starts again at Cloudflare when what is there can't work any more: refused
    // (after a "Check again" of a refused one: maybe the other account let the name go), or gone
    // (another workspace's old one, taken over by G10, that stopped). Deleted, then made again
    if (found !== null && (found.state.kind === 'refused' || found.state.kind === 'gone')) {
      await hostnames.remove(found.id);
      found = null;
    }
    if (found !== null) return { state: found.state, cfHostnameId: found.id };

    const made = await hostnames.create(row.hostname);
    if (made.kind === 'made') {
      return { state: made.hostname.state, cfHostnameId: made.hostname.id };
    }
    // Refused, but maybe only because the job and the check made it at the same moment: the one
    // that is there now is this domain's
    const again = await hostnames.find(row.hostname);
    if (again !== null) return { state: again.state, cfHostnameId: again.id };
    return { state: { kind: 'refused', detail: made.detail }, cfHostnameId: null };
  }

  // Whether the row was still there to write to
  private async write(tx: Transaction, domainId: string, answer: Answer): Promise<boolean> {
    const tenantId = getTenantId();
    const [row] = await tx
      .select()
      .from(storefrontDomains)
      .where(and(eq(storefrontDomains.tenantId, tenantId), eq(storefrontDomains.id, domainId)))
      .for('update');
    if (row === undefined) return false;
    // Failed meanwhile (a check that timed it out while this job asked): its answer is old news.
    // "Check again" sends a new job
    if (row.status === 'failed') return true;

    const now = new Date();
    const where = and(eq(storefrontDomains.tenantId, tenantId), eq(storefrontDomains.id, domainId));
    const kept: Kept = {
      checkedAt: now,
      cfHostnameId: answer.cfHostnameId ?? row.cfHostnameId,
      version: sql`${storefrontDomains.version} + 1`,
    };
    const { state } = answer;

    if (state.kind === 'active') {
      await tx
        .update(storefrontDomains)
        .set({
          ...kept,
          status: 'active',
          detail: null,
          // The first time, or again after a "stopped" was fixed: the card says since when
          activeAt: row.status === 'active' ? row.activeAt : now,
        })
        .where(where);
      if (row.status !== 'active') await this.ring(tx, 'storefront.domain_active', row.hostname);
      return true;
    }

    if (row.status === 'active') {
      // An active domain that Cloudflare still has but is renewing its certificate (pending):
      // it still serves, so it stays active. Refused or gone: it stopped working (G6)
      if (state.kind === 'pending') {
        await tx.update(storefrontDomains).set(kept).where(where);
        return true;
      }
      await this.fail(tx, row, kept, 'stopped', state.detail);
      return true;
    }

    // Pending
    if (state.kind === 'refused') {
      await this.fail(tx, row, kept, 'refused', state.detail);
      return true;
    }
    // Still waiting: Cloudflare's words on the card, until the week since it started waiting is
    // over (decision: STOREFRONT_DOMAIN_PENDING_DAYS). Then it fails, and the bell says so
    if (now.getTime() - row.waitingSince.getTime() > STOREFRONT_DOMAIN_PENDING_DAYS * DAY_MS) {
      await this.fail(tx, row, kept, 'timed_out', state.detail);
      return true;
    }
    await tx
      .update(storefrontDomains)
      .set({ ...kept, detail: state.detail })
      .where(where);
    return true;
  }

  private async fail(
    tx: Transaction,
    row: DomainRow,
    kept: Kept,
    failure: 'refused' | 'timed_out' | 'stopped',
    detail: string | null,
  ): Promise<void> {
    await tx
      .update(storefrontDomains)
      .set({ ...kept, status: 'failed', failure, detail })
      .where(and(eq(storefrontDomains.tenantId, row.tenantId), eq(storefrontDomains.id, row.id)));
    this.logger.log(`domain ${row.id} (tenant ${row.tenantId}) failed: ${failure}`);
    await this.ring(tx, 'storefront.domain_failed', row.hostname);
  }

  // The people who can act on the card: storefront.manage. A new key per ring: a domain may go
  // active, stop and go active again, and each is news. A second run of the same move never comes
  // here (the row's status already moved), so one move is one bell
  private async ring(
    tx: Transaction,
    type: 'storefront.domain_active' | 'storefront.domain_failed',
    hostname: string,
  ): Promise<void> {
    const eventId = randomUUID();
    for (const member of await membersWhoMay(tx, 'storefront.manage')) {
      await notify(tx, { userId: member.userId, type, params: { hostname }, eventId });
    }
  }
}
