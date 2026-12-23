import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_SETTINGS, todayIn } from '@omnivo/contracts';
import {
  membershipRoles,
  memberships,
  roles,
  tenants,
  tenantSettings,
  users,
  workspaceDeletionNotices,
} from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import { asApp, asPlatform } from '../billing/billing-roles.js';
import type { EventHandler, OutboxEvent } from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, WITH_TENANT } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { workspaceDeletionEmail } from '../mail/workspace-deletion-email.js';
import { formatIsoDate } from '../reports/export/format.js';

type Event = OutboxEvent<'workspace.deletion_warning'>;

// Step 41 (U6): the warning, emailed to every owner of the workspace, each in their own language.
// Read when it sends: the notice as omnivo_platform (the app's role has no right on it), then the
// workspace, its time zone and its owners as omnivo_app (the workspace's own rows). A warning
// closed since (someone signed in a minute after the job) sends nothing. Owners only, never the
// billing managers: deciding to keep a workspace is the owner's. A workspace with no owner left
// sends nothing; the delete still comes on its date, and any member's sign-in still keeps it.
// Like every email job, sending is the last step: a crash after the mail server took some of them
// sends those again on the retry, which is better than never.
@Injectable()
export class DeletionWarningEmailHandler implements EventHandler<'workspace.deletion_warning'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    const job = await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const [notice] = await tx
        .select({
          tenantId: workspaceDeletionNotices.tenantId,
          lastActiveAt: workspaceDeletionNotices.lastActiveAt,
          deletesAt: workspaceDeletionNotices.deletesAt,
          closedAt: workspaceDeletionNotices.closedAt,
        })
        .from(workspaceDeletionNotices)
        .where(eq(workspaceDeletionNotices.id, event.payload.noticeId));
      // The notice is the platform's row, read across workspaces: check it is this one's
      if (notice?.closedAt !== null || notice.tenantId !== tenantId) {
        return null;
      }
      return asApp(tx, async () => {
        const [workspace] = await tx
          .select({ name: tenants.name, slug: tenants.slug, timeZone: tenantSettings.timezone })
          .from(tenants)
          .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
          .where(eq(tenants.id, tenantId));
        // The rule of holds-permission.ts without the permission: a membership not removed, with
        // a role whose kind is owner, neither deleted. Distinct: an owner with two owner roles
        // hears once
        const owners = await tx
          .selectDistinct({
            email: users.email,
            fullName: users.fullName,
            language: users.language,
          })
          .from(memberships)
          .innerJoin(
            membershipRoles,
            and(
              eq(membershipRoles.tenantId, memberships.tenantId),
              eq(membershipRoles.membershipId, memberships.id),
              isNull(membershipRoles.deletedAt),
            ),
          )
          .innerJoin(
            roles,
            and(
              eq(roles.tenantId, membershipRoles.tenantId),
              eq(roles.id, membershipRoles.roleId),
              eq(roles.kind, 'owner'),
              isNull(roles.deletedAt),
            ),
          )
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(
            and(
              eq(memberships.tenantId, tenantId),
              isNull(memberships.deletedAt),
              isNull(users.deletedAt),
            ),
          );
        return { notice, workspace, owners };
      });
    });
    if (job?.workspace === undefined) return;

    const { notice, workspace } = job;
    const timeZone = workspace.timeZone ?? DEFAULT_SETTINGS.timezone;
    // A day as the workspace sees it: a delete at 01:00 Dhaka time is that day, not the day before
    const dayOf = (at: Date) => todayIn(timeZone, at);
    for (const owner of job.owners) {
      const language = owner.language ?? 'en';
      await this.mail.send(
        workspaceDeletionEmail({
          to: owner.email,
          language,
          name: owner.fullName,
          workspace: workspace.name,
          deletesOn: formatIsoDate(dayOf(notice.deletesAt), language),
          lastUsedOn: formatIsoDate(dayOf(notice.lastActiveAt), language),
          signInUrl: `${this.config.appOrigin}/login?workspace=${encodeURIComponent(workspace.slug)}`,
        }),
      );
    }
  }
}
