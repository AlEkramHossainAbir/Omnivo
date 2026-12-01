import { randomUUID } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';

import type { AccessTokenConfig } from './access-token.js';

// Step 23a: the Admin console's access token (decision 8). The same kind of token as a member's
// (HS256, 15 minutes) but for another audience, so jose refuses a member's token here and this
// token in createAccessTokens' verify. It names a person and a sign-in, never a workspace or a
// role: the staff guard reads the role from platform_staff on every request, so a role taken away
// works at once, not 15 minutes later.
export interface StaffClaims {
  userId: string;
  // Better Auth's session, as in a member's token: 23b's sign-out ends it
  sessionId: string;
}

export interface StaffPrincipal extends StaffClaims {
  tokenId: string;
  expiresAt: Date;
}

// No tenant_id, membership_id or roles: a staff token that had them could be mistaken for a
// member's by code that reads only the claims. The audience is the real wall; the tenant_id line
// is a second one, so even a member's token signed for this audience by mistake is refused
const payloadSchema = z.object({
  sub: z.uuid(),
  jti: z.string().min(1),
  exp: z.number(),
  sid: z.uuid(),
  tenant_id: z.never().optional(),
});

export function createStaffTokens(config: AccessTokenConfig) {
  const key = new TextEncoder().encode(config.secret);
  if (key.byteLength < 32) {
    throw new Error(
      'JWT secret must be at least 32 bytes — generate one with `openssl rand -base64 32`',
    );
  }

  // Step 23b: notAfter is when the whole sign-in ends (12 hours after the code). A token made in
  // the sign-in's last minutes ends with it, not up to 15 minutes later
  async function sign(
    claims: StaffClaims,
    { notAfter }: { notAfter?: Date } = {},
  ): Promise<{ token: string; expiresAt: Date }> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const ttlEnd = issuedAt + config.ttlSeconds;
    const expiresAt =
      notAfter === undefined ? ttlEnd : Math.min(ttlEnd, Math.floor(notAfter.getTime() / 1000));
    const token = await new SignJWT({ sid: claims.sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .setJti(randomUUID())
      .sign(key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  // Like a member's token: a wrong, ended or forged token is null (the guard answers 401); any
  // other error is a bug and is thrown
  async function verify(token: string): Promise<StaffPrincipal | null> {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ['HS256'],
      });
      const claims = payloadSchema.safeParse(payload);
      if (!claims.success) return null;
      return {
        userId: claims.data.sub,
        sessionId: claims.data.sid,
        tokenId: claims.data.jti,
        expiresAt: new Date(claims.data.exp * 1000),
      };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }

  return { sign, verify };
}

export type StaffTokens = ReturnType<typeof createStaffTokens>;
