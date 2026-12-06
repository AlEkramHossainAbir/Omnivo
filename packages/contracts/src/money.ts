import { z } from 'zod';

import { errorCode } from './errors.js';

// Money is a decimal string end to end, never a JavaScript number (CLAUDE.md → Money). The
// database column is NUMERIC(19,4): at most 15 digits before the point and 4 after it.
const MONEY = /^\d{1,15}(?:\.\d{1,4})?$/;

// One side of a journal line, as a form sends it: '' (an empty box) means nothing on this side.
// The API stores '0' for it, so the database never holds two kinds of "nothing".
export const amountSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || MONEY.test(value), errorCode('money_format'))
  .transform((value) => (value === '' ? '0' : value));

// A price that may be left out (step 12: a variant's sale price). '' (an empty box) is "no fixed
// price" — a garments factory prices each buyer's PO — and is stored as NULL, never as 0, because a
// price of zero is a real price (a free sample).
export const priceSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || MONEY.test(value), errorCode('money_format'))
  .transform((value) => (value === '' ? null : value))
  .nullable();

// A price that must be there: the price on a sales line (step 15b). ৳0 is a price — a free sample
// is a real line — but an empty box is a price nobody typed. One error per box: the format check
// leaves an empty box to the first one.
export const requiredPriceSchema = z
  .string()
  .trim()
  .refine((value) => value !== '', errorCode('sales_price_required'))
  .refine((value) => value === '' || MONEY.test(value), errorCode('money_format'));

// The arithmetic below works in ten-thousandths of a taka, as BigInt: "18450.5" is 184505000n.
// Exact like decimal.js for what the journal does — adding and subtracting amounts with at most
// 4 decimals, so nothing is ever rounded — and it keeps this package on zod alone (the
// contracts-only-zod boundary: the API and the browser both load it). Rounding, when a later step
// multiplies (VAT, quantity × price), stays with decimal.js where that happens.
const UNITS_PER_TAKA = 10_000n;
const AMOUNT = /^(-?)(\d+)(?:\.(\d{1,4}))?$/;

function toUnits(value: string): bigint {
  const match = AMOUNT.exec(value);
  const whole = match?.[2];
  if (match === null || whole === undefined) throw new Error(`Not a money amount: "${value}"`);
  const fraction = (match[3] ?? '').padEnd(4, '0');
  const units = BigInt(whole) * UNITS_PER_TAKA + BigInt(fraction);
  return match[1] === '-' ? -units : units;
}

// Always 4 decimals, like Postgres sends NUMERIC(19,4), so two results compare as plain strings.
// Zero has no minus sign.
function fromUnits(units: bigint): string {
  const size = units < 0n ? -units : units;
  const fraction = String(size % UNITS_PER_TAKA).padStart(4, '0');
  return `${units < 0n ? '-' : ''}${String(size / UNITS_PER_TAKA)}.${fraction}`;
}

// A complete amount with at most 4 decimals: what a price box must hold before a line is worked out
export function isMoneyAmount(value: string): boolean {
  return MONEY.test(value);
}

// '' counts as 0, so a half-filled form can be totalled while it is typed
export function isZeroMoney(value: string): boolean {
  return value === '' || toUnits(value) === 0n;
}

export function sumMoney(values: readonly string[]): string {
  return fromUnits(
    values.reduce((total, value) => total + (value === '' ? 0n : toUnits(value)), 0n),
  );
}

// a − b: the difference between the debit and the credit total, and the running balances
export function subtractMoney(a: string, b: string): string {
  return fromUnits(toUnits(a) - toUnits(b));
}

export function addMoney(a: string, b: string): string {
  return fromUnits(toUnits(a) + toUnits(b));
}

export function isNegativeMoney(value: string): boolean {
  return toUnits(value) < 0n;
}

// |value|: a ledger shows "৳1,200 Cr", not "-৳1,200"
export function absMoney(value: string): string {
  const units = toUnits(value);
  return fromUnits(units < 0n ? -units : units);
}

export function negateMoney(value: string): string {
  return fromUnits(-toUnits(value));
}

// -1, 0 or 1, like a sort comparator
export function compareMoney(a: string, b: string): number {
  const difference = toUnits(a) - toUnits(b);
  return difference === 0n ? 0 : difference < 0n ? -1 : 1;
}

// ---------------------------------------------------------------------------------------------
// Stock values (step 14). A value is rounded to the paisa (2 decimals), because the journal shows
// 2 and its totals must visibly add up; a unit cost keeps 4, because a tablet costs ৳0.8512.

const PAISA = 100n;

// numerator ÷ denominator, rounded half away from zero (a negative value rounds like a positive
// one: −0.005 → −0.01). The denominator is always positive here.
function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const half = denominator / 2n;
  return numerator < 0n ? -((-numerator + half) / denominator) : (numerator + half) / denominator;
}

// quantity × price, to the paisa: 3 cartons × ৳1,200.50 = ৳3,601.50. Both have at most 4 decimals,
// so the exact product has 8; it is rounded once, at the end.
export function multiplyMoney(quantity: string, price: string): string {
  const exact = toUnits(quantity) * toUnits(price);
  // exact is in 10^-8 taka; one paisa is 10^6 of those
  return fromUnits(divideRounded(exact, 1_000_000n) * PAISA);
}

// The share of a value that goes with part of a quantity: value × part ÷ whole, to the paisa. Taking
// 30 of the 40 pieces worth ৳1,000 takes ৳750. The whole must be positive.
export function prorateMoney(value: string, part: string, whole: string): string {
  const wholeUnits = toUnits(whole);
  if (wholeUnits <= 0n) throw new Error(`Cannot share a value over "${whole}"`);
  // value (10^-4) × part (10^-4) ÷ whole (10^-4) = 10^-4 taka; ÷ 100 more for the paisa
  return fromUnits(divideRounded(toUnits(value) * toUnits(part), wholeUnits * PAISA) * PAISA);
}

// Step 24b: the same share, but cut DOWN to the paisa, never rounded up: the unused days of a plan
// given back as money off (billing-payments.ts). Omnivo never gives back more than was paid, so
// ৳1,000 with 1 of 3 days left is ৳333.33, not ৳333.34. Value, part and whole are never negative
export function prorateMoneyDown(value: string, part: string, whole: string): string {
  const wholeUnits = toUnits(whole);
  if (wholeUnits <= 0n) throw new Error(`Cannot share a value over "${whole}"`);
  // BigInt division cuts toward zero, which is down for amounts that are not negative
  return fromUnits(((toUnits(value) * toUnits(part)) / (wholeUnits * PAISA)) * PAISA);
}

// A value cut into `count` pieces that add up to it exactly: ৳100 over 3 serial numbers is 33.33,
// 33.33 and 33.34. The last piece takes what rounding left over.
export function splitMoney(value: string, count: number): string[] {
  if (!Number.isInteger(count) || count < 1) throw new Error(`Cannot split into ${String(count)}`);
  const total = toUnits(value);
  const piece = divideRounded(total, BigInt(count) * PAISA) * PAISA;
  return Array.from({ length: count }, (_, index) =>
    fromUnits(index === count - 1 ? total - piece * BigInt(count - 1) : piece),
  );
}

// A value shared over a few weights in proportion, to the paisa, so the pieces add up to the value
// exactly (step 27c: a coupon's ৳100 over lines of ৳300 and ৳200 is ৳60 and ৳40). Each weight gets
// its share rounded down; the paisa that rounding left over go one each to the weights whose share
// lost the most, the earlier one first on a tie (the largest remainder rule). So a piece is never
// more than its weight, as long as the value is not more than all the weights together: a coupon
// never takes more off a line than the line costs. The value and the weights are whole paisa (a
// coupon's discount and the lines' totals are), the weights positive.
export function spreadMoney(value: string, weights: readonly string[]): string[] {
  const valuePaisa = paisaOf(value);
  const weightPaisa = weights.map(paisaOf);
  if (weightPaisa.some((weight) => weight <= 0n)) throw new Error('Every weight must be positive');
  const whole = weightPaisa.reduce((sum, weight) => sum + weight, 0n);
  if (valuePaisa < 0n || valuePaisa > whole) {
    throw new Error(`Cannot spread "${value}" over weights worth less`);
  }
  const shares = weightPaisa.map((weight) => ({
    paisa: (valuePaisa * weight) / whole,
    remainder: (valuePaisa * weight) % whole,
  }));
  let left = valuePaisa - shares.reduce((sum, share) => sum + share.paisa, 0n);
  // Largest remainder first. sort() is stable, so equal remainders keep the lines' order. Fewer
  // paisa are left than there are weights, so one round is always enough
  const byRemainder = [...shares].sort((a, b) =>
    a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1,
  );
  for (const share of byRemainder) {
    if (left === 0n) break;
    share.paisa += 1n;
    left -= 1n;
  }
  return shares.map((share) => fromUnits(share.paisa * PAISA));
}

// A whole number of paisa, or an error: spreadMoney works in paisa, and a value with a fraction of
// a paisa would lose it without anyone noticing
function paisaOf(value: string): bigint {
  const units = toUnits(value);
  if (units % PAISA !== 0n) throw new Error(`Not a whole number of paisa: "${value}"`);
  return units / PAISA;
}

// What one unit costs: value ÷ quantity, to 4 decimals (৳1,000 for 3 pieces = ৳333.3333). The
// quantity must be positive.
export function unitCostOf(value: string, quantity: string): string {
  const quantityUnits = toUnits(quantity);
  if (quantityUnits <= 0n) throw new Error(`No unit cost for a quantity of "${quantity}"`);
  // value (10^-4) × 10^4 ÷ quantity (10^-4) = 10^-4 taka per unit
  return fromUnits(divideRounded(toUnits(value) * 10_000n, quantityUnits));
}

// ---------------------------------------------------------------------------------------------
// Sales lines (step 15b): a percent discount and the VAT, to the paisa

const HUNDRED_PERCENT = 100n * UNITS_PER_TAKA;

// percent % of an amount, to the paisa: 15% of ৳1,234.50 = ৳185.18 (185.175 rounds up). A line's
// percent discount, and the VAT on a price typed without VAT.
export function percentOfMoney(amount: string, percent: string): string {
  // amount (10^-4) × percent (10^-4) = 10^-8, and ÷ 100 for the percent: one paisa is 10^8 of those
  return fromUnits(divideRounded(toUnits(amount) * toUnits(percent), 100_000_000n) * PAISA);
}

// The VAT inside an amount that includes it: ৳1,150 at 15% holds ৳150 (1,150 × 15 ÷ 115), to the
// paisa. The rate is a percent ("7.5"), never negative.
export function includedTaxOf(amount: string, rate: string): string {
  const rateUnits = toUnits(rate);
  // amount (10^-4) × rate (10^-4) ÷ (100 + rate) (10^-4) = 10^-4 taka; ÷ 100 more for the paisa
  return fromUnits(
    divideRounded(toUnits(amount) * rateUnits, (HUNDRED_PERCENT + rateUnits) * PAISA) * PAISA,
  );
}

// ---------------------------------------------------------------------------------------------
// Invoices (step 15c): a price moved to another pack of the same product

// A unit's size in the base unit, as product_units.factor stores it: up to 6 decimals ("0.914400"
// for a yard in metres)
const FACTOR = /^(\d+)(?:\.(\d{1,6}))?$/;

function factorMicros(factor: string): bigint {
  const match = FACTOR.exec(factor);
  const whole = match?.[1];
  if (match === null || whole === undefined) throw new Error(`Not a unit factor: "${factor}"`);
  const micros = BigInt(whole) * 1_000_000n + BigInt((match[2] ?? '').padEnd(6, '0'));
  if (micros <= 0n) throw new Error(`A unit factor must be positive: "${factor}"`);
  return micros;
}

// A price per one `from` unit, as a price per one `to` unit: price × toFactor ÷ fromFactor, to 4
// decimals like any price. An order priced by the case of 24 at ৳504 and delivered by the piece
// bills ৳21 a piece. The base unit's factor is "1".
export function priceInUnit(price: string, fromFactor: string, toFactor: string): string {
  return fromUnits(
    divideRounded(toUnits(price) * factorMicros(toFactor), factorMicros(fromFactor)),
  );
}

// ---------------------------------------------------------------------------------------------
// The dashboard (step 21a): a margin and a change line as a percent

// part ÷ whole as a percent with 1 decimal, rounded half away from zero: ৳1,150 of ৳4,600 is
// "25.0". A decimal string like every amount, so the screen formats it and never sees a float. The
// whole counts by its size: a fall from −৳200 to −৳300 is a change of −৳100 on ৳200, "-50.0". It
// must not be zero; the caller has nothing to compare with then and shows no percent.
export function percentOfWhole(part: string, whole: string): string {
  const wholeUnits = toUnits(whole);
  if (wholeUnits === 0n) throw new Error('Cannot take a percent of zero');
  // part (10^-4) × 1000 ÷ whole (10^-4) = tenths of a percent
  const tenths = divideRounded(toUnits(part) * 1000n, wholeUnits < 0n ? -wholeUnits : wholeUnits);
  const size = tenths < 0n ? -tenths : tenths;
  return `${tenths < 0n ? '-' : ''}${String(size / 10n)}.${String(size % 10n)}`;
}
