import { describe, expect, it } from 'vitest';

import { faviconOf, markSvg } from './favicon';

const theme = { brand: '#005859', accent: '#b8ef69' };

describe('faviconOf', () => {
  it('gives the logo’s icon on the shop’s own host when the shop has a logo', () => {
    const icon = 'https://files.omnivosoft.com/omnivo/storefront/01a296ab/icon.png';
    expect(faviconOf({ icon, theme })).toEqual({ kind: 'logo', href: '/favicon.png?v=01a296ab' });
  });

  it('gives another address for another logo, so a browser asks again', () => {
    const one = faviconOf({ icon: 'https://files.example/storefront/a/icon.png', theme });
    const two = faviconOf({ icon: 'https://files.example/storefront/b/icon.png', theme });
    expect(one.href).not.toBe(two.href);
  });

  it('reads the picture id from a path too', () => {
    expect(faviconOf({ icon: '/media/storefront/7/icon.png', theme }).href).toBe(
      '/favicon.png?v=7',
    );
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
