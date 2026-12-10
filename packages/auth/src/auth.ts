import { and, eq } from 'drizzle-orm';
import { isAPIError } from 'better-auth/api';
import { accounts, sessions, users, type Db } from '@omnivo/db';

import { createAccessTokens, type AccessClaims, type AccessTokenConfig } from './access-token.js';
import { AuthError } from './errors.js';
import { createIdentityProvider } from './identity.js';
import { createStaffTokens, type StaffClaims } from './staff-token.js';
import {
  consumeRefreshToken,
  createRefreshToken,
  revokeSessionByRefreshToken,
  type RefreshGrant,
} from './refresh-token.js';

export interface AuthOptions {
  db: Db;
  betterAuthSecret: string;
  baseURL: string;
  sessionTtlSeconds: number;
  accessToken: AccessTokenConfig;
  // Step 23a: the Admin console's token (staff-token.ts). Its own audience, so neither token opens
  // the other's routes
  staffAccessToken: AccessTokenConfig;
}

// Better Auth-এর session (= একটা ডিভাইসের লগইন); refresh token এর সাথে বাঁধা থাকে
export interface Identity {
  userId: string;
  sessionId: string;
  sessionExpiresAt: Date;
}

// A transaction of the API's database. Step 30's reset saves the new password inside its own
// transaction (the link's row locked), so the facade takes the caller's transaction, not the pool
export type DbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0];

// Better Auth's name for the email-and-password sign-in, in accounts.provider_id. Only this package
// knows it: a Google sign-in later would be a second row with its own provider and no password
const CREDENTIAL_PROVIDER = 'credential';

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

// Better Auth-এর error কোড → আমাদের AuthError; অচেনা হলে undefined (caller আসল error ছুড়বে)
function toAuthError(error: unknown): AuthError | undefined {
  if (!isAPIError(error)) return undefined;
  const code: unknown = error.body?.code;
  if (code === 'INVALID_EMAIL_OR_PASSWORD') return new AuthError('INVALID_CREDENTIALS');
  if (code === 'USER_ALREADY_EXISTS' || code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') {
    return new AuthError('EMAIL_TAKEN');
  }
  return undefined;
}

export function createAuth(options: AuthOptions) {
  const { db } = options;
  const identity = createIdentityProvider({
    db,
    secret: options.betterAuthSecret,
    baseURL: options.baseURL,
    sessionTtlSeconds: options.sessionTtlSeconds,
  });
  const accessTokens = createAccessTokens(options.accessToken);
  const staffTokens = createStaffTokens(options.staffAccessToken);

  // Better Auth session token ফেরত দেয়, id না — refresh_tokens.session_id-এর জন্য id লাগবে
  async function identityFromSessionToken(userId: string, token: string): Promise<Identity> {
    const [session] = await db
      .select({ id: sessions.id, expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.token, token));
    if (!session) throw new Error('Better Auth created a session that cannot be found');
    return { userId, sessionId: session.id, sessionExpiresAt: session.expiresAt };
  }

  return {
    async signUp(input: { email: string; password: string; fullName: string }): Promise<Identity> {
      try {
        const result = await identity.api.signUpEmail({
          body: { email: input.email, password: input.password, name: input.fullName },
        });
        // autoSignIn: true, তাই token সবসময় থাকে; null মানে config বদলে গেছে
        if (!result.token) throw new Error('Better Auth did not create a session on sign-up');
        return await identityFromSessionToken(result.user.id, result.token);
      } catch (error) {
        throw toAuthError(error) ?? error;
      }
    },

    async signIn(input: {
      email: string;
      password: string;
      keepSignedIn: boolean;
    }): Promise<Identity> {
      try {
        const result = await identity.api.signInEmail({
          // rememberMe: false হলে Better Auth session ১ দিনে শেষ হয়
          body: { email: input.email, password: input.password, rememberMe: input.keepSignedIn },
        });
        return await identityFromSessionToken(result.user.id, result.token);
      } catch (error) {
        throw toAuthError(error) ?? error;
      }
    },

    // sign-up-এর পরের ধাপ ব্যর্থ হলে "compensating action" — cascade-এ account/session-ও মোছে
    async deleteUser(userId: string): Promise<void> {
      await db.delete(users).where(eq(users.id, userId));
    },

    // Step 30: the reset's new password, hashed exactly as sign-up hashes one (Better Auth's scrypt),
    // so the next signIn checks it. Slow on purpose (about 100 ms of CPU), so the API calls it
    // BEFORE its transaction: no row stays locked while it runs. Better Auth's own reset
    // (emailAndPassword.sendResetPassword) is never turned on: it keeps the plain token in the
    // verifications table, and ours keeps only a hash (password_resets)
    async hashPassword(password: string): Promise<string> {
      const context = await identity.$context;
      return context.password.hash(password);
    },

    // Step 30: writes a hash from hashPassword into the person's password sign-in, inside the
    // caller's transaction. false = the person has no password sign-in to change (every account
    // today is made by signUp, so it has one; a Google-only account later would not)
    async savePasswordHash(tx: DbTransaction, userId: string, hash: string): Promise<boolean> {
      const rows = await tx
        .update(accounts)
        .set({ password: hash })
        .where(and(eq(accounts.userId, userId), eq(accounts.providerId, CREDENTIAL_PROVIDER)))
        .returning({ id: accounts.id });
      return rows.length > 0;
    },

    async revokeSession(sessionId: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.id, sessionId));
    },

    async issueTokens(input: {
      sessionId: string;
      sessionExpiresAt: Date;
      // The session id goes into the token from sessionId above: one source, so a token can
      // never name another sign-in than the refresh token it comes with
      claims: Omit<AccessClaims, 'sessionId'>;
    }): Promise<IssuedTokens> {
      const refreshToken = await createRefreshToken(db, {
        sessionId: input.sessionId,
        activeTenantId: input.claims.tenantId,
        expiresAt: input.sessionExpiresAt,
      });
      const access = await accessTokens.sign({ ...input.claims, sessionId: input.sessionId });
      return {
        accessToken: access.token,
        accessTokenExpiresAt: access.expiresAt,
        refreshToken,
        refreshTokenExpiresAt: input.sessionExpiresAt,
      };
    },

    rotateRefreshToken(refreshToken: string): Promise<RefreshGrant> {
      return consumeRefreshToken(db, refreshToken);
    },

    revokeRefreshToken(refreshToken: string): Promise<void> {
      return revokeSessionByRefreshToken(db, refreshToken);
    },

    getPrincipal: accessTokens.verify,

    // Step 23a: only the tests signed one in 23a. Step 23b: the staff sign-in (apps/api/src/staff)
    // signs one after the second step and on every refresh, capped at the sign-in's end. Its
    // refresh tokens are not made here: they live in platform_staff_refresh_tokens, which only
    // omnivo_platform may touch, and this package's database is omnivo_app's
    signStaffToken(
      claims: StaffClaims,
      options?: { notAfter?: Date },
    ): Promise<{ token: string; expiresAt: Date }> {
      return staffTokens.sign(claims, options);
    },

    getStaffPrincipal: staffTokens.verify,
  };
}

export type Auth = ReturnType<typeof createAuth>;
