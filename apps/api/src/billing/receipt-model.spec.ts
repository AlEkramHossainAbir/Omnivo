import { describe, expect, it } from 'vitest';

import { writeDocumentPdf } from '../documents/pdf.js';
import { type ReceiptPayment, receiptModelOf } from './receipt-model.js';
import { OMNIVO_SELLER } from './receipt-seller.js';

// A Growth plan bought by the month with one add-on, paid on SSLCommerz with a coupon. Paid at
// 20:30 UTC on 30 Nov, which is already 1 Dec in Dhaka (UTC+6)
const payment: ReceiptPayment = {
  receiptNo: 'OMN-2026-27-00042',
  paidAt: new Date('2026-11-30T20:30:00Z'),
  method: 'sslcommerz',
  tranId: 'BL7Q2M4X9K3P8R1T6W5Z',
  cardType: 'BKASH-BKash',
  bankTranId: '261201abcd',
  interval: 'month',
  lines: [
    {
      code: 'growth',
      type: 'plan',
      name: { en: 'Growth', bn: 'গ্রোথ' },
      interval: 'month',
      quantity: 1,
      unitPrice: '2499.0000',
      amount: '2499.0000',
      prorated: false,
      productId: '00000000-0000-4000-8000-000000000001',
      priceId: '00000000-0000-4000-8000-000000000002',
      entitlements: [],
    },
    {
      code: 'extra_users',
      type: 'addon',
      name: { en: '5 more users', bn: null },
      interval: 'month',
      quantity: 2,
      unitPrice: '500.0000',
      amount: '1000.0000',
      prorated: false,
      productId: '00000000-0000-4000-8000-000000000003',
      priceId: '00000000-0000-4000-8000-000000000004',
      entitlements: [],
    },
  ],
  subtotal: '3499.0000',
  discount: '349.9000',
  couponCode: 'WELCOME10',
  credit: '0.0000',
  total: '3149.1000',
  startsAt: new Date('2026-11-30T20:30:00Z'),
  endsAt: new Date('2026-12-31T20:30:00Z'),
};

const workspace = {
  name: 'Rahman Textiles Ltd.',
  slug: 'rahman-textiles',
  address: 'Plot 14, BSCIC\nNarayanganj',
  bin: '000123456-0101',
};

function model(change: Partial<ReceiptPayment>, language: 'en' | 'bn' = 'en') {
  return receiptModelOf({
    payment: { ...payment, ...change },
    workspace,
    seller: OMNIVO_SELLER,
    language,
    minimumCharge: '10.0000',
  });
}

describe('receiptModelOf', () => {
  it('names the receipt, Omnivo as the seller and the workspace as the one billed', () => {
    const receipt = model({});
    expect(receipt).toMatchObject({
      title: 'Payment receipt',
      number: 'OMN-2026-27-00042',
      fileName: 'OMN-2026-27-00042.pdf',
      company: { name: OMNIVO_SELLER.legalName, logo: null },
      party: {
        label: 'Billed to',
        name: 'Rahman Textiles Ltd.',
        code: 'rahman-textiles',
        // The address keeps its lines, then the BIN
        lines: ['Plot 14, BSCIC', 'Narayanganj', 'BIN 000123456-0101'],
      },
    });
    // The day in Dhaka, not in UTC: paid late on 30 Nov UTC is 1 Dec there
    expect(receipt.meta).toEqual([
      { label: 'No.', value: 'OMN-2026-27-00042' },
      { label: 'Date paid', value: '1 Dec 2026' },
    ]);
    expect(receipt.facts).toEqual([
      { label: 'Amount paid', value: '৳3,149.10' },
      { label: 'Paid with', value: 'BKASH-BKash' },
      { label: 'Bank transaction ID', value: '261201abcd' },
      { label: 'Transaction ID', value: 'BL7Q2M4X9K3P8R1T6W5Z' },
    ]);
  });

  it('lists each line with its period, and takes the coupon off', () => {
    const receipt = model({});
    expect(receipt.table?.rows).toEqual([
      {
        cells: ['Growth', '1', '৳2,499.00', '৳2,499.00'],
        details: ['Plan · billed monthly', '1 Dec 2026 to 1 Jan 2027'],
      },
      {
        cells: ['5 more users', '2', '৳500.00', '৳1,000.00'],
        details: ['Add-on · billed monthly', '1 Dec 2026 to 1 Jan 2027'],
      },
    ]);
    expect(receipt.totals).toEqual({
      note: null,
      rows: [
        { label: 'Subtotal', value: '৳3,499.00', strong: false },
        { label: 'Coupon WELCOME10', value: '−৳349.90', strong: false },
        { label: 'Total', value: '৳3,149.10', strong: true },
      ],
    });
    expect(receipt.words).toBe(
      'In words: Three thousand one hundred forty-nine taka and ten paisa only',
    );
  });

  it('shows the credit, and the raise to the ৳10 minimum with its note (B4)', () => {
    // An upgrade whose credit left ৳4.50: SSLCommerz takes ৳10 at least
    const receipt = model({
      subtotal: '2499.0000',
      discount: '0.0000',
      couponCode: null,
      credit: '2494.5000',
      total: '10.0000',
    });
    expect(receipt.totals).toEqual({
      note: 'An online payment is at least ৳10.00, so the amount due was raised to it.',
      rows: [
        { label: 'Subtotal', value: '৳2,499.00', strong: false },
        { label: 'Credit for unused days', value: '−৳2,494.50', strong: false },
        { label: 'Smallest online payment', value: '৳5.50', strong: false },
        { label: 'Total', value: '৳10.00', strong: true },
      ],
    });
  });

  it('says an add-on bought mid-period is for the days left (B5)', () => {
    const [plan, addon] = payment.lines;
    if (plan === undefined || addon === undefined) throw new Error('two lines');
    const receipt = model({ lines: [{ ...addon, prorated: true, amount: '583.3300' }] });
    expect(receipt.table?.rows[0]?.details).toEqual([
      'Add-on · billed monthly',
      'For the days left in the period',
    ]);
  });

  it('says how a payment with no gateway was paid', () => {
    const free = model({
      method: 'none',
      tranId: null,
      cardType: null,
      bankTranId: null,
      discount: '3499.0000',
      total: '0.0000',
    });
    expect(free.facts).toEqual([
      { label: 'Amount paid', value: '৳0.00' },
      { label: 'Paid with', value: 'Nothing to pay' },
    ]);
  });

  it('writes Bangla with Bangla digits, and an English name where Bangla has none', () => {
    const receipt = model({}, 'bn');
    expect(receipt.title).toBe('পেমেন্ট রিসিট');
    expect(receipt.meta[1]).toEqual({ label: 'পেমেন্টের তারিখ', value: '১ ডিসে, ২০২৬' });
    expect(receipt.table?.rows.map((row) => row.cells[0])).toEqual(['গ্রোথ', '5 more users']);
    expect(receipt.facts[0]).toEqual({ label: 'পরিশোধ', value: '৳৩,১৪৯.১০' });
  });

  it('refuses a payment that was not paid', () => {
    expect(() => model({ receiptNo: null, paidAt: null })).toThrow('Only a paid payment');
  });

  // Two PDFs, and the first one loads pdfkit and the fonts. That is about 1.5 s alone, but over 5 s
  // on a busy CI runner with 38 test files at once (it timed out there on 3 Dec 2026), so it gets
  // 30 s. The other tests keep the 5 s limit, so a test that really hangs is still caught quickly.
  it('is drawn by the documents’ own PDF writer, in both languages', async () => {
    for (const language of ['en', 'bn'] as const) {
      const bytes = await writeDocumentPdf(model({}, language), null);
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    }
  }, 30_000);
});
