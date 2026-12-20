import type { LanguageCode, ShopPaymentMethod } from '@omnivo/contracts';

import { formatNumber } from '../reports/export/format.js';
import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 37: "New shop order W-000123", one email per person whose bell rang (M1), in that person's
// language (English when they never chose). The workspace's own email, so its name is the heading.
// It names no shopper (M4): the button opens the order page, which needs a sign-in, so a forwarded
// email shows nobody the name, the phone or the address.

export interface ShopOrderEmailInput {
  to: string;
  language: LanguageCode;
  // The person's own name, as they typed it
  name: string;
  workspace: string;
  orderNo: string;
  // As stored: "578.0000"
  total: string;
  // The pieces in the order, as the Shop orders list counts them
  items: number;
  zone: string;
  payment: ShopPaymentMethod;
  // A Cash on Delivery order whose shop checks it by phone (step 34a), and nobody has called yet
  waitsForCall: boolean;
  orderUrl: string;
}

interface Words {
  // "৳578" or "৳1,247.50", in the language's digits
  total: string;
  // "3 items", "1 item"
  items: string;
  // "Cash on Delivery", "Paid online"
  payment: string;
}

interface Copy {
  subject: (orderNo: string, total: string) => string;
  intro: (input: ShopOrderEmailInput, words: Words) => string;
  items: (count: string, one: boolean) => string;
  payment: Record<ShopPaymentMethod, string>;
  call: string;
  pack: string;
  button: string;
  why: (workspace: string) => string;
  stop: string;
}

const COPY = {
  en: {
    subject: (orderNo, total) => `New shop order ${orderNo} · ${total}`,
    intro: (input, words) =>
      `Hi ${input.name}, a new order came in from your online shop: ${input.orderNo}, ${words.items}, ${words.total}, to ${input.zone}. ${words.payment}.`,
    items: (count, one) => (one ? `${count} item` : `${count} items`),
    payment: { cod: 'Cash on Delivery', online: 'Paid online' },
    call: 'Call the shopper to confirm it before you pack.',
    pack: 'It is ready to pack.',
    button: 'Open the order',
    why: (workspace) =>
      `You get this email because you can see the shop orders of ${workspace} on Omnivo.`,
    stop: 'To stop these emails, untick “Email me when a new order comes in” on the Shop orders page.',
  },
  bn: {
    subject: (orderNo, total) => `নতুন শপ অর্ডার ${orderNo} · ${total}`,
    intro: (input, words) =>
      `${input.name}, আপনার অনলাইন শপে নতুন অর্ডার এসেছে: ${input.orderNo}, ${words.items}, ${words.total}, ${input.zone}-এ যাবে। ${words.payment}।`,
    items: (count) => `${count}টি পণ্য`,
    payment: { cod: 'ক্যাশ অন ডেলিভারি', online: 'অনলাইনে পেমেন্ট হয়েছে' },
    call: 'প্যাক করার আগে কাস্টমারকে ফোন করে কনফার্ম করুন।',
    pack: 'এটা প্যাক করার জন্য তৈরি।',
    button: 'অর্ডারটা খুলুন',
    why: (workspace) =>
      `আপনি Omnivo-তে ${workspace}-এর শপ অর্ডার দেখতে পারেন বলে এই ইমেইল পেয়েছেন।`,
    stop: 'এই ইমেইল বন্ধ করতে Shop orders পেজে “Email me when a new order comes in” টিক তুলে দিন।',
  },
} satisfies Record<LanguageCode, Copy>;

// "578.0000" → "৳578", "1247.5000" → "৳1,247.50": paisa only when there is some, like the shop and
// the Shop orders page (useShopMoney)
function shopMoney(value: string, language: LanguageCode): string {
  const paisa = /\.(\d+)$/.exec(value)?.[1] ?? '';
  return `৳${formatNumber(value, /[1-9]/.test(paisa) ? 2 : 0, language)}`;
}

export function shopOrderEmail(input: ShopOrderEmailInput): MailMessage {
  const copy: Copy = COPY[input.language];
  const words: Words = {
    total: shopMoney(input.total, input.language),
    items: copy.items(formatNumber(String(input.items), 0, input.language), input.items === 1),
    payment: copy.payment[input.payment],
  };
  // emailHtml() escapes every text: the names and the zone are typed by people
  const body = {
    language: input.language,
    heading: input.workspace,
    intro: `${copy.intro(input, words)}\n\n${input.waitsForCall ? copy.call : copy.pack}`,
    button: { label: copy.button, href: input.orderUrl },
    footer: [copy.why(input.workspace), copy.stop],
  };
  return {
    to: [input.to],
    subject: copy.subject(input.orderNo, words.total),
    text: emailText(body),
    html: emailHtml(body),
  };
}
