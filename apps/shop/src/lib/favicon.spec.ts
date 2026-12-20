import { describe, expect, it } from 'vitest';

import { faviconOf, markSvg } from './favicon';

const theme = { brand: '#005859', accent: '#b8ef69' };

describe('faviconOf', () => {
  it('gives the logo’s icon when the shop has a logo', () => {
    const icon = 'https://files.omnivosoft.com/storefront/1/icon.png';
    expect(faviconOf({ icon, theme })).toEqual({ kind: 'logo', href: icon });
  });

  it('gives the mark with the colors in the address when it has none', () => {
    expect(faviconOf({ icon: null, theme })).toEqual({
      kind: 'mark',
      href: '/favicon.svg?c=005859b8ef69',
    });
  });

  it('gives another address when the colors change, so a browser asks again', () => {
    const other = faviconOf({ icon: null, theme: { brand: '#0b3b24', accent: '#2bb24c' } });
    expect(other.href).not.toBe(faviconOf({ icon: null, theme }).href);
  });
});

describe('markSvg', () => {
  it('draws the tile in the brand color and the mark in the accent color', () => {
    const svg = markSvg(theme);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toContain('fill="#005859"');
    expect(svg).toContain('fill="#b8ef69"');
    expect(svg).toContain('stroke="#b8ef69"');
  });
});
