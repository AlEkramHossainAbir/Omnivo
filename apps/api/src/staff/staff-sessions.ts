import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Auth } from '@omnivo/auth';
import { platformStaffChallenges, platformStaffRefreshTokens } from '@omnivo/db';
import { eq, lte, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';
import { AUTH } from '../infra/tokens.js';

// Step 23b: how a staff sign-in ends. Two halves, because two database roles own them (mine 43):
//
// 1. Inside the platform transaction (omnivo_platform): delete the sign-in's refresh tokens and
//    its challenge. This alone ends it: the cookie no longer renews anything, and a half-done
//    sign-in has no challenge to finish. It commits with the change that caused it (a reset, a
//    removal), or not at all.
// 2. After the commit (omnivo_app): delete the Better Auth session the password step made.
//    omnivo_platform has no right on sessions (0093), and the console needs none: the session only
//    named the sign-in. Best effort: a failure here leaves a session that nothing can use, which
//    Better Auth's own end (a day) removes anyway.
//
// Only the sessions a staff sign-in made, never all of the person's sessions: most of the team
// are members of a workspace too, and a reset in the console must not sign them out of the ERP.

// The session ids, once each: a sign-in has many refresh rows (one per refresh) and one session
function sessionIdsOf(rows: { sessionId: string }[]): string[] {
  return [...new Set(rows.map((row) => row.sessionId))];
}

// Every staff sign-in of one person, done or halfway: a reset, a removal
export async function endStaffSignInsOf(tx: Transaction, userId: string): Promise<string[]> {
  const tokens = await tx
    .delete(platformStaffRefreshTokens)
    .where(eq(platformStaffRefreshTokens.userId, userId))
    .returning({ sessionId: platformStaffRefreshTokens.sessionId });
  const challenges = await tx
    .delete(platformStaffChallenges)
    .where(eq(platformStaffChallenges.userId, userId))
    .returning({ sessionId: platformStaffChallenges.sessionId });
  return sessionIdsOf([...tokens, ...challenges]);
}

// One sign-in: a sign-out, or a refresh token that came back after it was used
export async function endStaffSignIn(tx: Transaction, sessionId: string): Promise<void> {
  await tx
    .delete(platformStaffRefreshTokens)
    .where(eq(platformStaffRefreshTokens.sessionId, sessionId));
  await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.sessionId, sessionId));
}

// The rows whose time is up, everyone's. Run at each sign-in, so the two tables stay small with
// no job to schedule: an ended challenge or refresh token can never be used again, and its
// session is dropped with it
export async function endEndedStaffSignIns(tx: Transaction): Promise<string[]> {
  const tokens = await tx
    .delete(platformStaffRefreshTokens)
    .where(lte(platformStaffRefreshTokens.expiresAt, sql`now()`))
    .returning({ sessionId: platformStaffRefreshTokens.sessionId });
  const challenges = await tx
    .delete(platformStaffChallenges)
    .where(lte(platformStaffChallenges.expiresAt, sql`now()`))
    .returning({ sessionId: platformStaffChallenges.sessionId });
  return sessionIdsOf([...tokens, ...challenges]);
}

@Injectable()
export class StaffSessions {
  private readonly logger = new Logger('StaffSessions');

  constructor(@Inject(AUTH) private readonly auth: Pick<Auth, 'revokeSession'>) {}

  // Half 2 above. Never throws: the sign-in is already over (half 1 committed), so a failure here
  // must not turn a sign-out or a reset into a 500 that tells the person it did not happen
  async revoke(sessionIds: readonly string[]): Promise<void> {
    for (const sessionId of new Set(sessionIds)) {
      try {
        await this.auth.revokeSession(sessionId);
      } catch (error) {
        this.logger.warn(
          `Could not delete the session ${sessionId} of an ended staff sign-in`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
