import type { StorefrontCategory } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  listingFormSchema,
  plainAmount,
  pricePreview,
  type SaleForm,
  saleFromForm,
  saleToForm,
  siblingPlace,
  startOfDayIn,
  storefrontCategoryOptions,
  storefrontCategoryPickOptions,
} from './storefront';
import { listingProfit, salePriceOf } from './storefront-profit';

const DHAKA = 'Asia/Dhaka';
const NO_SALE: SaleForm = { kind: 'none', value: '', startsAt: '', endsAt: '' };

describe('startOfDayIn', () => {
  it('is local midnight as an instant', () => {
    expect(startOfDayIn('2026-11-30', DHAKA)).toBe('2026-11-29T18:00:00.000Z');
    expect(startOfDayIn('2026-11-30', 'UTC')).toBe('2026-11-30T00:00:00.000Z');
  });

  it('follows a clock change (London moves to summer time on 29 Mar 2026)', () => {
    expect(startOfDayIn('2026-03-29', 'Europe/London')).toBe('2026-03-29T00:00:00.000Z');
    expect(startOfDayIn('2026-03-30', 'Europe/London')).toBe('2026-03-29T23:00:00.000Z');
  });
});

describe('sale days (decision 34)', () => {
  it('sends Until as the start of the next day, so the last day counts', () => {
    const sale = saleFromForm(
      { kind: 'percent', value: '10', startsAt: '2026-11-20', endsAt: '2026-11-30' },
      DHAKA,
    );
    expect(sale).toEqual({
      kind: 'percent',
      value: '10',
      startsAt: '2026-11-19T18:00:00.000Z',
      endsAt: '2026-11-30T18:00:00.000Z',
    });
  });

  it('reads the same days back', () => {
    const form: SaleForm = { kind: 'amount', value: '20', startsAt: '', endsAt: '2026-11-30' };
    const sale = saleFromForm(form, DHAKA);
    expect(saleToForm(sale, DHAKA)).toEqual(form);
  });

  it('shows the API amount without its trailing zeros', () => {
    expect(
      saleToForm({ kind: 'price', value: '229.5000', startsAt: null, endsAt: null }, DHAKA),
    ).toEqual({ kind: 'price', value: '229.5', startsAt: '', endsAt: '' });
    expect(saleFromForm(NO_SALE, DHAKA)).toBeNull();
  });
});

describe('plainAmount', () => {
  it('drops only the zeros at the end', () => {
    expect(plainAmount('80.0000')).toBe('80');
    expect(plainAmount('80.5000')).toBe('80.5');
    expect(plainAmount('100')).toBe('100');
    expect(plainAmount('')).toBe('');
  });
});

describe('pricePreview', () => {
  const now = new Date('2026-11-16T06:00:00Z');

  it('uses the listing price, else the product price', () => {
    const own = pricePreview('255', '250.0000', NO_SALE, DHAKA, now);
    expect(own.kind === 'priced' && own.regular).toBe('255');
    const product = pricePreview('', '250.0000', NO_SALE, DHAKA, now);
    expect(product.kind === 'priced' && product.regular).toBe('250.0000');
    expect(pricePreview('', null, NO_SALE, DHAKA, now).kind).toBe('none');
  });

  it('says whether the sale is on, later or over', () => {
    const on = pricePreview('255', null, { ...NO_SALE, kind: 'percent', value: '10' }, DHAKA, now);
    expect(on.kind === 'priced' && on.sale).toBe('on');
    const later = pricePreview(
      '255',
      null,
      { kind: 'percent', value: '10', startsAt: '2026-12-01', endsAt: '' },
      DHAKA,
      now,
    );
    expect(later.kind === 'priced' && later.sale).toBe('later');
    const ended = pricePreview(
      '255',
      null,
      { kind: 'percent', value: '10', startsAt: '', endsAt: '2026-11-15' },
      DHAKA,
      now,
    );
    expect(ended.kind === 'priced' && ended.sale).toBe('ended');
  });

  it('leaves out a sale it cannot read yet', () => {
    const typing = pricePreview(
      '255',
      null,
      { ...NO_SALE, kind: 'percent', value: '' },
      DHAKA,
      now,
    );
    expect(typing.kind === 'priced' && typing.sale).toBe('none');
  });
});

describe('salePriceOf', () => {
  it('is the price on sale, whatever its days', () => {
    expect(salePriceOf('250', { ...NO_SALE, kind: 'percent', value: '10' }, DHAKA)).toBe(
      '225.0000',
    );
    expect(salePriceOf('250', { ...NO_SALE, kind: 'amount', value: '30' }, DHAKA)).toBe('220.0000');
    // Starts later and ended: the card still says what it earns
    expect(
      salePriceOf(
        '250',
        { kind: 'price', value: '199', startsAt: '2099-01-01', endsAt: '' },
        DHAKA,
      ),
    ).toBe('199.0000');
    expect(
      salePriceOf(
        '250',
        { kind: 'price', value: '199', startsAt: '', endsAt: '2020-01-01' },
        DHAKA,
      ),
    ).toBe('199.0000');
  });

  it('is null with no sale, a half-typed one, or one that takes nothing off', () => {
    expect(salePriceOf('250', NO_SALE, DHAKA)).toBeNull();
    expect(salePriceOf('250', { ...NO_SALE, kind: 'percent', value: '' }, DHAKA)).toBeNull();
    expect(salePriceOf('250', { ...NO_SALE, kind: 'price', value: '250' }, DHAKA)).toBeNull();
  });
});

describe('listingProfit', () => {
  it('takes the VAT out of the shop price before the cost', () => {
    // ৳229 at 15% holds ৳29.87 of VAT
    expect(listingProfit('229', '15.00', '180.0000')).toEqual({
      net: '199.1300',
      profit: '19.1300',
      percent: '9.6',
    });
  });

  it('says a loss with a minus sign', () => {
    expect(listingProfit('199', '15.00', '180.0000')).toEqual({
      net: '173.0400',
      profit: '-6.9600',
      percent: '-4.0',
    });
  });

  it('counts the whole price with no VAT, and has no percent on a zero price', () => {
    expect(listingProfit('100', '0.00', '100.0000')).toEqual({
      net: '100.0000',
      profit: '0.0000',
      percent: '0.0',
    });
    expect(listingProfit('0', '15.00', '10.0000').percent).toBeNull();
  });
});

describe('listingFormSchema', () => {
  const values = {
    version: 3,
    name: 'Neem Face Wash',
    slug: '',
    packSize: '150 ml',
    categoryId: '0195f0a0-0000-7000-8000-000000000001',
    priceOverride: '',
    sale: NO_SALE,
    badges: [],
    images: [],
    descriptionSections: [],
    seoTitle: '',
    seoDescription: '',
  };

  it('turns the form into the API body', () => {
    const parsed = listingFormSchema(DHAKA).safeParse({
      ...values,
      sale: { kind: 'percent', value: '10', startsAt: '', endsAt: '2026-11-30' },
    });
    expect(parsed.success && parsed.data).toMatchObject({
      slug: 'neem-face-wash',
      priceOverride: null,
      seoTitle: null,
      sale: { kind: 'percent', value: '10', startsAt: null, endsAt: '2026-11-30T18:00:00.000Z' },
    });
  });

  it("puts the sale's errors on the form's boxes", () => {
    const parsed = listingFormSchema(DHAKA).safeParse({
      ...values,
      sale: { kind: 'percent', value: '10', startsAt: '2026-11-30', endsAt: '2026-11-20' },
    });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['sale.endsAt']);
  });

  // Step 29b: the form has a box for the second name only where the design shows it, but it always
  // sends the saved one back, so a save from a Classic shop keeps it
  it('sends the second name back, and an empty box as none', () => {
    const kept = listingFormSchema(DHAKA).safeParse({ ...values, altName: 'নিম ফেস ওয়াশ' });
    expect(kept.success && kept.data.altName).toBe('নিম ফেস ওয়াশ');
    const empty = listingFormSchema(DHAKA).safeParse({ ...values, altName: '' });
    expect(empty.success && empty.data.altName).toBeNull();
  });
});

describe('categories', () => {
  const at = (id: string, parentId: string | null, position: number, name: string) =>
    ({
      id,
      parentId,
      position,
      name,
      slug: name.toLowerCase(),
      listingCount: 0,
      altName: null,
      icon: null,
      tint: null,
      productCategoryId: null,
      version: 1,
      updatedAt: '2026-11-16T00:00:00.000Z',
    }) satisfies StorefrontCategory;
  const list = [
    at('b', null, 2, 'Hair'),
    at('a', null, 1, 'Skin'),
    at('c', 'a', 1, 'Face wash'),
    at('d', 'a', 2, 'Sunscreen'),
  ];

  it('keeps the shop order and shows the path', () => {
    expect(storefrontCategoryOptions(list).map((option) => option.label)).toEqual([
      'Skin',
      'Skin › Face wash',
      'Skin › Sunscreen',
      'Hair',
    ]);
    expect(storefrontCategoryOptions(list, 'a').map((option) => option.value)).toEqual(['b']);
  });

  it('gives the search box the name alone, with the path above it', () => {
    expect(storefrontCategoryPickOptions(list)).toEqual([
      { value: 'a', label: 'Skin', depth: 0 },
      { value: 'c', label: 'Face wash', depth: 1, path: 'Skin' },
      { value: 'd', label: 'Sunscreen', depth: 1, path: 'Skin' },
      { value: 'b', label: 'Hair', depth: 0 },
    ]);
    expect(storefrontCategoryPickOptions(list, 'a').map((option) => option.value)).toEqual(['b']);
  });

  it('knows the first and the last of the siblings', () => {
    const [hair, , faceWash] = list;
    if (!hair || !faceWash) throw new Error('the list has four categories');
    expect(siblingPlace(list, faceWash)).toEqual({ first: true, last: false });
    expect(siblingPlace(list, hair)).toEqual({ first: false, last: true });
  });
});
