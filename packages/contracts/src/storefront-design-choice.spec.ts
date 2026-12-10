import { describe, expect, it } from 'vitest';

import { consoleDesignInputSchema, consoleWorkspaceDesignsSchema } from './console.js';
import { contrastRatio, CONTRAST_TEXT, SHOP_CREAM } from './storefront-appearance.js';
import { publicShopSchema } from './storefront.js';
import {
  previewStorefrontDesignInputSchema,
  setStorefrontDesignInputSchema,
  shopDesignPreviewSchema,
  shopDesignPreviewTokenSchema,
  storefrontDesignChoiceSchema,
} from './storefront-design-choice.js';
import {
  canUseDesign,
  hasDesignColors,
  isGrantedDesign,
  SHOP_DESIGN_IDS,
  SHOP_DESIGNS,
  usableDesigns,
} from './storefront-designs.js';

// Step 29e: choosing a design (docs/step-29-storefront-designs.en.md § 11)

describe('which designs a shop may use', () => {
  it('gives every shop the public ones, and a granted one only with its grant', () => {
    expect(usableDesigns([])).toEqual(['classic']);
    expect(usableDesigns(['bento'])).toEqual(['classic', 'bento']);
    expect(canUseDesign('bento', [])).toBe(false);
    expect(canUseDesign('classic', [])).toBe(true);
  });

  // A grants row written by a newer version may name a design this code has never seen
  it('ignores a grant of a design it does not know', () => {
    expect(usableDesigns(['bento', 'harbor'])).toEqual(['classic', 'bento']);
  });

  it('grants only the granted designs', () => {
    expect(isGrantedDesign('bento')).toBe(true);
    expect(isGrantedDesign('classic')).toBe(false);
  });
});

describe("each design's own colors (F4)", () => {
  // "Use Bento's colors too" saves the pair with no contrast list on screen, so each pair must
  // pass the same two checks as Logo and colors (checkThemeContrast)
  it.each(SHOP_DESIGN_IDS)('%s keeps 4.5:1 on cream and between the two', (design) => {
    const { brandColor, accentColor } = SHOP_DESIGNS[design].colors;
    expect(contrastRatio(brandColor, SHOP_CREAM)).toBeGreaterThanOrEqual(CONTRAST_TEXT);
    expect(contrastRatio(brandColor, accentColor)).toBeGreaterThanOrEqual(CONTRAST_TEXT);
  });

  // Saved colors are lower case (hexColorInputSchema), and hasDesignColors compares with ===
  it.each(SHOP_DESIGN_IDS)('%s writes its pair in lower case', (design) => {
    const { brandColor, accentColor } = SHOP_DESIGNS[design].colors;
    expect(brandColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(accentColor).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("knows a shop that still has its design's colors, in any case", () => {
    expect(hasDesignColors('classic', { brandColor: '#005859', accentColor: '#B8EF69' })).toBe(
      true,
    );
    expect(hasDesignColors('bento', { brandColor: '#005859', accentColor: '#b8ef69' })).toBe(false);
    expect(hasDesignColors('classic', { brandColor: '#1f47b5', accentColor: '#b8ef69' })).toBe(
      false,
    );
  });
});

describe('the Design card', () => {
  const CHOICE = {
    design: 'classic',
    designs: ['classic', 'bento'],
    brandColor: '#005859',
    accentColor: '#b8ef69',
    version: 3,
    updatedAt: '2026-12-09T04:00:00.000Z',
  };

  it('reads the answer', () => {
    expect(storefrontDesignChoiceSchema.parse(CHOICE)).toEqual(CHOICE);
  });

  // An open tab is older than the deploy for a while: a design added later must not break it
  it('drops a design it does not know, and reads an unknown current one as Classic', () => {
    const answer = storefrontDesignChoiceSchema.parse({
      ...CHOICE,
      design: 'harbor',
      designs: ['classic', 'harbor', 'bento'],
    });
    expect(answer.design).toBe('classic');
    expect(answer.designs).toEqual(['classic', 'bento']);
  });

  it('refuses an unknown design with its own code', () => {
    const result = setStorefrontDesignInputSchema.safeParse({
      design: 'harbor',
      version: 3,
      useDesignColors: false,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('storefront_design_unknown');
    expect(previewStorefrontDesignInputSchema.safeParse({ design: 'harbor' }).success).toBe(false);
  });

  // A request that forgot the box must not change the colors, so there is no default
  it('needs useDesignColors said out loud', () => {
    const result = setStorefrontDesignInputSchema.safeParse({ design: 'bento', version: 3 });
    expect(result.success).toBe(false);
  });
});

describe('the preview', () => {
  it('takes only a 22-character base64url token', () => {
    expect(shopDesignPreviewTokenSchema.safeParse('Abc_-123456789012345678').success).toBe(false);
    expect(shopDesignPreviewTokenSchema.safeParse('Abc_-12345678901234567').success).toBe(true);
    const result = shopDesignPreviewTokenSchema.safeParse('../../etc/passwd00000');
    expect(result.error?.issues[0]?.message).toBe('shop_preview_invalid');
  });

  it('reads a design the shop does not know as Classic, never a failed answer', () => {
    const expiresAt = '2026-12-09T04:30:00.000Z';
    expect(shopDesignPreviewSchema.parse({ design: 'harbor', expiresAt }).design).toBe('classic');
  });

  // An API from before 29e (a deploy in progress) sends no flag
  it('reads a shop answer without the flag as no preview', () => {
    const shop = {
      name: 'Sunan Mart',
      logo: null,
      language: 'en',
      theme: { brand: '#0b3b24', accent: '#2bb24c' },
      hotline: '+880 1786 120356',
      timeZone: 'Asia/Dhaka',
      address: 'Zindabazar, Sylhet 3100',
      social: { facebook: null, instagram: null, x: null, linkedin: null },
      pages: [],
    };
    expect(publicShopSchema.parse(shop).preview).toBe(false);
    expect(publicShopSchema.parse({ ...shop, preview: true }).preview).toBe(true);
  });
});

describe("the console's Shop designs card (F1)", () => {
  it('grants only a granted design', () => {
    expect(consoleDesignInputSchema.safeParse({ design: 'bento' }).success).toBe(true);
    const result = consoleDesignInputSchema.safeParse({ design: 'classic' });
    expect(result.error?.issues[0]?.message).toBe('console_design_public');
  });

  it('reads an answer from before 29e as no shop and no grant', () => {
    expect(consoleWorkspaceDesignsSchema.parse(undefined)).toEqual({ shop: null, granted: [] });
  });

  it('keeps a shop with no settings as null, and reads an unknown design as Classic', () => {
    expect(consoleWorkspaceDesignsSchema.parse({ shop: null, granted: [] }).shop).toBeNull();
    expect(consoleWorkspaceDesignsSchema.parse({ shop: 'harbor', granted: [] }).shop).toBe(
      'classic',
    );
  });
});
