import { describe, expect, it } from 'vitest';

import { customers, initials, reviews } from './customers';

describe('initials', () => {
  it('takes the first letters of the first two words', () => {
    expect(initials('Sunan Mart')).toBe('SM');
  });

  it('takes the first two letters of a one-word name', () => {
    expect(initials('nirvorshop')).toBe('NI');
  });

  it('ignores extra spaces', () => {
    expect(initials('  Rahman   Traders Ltd ')).toBe('RT');
  });
});

describe('the customer list', () => {
  it('names every shop once', () => {
    const names = customers.map((customer) => customer.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('keeps shop addresses without a scheme, because the page adds https://', () => {
    for (const customer of customers) expect(customer.shop).not.toMatch(/^[a-z]+:\/\//i);
  });

  it('has no empty review', () => {
    for (const review of reviews) expect(review.quote.trim()).not.toBe('');
  });
});
