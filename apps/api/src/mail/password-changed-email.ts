import type { LanguageCode } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

interface PasswordChangedEmailInput {
  to: string;
  fullName: string;
  // {APP_ORIGIN}/login: the person signs in with the new password (decision H3)
  signInLink: string;
  language: LanguageCode;
}

interface Copy {
  subject: string;
  intro: string;
  button: string;
  warning: string;
}

// Step 30 (decision H5): sent after a reset link set a new password. If someone else got into the
// inbox and used the link, this is how the owner of the address finds out. No time in it: a person
// has no time zone of their own (each workspace has one), and the email arrives within a minute.
function copy(input: PasswordChangedEmailInput): Record<LanguageCode, Copy> {
  const name = input.fullName;
  return {
    en: {
      subject: 'Your Omnivo password was changed',
      intro: `Hi ${name}, the password of your Omnivo account was changed with a "Forgot password?" link, and every device was signed out.`,
      button: 'Sign in',
      warning:
        'If you did not change it, set a new password now with "Forgot password?" on the sign-in page, and tell your workspace owner.',
    },
    bn: {
      subject: 'আপনার Omnivo পাসওয়ার্ড বদলানো হয়েছে',
      intro: `${name}, "পাসওয়ার্ড ভুলে গেছেন?" লিংক দিয়ে আপনার Omnivo অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে, আর সব ডিভাইস থেকে সাইন আউট হয়েছে।`,
      button: 'সাইন ইন',
      warning:
        'আপনি না বদলে থাকলে এখনই সাইন ইন পেজের "পাসওয়ার্ড ভুলে গেছেন?" দিয়ে নতুন পাসওয়ার্ড দিন, আর আপনার workspace owner-কে জানান।',
    },
  } satisfies Record<LanguageCode, Copy>;
}

export function passwordChangedEmail(input: PasswordChangedEmailInput): MailMessage {
  const text = copy(input)[input.language];
  const body = {
    language: input.language,
    intro: text.intro,
    button: { label: text.button, href: input.signInLink },
    footer: [text.warning],
  };
  return { to: input.to, subject: text.subject, text: emailText(body), html: emailHtml(body) };
}
