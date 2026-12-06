import { describe, expect, it } from 'vitest';

import type { RouteDef } from './http.js';
import { PLATFORM_AUDIT_ACTIONS, PLATFORM_AUDIT_ENTITY_TYPES } from './platform.js';
import { routes } from './routes.js';
import {
  formatRecoveryCode,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  recoveryCodeSchema,
  staffSignInResultSchema,
  staffTwoStepInputSchema,
  twoStepCodeSchema,
} from './staff.js';

const CHALLENGE = 'c'.repeat(43);

describe('two-step codes', () => {
  it('takes the 6 digits with the spaces some apps show', () => {
    expect(twoStepCodeSchema.parse('123 456')).toBe('123456');
    expect(twoStepCodeSchema.parse(' 012345 ')).toBe('012345');
  });

  it('refuses anything but 6 ASCII digits, with the code the box shows', () => {
    for (const value of ['12345', '1234567', '12a456', '১২৩৪৫৬', '']) {
      const result = twoStepCodeSchema.safeParse(value);
      expect(result.success, value).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('two_step_code_format');
    }
  });

  it('takes a recovery code in any case, with or without dashes, as 12 upper-case characters', () => {
    expect(recoveryCodeSchema.parse('7kq2-m9xd-4prt')).toBe('7KQ2M9XD4PRT');
    expect(recoveryCodeSchema.parse('7KQ2 M9XD 4PRT')).toBe('7KQ2M9XD4PRT');
  });

  it('refuses a recovery code with a character the alphabet leaves out', () => {
    // 0, O, 1, I, L and U are not in the alphabet: a person reading paper mixes them up
    for (const look of ['0', 'O', '1', 'I', 'L', 'U']) {
      expect(RECOVERY_CODE_ALPHABET).not.toContain(look);
      const result = recoveryCodeSchema.safeParse(`${look}KQ2M9XD4PRT`);
      expect(result.error?.issues[0]?.message, look).toBe('recovery_code_format');
    }
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(30);
    expect(new Set(RECOVERY_CODE_ALPHABET).size).toBe(30);
  });

  it('shows a recovery code in three groups of four', () => {
    expect(formatRecoveryCode('7KQ2M9XD4PRT')).toBe('7KQ2-M9XD-4PRT');
    expect(formatRecoveryCode('7KQ2M9XD4PRT').replace(/-/g, '')).toHaveLength(RECOVERY_CODE_LENGTH);
  });
});

describe('the sign-in steps', () => {
  it('sends the secret only in the setup step', () => {
    const code = staffSignInResultSchema.parse({
      step: 'code',
      challenge: CHALLENGE,
      expiresAt: '2026-11-29T10:05:00.000Z',
    });
    expect(code).not.toHaveProperty('secret');
    const setup = {
      step: 'setup',
      challenge: CHALLENGE,
      expiresAt: '2026-11-29T10:05:00.000Z',
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri: 'otpauth://totp/Omnivo%20Admin:farhana%40omnivosoft.com?secret=JBSWY3DPEHPK3PXP',
    };
    expect(staffSignInResultSchema.safeParse(setup).success).toBe(true);
    // A secret in lower case or with padding is not what the server makes, so it is refused
    expect(
      staffSignInResultSchema.safeParse({ ...setup, secret: 'jbswy3dpehpk3pxp=' }).success,
    ).toBe(false);
  });

  it('checks the second step by its method', () => {
    expect(
      staffTwoStepInputSchema.parse({ method: 'code', challenge: CHALLENGE, code: '123 456' }),
    ).toEqual({ method: 'code', challenge: CHALLENGE, code: '123456' });
    expect(
      staffTwoStepInputSchema.parse({
        method: 'recovery',
        challenge: CHALLENGE,
        code: '7kq2-m9xd-4prt',
      }),
    ).toEqual({ method: 'recovery', challenge: CHALLENGE, code: '7KQ2M9XD4PRT' });
    // A recovery code sent as the app's code is refused, not tried against the app
    expect(
      staffTwoStepInputSchema.safeParse({
        method: 'code',
        challenge: CHALLENGE,
        code: '7KQ2M9XD4PRT',
      }).success,
    ).toBe(false);
  });
});

describe('staff routes', () => {
  it('keeps the sign-in routes public and under /staff-auth, every other one a staff route', () => {
    // The refresh cookie's path is /staff-auth: a route of the sign-in outside it would not get
    // the cookie, and a staff route under it would get the cookie it never needs
    for (const route of Object.values(routes.staffAuth)) {
      expect(route.auth).toBe('public');
      expect(route.path.startsWith('/staff-auth/')).toBe(true);
    }
    const staffGroups: Record<string, RouteDef>[] = [
      routes.staffMe,
      routes.staffTeam,
      routes.platformAudit,
      // Step 24d: the console's workspaces, payments and coupons
      routes.consoleWorkspaces,
      routes.consolePayments,
      routes.consoleCoupons,
    ];
    for (const group of staffGroups) {
      for (const route of Object.values(group)) expect(route.auth).toBe('staff');
    }
  });

  it('sends every secret of the sign-in in a POST body, never in an address', () => {
    for (const route of Object.values(routes.staffAuth)) {
      expect(route.method).toBe('POST');
      expect('query' in route).toBe(false);
    }
  });

  it('names each audit action after an entity type the log has', () => {
    for (const action of PLATFORM_AUDIT_ACTIONS) {
      const [type] = action.split('.');
      expect(PLATFORM_AUDIT_ENTITY_TYPES, action).toContain(type);
    }
  });
});
