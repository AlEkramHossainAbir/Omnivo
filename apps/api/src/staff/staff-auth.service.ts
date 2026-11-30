import { Inject, Injectable } from '@nestjs/common';
import {
  type Auth,
  AuthError,
  type Identity,
  type IssuedTokens,
  base32Decode,
  newTotpSecret,
  otpauthUri,
  type TotpOptions,
  verifyTotp,
} from '@omnivo/auth';
import {
  type ErrorCode,
  formatRecoveryCode,
  STAFF_CHALLENGE_MINUTES,
  STAFF_CHALLENGE_TRIES,
  STAFF_SESSION_HOURS,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  TWO_STEP_CODE_DIGITS,
  TWO_STEP_PERIOD_SECONDS,
} from '@omnivo/contracts';
import {
  platformStaff,
  platformStaffChallenges,
  platformStaffRecoveryCodes,
  platformStaffRefreshTokens,
  users,
} from '@omnivo/db';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';

import { isForeignKeyViolation } from '../common/db/pg-errors.js';
import { AppError } from '../common/http/app-error.js';
import { currentRequest } from '../common/request/request-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { AUTH, CONFIG } from '../infra/tokens.js';
import { type CredentialsKey, openSecret, sealSecret } from '../payments/credentials.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { StaffLimits } from './staff-limits.js';
import { newRecoveryCodes, newStaffToken, sha256Hex } from './staff-secrets.js';
import { endEndedStaffSignIns, endStaffSignIn, StaffSessions } from './staff-sessions.js';

// What every authenticator app shows by default (staff.ts in the contracts)
const TOTP: TotpOptions = { digits: TWO_STEP_CODE_DIGITS, periodSeconds: TWO_STEP_PERIOD_SECONDS };

// The name in the person's app, before their email: "Omnivo Admin (farhana@omnivo.app)". Not
// "Omnivo": an ERP account with the same email may be in the same app one day
const TOTP_ISSUER = 'Omnivo Admin';

function invalidCredentials(): AppError {
  return new AppError(401, 'invalid_credentials', 'Email or password is incorrect.');
}

function challengeEnded(): AppError {
  return new AppError(
    401,
    'staff_challenge_ended',
    'This sign-in has ended. Sign in again with your password.',
  );
}

function sessionEnded(): AppError {
  return new AppError(401, 'session_ended', 'The session has ended. Sign in again.');
}

function tooMany(minutes: number): AppError {
  return new AppError(
    429,
    'staff_sign_in_too_many',
    `Too many tries. Wait ${String(minutes)} minutes.`,
    { params: { minutes } },
  );
}

// The client's address for the limits. null only outside a request, which these routes never are
function clientAddress(): string | null {
  return currentRequest()?.ipAddress ?? null;
}

// A challenge found by its token, with the person's email for the limits
interface Challenge {
  id: string;
  userId: string;
  sessionId: string;
  kind: 'code' | 'setup';
  secretSealed: Buffer | null;
  secretKeyVersion: number | null;
  tries: number;
  expired: boolean;
  email: string;
}

// What the second step does to the refresh table, once the code is right
interface Grant {
  userId: string;
  sessionId: string;
  refreshToken: string;
  // When the sign-in ends: STAFF_SESSION_HOURS after the code
  expiresAt: Date;
}

// A step's answer, decided inside the transaction and acted on after it commits. A refusal is
// returned, not thrown: a throw would roll back what the refusal itself must keep (a wrong try's
// count, a used-up challenge's deletion)
type Outcome<T> =
  | {
      ok: false;
      error: AppError;
      // A wrong password or code counts against the limits; an ended challenge does not (nothing
      // was guessed)
      miss: { email: string } | null;
      // The Better Auth sessions to drop once the transaction committed
      endSessions: string[];
    }
  | { ok: true; value: T };

function refused<T>(
  error: AppError,
  {
    miss = null,
    endSessions = [],
  }: { miss?: { email: string } | null; endSessions?: string[] } = {},
): Outcome<T> {
  return { ok: false, error, miss, endSessions };
}

// Step 23b (decisions 2–5): the Admin console's two-step sign-in, its refresh and its sign-out.
// Every write goes through PlatformDb.staff (omnivo_platform), which alone may touch the staff
// tables; the password itself is Better Auth's, through Auth (omnivo_app), like a member's.
@Injectable()
export class StaffAuthService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly limits: StaffLimits,
    private readonly sessions: StaffSessions,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  // The password step. Answers with a challenge for the code, or for the app's setup
  async signIn(input: StaffSignInInput): Promise<StaffSignInResult> {
    const address = clientAddress();
    // Before the password, so a guesser over the limit learns nothing, not even a right password
    const wait = await this.limits.wait(input.email, address);
    if (wait > 0) throw tooMany(wait);

    let identity: Identity;
    try {
      // keepSignedIn false: the session Better Auth makes ends in a day. The staff sign-in itself
      // ends sooner (12 hours, the refresh rows), and the session only names it
      identity = await this.auth.signIn({
        email: input.email,
        password: input.password,
        keepSignedIn: false,
      });
    } catch (error) {
      if (error instanceof AuthError && error.code === 'INVALID_CREDENTIALS') {
        await this.limits.miss(input.email, address);
        throw invalidCredentials();
      }
      throw error;
    }

    // From here the password was right and a session exists. Whatever goes wrong next, nothing may
    // use that session, so every way out of this block that is not a challenge drops it
    try {
      const outcome = await this.platformDb.staff((tx) => this.startChallenge(tx, identity));
      await this.sessions.revoke(outcome.endSessions);
      if (outcome.result === null) {
        // A right password of someone who is not on the team: the same answer and the same count
        // as a wrong one, so the console never says that an ERP account's password was right
        await this.limits.miss(input.email, address);
        throw invalidCredentials();
      }
      return outcome.result;
    } catch (error) {
      await this.sessions.revoke([identity.sessionId]);
      throw error;
    }
  }

  // The second step with the app's code or a recovery code
  async twoStep(input: StaffTwoStepInput): Promise<IssuedTokens> {
    const outcome = await this.platformDb.staff((tx) =>
      this.withChallenge(
        tx,
        input.challenge,
        'code',
        async (challenge): Promise<Outcome<Grant>> => {
          const accepted =
            input.method === 'code'
              ? await this.acceptCode(tx, challenge.userId, input.code)
              : await this.acceptRecoveryCode(tx, challenge.userId, input.code);
          if (!accepted) {
            return this.wrongTry(
              tx,
              challenge,
              input.method === 'code' ? 'two_step_code_wrong' : 'recovery_code_wrong',
            );
          }
          if (input.method === 'recovery') {
            await platformAudit(tx, {
              action: 'staff.recovery_code_used',
              entityType: 'staff',
              entityId: challenge.userId,
              actorUserId: challenge.userId,
            });
          }
          return { ok: true, value: await this.grant(tx, challenge) };
        },
      ),
    );
    return this.issue(await this.settle(outcome));
  }

  // The first code from a new app: turns two-step on, makes the recovery codes, and signs in
  async setUpTwoStep(
    input: StaffTwoStepSetupInput,
  ): Promise<{ tokens: IssuedTokens; recoveryCodes: string[] }> {
    const outcome = await this.platformDb.staff((tx) =>
      this.withChallenge(
        tx,
        input.challenge,
        'setup',
        async (challenge): Promise<Outcome<{ grant: Grant; recoveryCodes: string[] }>> => {
          // The kind check (setup ⇒ a sealed secret) is the table's too, so both are set here
          if (challenge.secretSealed === null || challenge.secretKeyVersion === null) {
            throw new Error(`Setup challenge ${challenge.id} has no secret`);
          }
          const secret = this.open(challenge.secretSealed, challenge.secretKeyVersion, challenge);
          const step = verifyTotp(secret, input.code, Date.now(), TOTP);
          if (step === null) return this.wrongTry(tx, challenge, 'two_step_code_wrong');

          // The sealed bytes move as they are: the challenge sealed them with platform_staff's
          // context and the person's id (startChallenge). "totp_sealed IS NULL": a second tab
          // that set the app up a moment ago wins, and this older QR code is not put over it
          const [turnedOn] = await tx
            .update(platformStaff)
            .set({
              totpSealed: challenge.secretSealed,
              totpKeyVersion: challenge.secretKeyVersion,
              totpEnabledAt: sql`now()`,
              // The code just typed is the first one accepted: it never works a second time
              totpLastStep: step,
              updatedBy: challenge.userId,
              version: sql`${platformStaff.version} + 1`,
            })
            .where(
              and(eq(platformStaff.userId, challenge.userId), isNull(platformStaff.totpSealed)),
            )
            .returning({ userId: platformStaff.userId });
          if (!turnedOn) {
            await tx
              .delete(platformStaffChallenges)
              .where(eq(platformStaffChallenges.id, challenge.id));
            return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
          }

          // New codes replace any old ones: after a reset the old paper must stop working
          await tx
            .delete(platformStaffRecoveryCodes)
            .where(eq(platformStaffRecoveryCodes.userId, challenge.userId));
          const recoveryCodes = newRecoveryCodes();
          await tx.insert(platformStaffRecoveryCodes).values(
            recoveryCodes.map((code) => ({
              userId: challenge.userId,
              codeHash: sha256Hex(code),
            })),
          );
          await platformAudit(tx, {
            action: 'staff.two_step_enabled',
            entityType: 'staff',
            entityId: challenge.userId,
            actorUserId: challenge.userId,
          });
          return {
            ok: true,
            value: {
              grant: await this.grant(tx, challenge),
              recoveryCodes: recoveryCodes.map(formatRecoveryCode),
            },
          };
        },
      ),
    );
    const { grant, recoveryCodes } = await this.settle(outcome);
    return { tokens: await this.issue(grant), recoveryCodes };
  }

  // A new access token for the cookie, and a new cookie: the old one works once (decision 4)
  async refresh(refreshToken: string | undefined): Promise<IssuedTokens> {
    if (refreshToken === undefined || refreshToken === '') throw sessionEnded();
    const outcome = await this.platformDb.staff(async (tx): Promise<Outcome<Grant>> => {
      const tokenHash = sha256Hex(refreshToken);
      // One UPDATE: two requests with the same cookie (two tabs at once) can't both see
      // "used_at IS NULL"; the second gets no row and is taken for a copied cookie below
      const [used] = await tx
        .update(platformStaffRefreshTokens)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(platformStaffRefreshTokens.tokenHash, tokenHash),
            isNull(platformStaffRefreshTokens.usedAt),
            gt(platformStaffRefreshTokens.expiresAt, sql`now()`),
          ),
        )
        .returning({
          sessionId: platformStaffRefreshTokens.sessionId,
          userId: platformStaffRefreshTokens.userId,
          expiresAt: platformStaffRefreshTokens.expiresAt,
        });

      if (!used) {
        const [seen] = await tx
          .select({
            sessionId: platformStaffRefreshTokens.sessionId,
            usedAt: platformStaffRefreshTokens.usedAt,
          })
          .from(platformStaffRefreshTokens)
          .where(eq(platformStaffRefreshTokens.tokenHash, tokenHash));
        // A used token back again: someone kept a copy. Nobody can tell the real one from the
        // copy, so the whole sign-in ends for both, as a member's does (refresh-token.ts)
        if (seen?.usedAt) {
          await endStaffSignIn(tx, seen.sessionId);
          return refused(sessionEnded(), { endSessions: [seen.sessionId] });
        }
        return refused(sessionEnded());
      }

      // Still on the team? The guard checks this on every /admin request too; here it also ends
      // the sign-in of someone taken off between two refreshes, instead of renewing it
      if (!(await this.isStaff(tx, used.userId))) {
        await endStaffSignIn(tx, used.sessionId);
        return refused(sessionEnded(), { endSessions: [used.sessionId] });
      }

      const token = newStaffToken();
      try {
        // The same end as the old row (mine 45): a refresh renews the token, never the sign-in.
        // In a savepoint (a nested transaction), so a refused INSERT leaves the outer transaction
        // usable and the refusal below can still commit
        await tx.transaction((savepoint) =>
          savepoint.insert(platformStaffRefreshTokens).values({
            sessionId: used.sessionId,
            userId: used.userId,
            tokenHash: sha256Hex(token),
            expiresAt: used.expiresAt,
          }),
        );
      } catch (error) {
        // The session went between the UPDATE and this INSERT (its Better Auth session was
        // deleted): the sign-in is over, which is a 401, not a 500
        if (
          isForeignKeyViolation(error, 'platform_staff_refresh_tokens_session_id_sessions_id_fk')
        ) {
          return refused(sessionEnded());
        }
        throw error;
      }
      return {
        ok: true,
        value: {
          userId: used.userId,
          sessionId: used.sessionId,
          refreshToken: token,
          expiresAt: used.expiresAt,
        },
      };
    });
    return this.issue(await this.settle(outcome));
  }

  // The cookie's sign-in ends, whatever state it is in. Always quiet: signing out twice, or with
  // an old cookie, is still "signed out"
  async signOut(refreshToken: string | undefined): Promise<void> {
    if (refreshToken === undefined || refreshToken === '') return;
    const sessionId = await this.platformDb.staff(async (tx) => {
      const [row] = await tx
        .select({ sessionId: platformStaffRefreshTokens.sessionId })
        .from(platformStaffRefreshTokens)
        .where(eq(platformStaffRefreshTokens.tokenHash, sha256Hex(refreshToken)));
      if (!row) return null;
      await endStaffSignIn(tx, row.sessionId);
      return row.sessionId;
    });
    if (sessionId !== null) await this.sessions.revoke([sessionId]);
  }

  // ------------------------------------------------------------------------------------------

  // The password step's database half: the person must be on the team; their earlier half-done
  // sign-ins go, and a new challenge names this one
  private async startChallenge(
    tx: Transaction,
    identity: Identity,
  ): Promise<{ result: StaffSignInResult | null; endSessions: string[] }> {
    // Everyone's ended rows first, so the tables stay small (staff-sessions.ts)
    const endSessions = await endEndedStaffSignIns(tx);

    const [staff] = await tx
      .select({ email: users.email, totpSealed: platformStaff.totpSealed })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, identity.userId), isNull(users.deletedAt)));
    if (!staff) return { result: null, endSessions };

    // One challenge at a time per person: a new sign-in (a second tab, or after a closed one)
    // replaces the old challenge, so its tries can't add up with this one's. Its session goes too
    const earlier = await tx
      .delete(platformStaffChallenges)
      .where(eq(platformStaffChallenges.userId, identity.userId))
      .returning({ sessionId: platformStaffChallenges.sessionId });

    const token = newStaffToken();
    // Not set up (the first sign-in, or the first after a reset): a new secret, sealed at once.
    // Sealed with platform_staff's context, not the challenge's, so setUpTwoStep can move the
    // bytes to the person's row without opening and sealing them again
    const secret = staff.totpSealed === null ? newTotpSecret() : null;
    const sealed =
      secret === null ? null : sealSecret(this.key(), 'platform_staff', identity.userId, secret);
    const [challenge] = await tx
      .insert(platformStaffChallenges)
      .values({
        userId: identity.userId,
        sessionId: identity.sessionId,
        tokenHash: sha256Hex(token),
        kind: secret === null ? 'code' : 'setup',
        secretSealed: sealed?.sealed ?? null,
        secretKeyVersion: sealed?.keyVersion ?? null,
        // The database's clock, as created_at's: the table's check (at most 5 minutes after
        // created_at) holds whatever the API's own clock says
        expiresAt: sql`now() + make_interval(mins => ${STAFF_CHALLENGE_MINUTES}::int)`,
      })
      .returning({ expiresAt: platformStaffChallenges.expiresAt });
    if (!challenge) throw new Error('The staff challenge was not saved');

    const allEnded = [...endSessions, ...earlier.map((row) => row.sessionId)];
    const expiresAt = challenge.expiresAt.toISOString();
    if (secret === null) {
      return { result: { step: 'code', challenge: token, expiresAt }, endSessions: allEnded };
    }
    return {
      result: {
        step: 'setup',
        challenge: token,
        expiresAt,
        secret,
        otpauthUri: otpauthUri({
          issuer: TOTP_ISSUER,
          accountName: staff.email,
          secret,
          options: TOTP,
        }),
      },
      endSessions: allEnded,
    };
  }

  // The checks both second steps share, then the step's own work. The challenge's row is locked
  // (FOR UPDATE) until the transaction ends: two codes sent at once are checked one after the
  // other, so they can't both get a try that only one of them had left
  private async withChallenge<T>(
    tx: Transaction,
    token: string,
    kind: Challenge['kind'],
    step: (challenge: Challenge) => Promise<Outcome<T>>,
  ): Promise<Outcome<T>> {
    const [challenge] = await tx
      .select({
        id: platformStaffChallenges.id,
        userId: platformStaffChallenges.userId,
        sessionId: platformStaffChallenges.sessionId,
        kind: platformStaffChallenges.kind,
        secretSealed: platformStaffChallenges.secretSealed,
        secretKeyVersion: platformStaffChallenges.secretKeyVersion,
        tries: platformStaffChallenges.tries,
        expired: sql<boolean>`${platformStaffChallenges.expiresAt} <= now()`,
        email: users.email,
      })
      .from(platformStaffChallenges)
      .innerJoin(users, eq(users.id, platformStaffChallenges.userId))
      .where(eq(platformStaffChallenges.tokenHash, sha256Hex(token)))
      // Only the challenge's row: locking users would need UPDATE on it, which omnivo_platform
      // has not (and must not have)
      .for('update', { of: platformStaffChallenges });

    if (!challenge) return refused(challengeEnded());
    if (challenge.expired) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
      return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
    }
    // A code sent to the setup route or the other way round is a bug in the console, not a
    // guess: refused without spending a try
    if (challenge.kind !== kind) return refused(challengeEnded());

    const wait = await this.limits.wait(challenge.email, clientAddress());
    if (wait > 0) return refused(tooMany(wait));

    // Taken off the team, or reset, between the two steps: this half-done sign-in is over
    const [staff] = await tx
      .select({ totpSealed: platformStaff.totpSealed })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, challenge.userId), isNull(users.deletedAt)));
    if (!staff || (kind === 'code' && staff.totpSealed === null)) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
      return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
    }
    return step(challenge);
  }

  // The app's code: right for now (±30 seconds), and newer than the last code accepted. Both in
  // one UPDATE: "totp_last_step < step" is checked and moved under the row's lock, so the same
  // code sent twice at once, or seen over a shoulder and typed a minute later, works only once
  private async acceptCode(tx: Transaction, userId: string, code: string): Promise<boolean> {
    const [staff] = await tx
      .select({
        totpSealed: platformStaff.totpSealed,
        totpKeyVersion: platformStaff.totpKeyVersion,
      })
      .from(platformStaff)
      .where(eq(platformStaff.userId, userId));
    if (!staff?.totpSealed || staff.totpKeyVersion === null) return false;
    const secret = this.open(staff.totpSealed, staff.totpKeyVersion, { userId });
    const step = verifyTotp(secret, code, Date.now(), TOTP);
    if (step === null) return false;
    const moved = await tx
      .update(platformStaff)
      .set({ totpLastStep: step })
      .where(and(eq(platformStaff.userId, userId), lt(platformStaff.totpLastStep, step)))
      .returning({ userId: platformStaff.userId });
    return moved.length > 0;
  }

  // A recovery code: one of the person's, not used yet. Used up in the same UPDATE that finds it
  private async acceptRecoveryCode(
    tx: Transaction,
    userId: string,
    code: string,
  ): Promise<boolean> {
    const used = await tx
      .update(platformStaffRecoveryCodes)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(platformStaffRecoveryCodes.userId, userId),
          eq(platformStaffRecoveryCodes.codeHash, sha256Hex(code)),
          isNull(platformStaffRecoveryCodes.usedAt),
        ),
      )
      .returning({ id: platformStaffRecoveryCodes.id });
    return used.length > 0;
  }

  // A wrong code costs a try. The last one deletes the challenge (and its session), so the person
  // types the password again, and the limits count that as well
  private async wrongTry<T>(
    tx: Transaction,
    challenge: Challenge,
    code: Extract<ErrorCode, 'two_step_code_wrong' | 'recovery_code_wrong'>,
  ): Promise<Outcome<T>> {
    const tries = challenge.tries + 1;
    const triesLeft = Math.max(0, STAFF_CHALLENGE_TRIES - tries);
    const miss = { email: challenge.email };
    if (triesLeft === 0) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
    } else {
      await tx
        .update(platformStaffChallenges)
        .set({ tries })
        .where(eq(platformStaffChallenges.id, challenge.id));
    }
    return refused(new AppError(401, code, 'The code is not right.', { params: { triesLeft } }), {
      miss,
      endSessions: triesLeft === 0 ? [challenge.sessionId] : [],
    });
  }

  // The second step succeeded: the challenge is spent, the sign-in's first refresh token is made,
  // and the team page learns when the person last signed in
  private async grant(tx: Transaction, challenge: Challenge): Promise<Grant> {
    await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
    const token = newStaffToken();
    const [row] = await tx
      .insert(platformStaffRefreshTokens)
      .values({
        sessionId: challenge.sessionId,
        userId: challenge.userId,
        tokenHash: sha256Hex(token),
        // 12 hours from now, on the database's clock (the check compares with created_at)
        expiresAt: sql`now() + make_interval(hours => ${STAFF_SESSION_HOURS}::int)`,
      })
      .returning({ expiresAt: platformStaffRefreshTokens.expiresAt });
    if (!row) throw new Error('The staff refresh token was not saved');
    // Not the version: signing in is not a change to the person's staff account, and a super
    // admin's open team page must not get a version conflict because someone signed in
    await tx
      .update(platformStaff)
      .set({ lastSignedInAt: sql`now()` })
      .where(eq(platformStaff.userId, challenge.userId));
    await platformAudit(tx, {
      action: 'staff.signed_in',
      entityType: 'staff',
      entityId: challenge.userId,
      actorUserId: challenge.userId,
    });
    return {
      userId: challenge.userId,
      sessionId: challenge.sessionId,
      refreshToken: token,
      expiresAt: row.expiresAt,
    };
  }

  // After the commit: a refusal drops its sessions, counts its miss and is thrown; a success goes
  // on. The order matters: the count is in Redis, so it is written only once the transaction's
  // own writes (a try spent) are kept
  private async settle<T>(outcome: Outcome<T>): Promise<T> {
    if (outcome.ok) return outcome.value;
    await this.sessions.revoke(outcome.endSessions);
    if (outcome.miss) await this.limits.miss(outcome.miss.email, clientAddress());
    throw outcome.error;
  }

  // A staff access token for the grant, never longer than the sign-in itself
  private async issue(grant: Grant): Promise<IssuedTokens> {
    const access = await this.auth.signStaffToken(
      { userId: grant.userId, sessionId: grant.sessionId },
      { notAfter: grant.expiresAt },
    );
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: grant.refreshToken,
      refreshTokenExpiresAt: grant.expiresAt,
    };
  }

  private async isStaff(tx: Transaction, userId: string): Promise<boolean> {
    const [row] = await tx
      .select({ userId: platformStaff.userId })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, userId), isNull(users.deletedAt)));
    return row !== undefined;
  }

  // StaffOriginGuard refused the request already when there is no key, so null here is a bug
  private key(): CredentialsKey {
    const key = this.config.admin.credentialsKey;
    if (key === null) throw new Error('The staff sign-in ran without CREDENTIALS_KEY');
    return key;
  }

  // A sealed secret that does not open (sealed by another key, or changed in the database) is the
  // server's problem, not the person's: a 500 with the person's id in the log, never the secret.
  // Telling them "wrong code" would make them try every code their app shows, for nothing
  private open(sealed: Buffer, keyVersion: number, owner: { userId: string }): Buffer {
    const text = openSecret(this.key(), 'platform_staff', owner.userId, sealed, keyVersion);
    const secret = text === null ? null : base32Decode(text);
    if (secret === null) {
      throw new Error(`The authenticator secret of staff ${owner.userId} does not open`);
    }
    return secret;
  }
}
