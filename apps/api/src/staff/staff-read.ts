import type { StaffMember } from '@omnivo/contracts';
import { platformStaff, platformStaffRecoveryCodes, users } from '@omnivo/db';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23b: the team as the console shows it (the team page and /admin/me), one reader for both.
// Only the columns omnivo_platform may read: users' id, email, full_name and deleted_at (0091),
// never the password or anything else of the account. A deleted account is not on the team, as
// StaffGuard says (its row may stay until the cascade's hard delete)
export async function readStaffMembers(tx: Transaction, userId?: string): Promise<StaffMember[]> {
  const rows = await tx
    .select({
      userId: platformStaff.userId,
      email: users.email,
      fullName: users.fullName,
      role: platformStaff.role,
      totpEnabledAt: platformStaff.totpEnabledAt,
      lastSignedInAt: platformStaff.lastSignedInAt,
      createdAt: platformStaff.createdAt,
      version: platformStaff.version,
      // The codes not used yet, counted in the database: a handful of rows per person, and one
      // query for the whole list instead of one per person
      recoveryCodesLeft: sql<number>`(
        SELECT count(*)::int FROM ${platformStaffRecoveryCodes}
        WHERE ${platformStaffRecoveryCodes.userId} = ${platformStaff.userId}
          AND ${platformStaffRecoveryCodes.usedAt} IS NULL)`,
    })
    .from(platformStaff)
    .innerJoin(users, eq(users.id, platformStaff.userId))
    .where(
      and(
        isNull(users.deletedAt),
        userId === undefined ? undefined : eq(platformStaff.userId, userId),
      ),
    )
    // Oldest first: the first super admin at the top, and a stable order between reloads
    .orderBy(asc(platformStaff.createdAt), asc(platformStaff.userId));

  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    twoStep: row.totpEnabledAt === null ? 'not_set_up' : 'on',
    recoveryCodesLeft: row.recoveryCodesLeft,
    lastSignedInAt: row.lastSignedInAt?.toISOString() ?? null,
    addedAt: row.createdAt.toISOString(),
    version: row.version,
  }));
}
