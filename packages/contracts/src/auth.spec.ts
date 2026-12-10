import { describe, expect, it } from 'vitest';

import {
  forgotPasswordInputSchema,
  loginInputSchema,
  newWorkspaceSlugSchema,
  resetPasswordInputSchema,
  resetPasswordLink,
  signUpInputSchema,
} from './auth.js';

describe('auth contracts', () => {
  it('normalizes email and slug before validating', () => {
    const parsed = signUpInputSchema.parse({
      companyName: ' Rahman Garments Ltd. ',
      workspaceSlug: ' Rahman-Garments ',
      fullName: 'Farhana Rahman',
      email: ' Farhana@RahmanGarments.com ',
      password: 'Gazipur-knit-2026',
    });
    expect(parsed.email).toBe('farhana@rahmangarments.com');
    expect(parsed.workspaceSlug).toBe('rahman-garments');
    expect(parsed.companyName).toBe('Rahman Garments Ltd.');
  });

  it('rejects reserved and malformed workspace addresses', () => {
    expect(newWorkspaceSlugSchema.safeParse('admin').success).toBe(false);
    expect(newWorkspaceSlugSchema.safeParse('rahman--garments').success).toBe(false);
    expect(newWorkspaceSlugSchema.safeParse('-rahman').success).toBe(false);
    expect(newWorkspaceSlugSchema.safeParse('ra').success).toBe(false);
  });

  it('lets login use any well-formed slug, reserved or not', () => {
    const result = loginInputSchema.safeParse({
      workspace: 'admin',
      email: 'a@b.co',
      password: 'x',
      keepSignedIn: true,
    });
    expect(result.success).toBe(true);
  });

  // Step 30
  it('puts the reset token after the #, so the browser never sends it to a server', () => {
    const link = resetPasswordLink('https://app.omnivosoft.com', 'abc_DEF-123');
    expect(link).toBe('https://app.omnivosoft.com/reset-password#abc_DEF-123');
    expect(new URL(link).search).toBe('');
  });

  it('reads the forgot-password address like sign-up reads it', () => {
    const parsed = forgotPasswordInputSchema.parse({ email: '  Farhana@RahmanGarments.com ' });
    expect(parsed.email).toBe('farhana@rahmangarments.com');
  });

  it('gives a reset the sign-up password rules', () => {
    const short = resetPasswordInputSchema.safeParse({ token: 't', password: 'short' });
    expect(short.success).toBe(false);
    const long = resetPasswordInputSchema.safeParse({ token: 't', password: 'x'.repeat(129) });
    expect(long.success).toBe(false);
    const fine = resetPasswordInputSchema.safeParse({ token: 't', password: 'jute-mill-42' });
    expect(fine.success).toBe(true);
    expect(
      resetPasswordInputSchema.safeParse({ token: '', password: 'jute-mill-42' }).success,
    ).toBe(false);
  });
});
