import type { LanguageCode, SubscriptionReminderKind } from '@omnivo/contracts';

import { formatNumber } from '../reports/export/format.js';
import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 24d (D10): the reminders before a workspace's days end, and in its grace. Omnivo's own
// email (no company heading), one per person, in that person's language (English when they never
// chose), to everyone who manages the plan: the owners and the members whose role has
// core.billing.manage. The button opens the app's plan page, which needs a sign-in, so a
// forwarded email gives nobody else a way in. It names no amount: the price is for the page.

interface SubscriptionReminderEmailInput {
  to: string;
  language: LanguageCode;
  // The person's own name, as they typed it
  name: string;
  workspace: string;
  kind: SubscriptionReminderKind;
  // The trial, or paid days (a Free plan has no end and gets none)
  period: 'trial' | 'paid';
  // The plan's name in this language; only the paid days name it
  plan: string | null;
  // 7, 3 or 1: how many days are left before `endsOn`
  days: number;
  // Already in the language's words: "30 Nov 2026" / "৩০ নভে, ২০২৬". The end of the days
  // (before_end), or the day it becomes read only (grace)
  endsOn: string;
  // grace only: the day the plan ended
  endedOn: string | null;
  // before_end of a trial: the newest release has a Free plan, and the workspace moves to it
  toFree: boolean;
  graceDays: number;
  plansUrl: string;
}

interface Words {
  // "in 3 days" or "tomorrow"
  when: string;
  // The language's own digits
  graceDays: string;
}

interface Copy {
  trialSubject: (workspace: string, endsOn: string) => string;
  paidSubject: (workspace: string, plan: string, endsOn: string) => string;
  graceSubject: (workspace: string, endsOn: string, tomorrow: boolean) => string;
  trialIntro: (input: SubscriptionReminderEmailInput, words: Words) => string;
  paidIntro: (input: SubscriptionReminderEmailInput, plan: string, words: Words) => string;
  graceIntro: (input: SubscriptionReminderEmailInput, endedOn: string, words: Words) => string;
  inDays: (days: string) => string;
  tomorrow: string;
  choosePlan: string;
  payNext: string;
  why: (workspace: string) => string;
  thanks: string;
}

// What "read only" means, said once in each language: the owner's first worry is the data
const COPY = {
  en: {
    trialSubject: (workspace, endsOn) => `The trial of ${workspace} ends on ${endsOn}`,
    paidSubject: (workspace, plan, endsOn) => `The ${plan} plan of ${workspace} ends on ${endsOn}`,
    graceSubject: (workspace, endsOn, tomorrow) =>
      tomorrow
        ? `${workspace} becomes read only tomorrow`
        : `${workspace} becomes read only on ${endsOn}`,
    trialIntro: (input, words) =>
      `Hi ${input.name}, the free trial of ${input.workspace} ends on ${input.endsOn}, ${words.when}. ` +
      (input.toFree
        ? 'After that it moves to the Free plan, which has fewer features and lower limits. To keep everything, choose a plan before then.'
        : `After that you have ${words.graceDays} days to choose a plan. Then ${input.workspace} becomes read only: nothing is deleted, but nothing new can be saved.`),
    paidIntro: (input, plan, words) =>
      `Hi ${input.name}, the ${plan} plan of ${input.workspace} is paid until ${input.endsOn}, ${words.when}. ` +
      `To keep working without a break, pay for the next period before then. If it is not paid, ${input.workspace} has ${words.graceDays} more days, then becomes read only: nothing is deleted, but nothing new can be saved.`,
    graceIntro: (input, endedOn, words) =>
      `Hi ${input.name}, the plan of ${input.workspace} ended on ${endedOn}. On ${input.endsOn}, ${words.when}, it becomes read only: nothing is deleted, but nothing new can be saved until a plan is paid. To keep working, choose a plan.`,
    inDays: (days) => `in ${days} days`,
    tomorrow: 'tomorrow',
    choosePlan: 'Choose a plan',
    payNext: 'Pay for the next period',
    why: (workspace) => `You get this email because you manage the plan of ${workspace} on Omnivo.`,
    thanks: 'Thanks, the Omnivo team',
  },
  bn: {
    trialSubject: (workspace, endsOn) => `${workspace}-এর trial ${endsOn} তারিখে শেষ হবে`,
    paidSubject: (workspace, plan, endsOn) =>
      `${workspace}-এর ${plan} plan ${endsOn} তারিখে শেষ হবে`,
    graceSubject: (workspace, endsOn, tomorrow) =>
      tomorrow
        ? `${workspace} আগামীকাল read only হয়ে যাবে`
        : `${workspace} ${endsOn} তারিখে read only হয়ে যাবে`,
    trialIntro: (input, words) =>
      `${input.name}, ${input.workspace}-এর ফ্রি trial ${input.endsOn} তারিখে শেষ হবে (${words.when})। ` +
      (input.toFree
        ? 'এরপর এটা Free plan-এ যাবে, যেখানে feature আর limit কম। সব রাখতে চাইলে এর আগেই একটা plan বেছে নিন।'
        : `এরপর plan বেছে নিতে ${words.graceDays} দিন সময় পাবেন। তারপর ${input.workspace} read only হয়ে যাবে: কিছু মুছবে না, কিন্তু নতুন কিছু সেভ করা যাবে না।`),
    paidIntro: (input, plan, words) =>
      `${input.name}, ${input.workspace}-এর ${plan} plan ${input.endsOn} পর্যন্ত পেমেন্ট করা আছে (${words.when})। ` +
      `কাজ না থামাতে চাইলে এর আগেই পরের সময়ের পেমেন্ট করুন। পেমেন্ট না হলে ${input.workspace} আরও ${words.graceDays} দিন চলবে, তারপর read only হয়ে যাবে: কিছু মুছবে না, কিন্তু নতুন কিছু সেভ করা যাবে না।`,
    graceIntro: (input, endedOn, words) =>
      `${input.name}, ${input.workspace}-এর plan ${endedOn} তারিখে শেষ হয়েছে। ${input.endsOn} তারিখে (${words.when}) এটা read only হয়ে যাবে: কিছু মুছবে না, কিন্তু plan-এর পেমেন্ট না হওয়া পর্যন্ত নতুন কিছু সেভ করা যাবে না। কাজ চালিয়ে যেতে একটা plan বেছে নিন।`,
    inDays: (days) => `${days} দিন পর`,
    tomorrow: 'আগামীকাল',
    choosePlan: 'Plan বেছে নিন',
    payNext: 'পরের সময়ের পেমেন্ট করুন',
    why: (workspace) => `আপনি Omnivo-তে ${workspace}-এর plan দেখাশোনা করেন বলে এই ইমেইল পেয়েছেন।`,
    thanks: 'ধন্যবাদ, Omnivo টিম',
  },
} satisfies Record<LanguageCode, Copy>;

export function subscriptionReminderEmail(input: SubscriptionReminderEmailInput): MailMessage {
  const copy: Copy = COPY[input.language];
  const words: Words = {
    when:
      input.days === 1
        ? copy.tomorrow
        : copy.inDays(formatNumber(String(input.days), 0, input.language)),
    graceDays: formatNumber(String(input.graceDays), 0, input.language),
  };

  let subject: string;
  let intro: string;
  let button = copy.choosePlan;
  if (input.kind === 'grace') {
    subject = copy.graceSubject(input.workspace, input.endsOn, input.days === 1);
    intro = copy.graceIntro(input, input.endedOn ?? input.endsOn, words);
  } else if (input.period === 'paid' && input.plan !== null) {
    subject = copy.paidSubject(input.workspace, input.plan, input.endsOn);
    intro = copy.paidIntro(input, input.plan, words);
    button = copy.payNext;
  } else {
    subject = copy.trialSubject(input.workspace, input.endsOn);
    intro = copy.trialIntro(input, words);
  }

  // The names are typed by people; emailHtml() escapes every text
  const body = {
    language: input.language,
    intro,
    button: { label: button, href: input.plansUrl },
    footer: [copy.why(input.workspace), copy.thanks],
  };
  return {
    to: [input.to],
    subject,
    text: emailText(body),
    html: emailHtml(body),
  };
}
