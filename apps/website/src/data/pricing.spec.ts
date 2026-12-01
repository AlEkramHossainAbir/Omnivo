import type { PublicPlan, PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { isEmpty, pricingView, SALES_HREF } from './pricing';

const APP = 'https://demo.omnivosoft.com';

// A product as the API sends it, with the fields a test does not care about filled in
function product(
  code: string,
  prices: { month?: string; year?: string },
  extra: Partial<PublicPlan> = {},
): PublicPlan {
  const name = code.charAt(0).toUpperCase() + code.slice(1);
  return {
    code,
    type: 'plan',
    name: { en: name, bn: null },
    audience: { en: `For ${code}`, bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    contactSales: false,
    prices: [
      ...(prices.month === undefined
        ? []
        : [
            {
              id: crypto.randomUUID(),
              interval: 'month' as const,
              currency: 'BDT' as const,
              amount: prices.month,
            },
          ]),
      ...(prices.year === undefined
        ? []
        : [
            {
              id: crypto.randomUUID(),
              interval: 'year' as const,
              currency: 'BDT' as const,
              amount: prices.year,
            },
          ]),
    ],
    ...extra,
  };
}

function catalog(products: PublicPlan[]): PublicPlanCatalog {
  return { release: 3, publishedAt: '2026-11-30T06:00:00.000Z', preview: false, products };
}

describe('pricingView', () => {
  it('draws a plan with both prices, the year per month and its sum', () => {
    const view = pricingView(
      catalog([product('starter', { month: '1500.00', year: '15000.00' })]),
      APP,
    );
    const [card] = view.plans;
    expect(card?.monthly).toEqual({ amount: '৳1,500', per: '/ month', billed: 'Billed monthly' });
    expect(card?.yearly).toEqual({
      amount: '৳1,250',
      per: '/ month',
      billed: 'Billed ৳15,000 a year',
    });
    expect(card?.button).toEqual({
      label: 'Choose Starter',
      href: 'https://demo.omnivosoft.com/sign-up?plan=starter',
    });
    expect(view.billingSwitch).toBe(true);
  });

  it('groups in lakh and crore, and shows paisa only when there is some', () => {
    const view = pricingView(
      catalog([product('growth', { month: '1842600.50', year: '450000.00' })]),
      APP,
    );
    expect(view.plans[0]?.monthly.amount).toBe('৳18,42,600.50');
    expect(view.plans[0]?.yearly.billed).toBe('Billed ৳4,50,000 a year');
  });

  it('rounds a year per month to the whole taka, half up', () => {
    // 4,999 / 12 = 416.58…; 4,998 / 12 = 416.5 exactly, which rounds up too
    const view = pricingView(
      catalog([
        product('a', { month: '500.00', year: '4999.00' }),
        product('b', { month: '500.00', year: '4998.00' }),
      ]),
      APP,
    );
    expect(view.plans.map((card) => card.yearly.amount)).toEqual(['৳417', '৳417']);
  });

  it('shows a plan with one price the same on both sides', () => {
    const view = pricingView(
      catalog([product('monthly', { month: '900.00' }), product('yearly', { year: '12000.00' })]),
      APP,
    );
    const [monthly, yearly] = view.plans;
    expect(monthly?.yearly).toEqual(monthly?.monthly);
    expect(yearly?.monthly).toEqual(yearly?.yearly);
    expect(yearly?.monthly).toEqual({
      amount: '৳1,000',
      per: '/ month',
      billed: 'Billed ৳12,000 a year',
    });
    // Neither plan has both prices, so Monthly / Yearly would change nothing
    expect(view.billingSwitch).toBe(false);
  });

  it('says Custom and Talk to us for a contact-sales plan', () => {
    const view = pricingView(catalog([product('enterprise', {}, { contactSales: true })]), APP);
    const [card] = view.plans;
    expect(card?.monthly).toEqual({
      amount: 'Custom',
      per: null,
      billed: 'Priced for your users and branches',
    });
    expect(card?.button).toEqual({ label: 'Talk to us', href: SALES_HREF });
    expect(view.billingSwitch).toBe(false);
  });

  it('starts free with a ৳0 plan', () => {
    const view = pricingView(
      catalog([
        product('free', { month: '0.00', year: '0.00' }),
        product('starter', { month: '1500.00' }),
      ]),
      APP,
    );
    expect(view.plans[0]?.monthly).toEqual({
      amount: '৳0',
      per: '/ month',
      billed: 'Nothing to pay',
    });
    expect(view.plans[0]?.button.label).toBe('Start free');
    expect(view.startsFree).toBe(true);
    expect(pricingView(catalog([product('starter', { month: '1500.00' })]), APP).startsFree).toBe(
      false,
    );
  });

  it('copies the badge, the highlight and the bullets in English', () => {
    const view = pricingView(
      catalog([
        product(
          'growth',
          { month: '4500.00' },
          {
            badge: { en: 'Most popular', bn: 'সবচেয়ে জনপ্রিয়' },
            highlight: true,
            bullets: [
              { en: 'Up to 25 users', bn: null },
              { en: 'Many branches', bn: 'অনেক শাখা' },
            ],
          },
        ),
      ]),
      APP,
    );
    expect(view.plans[0]).toMatchObject({
      badge: 'Most popular',
      highlight: true,
      bullets: ['Up to 25 users', 'Many branches'],
    });
  });

  it('puts modules and add-ons in the list, in the release’s order', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00' }),
        product('shop_addon', { month: '800.00' }, { type: 'addon' }),
        product('payroll', { month: '1200.00', year: '12000.00' }, { type: 'module' }),
      ]),
      APP,
    );
    expect(view.plans.map((card) => card.code)).toEqual(['starter']);
    expect(view.extras.map((row) => [row.code, row.kind])).toEqual([
      ['shop_addon', 'Add-on'],
      ['payroll', 'Module'],
    ]);
    // Payroll is the only one with both prices, and it is enough for the switch
    expect(view.billingSwitch).toBe(true);
  });

  it('is empty before the first publish', () => {
    const view = pricingView(
      { release: null, publishedAt: null, preview: false, products: [] },
      APP,
    );
    expect(isEmpty(view)).toBe(true);
  });
});

describe('the yearly pill (decision 7)', () => {
  it('says the months when every plan saves the same whole number', () => {
    const view = pricingView(
      catalog([
        product('free', { month: '0.00', year: '0.00' }),
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('growth', { month: '4500.00', year: '45000.00' }),
        product('enterprise', {}, { contactSales: true }),
      ]),
      APP,
    );
    // The free plan and Enterprise have nothing to compare, so they do not stop the pill
    expect(view.yearlyPill).toBe('2 months free');
    // The pill says it, so no card repeats it
    expect(view.plans.every((card) => card.saves === null)).toBe(true);
  });

  it('says one month in the singular', () => {
    const view = pricingView(
      catalog([product('starter', { month: '1000.00', year: '11000.00' })]),
      APP,
    );
    expect(view.yearlyPill).toBe('1 month free');
  });

  it('gives way to a line per card when the plans save different months', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('growth', { month: '4500.00', year: '49500.00' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans.map((card) => card.saves)).toEqual([
      'Save ৳3,000 a year',
      'Save ৳4,500 a year',
    ]);
  });

  it('gives way when the months are not whole', () => {
    // 1,500 × 12 − 15,750 = 2,250, which is 1.5 months
    const view = pricingView(
      catalog([product('starter', { month: '1500.00', year: '15750.00' })]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans[0]?.saves).toBe('Save ৳2,250 a year');
  });

  it('says nothing when the year saves nothing', () => {
    const view = pricingView(
      catalog([
        product('even', { month: '1000.00', year: '12000.00' }),
        product('dearer', { month: '1000.00', year: '13000.00' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBeNull();
    expect(view.plans.map((card) => card.saves)).toEqual([null, null]);
  });

  it('counts plans only, never an add-on', () => {
    const view = pricingView(
      catalog([
        product('starter', { month: '1500.00', year: '15000.00' }),
        product('shop_addon', { month: '800.00', year: '9000.00' }, { type: 'addon' }),
      ]),
      APP,
    );
    expect(view.yearlyPill).toBe('2 months free');
  });
});
