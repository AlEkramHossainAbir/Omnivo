import type { LanguageCode } from '@omnivo/contracts';

import { formatIsoDate, formatNumber } from '../../../reports/export/format.js';

// Step 44b: every line our code writes in the AI's place, in the shop's own language: who is
// speaking, the hand-over, the order's summary and its confirmation. The model never writes these: a
// total, "your order is placed" and "you are talking to an AI" must be true each time. Written side by
// side, like the SMS (sms/shop-sms.ts)
export interface SummaryWords {
  lines: { name: string; quantity: number; lineTotal: string }[];
  discount: string;
  couponCode: string | null;
  delivery: string;
  total: string;
  name: string;
  phone: string;
  address: string;
  zone: string;
  slot: { date: string; from: string; to: string } | null;
  // The shop's terms page; null when the owner has not written one
  termsLink: string | null;
}

const COPY = {
  en: {
    intro: (shop: string) =>
      `Hi! I am the AI assistant of ${shop}. Write “person” to talk to our team.`,
    handOver: 'I have passed this to our team. They will answer you here.',
    title: 'Your order:',
    discount: 'Discount',
    delivery: 'Delivery',
    free: 'Free',
    total: 'Total',
    cash: 'Cash on Delivery',
    ask: 'Is everything right? Write “yes” to place the order.',
    terms: (link: string) => `By saying yes you accept our terms: ${link}`,
    placed: (orderNo: string, total: string) =>
      `Thank you! Your order ${orderNo} is placed. Keep ${total} ready in cash.`,
    call: 'We will call you to confirm it.',
    track: (link: string) => `Track it with its number and your mobile number: ${link}`,
  },
  bn: {
    intro: (shop: string) =>
      `আসসালামু আলাইকুম! আমি ${shop}-এর AI সহকারী। আমাদের টিমের সাথে কথা বলতে “মানুষ” লিখুন।`,
    handOver: 'আপনার কথা আমাদের টিমকে জানিয়েছি। তাঁরা এখানেই উত্তর দেবেন।',
    title: 'আপনার অর্ডার:',
    discount: 'ছাড়',
    delivery: 'ডেলিভারি চার্জ',
    free: 'ফ্রি',
    total: 'মোট',
    cash: 'ক্যাশ অন ডেলিভারি',
    ask: 'সব ঠিক আছে? অর্ডার করতে “হ্যাঁ” লিখুন।',
    terms: (link: string) => `হ্যাঁ বললে আপনি আমাদের শর্ত মেনে নিচ্ছেন: ${link}`,
    placed: (orderNo: string, total: string) =>
      `ধন্যবাদ! আপনার অর্ডার ${orderNo} নেওয়া হয়েছে। ${total} নগদ তৈরি রাখুন।`,
    call: 'কনফার্ম করতে আমরা আপনাকে কল করব।',
    track: (link: string) => `অর্ডার নম্বর আর মোবাইল নম্বর দিয়ে এখানে দেখুন: ${link}`,
  },
} satisfies Record<LanguageCode, unknown>;

// "578.0000" → "৳578", "1247.5000" → "৳1,247.50", as the shop prints it
function taka(value: string, language: LanguageCode): string {
  const [, paisa = ''] = value.split('.');
  return `৳${formatNumber(value, /[1-9]/.test(paisa) ? 2 : 0, language)}`;
}

export function introText(language: LanguageCode, shop: string): string {
  return COPY[language].intro(shop);
}

export function handOverText(language: LanguageCode): string {
  return COPY[language].handOver;
}

export function summaryText(language: LanguageCode, words: SummaryWords): string {
  const copy = COPY[language];
  const count = (value: number) => formatNumber(String(value), 0, language);
  return [
    copy.title,
    ...words.lines.map(
      ({ name, quantity, lineTotal }) =>
        `• ${name} × ${count(quantity)} = ${taka(lineTotal, language)}`,
    ),
    ...(Number(words.discount) === 0
      ? []
      : [`${copy.discount} (${words.couponCode ?? ''}): −${taka(words.discount, language)}`]),
    `${copy.delivery}: ${Number(words.delivery) === 0 ? copy.free : taka(words.delivery, language)}`,
    `${copy.total}: ${taka(words.total, language)} (${copy.cash})`,
    '',
    words.name,
    words.phone,
    `${words.address}, ${words.zone}`,
    ...(words.slot === null
      ? []
      : [`${formatIsoDate(words.slot.date, language)}, ${words.slot.from}–${words.slot.to}`]),
    '',
    copy.ask,
    ...(words.termsLink === null ? [] : [copy.terms(words.termsLink)]),
  ].join('\n');
}

export function placedText(
  language: LanguageCode,
  order: { orderNo: string; total: string; waitsForCall: boolean; trackLink: string },
): string {
  const copy = COPY[language];
  return [
    copy.placed(order.orderNo, taka(order.total, language)),
    ...(order.waitsForCall ? [copy.call] : []),
    copy.track(order.trackLink),
  ].join('\n');
}
