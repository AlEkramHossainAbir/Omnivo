import { z } from 'zod';

import { errorCode } from './errors.js';
import { defineRoute } from './http.js';

// যেসব ডকুমেন্ট নম্বর পায়। এখনো কোনোটা তৈরি হয়নি (ইনভয়েস ধাপ ১৫, journal ধাপ ১০) — কিন্তু
// নম্বরের ছাঁচ আগে থেকে ঠিক করে রাখা যায়। নতুন ডকুমেন্ট = এখানে এক লাইন + i18n-এ তার নাম
export const DOCUMENT_TYPES = [
  'sales.invoice',
  'sales.order',
  'purchase.order',
  'purchase.bill',
  'inventory.receipt',
  'accounting.journal',
  'inventory.product',
  'inventory.adjustment',
  'inventory.transfer',
  'inventory.revaluation',
  'sales.customer',
  'sales.quotation',
  'sales.delivery',
  'sales.receipt',
  'sales.return',
  'sales.credit_note',
  'sales.refund',
  'purchase.supplier',
  'purchase.requisition',
  'purchase.payment',
  'purchase.return',
  'purchase.debit_note',
  'purchase.refund',
  'storefront.payout',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// none: INV-0001 · calendar: INV-2026-0001 · fiscal: INV-2026-27-0001 (অর্থবছর জুলাই থেকে)
export const YEAR_STYLES = ['none', 'calendar', 'fiscal'] as const;
export type YearStyle = (typeof YEAR_STYLES)[number];

export interface NumberFormat {
  prefix: string;
  yearStyle: YearStyle;
  padding: number;
}

const DEFAULT_PREFIXES = {
  'sales.invoice': 'INV',
  'sales.order': 'SO',
  'purchase.order': 'PO',
  'purchase.bill': 'BILL',
  'inventory.receipt': 'GRN',
  'accounting.journal': 'JV',
  'inventory.product': 'P',
  'inventory.adjustment': 'ADJ',
  'inventory.transfer': 'TRF',
  'inventory.revaluation': 'REV',
  'sales.customer': 'C',
  'sales.quotation': 'QT',
  // A delivery challan
  'sales.delivery': 'DC',
  // A money receipt: what a customer paid (step 15c)
  'sales.receipt': 'MR',
  // Goods a customer sent back, a credit note and money paid back to a customer (step 15d)
  'sales.return': 'SR',
  'sales.credit_note': 'CN',
  'sales.refund': 'RF',
  // A supplier's code (step 17a): S-00042, a code for good like a customer's
  'purchase.supplier': 'S',
  // A purchase requisition: a request to buy, before any supplier is asked (step 17a)
  'purchase.requisition': 'PR',
  // A supplier payment, the payment voucher (step 17c)
  'purchase.payment': 'PV',
  // Goods sent back to a supplier, a debit note and money a supplier paid back (step 17d). PRN, not
  // PR: PR is the requisition's. SRF, not RF: RF is the customer's refund, and the S says whose.
  'purchase.return': 'PRN',
  'purchase.debit_note': 'DN',
  'purchase.refund': 'SRF',
  // A courier's payout of the shop's COD money (step 28c). CPO, not PO: PO is the purchase order's
  'storefront.payout': 'CPO',
} satisfies Record<DocumentType, string>;

// টেন্যান্ট কিছু না বদলালে এই ছাঁচ — DB-তে রো লেখা হয় শুধু প্রথম বদলের সময়।
// A product code is not a yearly document: P-00042 stays P-00042 for the product's whole life, so
// its series never restarts (no year) and has room for 99,999 products before it grows a digit.
// A customer code (step 15a) and a supplier code (step 17a) are the same kind of code: C-00042 and
// S-00042 for good.
const CODE_SERIES: readonly DocumentType[] = [
  'inventory.product',
  'sales.customer',
  'purchase.supplier',
];

export function defaultNumberFormat(documentType: DocumentType): NumberFormat {
  if (CODE_SERIES.includes(documentType)) {
    return { prefix: DEFAULT_PREFIXES[documentType], yearStyle: 'none', padding: 5 };
  }
  return { prefix: DEFAULT_PREFIXES[documentType], yearStyle: 'fiscal', padding: 4 };
}

// ডকুমেন্টের তারিখ কোন সময়কালে পড়ে: '' (কখনো রিসেট না), '2026', বা '2026-27'।
// তারিখ ISO string ('2026-09-23') — ব্যবসার তারিখ, সময় বা টাইমজোন নেই (system-design §১০)।
// Date না নেওয়ার কারণ: new Date('2026-07-01') UTC মধ্যরাত, ঢাকায় সেটা ১ জুলাই সকাল ৬টা, কিন্তু
// UTC-র পশ্চিমের কোনো মেশিনে getMonth() ৩০ জুন দিত — অর্থবছরের ভুল দিকে
export function periodOf(isoDate: string, yearStyle: YearStyle, fiscalYearStartMonth: number) {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  if (yearStyle === 'none') return '';
  if (yearStyle === 'calendar' || fiscalYearStartMonth === 1) return String(year);
  // জুলাই–জুন: সেপ্টেম্বর ২০২৬ → 2026-27, মার্চ ২০২৭ → 2026-27 (শুরুর বছর আগে)
  const startYear = month >= fiscalYearStartMonth ? year : year - 1;
  return `${String(startYear)}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

// INV + 2026-27 + 42 → INV-2026-27-0042। সার্ভার নম্বর দেওয়ার সময় আর UI প্রিভিউয়ে একই ফাংশন —
// দুই জায়গায় আলাদা লিখলে প্রিভিউ আর আসল নম্বর একদিন আলাদা হয়ে যেত
export function formatDocumentNumber(format: NumberFormat, period: string, sequence: number) {
  const number = String(sequence).padStart(format.padding, '0');
  return [format.prefix, period, number].filter((part) => part !== '').join('-');
}

// "আজ" টেন্যান্টের টাইমজোনে: ঢাকায় রাত ১টা মানে UTC-তে এখনো আগের দিন।
// en-CA-র তারিখের ছাঁদ হুবহু ISO: 2026-09-23
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

// The hour of `at` in `timeZone`, 0–23. Moved here from 24d's reminders in step 41: the reminders
// and the workspace cleanup both send their emails after 09:00 in the workspace's own day, and one
// copy keeps them reading the hour the same way
export function hourIn(timeZone: string, at: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(at)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour);
}

export const numberSeriesSchema = z.object({
  documentType: z.enum(DOCUMENT_TYPES),
  prefix: z.string(),
  yearStyle: z.enum(YEAR_STYLES),
  padding: z.number().int(),
  // 0 = টেন্যান্ট কখনো বদলায়নি (ডিফল্ট ছাঁচ, DB-তে রো নেই)
  version: z.number().int().min(0),
  // আজ একটা ডকুমেন্ট হলে কোন নম্বর পেত — কিন্তু নম্বরটা খরচ হয় না (শুধু দেখা)
  nextNumber: z.string(),
});
export type NumberSeries = z.infer<typeof numberSeriesSchema>;

export const numberSeriesListSchema = z.object({ items: z.array(numberSeriesSchema) });

// বড় হাতের অক্ষর দিয়ে শুরু, ৮ অক্ষর পর্যন্ত — হাইফেন নেই, কারণ হাইফেন অংশগুলোর বিভাজক
export const updateNumberSeriesInputSchema = z.object({
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{0,7}$/, errorCode('prefix_format')),
  yearStyle: z.enum(YEAR_STYLES),
  padding: z.number().int().min(3).max(8),
  version: z.number().int().min(0),
});
export type UpdateNumberSeriesInput = z.infer<typeof updateNumberSeriesInputSchema>;

export const numberSeriesRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/number-series',
    summary: 'The numbering format of every document type, with the next number',
    auth: 'bearer',
    permission: 'core.settings.manage',
    status: 200,
    response: numberSeriesListSchema,
  }),
  update: defineRoute({
    method: 'PUT',
    path: '/number-series/:documentType',
    summary: "Change a document type's numbering format",
    auth: 'bearer',
    permission: 'core.settings.manage',
    status: 200,
    params: z.object({ documentType: z.enum(DOCUMENT_TYPES) }),
    body: updateNumberSeriesInputSchema,
    response: numberSeriesSchema,
  }),
};
