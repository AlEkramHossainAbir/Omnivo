import { describe, expect, it } from 'vitest';

import { type ShopOrderEmailInput, shopOrderEmail } from './shop-order-email.js';

const input: ShopOrderEmailInput = {
  to: 'nusrat@nirvor.com',
  language: 'en',
  name: 'Nusrat Jahan',
  workspace: 'Nirvor',
  orderNo: 'W-000123',
  total: '578.0000',
  items: 3,
  zone: 'Inside Dhaka',
  payment: 'cod',
  waitsForCall: false,
  orderUrl: 'http://localhost:5173/storefront/orders/0d6f2c1e-6b1a-4f7e-9a51-3c1f3b9b2a10',
};

describe('shopOrderEmail', () => {
  it('names the order, the total, the items, the zone and the payment, and links to it', () => {
    const mail = shopOrderEmail(input);
    expect(mail.to).toEqual(['nusrat@nirvor.com']);
    expect(mail.subject).toBe('New shop order W-000123 · ৳578');
    expect(mail.text).toContain(
      'a new order came in from your online shop: W-000123, 3 items, ৳578, to Inside Dhaka. Cash on Delivery.',
    );
    expect(mail.text).toContain('It is ready to pack.');
    expect(mail.text).toContain(`Open the order: ${input.orderUrl}`);
    expect(mail.text).toContain('untick “Email me when a new order comes in”');
  });

  it('asks for the call first on an order that waits for one, and shows paisa only when there are some', () => {
    const mail = shopOrderEmail({ ...input, total: '1247.5000', items: 1, waitsForCall: true });
    expect(mail.subject).toBe('New shop order W-000123 · ৳1,247.50');
    expect(mail.text).toContain('1 item, ৳1,247.50');
    expect(mail.text).toContain('Call the shopper to confirm it before you pack.');
  });

  it('writes Bangla with Bangla digits', () => {
    const mail = shopOrderEmail({ ...input, language: 'bn', payment: 'online' });
    expect(mail.subject).toBe('নতুন শপ অর্ডার W-000123 · ৳৫৭৮');
    expect(mail.text).toContain('৩টি পণ্য');
    expect(mail.text).toContain('অনলাইনে পেমেন্ট হয়েছে');
  });

  it('escapes a workspace name typed with HTML in it', () => {
    const mail = shopOrderEmail({
      ...input,
      workspace: '<a href="https://evil.example">Nirvor</a>',
    });
    expect(mail.html).not.toContain('<a href="https://evil.example">');
    expect(mail.html).toContain('&lt;a href=');
  });
});
