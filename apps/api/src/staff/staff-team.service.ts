import { Injectable } from '@nestjs/common';
import {
  type ChangeStaffRoleInput,
  STAFF_ROLE_PERMISSIONS,
  type StaffList,
  type StaffMe,
  type StaffMember,
  type StaffRole,
} from '@omnivo/contracts';
import { platformStaff, platformStaffRecoveryCodes, platformStaffRefreshTokens } from '@omnivo/db';
import { and, desc, eq, ne, sql } from 'drizzle-orm';

import { diff } from '../common/audit/audit.js';
import { isCheckViolation } from '../common/db/pg-errors.js';
import { AppError, versionConflict } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId, staffPrincipal } from '../platform/staff-context.js';
import { readStaffMembers } from './staff-read.js';
import { endStaffSignInsOf, StaffSessions } from './staff-sessions.js';

function staffNotFound(): AppError {
  return new AppError(404, 'staff_not_found', 'This person is not on the Omnivo team.');
}

// Nobody changes their own staff account here (decision 6): a super admin who took their own
// role away by mistake could not give it back, and one who reset their own app would lock
// themselves out of the page that fixes it
function staffSelf(): AppError {
  return new AppError(409, 'staff_self', 'You can’t change your own staff account here.');
}

function lastSuperAdmin(): AppError {
  return new AppError(409, 'staff_last_super_admin', 'The team needs at least one super admin.');
}

// The trigger's refusal (0093) in the person's words. The API checks first (lockedRow's caller),
// so this is the net for two super admins who take each other's role at the same moment: each
// check passes, and the trigger's lock lets only the first one through
function mapped(error: unknown): unknown {
  return isCheckViolation(error, 'platform_staff_last_super_admin') ? lastSuperAdmin() : error;
}

// Step 23b: who is signed in (/admin/me) and the team page (decision 6). The team routes need
// platform.staff.manage, which only super admins have; /admin/me is any member of the team.
@Injectable()
export class StaffTeamService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly sessions: StaffSessions,
  ) {}

  me(): Promise<StaffMe> {
    const principal = staffPrincipal();
    if (!principal) throw new Error('No staff member — is this route auth: staff?');
    return this.platformDb.staff(
      async (tx) => {
        const [member] = await readStaffMembers(tx, principal.userId);
        // StaffGuard read the row a moment ago; taken off since, it is the guard's own answer
        if (!member) {
          throw new AppError(403, 'staff_only', 'This account is not on the Omnivo team.');
        }
        // The end of this sign-in, from its refresh rows (all of one sign-in end together). A
        // token signed with no sign-in behind it (the API's own tests) ends when the token does
        const [signIn] = await tx
          .select({ expiresAt: platformStaffRefreshTokens.expiresAt })
          .from(platformStaffRefreshTokens)
          .where(eq(platformStaffRefreshTokens.sessionId, principal.sessionId))
          .orderBy(desc(platformStaffRefreshTokens.expiresAt))
          .limit(1);
        return {
          user: { id: member.userId, email: member.email, fullName: member.fullName },
          role: member.role,
          // A copy: the contracts' list is read only, the answer's array is not
          permissions: [...STAFF_ROLE_PERMISSIONS[member.role]],
          recoveryCodesLeft: member.recoveryCodesLeft,
          sessionExpiresAt: (signIn?.expiresAt ?? principal.expiresAt).toISOString(),
        };
      },
      { readOnly: true },
    );
  }

  list(): Promise<StaffList> {
    return this.platformDb.staff(async (tx) => ({ items: await readStaffMembers(tx) }), {
      readOnly: true,
    });
  }

  async changeRole(userId: string, input: ChangeStaffRoleInput): Promise<StaffMember> {
    this.notSelf(userId);
    try {
      return await this.platformDb.staff(async (tx) => {
        const before = await this.lockedRow(tx, userId, input.version);
        // The same role again changes nothing: no new version, no audit row
        if (before.role !== input.role) {
          if (before.role === 'super_admin') await this.keepASuperAdmin(tx, userId);
          await tx
            .update(platformStaff)
            .set({
              role: input.role,
              updatedBy: currentStaffId(),
              version: sql`${platformStaff.version} + 1`,
            })
            .where(eq(platformStaff.userId, userId));
          await platformAudit(tx, {
            action: 'staff.role_changed',
            entityType: 'staff',
            entityId: userId,
            changes: diff({ role: before.role }, { role: input.role }),
          });
        }
        // No sign-out: StaffGuard reads the role on every request, so the new role counts from
        // the person's next click
        return this.memberAfter(tx, userId);
      });
    } catch (error) {
      throw mapped(error);
    }
  }

  // A lost phone: the app's secret and every recovery code go, and the person's console sign-ins
  // end now. Their next sign-in sets up a new app (startChallenge sees no secret)
  async resetTwoStep(userId: string, version: number): Promise<StaffMember> {
    this.notSelf(userId);
    const { member, endSessions } = await this.platformDb.staff(async (tx) => {
      await this.lockedRow(tx, userId, version);
      await tx
        .update(platformStaff)
        .set({
          totpSealed: null,
          totpKeyVersion: null,
          totpEnabledAt: null,
          totpLastStep: null,
          updatedBy: currentStaffId(),
          version: sql`${platformStaff.version} + 1`,
        })
        .where(eq(platformStaff.userId, userId));
      await tx
        .delete(platformStaffRecoveryCodes)
        .where(eq(platformStaffRecoveryCodes.userId, userId));
      const ended = await endStaffSignInsOf(tx, userId);
      await platformAudit(tx, {
        action: 'staff.two_step_reset',
        entityType: 'staff',
        entityId: userId,
      });
      return { member: await this.memberAfter(tx, userId), endSessions: ended };
    });
    await this.sessions.revoke(endSessions);
    return member;
  }

  // Off the team. The account stays, with its workspaces: only the staff row, its recovery codes
  // and its console sign-ins go (they hang on users, not on platform_staff, so nothing cascades)
  async remove(userId: string, version: number): Promise<void> {
    this.notSelf(userId);
    const endSessions = await this.platformDb
      .staff(async (tx) => {
        const before = await this.lockedRow(tx, userId, version);
        if (before.role === 'super_admin') await this.keepASuperAdmin(tx, userId);
        await tx.delete(platformStaff).where(eq(platformStaff.userId, userId));
        await tx
          .delete(platformStaffRecoveryCodes)
          .where(eq(platformStaffRecoveryCodes.userId, userId));
        const ended = await endStaffSignInsOf(tx, userId);
        await platformAudit(tx, {
          action: 'staff.removed',
          entityType: 'staff',
          entityId: userId,
          changes: diff({ role: before.role }, { role: null }),
        });
        return ended;
      })
      .catch((error: unknown) => {
        throw mapped(error);
      });
    await this.sessions.revoke(endSessions);
  }

  // ------------------------------------------------------------------------------------------

  private notSelf(userId: string): void {
    if (userId === currentStaffId()) throw staffSelf();
  }

  // The row, locked until the transaction ends, at the version the page had. FOR UPDATE: a
  // second change to the same person waits here and then sees the first one's new version
  private async lockedRow(
    tx: Transaction,
    userId: string,
    version: number,
  ): Promise<{ role: StaffRole }> {
    const [row] = await tx
      .select({ role: platformStaff.role, version: platformStaff.version })
      .from(platformStaff)
      .where(eq(platformStaff.userId, userId))
      .for('update');
    if (!row) throw staffNotFound();
    if (row.version !== version) throw versionConflict();
    return row;
  }

  // The API's own check before the trigger's, for the answer's words. With the caller a super
  // admin who can't change themselves, it fails only in the race the trigger is there for
  private async keepASuperAdmin(tx: Transaction, userId: string): Promise<void> {
    const [other] = await tx
      .select({ userId: platformStaff.userId })
      .from(platformStaff)
      .where(and(eq(platformStaff.role, 'super_admin'), ne(platformStaff.userId, userId)))
      .limit(1);
    if (!other) throw lastSuperAdmin();
  }

  private async memberAfter(tx: Transaction, userId: string): Promise<StaffMember> {
    const [member] = await readStaffMembers(tx, userId);
    // The row was locked and changed in this transaction, so it is there; its account was
    // deleted meanwhile only if the cascade raced the lock, which the lock prevents
    if (!member) throw staffNotFound();
    return member;
  }
}
