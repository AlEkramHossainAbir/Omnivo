import { CONSOLE_PERSON_DELETE_BLOCKERS, idleBefore, unconfirmedBefore } from '@omnivo/contracts';
import {
  emailVerifications,
  tenants,
  tenantSettings,
  users,
  workspaceDeletionNotices,
} from '@omnivo/db';
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 41: who the cleanup looks at now. The same reads for the job and (deploy B) the console's
// Cleanup page, so the page shows exactly what the job will do. Read as omnivo_platform
// (PlatformDb.staff, read only): 0100's and 0126's column grants on tenants, 0100's on
// tenant_settings, 0113's on users and email_verifications, 0126's policy on the notices.

const blockersSchema = z.array(z.enum(CONSOLE_PERSON_DELETE_BLOCKERS));

// The workspaces last used before idleBefore(now), and every workspace with an open warning (a
// warned workspace that was used again must be found too, to close its warning). Each with its
// blockers, from 31b's function, parsed with the contract's enum: sql<unknown> and a parse, never
// sql<string[]>, which would only look checked (rule 3). limit + 1 tells "there are more" without
// a second count
export async function workspaceCandidates(tx: Transaction, now: Date, limit: number) {
  const rows = await tx
    .select({
      tenantId: tenants.id,
      name: tenants.name,
      subdomain: tenants.slug,
      lastActiveAt: tenants.lastActiveAt,
      timeZone: tenantSettings.timezone,
      noticeId: workspaceDeletionNotices.id,
      warnedAt: workspaceDeletionNotices.warnedAt,
      deletesAt: workspaceDeletionNotices.deletesAt,
      blockers: sql<unknown>`platform_workspace_delete_blockers(${tenants.id})`,
    })
    .from(tenants)
    .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
    .leftJoin(
      workspaceDeletionNotices,
      and(
        eq(workspaceDeletionNotices.tenantId, tenants.id),
        isNull(workspaceDeletionNotices.closedAt),
      ),
    )
    .where(
      and(
        isNull(tenants.deletedAt),
        or(lt(tenants.lastActiveAt, idleBefore(now)), isNotNull(workspaceDeletionNotices.id)),
      ),
    )
    // The longest unused first: if a run stops at its limit, the oldest go first
    .orderBy(asc(tenants.lastActiveAt), asc(tenants.id))
    .limit(limit + 1);
  return {
    more: rows.length > limit,
    rows: rows
      .slice(0, limit)
      .map((row) => ({ ...row, blockers: blockersSchema.parse(row.blockers) })),
  };
}

// U9: accounts older than 7 days that never confirmed their email, with the workspace their open
// link names (or none: 31b's R4). The blockers are asked per person by the job, inside its
// transaction (31b's rule), so this list may hold a few that will be refused, like a staff member
// who never confirmed: the `staff` blocker keeps the team's own accounts
export async function unconfirmedCandidates(tx: Transaction, now: Date, limit: number) {
  const rows = await tx
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      createdAt: users.createdAt,
      tenantId: emailVerifications.tenantId,
    })
    .from(users)
    .leftJoin(
      emailVerifications,
      and(eq(emailVerifications.userId, users.id), isNull(emailVerifications.verifiedAt)),
    )
    .where(
      and(
        isNull(users.deletedAt),
        eq(users.emailVerified, false),
        lt(users.createdAt, unconfirmedBefore(now)),
      ),
    )
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(limit + 1);
  return { more: rows.length > limit, rows: rows.slice(0, limit) };
}
