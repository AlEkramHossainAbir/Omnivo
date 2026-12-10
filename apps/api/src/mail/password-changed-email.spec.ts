import { describe, expect, it } from 'vitest';

import { passwordChangedEmail } from './password-changed-email.js';

const input = {
  to: 'farhana@rahmangarments.com',
  fullName: 'Farhana Rahman',
  signInLink: 'http://localhost:5173/login',
} as const;

describe('passwordChangedEmail', () => {
  it('says the password changed, and what to do if it was not them', () => {
    const mail = passwordChangedEmail({ ...input, language: 'en' });
    expect(mail.subject).toBe('Your Omnivo password was changed');
    expect(mail.text).toContain('every device was signed out');
    expect(mail.text).toContain('Sign in: http://localhost:5173/login');
    expect(mail.text).toContain('If you did not change it');
  });

  it('is written in the person’s language', () => {
    const mail = passwordChangedEmail({ ...input, language: 'bn' });
    expect(mail.subject).toBe('আপনার Omnivo পাসওয়ার্ড বদলানো হয়েছে');
    expect(mail.html).toContain('<html lang="bn">');
  });
});
