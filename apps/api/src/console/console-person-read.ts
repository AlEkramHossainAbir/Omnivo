import type { ConsolePerson } from '@omnivo/contracts';
import {
  emailVerifications,
  platformPersonWorkspaces,
  platformStaff,
  platformWorkspaceOwners,
  sessions,
  tenants,
  users,
} from '@omnivo/db';
import { and, asc, count, eq, gt, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { notFound } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 31a: how the console reads one person. The transaction is omnivo_platform already
// (PlatformDb.staff, or asPlatform), with no tenant context: 0113's grants show the columns of
// P12 and nothing else, and the view gives the workspaces. Nothing here may read another column:
// the grants refuse it, and that is the point

// The outer query's users.id, always with its table's name. In a select from one table with no
// join (the People list), Drizzle writes a column inside a selected SQL fragment as a bare "id".
// Inside the subqueries below a bare "id" binds to the nearest table that has one (tenants t),
// so the count was always 0. sql.identifier is not a column, so Drizzle leaves it as written
const outerUserId = sql`${sql.identifier('users')}.${sql.identifier('id')}`;

// On the Omnivo team (P7). One fragment for the list and the page, so they never disagree
export const isStaffSql = sql<boolean>`EXISTS (
  SELECT 1 FROM ${platformStaff} s WHERE s.user_id = ${outerUserId}
)`;

// The person's workspaces that are not deleted, through 0113's view
export const workspaceCountSql = sql<number>`(
  SELECT count(*)::int FROM ${platformPersonWorkspaces} pw
  JOIN ${tenants} t ON t.id = pw.tenant_id AND t.deleted_at IS NULL
  WHERE pw.user_id = ${outerUserId}
)`;

// A workspace's owners, counted, for P13's "only owner". Through 0100's view, so the console
// still reads nothing of the workspace's team but who owns it
const ownerCount = sql<number>`(
  SELECT count(*)::int FROM ${platformWorkspaceOwners} o
  WHERE o.tenant_id = ${platformPersonWorkspaces.tenantId}
)`;

// The same table twice in one query needs a second name
const disabler = alias(users, 'disabler');

export async function readConsolePerson(
  tx: Transaction,
  userId: string,
  now: Date,
): Promise<ConsolePerson> {
  const [person] = await tx
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      emailVerified: users.emailVerified,
      disabledAt: users.disabledAt,
      lastSignedInAt: users.lastSignedInAt,
      createdAt: users.createdAt,
      version: users.version,
      disablerId: disabler.id,
      disablerName: disabler.fullName,
      isStaff: isStaffSql,
    })
    .from(users)
    // A left join: the staff member's own account may be gone (no foreign key, 0112)
    .leftJoin(disabler, eq(disabler.id, users.disabledBy))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!person) throw notFound('Person');

  // An ended session nobody cleaned up is not an open sign-in
  const [open] = await tx
    .select({ count: count() })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)));

  // A used link is still returned: "Confirmed by the link on 3 Dec" helps Support
  const [link] = await tx
    .select({
      tenantId: emailVerifications.tenantId,
      sentAt: emailVerifications.sentAt,
      expiresAt: emailVerifications.expiresAt,
      verifiedAt: emailVerifications.verifiedAt,
    })
    .from(emailVerifications)
    .where(eq(emailVerifications.userId, userId));

  const workspaces = await tx
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      owner: platformPersonWorkspaces.isOwner,
      owners: ownerCount,
      joinedAt: platformPersonWorkspaces.joinedAt,
      activeDevices: platformPersonWorkspaces.activeDevices,
      lastSyncAt: platformPersonWorkspaces.lastSyncAt,
    })
    .from(platformPersonWorkspaces)
    .innerJoin(tenants, eq(tenants.id, platformPersonWorkspaces.tenantId))
    .where(and(eq(platformPersonWorkspaces.userId, userId), isNull(tenants.deletedAt)))
    .orderBy(asc(tenants.name));

  return {
    id: person.id,
    fullName: person.fullName,
    email: person.email,
    emailConfirmed: person.emailVerified,
    disabledAt: person.disabledAt?.toISOString() ?? null,
    isStaff: person.isStaff,
    workspaceCount: workspaces.length,
    lastSignedInAt: person.lastSignedInAt?.toISOString() ?? null,
    createdAt: person.createdAt.toISOString(),
    version: person.version,
    disabledBy:
      person.disablerId === null || person.disablerName === null
        ? null
        : { id: person.disablerId, fullName: person.disablerName },
    openSignIns: open?.count ?? 0,
    emailLink:
      link === undefined
        ? null
        : {
            workspaceId: link.tenantId,
            sentAt: link.sentAt?.toISOString() ?? null,
            expiresAt: link.expiresAt.toISOString(),
            confirmedAt: link.verifiedAt?.toISOString() ?? null,
          },
    workspaces: workspaces.map((row) => ({
      id: row.id,
      name: row.name,
      subdomain: row.slug,
      owner: row.owner,
      onlyOwner: row.owner && row.owners === 1,
      joinedAt: row.joinedAt.toISOString(),
      activeDevices: row.activeDevices,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    })),
  };
}
