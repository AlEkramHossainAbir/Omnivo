import { describe, expect, it } from 'vitest';

import { subscriptionReceiptEmail } from './subscription-receipt-email.js';

const input = {
  to: ['farhana@rahmantextiles.com', 'karim@rahmantextiles.com'],
  language: 'en',
  workspace: 'Rahman Textiles',
  receiptNo: 'OMN-2026-27-00042',
  amount: '৳3,149.10',
  plan: 'Growth',
  billingUrl: 'https://app.omnivosoft.com/billing',
  file: { name: 'OMN-2026-27-00042.pdf', bytes: new TextEncoder().encode('%PDF-1.3') },
} as const;

describe('subscriptionReceiptEmail', () => {
  it('goes to everyone of one language, with the receipt attached', () => {
    const mail = subscriptionReceiptEmail(input);
    expect(mail).toMatchObject({
      to: ['farhana@rahmantextiles.com', 'karim@rahmantextiles.com'],
      subject: 'Receipt OMN-2026-27-00042 for Rahman Textiles',
    });
    expect(mail.attachments).toEqual([
      {
        filename: 'OMN-2026-27-00042.pdf',
        content: Buffer.from('%PDF-1.3'),
        contentType: 'application/pdf',
      },
    ]);
    // Omnivo's own email: no company's name in front of our address
    expect(mail).not.toHaveProperty('fromName');
    expect(mail.text).toBe(
      'Thank you. We received ৳3,149.10 for Rahman Textiles on the Growth plan. The receipt is attached.\n\n' +
        'See plan and billing: https://app.omnivosoft.com/billing\n\n' +
        'Attached: OMN-2026-27-00042.pdf\n' +
        'You get this email because you paid for Rahman Textiles or are one of its owners.\n',
    );
    expect(mail.html).toContain('href="https://app.omnivosoft.com/billing"');
  });

  it('writes Bangla', () => {
    const mail = subscriptionReceiptEmail({ ...input, language: 'bn', amount: '৳৩,১৪৯.১০' });
    expect(mail.subject).toBe('Rahman Textiles-এর রিসিট OMN-2026-27-00042');
    expect(mail.html).toContain('lang="bn"');
    expect(mail.text).toContain('Rahman Textiles থেকে ৳৩,১৪৯.১০ পেয়েছি');
  });

  it('escapes a workspace name typed with HTML in it', () => {
    const mail = subscriptionReceiptEmail({ ...input, workspace: '<a href="x">Rahman</a>' });
    expect(mail.html).not.toContain('<a href="x">');
    expect(mail.html).toContain('&lt;a href=&quot;x&quot;&gt;Rahman&lt;/a&gt;');
  });
});
