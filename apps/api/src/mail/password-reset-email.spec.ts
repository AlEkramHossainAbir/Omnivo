import { describe, expect, it } from 'vitest';

import { passwordResetEmail } from './password-reset-email.js';

const input = {
  to: 'farhana@rahmangarments.com',
  fullName: 'Farhana Rahman',
  link: 'http://localhost:5173/reset-password#abc',
} as const;

describe('passwordResetEmail', () => {
  it('has the link as its button, and says how long it works', () => {
    const mail = passwordResetEmail({ ...input, language: 'en' });
    expect(mail.to).toBe('farhana@rahmangarments.com');
    expect(mail.subject).toBe('Set a new password for Omnivo');
    expect(mail.text).toContain('Set a new password: http://localhost:5173/reset-password#abc');
    expect(mail.html).toContain('href="http://localhost:5173/reset-password#abc"');
    expect(mail.text).toContain('The link works for 60 minutes, once.');
    expect(mail.text).toContain('Your password stays as it is.');
  });

  it('is written in the person’s language', () => {
    const mail = passwordResetEmail({ ...input, language: 'bn' });
    expect(mail.subject).toBe('Omnivo-র জন্য নতুন পাসওয়ার্ড দিন');
    expect(mail.html).toContain('<html lang="bn">');
    expect(mail.text).toContain('লিংকটা 60 মিনিট কাজ করে');
  });

  it('escapes a name that looks like HTML', () => {
    const mail = passwordResetEmail({
      ...input,
      fullName: '<a href="https://evil.example">Farhana</a>',
      language: 'en',
    });
    expect(mail.html).not.toContain('<a href="https://evil.example">');
  });
});
