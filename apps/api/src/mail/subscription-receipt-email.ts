import type { LanguageCode } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 24b (B7): the receipt of a payment for Omnivo's plan, to the member who paid and to every
// owner of the workspace. Omnivo's own email (our name, no company heading), like the invitation:
// Omnivo is the seller here. The PDF is attached; the button opens the Plan and billing page,
// which needs a sign-in, so a forwarded email gives nobody else a way in.

interface SubscriptionReceiptEmailInput {
  // Everyone who reads this language (one email per language, decision 66)
  to: readonly string[];
  language: LanguageCode;
  // The workspace's name, as its people know it
  workspace: string;
  receiptNo: string;
  // "৳2,499.00", already in the language's digits
  amount: string;
  // The plan's name in this language
  plan: string;
  billingUrl: string;
  file: { name: string; bytes: Uint8Array };
}

interface Copy {
  subject: (receiptNo: string, workspace: string) => string;
  intro: (workspace: string, plan: string, amount: string) => string;
  button: string;
  attached: (file: string) => string;
  why: (workspace: string) => string;
}

// The words here, not in @omnivo/i18n (that package is for the browser, invitation-email.ts).
// satisfies: a text missing in one language does not compile
const COPY = {
  en: {
    subject: (receiptNo, workspace) => `Receipt ${receiptNo} for ${workspace}`,
    intro: (workspace, plan, amount) =>
      `Thank you. We received ${amount} for ${workspace} on the ${plan} plan. The receipt is attached.`,
    button: 'See plan and billing',
    attached: (file) => `Attached: ${file}`,
    why: (workspace) =>
      `You get this email because you paid for ${workspace} or are one of its owners.`,
  },
  bn: {
    subject: (receiptNo, workspace) => `${workspace}-এর রিসিট ${receiptNo}`,
    intro: (workspace, plan, amount) =>
      `ধন্যবাদ। ${plan} plan-এর জন্য ${workspace} থেকে ${amount} পেয়েছি। রিসিট সাথে দেওয়া আছে।`,
    button: 'Plan আর বিল দেখুন',
    attached: (file) => `সাথে দেওয়া আছে: ${file}`,
    why: (workspace) =>
      `আপনি ${workspace}-এর জন্য পেমেন্ট করেছেন বা এর একজন owner, তাই এই ইমেইল পেয়েছেন।`,
  },
} satisfies Record<LanguageCode, Copy>;

export function subscriptionReceiptEmail(input: SubscriptionReceiptEmailInput): MailMessage {
  const copy: Copy = COPY[input.language];
  // The workspace's and the plan's names are typed by people; emailHtml() escapes every text
  const body = {
    language: input.language,
    intro: copy.intro(input.workspace, input.plan, input.amount),
    button: { label: copy.button, href: input.billingUrl },
    footer: [copy.attached(input.file.name), copy.why(input.workspace)],
  };
  return {
    to: input.to,
    subject: copy.subject(input.receiptNo, input.workspace),
    text: emailText(body),
    html: emailHtml(body),
    attachments: [
      {
        filename: input.file.name,
        content: Buffer.from(input.file.bytes),
        contentType: 'application/pdf',
      },
    ],
  };
}
