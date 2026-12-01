import { describe, expect, it } from 'vitest';

import { joinWords, previewUrl } from './releases';

describe('joinWords', () => {
  it('joins a change’s fields as English joins them', () => {
    expect(joinWords([])).toBe('');
    expect(joinWords(['price'])).toBe('price');
    expect(joinWords(['name', 'price'])).toBe('name and price');
    expect(joinWords(['name', 'price', 'place on the page'])).toBe(
      'name, price and place on the page',
    );
  });
});

describe('previewUrl', () => {
  it('puts the token after #, which the browser never sends to a server', () => {
    const url = new URL(previewUrl('https://omnivosoft.com', 'tok_abc-123'));
    expect(url.origin).toBe('https://omnivosoft.com');
    expect(url.pathname).toBe('/pricing/preview');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#tok_abc-123');
  });

  it('takes the website’s address with or without a slash at the end', () => {
    expect(previewUrl('https://demo-site.omnivosoft.com/', 't')).toBe(
      'https://demo-site.omnivosoft.com/pricing/preview#t',
    );
  });
});
