import { type LanguageCode, SHOP_ACCOUNT_CODE_MINUTES } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

interface ShopperCodeEmailInput {
  to: string;
  shopName: string;
  language: LanguageCode;
  code: string;
}

interface Copy {
  subject: string;
  intro: string;
  expiry: string;
  reason: string;
}

// Step 35a: the sign-in code of a shop's account. It comes from the shop, not from Omnivo: the
// shopper has never heard of us, so the shop's name is the sender and the heading. In the shop's
// language, as its SMS are. The code is in the text only, never in the subject, which a locked
// phone shows to anyone.
function copy({ shopName, code }: ShopperCodeEmailInput): Record<LanguageCode, Copy> {
  const minutes = String(SHOP_ACCOUNT_CODE_MINUTES);
  return {
    en: {
      subject: `Your sign-in code for ${shopName}`,
      intro: `Your code is ${code}\n\nType it on the page where you asked for it to sign in to ${shopName}.`,
      expiry: `The code works for ${minutes} minutes, once. Nobody from the shop will ever ask you for it.`,
      reason: 'If you did not ask for a code, ignore this email. Nothing happens without it.',
    },
    bn: {
      subject: `${shopName}-এ সাইন ইন করার কোড`,
      intro: `আপনার কোড ${code}\n\n${shopName}-এ সাইন ইন করতে যে পাতায় কোড চেয়েছেন সেখানে এটা লিখুন।`,
      expiry: `কোডটা ${minutes} মিনিট কাজ করে, একবারই। শপের কেউ কখনো আপনার কাছে এটা চাইবে না।`,
      reason: 'আপনি কোড না চাইলে এই ইমেইল উপেক্ষা করুন। কোড ছাড়া কিছুই হবে না।',
    },
  } satisfies Record<LanguageCode, Copy>;
}

export function shopperCodeEmail(input: ShopperCodeEmailInput): MailMessage {
  const text = copy(input)[input.language];
  const body = {
    language: input.language,
    heading: input.shopName,
    intro: text.intro,
    button: null,
    footer: [text.expiry, text.reason],
  };
  return {
    to: input.to,
    fromName: input.shopName,
    subject: text.subject,
    text: emailText(body),
    html: emailHtml(body),
  };
}
