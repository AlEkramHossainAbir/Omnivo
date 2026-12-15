import { describe, expect, it } from 'vitest';

import { shopperCodeEmail } from './shopper-code-email.js';

const INPUT = { to: 'farhana@example.com', shopName: 'Nirvor <Shop>', code: '654321' };

describe('the sign-in code email', () => {
  it('is from the shop, with the code in the text and never in the subject', () => {
    for (const language of ['en', 'bn'] as const) {
      const mail = shopperCodeEmail({ ...INPUT, language });
      expect(mail.fromName).toBe('Nirvor <Shop>');
      expect(mail.subject).toContain('Nirvor <Shop>');
      expect(mail.subject).not.toContain('654321');
      expect(mail.text).toContain('654321');
      expect(mail.text).toContain('10');
    }
  });

  it('never puts a typed shop name into the page as HTML', () => {
    const { html } = shopperCodeEmail({ ...INPUT, language: 'en' });
    expect(html).toContain('Nirvor &lt;Shop&gt;');
    expect(html).not.toContain('<Shop>');
  });
});
