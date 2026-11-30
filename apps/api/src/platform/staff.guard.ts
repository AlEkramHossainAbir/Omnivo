import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { staffRoleCan } from '@omnivo/contracts';
import { platformStaff, users } from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { routeOf } from '../common/http/endpoint.js';
import { PlatformDb } from './platform-db.js';
import { currentStaffId } from './staff-context.js';

// Step 23a: "may this staff member do this?", for the routes the contract marks auth: 'staff'.
// After AuthGuard (which checked the token) and global, like PermissionGuard: the permission comes
// from the contract (route.staffPermission), never from a decorator someone has to remember, so
// the contract, the OpenAPI document and the real guard can't drift apart. Every other route
// passes straight through.
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly platformDb: PlatformDb) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = routeOf(context);
    if (route?.auth !== 'staff') return true;

    // The role is read on every request, not kept in the token or a cache: a role taken away, or
    // an account deleted, closes the console at once instead of 15 minutes later. One primary-key
    // read on a table of a few rows, on a console a handful of people use
    const userId = currentStaffId();
    const [staff] = await this.platformDb.staff(
      (tx) =>
        tx
          .select({ role: platformStaff.role })
          .from(platformStaff)
          .innerJoin(users, eq(users.id, platformStaff.userId))
          .where(and(eq(platformStaff.userId, userId), isNull(users.deletedAt))),
      { readOnly: true },
    );
    // A real token of a person who is not staff (any more): signed in, but not one of the team
    if (!staff) {
      throw new AppError(403, 'staff_only', 'This account is not on the Omnivo team.');
    }
    // Step 23b: null = any member of the team (http.ts), so being on the team was the whole check
    const permission = route.staffPermission;
    if (permission !== null && !staffRoleCan(staff.role, permission)) {
      throw new AppError(
        403,
        'staff_permission_missing',
        `Missing staff permission: ${permission}.`,
        { params: { permission } },
      );
    }
    return true;
  }
}
