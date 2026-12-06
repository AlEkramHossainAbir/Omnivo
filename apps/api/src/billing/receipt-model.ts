import {
  amountInWords,
  compareMoney,
  isZeroMoney,
  type LanguageCode,
  type LocalizedText,
  type PlanInterval,
  type PlanProductType,
  subtractMoney,
  type SubscriptionPaymentMethod,
} from '@omnivo/contracts';

import { DOCUMENT_COPY } from '../documents/copy.js';
import type { DocumentModel } from '../documents/model.js';
import { formatAmount, formatIsoDate, formatNumber } from '../reports/export/format.js';
import type { PaymentRow } from './billing-quote.js';
import type { Seller } from './receipt-seller.js';

// Step 24b (B7): a subscription payment's receipt, as a document model that step 16's
// writeDocumentPdf() draws. The same A4 layout as an invoice or a money receipt, so a receipt from
// Omnivo looks like the documents the workspace sends its own customers, and nothing here draws.
// Pure: the handler reads the rows, this turns them into words and numbers in one language.

// Omnivo's own clock for its own documents: the receipt's fiscal year is counted in it too
// (fiscalYearOf in billing-settle.ts), so the date and the number never disagree about the year
export const RECEIPT_TIME_ZONE = 'Asia/Dhaka';

// What of the payment the receipt shows
export type ReceiptPayment = Pick<
  PaymentRow,
  | 'receiptNo'
  | 'paidAt'
  | 'method'
  | 'tranId'
  | 'cardType'
  | 'bankTranId'
  | 'interval'
  | 'lines'
  | 'subtotal'
  | 'discount'
  | 'couponCode'
  | 'credit'
  | 'total'
  | 'startsAt'
  | 'endsAt'
>;

// Who paid: the workspace as its settings name it
export interface ReceiptWorkspace {
  // The legal name, else the workspace's name
  name: string;
  // The workspace's address in Omnivo ("rahman-textiles")
  slug: string;
  address: string | null;
  bin: string | null;
}

interface ReceiptCopy {
  title: string;
  datePaid: string;
  billedTo: string;
  amountPaid: string;
  paidWith: string;
  bankTransaction: string;
  transaction: string;
  methods: Record<Exclude<SubscriptionPaymentMethod, 'sslcommerz'>, string>;
  // The gateway did not say how: a card type is missing on some answers
  online: string;
  columns: { item: string; quantity: string; price: string; amount: string };
  types: Record<PlanProductType, string>;
  every: Record<PlanInterval, string>;
  forDaysLeft: string;
  days: (from: string, to: string) => string;
  subtotal: string;
  coupon: (code: string) => string;
  credit: string;
  minimum: string;
  minimumNote: (minimum: string) => string;
  email: (email: string) => string;
}

// The words, in both languages side by side, like documents/copy.ts; satisfies: a text missing in
// one language does not compile. The words both share with step 16's documents (BIN, phone, the
// page, "In words", No., Total) come from DOCUMENT_COPY, so the two never say them differently
const COPY = {
  en: {
    title: 'Payment receipt',
    datePaid: 'Date paid',
    billedTo: 'Billed to',
    amountPaid: 'Amount paid',
    paidWith: 'Paid with',
    bankTransaction: 'Bank transaction ID',
    transaction: 'Transaction ID',
    methods: { none: 'Nothing to pay', bank_transfer: 'Bank transfer' },
    online: 'Online payment',
    columns: { item: 'Item', quantity: 'Qty', price: 'Price', amount: 'Amount' },
    types: { plan: 'Plan', module: 'Module', addon: 'Add-on' },
    every: { month: 'billed monthly', year: 'billed yearly' },
    forDaysLeft: 'For the days left in the period',
    days: (from, to) => `${from} to ${to}`,
    subtotal: 'Subtotal',
    coupon: (code) => `Coupon ${code}`,
    credit: 'Credit for unused days',
    minimum: 'Smallest online payment',
    minimumNote: (minimum) =>
      `An online payment is at least ${minimum}, so the amount due was raised to it.`,
    email: (email) => `Email ${email}`,
  },
  bn: {
    title: 'পেমেন্ট রিসিট',
    datePaid: 'পেমেন্টের তারিখ',
    billedTo: 'যার জন্য',
    amountPaid: 'পরিশোধ',
    paidWith: 'যেভাবে দিয়েছেন',
    bankTransaction: 'ব্যাংকের ট্রানজেকশন আইডি',
    transaction: 'ট্রানজেকশন আইডি',
    methods: { none: 'কিছু দিতে হয়নি', bank_transfer: 'ব্যাংক ট্রান্সফার' },
    online: 'অনলাইন পেমেন্ট',
    columns: { item: 'বিবরণ', quantity: 'পরিমাণ', price: 'দাম', amount: 'টাকা' },
    types: { plan: 'Plan', module: 'Module', addon: 'Add-on' },
    every: { month: 'মাসিক বিল', year: 'বার্ষিক বিল' },
    forDaysLeft: 'চলতি মেয়াদের বাকি দিনগুলোর জন্য',
    days: (from, to) => `${from} থেকে ${to}`,
    subtotal: 'সাবটোটাল',
    coupon: (code) => `কুপন ${code}`,
    credit: 'না-চলা দিনের ক্রেডিট',
    minimum: 'সবচেয়ে কম অনলাইন পেমেন্ট',
    minimumNote: (minimum) =>
      `অনলাইন পেমেন্ট কমপক্ষে ${minimum}, তাই বাকি টাকা বাড়িয়ে এতে আনা হয়েছে।`,
    email: (email) => `ইমেইল ${email}`,
  },
} satisfies Record<LanguageCode, ReceiptCopy>;

// A moment's day on Omnivo's clock, as ISO ("2026-12-02"). en-CA writes year-month-day
const ISO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: RECEIPT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function dayOf(at: Date, language: LanguageCode): string {
  return formatIsoDate(ISO_DAY.format(at), language);
}

// A product's name in the receipt's language. A product with no Bangla name keeps its English one
function nameOf(name: LocalizedText, language: LanguageCode): string {
  return language === 'bn' ? (name.bn ?? name.en) : name.en;
}

export function receiptModelOf(input: {
  payment: ReceiptPayment;
  workspace: ReceiptWorkspace;
  seller: Seller;
  language: LanguageCode;
  // BILLING_MIN_CHARGE, passed in so a test can see the note without knowing the constant
  minimumCharge: string;
}): DocumentModel {
  const { payment, workspace, seller, language } = input;
  const copy: ReceiptCopy = COPY[language];
  const shared = DOCUMENT_COPY[language];
  // A paid payment always has both (subscription_payments_status_check). A row without them is a
  // bug in the caller, not something a receipt can say
  if (payment.receiptNo === null || payment.paidAt === null) {
    throw new Error('Only a paid payment has a receipt');
  }
  // Money always with its paisa, like every accounting document (CLAUDE.md → Money)
  const money = (value: string) => `৳${formatAmount(value, language)}`;
  const days = copy.days(dayOf(payment.startsAt, language), dayOf(payment.endsAt, language));

  // What the total is before the ৳10 minimum (B4). More than that only when the minimum applied
  const owed = subtractMoney(subtractMoney(payment.subtotal, payment.discount), payment.credit);
  const raised = compareMoney(payment.total, owed) > 0 ? subtractMoney(payment.total, owed) : null;

  const paidWith =
    payment.method === 'sslcommerz'
      ? (payment.cardType ?? copy.online)
      : copy.methods[payment.method];

  return {
    language,
    title: copy.title,
    number: payment.receiptNo,
    fileName: `${payment.receiptNo}.pdf`,
    company: {
      name: seller.legalName,
      lines: [
        ...seller.address,
        ...(seller.bin === null ? [] : [shared.bin(seller.bin)]),
        shared.phone(seller.phone),
        copy.email(seller.email),
      ],
      // Omnivo's receipt carries no picture: its name is the header
      logo: null,
    },
    meta: [
      { label: shared.number, value: payment.receiptNo },
      { label: copy.datePaid, value: dayOf(payment.paidAt, language) },
    ],
    party: {
      label: copy.billedTo,
      name: workspace.name,
      code: workspace.slug,
      lines: [
        ...(workspace.address?.split('\n') ?? []),
        ...(workspace.bin === null ? [] : [shared.bin(workspace.bin)]),
      ],
    },
    facts: [
      { label: copy.amountPaid, value: money(payment.total) },
      { label: copy.paidWith, value: paidWith },
      ...(payment.bankTranId === null
        ? []
        : [{ label: copy.bankTransaction, value: payment.bankTranId }]),
      ...(payment.tranId === null ? [] : [{ label: copy.transaction, value: payment.tranId }]),
    ],
    table: {
      columns: [
        { label: copy.columns.item, align: 'left', width: 5 },
        { label: copy.columns.quantity, align: 'right', width: 1 },
        { label: copy.columns.price, align: 'right', width: 2 },
        { label: copy.columns.amount, align: 'right', width: 2 },
      ],
      rows: payment.lines.map((line) => ({
        cells: [
          nameOf(line.name, language),
          formatNumber(String(line.quantity), 0, language),
          money(line.unitPrice),
          money(line.amount),
        ],
        details: [
          `${copy.types[line.type]} · ${copy.every[line.interval]}`,
          // An add-on bought in the middle of a period costs only its days (B5); the period's own
          // lines cover all of it
          line.prorated ? copy.forDaysLeft : days,
        ],
      })),
    },
    totals: {
      note: raised === null ? null : copy.minimumNote(money(input.minimumCharge)),
      rows: [
        { label: copy.subtotal, value: money(payment.subtotal), strong: false },
        ...(payment.couponCode === null || isZeroMoney(payment.discount)
          ? []
          : [
              {
                label: copy.coupon(payment.couponCode),
                // The minus sign step 16's documents use for line discounts
                value: `−${money(payment.discount)}`,
                strong: false,
              },
            ]),
        ...(isZeroMoney(payment.credit)
          ? []
          : [{ label: copy.credit, value: `−${money(payment.credit)}`, strong: false }]),
        ...(raised === null ? [] : [{ label: copy.minimum, value: money(raised), strong: false }]),
        { label: shared.total, value: money(payment.total), strong: true },
      ],
    },
    words: shared.inWords(amountInWords(payment.total, language, 'BDT')),
    note: null,
    signatures: [],
    page: shared.page('{page}', '{pages}'),
  };
}
