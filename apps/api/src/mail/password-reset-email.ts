import { type LanguageCode, PASSWORD_RESET_TTL_MINUTES } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

interface PasswordResetEmailInput {
  to: string;
  fullName: string;
  // {APP_ORIGIN}/reset-password#<token> (resetPasswordLink in @omnivo/contracts)
  link: string;
  language: LanguageCode;
}

interface Copy {
  subject: string;
  intro: string;
  button: string;
  expiry: string;
  reason: string;
}

// Step 30. Same shape as verification-email.ts: one language per email, both written side by side
// so satisfies keeps them equal. No workspace's name: a password belongs to the person, and they
// may be in several workspaces.
function copy(input: PasswordResetEmailInput): Record<LanguageCode, Copy> {
  const name = input.fullName;
  const minutes = String(PASSWORD_RESET_TTL_MINUTES);
  return {
    en: {
      subject: 'Set a new password for Omnivo',
      intro: `Hi ${name}, someone asked to set a new password for the Omnivo account of this email address. Open the link to choose one.`,
      button: 'Set a new password',
      expiry: `The link works for ${minutes} minutes, once. Setting the new password signs you out on every device.`,
      reason: 'If you did not ask for this, ignore this email. Your password stays as it is.',
    },
    bn: {
      subject: 'Omnivo-র জন্য নতুন পাসওয়ার্ড দিন',
      intro: `${name}, এই ইমেইল ঠিকানার Omnivo অ্যাকাউন্টের জন্য কেউ নতুন পাসওয়ার্ড চেয়েছে। নতুন পাসওয়ার্ড বেছে নিতে লিংকটা খুলুন।`,
      button: 'নতুন পাসওয়ার্ড দিন',
      expiry: `লিংকটা ${minutes} মিনিট কাজ করে, একবারই। নতুন পাসওয়ার্ড দিলে সব ডিভাইস থেকে সাইন আউট হয়ে যাবে।`,
      reason: 'আপনি না চাইলে এই ইমেইল উপেক্ষা করুন। আপনার পাসওয়ার্ড যেমন আছে তেমনই থাকবে।',
    },
  } satisfies Record<LanguageCode, Copy>;
}

export function passwordResetEmail(input: PasswordResetEmailInput): MailMessage {
  const text = copy(input)[input.language];
  const body = {
    language: input.language,
    intro: text.intro,
    button: { label: text.button, href: input.link },
    footer: [text.expiry, text.reason],
  };
  return { to: input.to, subject: text.subject, text: emailText(body), html: emailHtml(body) };
}
