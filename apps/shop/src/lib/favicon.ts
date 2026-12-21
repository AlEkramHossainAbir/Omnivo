import type { PublicShop } from '@omnivo/contracts';

// Shop favicons: the small picture a browser's tab and a search engine's result show next to the
// shop's name. Without one, Google shows a grey globe. A shop with a logo gives its logo's square
// icon (the image job's icon.png, 192 × 192: search engines want a square in steps of 48px), sent
// by /favicon.png (pages/favicon.png.ts). A shop without one gives the Omnivo mark in its own two
// colors, as its header draws it, from /favicon.svg (pages/favicon.svg.ts). One file for every
// design: each layout draws FaviconTags.

type IconShop = Pick<PublicShop, 'icon' | 'theme'>;

export type Favicon = { kind: 'logo'; href: string } | { kind: 'mark'; href: string };

// Both kinds are on the shop's own host. The logo's icon used to be linked on the file storage's
// host, which answers "noindex" and whose robots.txt is refused, so Google may not take it; and a
// missing file there showed the grey globe. /favicon.png (pages/favicon.png.ts) reads the icon and
// sends it, or sends the mark when it can't.
// The logo's picture id goes into the address (`?v=`), and the colors into the mark's (without the
// "#"), so a browser or Cloudflare that kept the old picture asks for a new one once the owner
// changes them. The routes themselves ignore the query
export function faviconOf(shop: IconShop): Favicon {
  if (shop.icon !== null) return { kind: 'logo', href: `/favicon.png?v=${iconVersion(shop.icon)}` };
  return { kind: 'mark', href: markHref(shop.theme) };
}

// Where /favicon.png sends a shop it has no icon for
export function markHref(theme: PublicShop['theme']): string {
  const colors = `${theme.brand}${theme.accent}`.replaceAll('#', '');
  return `/favicon.svg?c=${colors}`;
}

// The icon's address is …/storefront/<picture id>/icon.png, and a new logo is a new picture. The
// contract also allows a path ("/…"), so this splits the string rather than parsing a URL
function iconVersion(icon: string): string {
  const path = icon.split(/[?#]/)[0] ?? '';
  return encodeURIComponent(path.split('/').at(-2) ?? '');
}

// The Omnivo mark on a tile in the shop's brand color, the header's look: a filled square in the
// accent color and an outlined one over it. A tile, not the bare mark, so it reads on a light and a
// dark tab alike. The sizes are the header mark's (Logo.astro): each square is 0.615 of the mark,
// its corners 0.19, its line 0.077, here on a 20-unit mark inside a 32-unit tile. The stroke sits
// on the middle of the line, so the outlined square is drawn half a line inside its box.
// The colors are #rrggbb (the contract checks them), so nothing else can be written into the SVG
export function markSvg(theme: PublicShop['theme']): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
    `<rect width="32" height="32" rx="7" fill="${theme.brand}"/>`,
    `<rect x="6" y="6" width="12.3" height="12.3" rx="3.8" fill="${theme.accent}"/>`,
    `<rect x="14.47" y="14.47" width="10.76" height="10.76" rx="3.03" fill="${theme.brand}" stroke="${theme.accent}" stroke-width="1.54"/>`,
    '</svg>',
  ].join('');
}
