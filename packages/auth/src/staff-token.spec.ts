import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';

import { createAccessTokens } from './access-token.js';
import { createStaffTokens } from './staff-token.js';

// The API's own two configs, as config.ts writes them: one secret, two audiences
const member = {
  secret: 'test-secret-that-is-at-least-32-bytes-long',
  issuer: 'http://localhost:3000',
  audience: 'omnivo-api',
  ttlSeconds: 900,
};
const staff = { ...member, audience: 'omnivo-admin' };

const staffClaims = {
  userId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d8e',
  sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d91',
};

const memberClaims = {
  ...staffClaims,
  tenantId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d8f',
  membershipId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d90',
  roles: ['Owner'],
};

describe('staff tokens', () => {
  it('round-trips the claims', async () => {
    const tokens = createStaffTokens(staff);
    const { token, expiresAt } = await tokens.sign(staffClaims);
    const principal = await tokens.verify(token);
    expect(principal).toMatchObject(staffClaims);
    expect(principal?.expiresAt.getTime()).toBe(expiresAt.getTime());
  });

  // Step 23b: a token never outlives the sign-in it belongs to
  it('ends with the sign-in when that comes before the 15 minutes', async () => {
    const tokens = createStaffTokens(staff);
    const notAfter = new Date(Math.floor(Date.now() / 1000) * 1000 + 60_000);
    const { expiresAt } = await tokens.sign(staffClaims, { notAfter });
    expect(expiresAt.getTime()).toBe(notAfter.getTime());
    const later = new Date(Date.now() + 60 * 60_000);
    const { expiresAt: usual } = await tokens.sign(staffClaims, { notAfter: later });
    expect(usual.getTime()).toBeLessThanOrEqual(Date.now() + staff.ttlSeconds * 1000);
  });

  // The wall between the two (decision 8), both ways, with the same secret
  it("refuses a member's token", async () => {
    const { token } = await createAccessTokens(member).sign(memberClaims);
    expect(await createStaffTokens(staff).verify(token)).toBeNull();
  });

  it("is refused as a member's token", async () => {
    const { token } = await createStaffTokens(staff).sign(staffClaims);
    expect(await createAccessTokens(member).verify(token)).toBeNull();
  });

  // The second wall: even signed for the staff audience, a token that names a workspace is no
  // staff token
  it('refuses a token for its audience that names a workspace', async () => {
    const token = await new SignJWT({
      sid: staffClaims.sessionId,
      tenant_id: memberClaims.tenantId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(staffClaims.userId)
      .setIssuer(staff.issuer)
      .setAudience(staff.audience)
      .setExpirationTime('5m')
      .setJti('x')
      .sign(new TextEncoder().encode(staff.secret));
    expect(await createStaffTokens(staff).verify(token)).toBeNull();
  });

  it('refuses an expired token', async () => {
    const tokens = createStaffTokens({ ...staff, ttlSeconds: -10 });
    const { token } = await tokens.sign(staffClaims);
    expect(await tokens.verify(token)).toBeNull();
  });

  it('refuses a short secret at startup', () => {
    expect(() => createStaffTokens({ ...staff, secret: 'short' })).toThrow(/at least 32 bytes/);
  });
});
