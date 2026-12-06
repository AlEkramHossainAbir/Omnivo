import { describe, expect, it } from 'vitest';

import { subscriptionReminderEmail } from './subscription-reminder-email.js';

// Step 24d (D10): the reminder's words. The dates come in already formatted (the handler formats
// them in the workspace's time zone); the numbers in the sentence are the template's own

const trial = {
  to: 'farhana@rahmangarments.com',
  language: 'en',
  name: 'Farhana Rahman',
  workspace: 'Rahman Garments',
  kind: 'before_end',
  period: 'trial',
  plan: null,
  days: 7,
  endsOn: '10 Dec 2026',
  endedOn: null,
  toFree: false,
  graceDays: 7,
  plansUrl: 'https://app.omnivosoft.com/billing/plans',
} as const;

describe('subscriptionReminderEmail', () => {
  it('tells an owner when the trial ends and what happens after', () => {
    const mail = subscriptionReminderEmail(trial);
    expect(mail).toMatchObject({
      to: ['farhana@rahmangarments.com'],
      subject: 'The trial of Rahman Garments ends on 10 Dec 2026',
    });
    // Omnivo's own email: no company's name in front of our address
    expect(mail).not.toHaveProperty('fromName');
    expect(mail.text).toBe(
      'Hi Farhana Rahman, the free trial of Rahman Garments ends on 10 Dec 2026, in 7 days. ' +
        'After that you have 7 days to choose a plan. Then Rahman Garments becomes read only: ' +
        'nothing is deleted, but nothing new can be saved.\n\n' +
        'Choose a plan: https://app.omnivosoft.com/billing/plans\n\n' +
        'You get this email because you manage the plan of Rahman Garments on Omnivo.\n' +
        'Thanks, the Omnivo team\n',
    );
    expect(mail.html).toContain('href="https://app.omnivosoft.com/billing/plans"');
    expect(mail.html).toContain('lang="en"');
  });

  it('says "tomorrow" on the last day, and the Free plan when the trial moves to it', () => {
    const mail = subscriptionReminderEmail({ ...trial, days: 1, toFree: true });
    expect(mail.text).toContain(
      'ends on 10 Dec 2026, tomorrow. After that it moves to the Free plan',
    );
    // No grace and no read only: the Free plan takes over (24a's sweep)
    expect(mail.text).not.toContain('read only');
  });

  it('names the paid plan and asks for the next period', () => {
    const mail = subscriptionReminderEmail({
      ...trial,
      period: 'paid',
      plan: 'Growth',
      days: 3,
    });
    expect(mail.subject).toBe('The Growth plan of Rahman Garments ends on 10 Dec 2026');
    expect(mail.text).toContain('is paid until 10 Dec 2026, in 3 days.');
    expect(mail.text).toContain(
      'Pay for the next period: https://app.omnivosoft.com/billing/plans',
    );
    // No amount: the price is for the page
    expect(mail.text).not.toContain('৳');
  });

  it('says in the grace when the workspace becomes read only', () => {
    const grace = {
      ...trial,
      kind: 'grace',
      period: 'paid',
      plan: 'Growth',
      endedOn: '10 Dec 2026',
    } as const;
    const first = subscriptionReminderEmail({ ...grace, days: 7, endsOn: '17 Dec 2026' });
    expect(first.subject).toBe('Rahman Garments becomes read only on 17 Dec 2026');
    expect(first.text).toContain(
      'the plan of Rahman Garments ended on 10 Dec 2026. On 17 Dec 2026, in 7 days, it becomes read only',
    );
    const last = subscriptionReminderEmail({ ...grace, days: 1, endsOn: '17 Dec 2026' });
    expect(last.subject).toBe('Rahman Garments becomes read only tomorrow');
    expect(last.text).toContain('On 17 Dec 2026, tomorrow, it becomes read only');
  });

  it('writes Bangla with Bangla digits', () => {
    const mail = subscriptionReminderEmail({
      ...trial,
      language: 'bn',
      kind: 'grace',
      period: 'paid',
      plan: 'গ্রোথ',
      days: 4,
      endsOn: '১৭ ডিসে, ২০২৬',
      endedOn: '১০ ডিসে, ২০২৬',
    });
    expect(mail.subject).toBe('Rahman Garments ১৭ ডিসে, ২০২৬ তারিখে read only হয়ে যাবে');
    expect(mail.html).toContain('lang="bn"');
    expect(mail.text).toContain('১৭ ডিসে, ২০২৬ তারিখে (৪ দিন পর) এটা read only হয়ে যাবে');
    expect(mail.text).toContain('Plan বেছে নিন: https://app.omnivosoft.com/billing/plans');
    // The grace days of a trial, in Bangla digits too
    const trialBn = subscriptionReminderEmail({ ...trial, language: 'bn' });
    expect(trialBn.text).toContain('(৭ দিন পর)');
    expect(trialBn.text).toContain('এরপর plan বেছে নিতে ৭ দিন সময় পাবেন');
  });

  it('escapes a workspace name typed with HTML in it', () => {
    const mail = subscriptionReminderEmail({ ...trial, workspace: '<a href="x">Rahman</a>' });
    expect(mail.html).not.toContain('<a href="x">');
    expect(mail.html).toContain('&lt;a href=&quot;x&quot;&gt;Rahman&lt;/a&gt;');
  });
});
