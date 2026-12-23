import type { LanguageCode } from '@omnivo/contracts';

import { type EmailBody, emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 41 (U6, U7): the one warning before an unused workspace is deleted, with the words agreed on
// 2026-11-29. Omnivo's own email (no company heading), one per owner, in that owner's language
// (English when they never chose), not both side by side. The button opens the sign-in page of
// that workspace: signing in is what keeps it, so the link itself changes nothing, and a forwarded
// email gives nobody else a way in.

export interface WorkspaceDeletionEmailInput {
  to: string;
  language: LanguageCode;
  // The owner's own name, as they typed it
  name: string;
  workspace: string;
  // Already in the language's words and digits: "30 Nov 2026" / "৩০ নভে, ২০২৬"
  deletesOn: string;
  lastUsedOn: string;
  signInUrl: string;
}

interface Copy {
  subject: (input: WorkspaceDeletionEmailInput) => string;
  eyebrow: string;
  title: (input: WorkspaceDeletionEmailInput) => string;
  intro: (input: WorkspaceDeletionEmailInput) => string;
  button: string;
  why: (input: WorkspaceDeletionEmailInput) => string;
  thanks: string;
}

// The words live here, like every email's, not in en.ts/bn.ts
const COPY = {
  en: {
    subject: (i) => `${i.workspace} will be deleted on ${i.deletesOn}`,
    eyebrow: 'Action required',
    title: (i) => `Your workspace will be deleted on ${i.deletesOn}`,
    intro: (i) =>
      `Hi ${i.name}, nobody has used ${i.workspace} since ${i.lastUsedOn}, so it will be deleted on ${i.deletesOn}. ` +
      'After that day every record in it (accounts, stock, customers, files and the online shop) is deleted and cannot be brought back. ' +
      `To keep it, sign in before ${i.deletesOn}. Signing in once is enough.`,
    button: 'Keep my workspace',
    why: (i) => `You get this email because you are an owner of ${i.workspace} on Omnivo.`,
    thanks: 'Thanks, the Omnivo team',
  },
  bn: {
    subject: (i) => `${i.workspace} ${i.deletesOn} তারিখে মুছে ফেলা হবে`,
    eyebrow: 'জরুরি',
    title: (i) => `আপনার workspace ${i.deletesOn} তারিখে মুছে ফেলা হবে`,
    intro: (i) =>
      `${i.name}, ${i.lastUsedOn}-এর পর থেকে ${i.workspace} কেউ ব্যবহার করেননি, তাই এটা ${i.deletesOn} তারিখে মুছে ফেলা হবে। ` +
      'ওই দিনের পর এর সব তথ্য (হিসাব, স্টক, কাস্টমার, ফাইল আর অনলাইন শপ) মুছে যাবে, আর ফেরত আনা যাবে না। ' +
      `রাখতে চাইলে ${i.deletesOn}-এর আগে সাইন ইন করুন। একবার সাইন ইন করলেই হবে।`,
    button: 'Workspace রাখুন',
    why: (i) => `আপনি Omnivo-তে ${i.workspace}-এর একজন owner বলে এই ইমেইল পেয়েছেন।`,
    thanks: 'ধন্যবাদ, Omnivo টিম',
  },
} satisfies Record<LanguageCode, Copy>;

export function workspaceDeletionEmail(input: WorkspaceDeletionEmailInput): MailMessage {
  const copy = COPY[input.language];
  // The names are typed by people; emailHtml() escapes every text
  const body: EmailBody = {
    language: input.language,
    eyebrow: copy.eyebrow,
    title: copy.title(input),
    intro: copy.intro(input),
    button: { label: copy.button, href: input.signInUrl },
    footer: [copy.why(input), copy.thanks],
  };
  return {
    to: [input.to],
    subject: copy.subject(input),
    text: emailText(body),
    html: emailHtml(body),
  };
}
