import type { PlanInterval, PublicPlan, PublicPlanCatalog } from '@omnivo/contracts';
import { formatMoney } from '@omnivo/i18n/format';
import { Decimal } from 'decimal.js';

import { CONTACT_EMAIL } from './contact';

// Step 23c: what the pricing section draws, worked out from a release (or a preview's draft). A
// plain function of the catalog and the app's address, so the unit tests check every rule here
// and Pricing.astro only puts the strings in place. The website is English: it reads `.en` only.

// One price as a card shows it: "৳1,250" "/ month", and the line under it
export interface PriceView {
  amount: string;
  // null for "Custom": a price with no interval
  per: '/ month' | '/ year' | null;
  billed: string;
}

export interface PlanCard {
  code: string;
  name: string;
  audience: string;
  bullets: string[];
  badge: string | null;
  highlight: boolean;
  // The two sides of the Monthly / Yearly switch. A plan with one interval shows the same on both
  monthly: PriceView;
  yearly: PriceView;
  // "Save ৳3,000 a year", under the yearly price. null when the switch's pill already says it
  saves: string | null;
  button: { label: string; href: string };
}

// A module or an add-on: a row of the list under the cards (decision 6)
export interface ExtraRow {
  code: string;
  kind: 'Module' | 'Add-on';
  name: string;
  audience: string;
  bullets: string[];
  monthly: PriceView;
  yearly: PriceView;
}

export interface PricingView {
  plans: PlanCard[];
  extras: ExtraRow[];
  // The Monthly / Yearly switch shows only when it changes something
  billingSwitch: boolean;
  // "2 months free" on the switch, or null (decision 7)
  yearlyPill: string | null;
  // A plan costs ৳0, so the intro may say "Start free"
  startsFree: boolean;
}

// Where "Talk to us" (Enterprise, and any plan with no price) sends the visitor's email
export const SALES_HREF = `mailto:${CONTACT_EMAIL}`;

// Paisa only when there is some (৳1,500, ৳1,499.50), like the shop's prices
function taka(value: Decimal): string {
  const decimals = value.isInteger() ? 0 : 2;
  return formatMoney(value.toFixed(decimals), 'en', { decimals });
}

function priceOf(product: PublicPlan, interval: PlanInterval): Decimal | null {
  const price = product.prices.find((one) => one.interval === interval);
  return price === undefined ? null : new Decimal(price.amount);
}

const CUSTOM: PriceView = {
  amount: 'Custom',
  per: null,
  billed: 'Priced for your users and branches',
};

function monthView(month: Decimal): PriceView {
  return {
    amount: taka(month),
    per: '/ month',
    billed: month.isZero() ? 'Nothing to pay' : 'Billed monthly',
  };
}

// A year's price shown per month, so the two sides of the switch compare. Rounded to the whole
// taka: ৳4,999 a year is "৳417 / month", and the exact sum is on the line under it
function yearView(year: Decimal): PriceView {
  return {
    amount: taka(year.div(12).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)),
    per: '/ month',
    billed: year.isZero() ? 'Nothing to pay' : `Billed ${taka(year)} a year`,
  };
}

// The two sides for one product. A side with no price of its own shows the other side, so a
// yearly-only plan never looks free on Monthly, and the switch only moves the plans that have both
function views(product: PublicPlan): { monthly: PriceView; yearly: PriceView } {
  if (product.contactSales) return { monthly: CUSTOM, yearly: CUSTOM };
  const month = priceOf(product, 'month');
  const year = priceOf(product, 'year');
  if (month !== null && year !== null) return { monthly: monthView(month), yearly: yearView(year) };
  if (month !== null) return { monthly: monthView(month), yearly: monthView(month) };
  if (year !== null) return { monthly: yearView(year), yearly: yearView(year) };
  // The console refuses a product with no price and no "Talk to us" (plan_price_required), so this
  // is only a release made before that rule: say nothing wrong rather than "৳0"
  return { monthly: CUSTOM, yearly: CUSTOM };
}

// What a year saves against twelve months, when both prices exist and the month is not free.
// null = nothing to compare. Zero or less = the year saves nothing
function yearlySaving(product: PublicPlan): { amount: Decimal; months: Decimal } | null {
  if (product.contactSales) return null;
  const month = priceOf(product, 'month');
  const year = priceOf(product, 'year');
  if (month === null || year === null || month.isZero()) return null;
  const amount = month.times(12).minus(year);
  return { amount, months: amount.div(month) };
}

// Decision 7: the pill shows only when every plan with both prices saves the same whole number of
// months (two plans that save 2 months and one that saves 1.5 would make "2 months free" untrue
// for one of them). Only plans count: the pill sits on the plans' switch, and an add-on priced
// another way does not take it away
function pillOf(plans: readonly PublicPlan[]): string | null {
  const savings = plans.flatMap((plan) => {
    const saving = yearlySaving(plan);
    return saving === null ? [] : [saving];
  });
  const first = savings[0];
  if (first === undefined || !first.months.isInteger() || first.months.lte(0)) return null;
  if (!savings.every((saving) => saving.months.equals(first.months))) return null;
  const months = first.months.toNumber();
  return months === 1 ? '1 month free' : `${String(months)} months free`;
}

// A plan that costs nothing on the side the visitor sees first (the month, else the year)
function isFree(product: PublicPlan): boolean {
  if (product.contactSales) return false;
  const first = priceOf(product, 'month') ?? priceOf(product, 'year');
  return first?.isZero() === true;
}

function buttonOf(product: PublicPlan, app: string): PlanCard['button'] {
  if (product.contactSales) return { label: 'Talk to us', href: SALES_HREF };
  // The plan's code goes to the app's sign-up page, which ignores it until step 24's plan flow.
  // encodeURIComponent is belt and braces: a code is [a-z0-9_] by its schema
  const href = `${app}/sign-up?plan=${encodeURIComponent(product.code)}`;
  return { label: isFree(product) ? 'Start free' : `Choose ${product.name.en}`, href };
}

const texts = (lines: PublicPlan['bullets']): string[] => lines.map((line) => line.en);

// `app` is the app's address without a "/" at its end (src/server/config.ts)
export function pricingView(catalog: PublicPlanCatalog, app: string): PricingView {
  const plans = catalog.products.filter((product) => product.type === 'plan');
  const extras = catalog.products.filter((product) => product.type !== 'plan');
  const yearlyPill = pillOf(plans);

  // Only a product with both prices looks different on the two sides (views() above)
  const billingSwitch = catalog.products.some(
    (product) =>
      !product.contactSales &&
      priceOf(product, 'month') !== null &&
      priceOf(product, 'year') !== null,
  );

  return {
    plans: plans.map((plan) => {
      const saving = yearlySaving(plan);
      return {
        code: plan.code,
        name: plan.name.en,
        audience: plan.audience.en,
        bullets: texts(plan.bullets),
        badge: plan.badge?.en ?? null,
        highlight: plan.highlight,
        ...views(plan),
        saves:
          yearlyPill === null && saving?.amount.gt(0) === true
            ? `Save ${taka(saving.amount)} a year`
            : null,
        button: buttonOf(plan, app),
      };
    }),
    extras: extras.map((extra) => ({
      code: extra.code,
      kind: extra.type === 'module' ? 'Module' : 'Add-on',
      name: extra.name.en,
      audience: extra.audience.en,
      bullets: texts(extra.bullets),
      ...views(extra),
    })),
    billingSwitch,
    yearlyPill,
    startsFree: plans.some(isFree),
  };
}

// Nothing to show: before the first publish, or a release with every product hidden. The page
// then leaves out the section and its links (decision 2)
export function isEmpty(view: PricingView): boolean {
  return view.plans.length === 0 && view.extras.length === 0;
}
