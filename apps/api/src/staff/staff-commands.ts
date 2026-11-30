import type { Auth } from '@omnivo/auth';
import {
  emailSchema,
  fullNameSchema,
  newPasswordSchema,
  STAFF_ROLES,
  type StaffRole,
} from '@omnivo/contracts';
import {
  type Db,
  platformStaff,
  platformStaffChallenges,
  platformStaffRecoveryCodes,
  platformStaffRefreshTokens,
  sessions,
  users,
} from '@omnivo/db';
import { asc, eq, inArray, sql } from 'drizzle-orm';

import { created } from '../common/audit/audit.js';
import { platformAudit } from '../platform/platform-audit.js';

// Step 23b (decision 6): the server's command for the team (staff-cli.ts runs it). The only way
// onto the team: no route adds staff, so a stolen console sign-in can't add a second, hidden
// account. It connects as the migrator, the one role with INSERT on platform_staff (0091, 0093);
// a new account's password goes through Better Auth (Auth, as omnivo_app), like a sign-up.
//
// Every row it writes in the audit log has no actor (actorUserId null): no person was signed in.
// The server's own shell history says who ran it.

export interface StaffCommandDeps {
  migrator: Db;
  auth: Pick<Auth, 'signUp' | 'revokeSession' | 'deleteUser'>;
}

// A mistake the person who runs the command can fix (a typo, a missing --name): its message is
// printed without a stack trace
export class StaffCommandError extends Error {
  override name = 'StaffCommandError';
}

export function parseStaffRole(value: string | undefined): StaffRole {
  const role = STAFF_ROLES.find((candidate) => candidate === value);
  if (!role) {
    throw new StaffCommandError(`--role must be one of: ${STAFF_ROLES.join(', ')}.`);
  }
  return role;
}

function parseEmail(value: string | undefined): string {
  const parsed = emailSchema.safeParse(value ?? '');
  if (!parsed.success) throw new StaffCommandError('--email must be an email address.');
  return parsed.data;
}

// The account behind an email. A deleted account (users.deleted_at) is refused rather than
// brought back: whoever deleted it meant it, and the console must not undo that
async function findAccount(migrator: Db, email: string): Promise<{ id: string } | null> {
  const [account] = await migrator
    .select({ id: users.id, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.email, email));
  if (!account) return null;
  if (account.deletedAt !== null) {
    throw new StaffCommandError(`The account of ${email} was deleted.`);
  }
  return account;
}

// Adds someone to the team. An email with an account (an ERP member, most of the team) keeps its
// password; one without gets a new account, which needs a name and a password. The first sign-in
// to the console then sets up the authenticator app
export async function addStaff(
  deps: StaffCommandDeps,
  // The command line's values as parseArgs gives them: undefined for an option left out
  input: {
    email: string | undefined;
    role: string | undefined;
    fullName: string | undefined;
    password: string | undefined;
  },
): Promise<{ userId: string; createdAccount: boolean }> {
  const email = parseEmail(input.email);
  const role = parseStaffRole(input.role);

  let account = await findAccount(deps.migrator, email);
  let createdAccount = false;
  if (!account) {
    const fullName = fullNameSchema.safeParse(input.fullName ?? '');
    if (!fullName.success) {
      throw new StaffCommandError(`${email} has no account yet: give the person's --name.`);
    }
    if (input.password === undefined) {
      throw new StaffCommandError(
        `${email} has no account yet: pass --password-stdin and type the new password.`,
      );
    }
    const password = newPasswordSchema.safeParse(input.password);
    if (!password.success) {
      throw new StaffCommandError('The password needs 8 to 128 characters.');
    }
    const identity = await deps.auth.signUp({
      email,
      password: password.data,
      fullName: fullName.data,
    });
    // Better Auth signs a new account in at once (autoSignIn); nobody uses this session
    await deps.auth.revokeSession(identity.sessionId);
    account = { id: identity.userId };
    createdAccount = true;
  }

  const userId = account.id;
  try {
    const added = await deps.migrator.transaction(async (tx) => {
      const [row] = await tx
        .insert(platformStaff)
        .values({ userId, role })
        .onConflictDoNothing()
        .returning({ userId: platformStaff.userId });
      if (!row) return false;
      await platformAudit(tx, {
        action: 'staff.added',
        entityType: 'staff',
        entityId: userId,
        changes: created({ role }),
        actorUserId: null,
      });
      return true;
    });
    if (!added) {
      throw new StaffCommandError(`${email} is on the team already. Change roles in the console.`);
    }
  } catch (error) {
    // A new account that did not make it onto the team is taken back, so running the command
    // again starts clean (and does not ask for a password that nobody remembers)
    if (createdAccount) await deps.auth.deleteUser(userId);
    throw error;
  }
  return { userId, createdAccount };
}

export async function listStaff(
  deps: Pick<StaffCommandDeps, 'migrator'>,
): Promise<{ email: string; fullName: string; role: StaffRole; twoStep: boolean }[]> {
  const rows = await deps.migrator
    .select({
      email: users.email,
      fullName: users.fullName,
      role: platformStaff.role,
      totpEnabledAt: platformStaff.totpEnabledAt,
    })
    .from(platformStaff)
    .innerJoin(users, eq(users.id, platformStaff.userId))
    .orderBy(asc(platformStaff.createdAt));
  return rows.map((row) => ({
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    twoStep: row.totpEnabledAt !== null,
  }));
}

// The way back when the last super admin lost both the phone and the recovery codes: the team
// page can't help them (nobody may reset themselves, and nobody else may reset a super admin if
// there is no other). The same as the page's reset, with the sessions deleted here at once: the
// migrator may, and there is no second role to wait for
export async function resetStaffTwoStep(
  deps: Pick<StaffCommandDeps, 'migrator'>,
  input: { email: string | undefined },
): Promise<void> {
  const email = parseEmail(input.email);
  const account = await findAccount(deps.migrator, email);
  if (!account) throw new StaffCommandError(`${email} has no account.`);
  const userId = account.id;

  await deps.migrator.transaction(async (tx) => {
    const [row] = await tx
      .update(platformStaff)
      .set({
        totpSealed: null,
        totpKeyVersion: null,
        totpEnabledAt: null,
        totpLastStep: null,
        updatedBy: null,
        version: sql`${platformStaff.version} + 1`,
      })
      .where(eq(platformStaff.userId, userId))
      .returning({ userId: platformStaff.userId });
    if (!row) throw new StaffCommandError(`${email} is not on the team.`);
    await tx
      .delete(platformStaffRecoveryCodes)
      .where(eq(platformStaffRecoveryCodes.userId, userId));
    const tokens = await tx
      .delete(platformStaffRefreshTokens)
      .where(eq(platformStaffRefreshTokens.userId, userId))
      .returning({ sessionId: platformStaffRefreshTokens.sessionId });
    const challenges = await tx
      .delete(platformStaffChallenges)
      .where(eq(platformStaffChallenges.userId, userId))
      .returning({ sessionId: platformStaffChallenges.sessionId });
    // Only the console's sessions, never the person's ERP sign-ins (staff-sessions.ts)
    const sessionIds = [...new Set([...tokens, ...challenges].map((r) => r.sessionId))];
    if (sessionIds.length > 0) await tx.delete(sessions).where(inArray(sessions.id, sessionIds));
    await platformAudit(tx, {
      action: 'staff.two_step_reset',
      entityType: 'staff',
      entityId: userId,
      actorUserId: null,
    });
  });
}
