import { z } from 'zod';

// Step 29a: the shop's designs (docs/step-29-storefront-designs.en.md). One shop app, one data
// model, many looks: a shop picks one design, and Classic (CLAUDE.md → Storefront design system)
// is the default everywhere. In code it is "design", never "theme": publicShopSchema.theme already
// means the tenant's two colors.

// The designs this code can draw, in the order the ERP's Design card lists them. Adding one: its id
// here, its entry in SHOP_DESIGNS, its folder in apps/shop/src/designs/ and its case in each
// dispatcher there (the type check names every dispatcher that misses it).
// Step 29b (way A): 'bento' is here before its own pages exist (29c). Until then every dispatcher in
// apps/shop draws Classic's parts for it, so the ERP's editors and the grouped answer can be tested
// on a Bento mock. No real shop could be Bento before 29e: PUT /storefront/design
// (storefront-design-choice.ts) is the only route that writes storefront_settings.design.
export const SHOP_DESIGN_IDS = ['classic', 'bento'] as const;
export type ShopDesignId = (typeof SHOP_DESIGN_IDS)[number];

export const SHOP_DESIGN_DEFAULT: ShopDesignId = 'classic';

// The shape of a design id in the DB, not the list (storefront_settings_design_check). A new design
// then needs no migration, and a DB value written by a newer version of the code is still a value
// an older version can store and read (it reads it as Classic: shopDesignIdOf).
export const SHOP_DESIGN_ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

// Shared data or behavior that only some designs show. The ERP shows an editor only when the shop's
// design uses its feature (designHas), so a Classic shop's staff never see a field that does
// nothing for them. Step 29b onwards builds them.
export const SHOP_DESIGN_FEATURES = [
  'variant_chips',
  'alt_names',
  'category_icons',
  'extra_badges',
  'tiles',
  'spotlight',
  'collection_subtitles',
  'online_channels',
  'delivery_slots',
  'language_switch',
  'wishlist',
  // Step 29c.8: the router's page changes with intent prefetch (docs/step-29c-bento-pages.en.md
  // § 1). The shop then lets the browser keep a browsing page for a few seconds
  // (apps/shop/src/server/browser-cache.ts), or the router fetches a prefetched page again
  'fast_navigation',
  // Step 29d.7: the header's delivery area button (a cookie). The checkout starts with that zone
  // picked and the cart bar prices it, so a design without the button never reads the cookie
  'delivery_area',
] as const;
export type ShopDesignFeature = (typeof SHOP_DESIGN_FEATURES)[number];

// Step 29b (category_icons): what a category may show as its icon. Keys, not HugeIcons names: each
// design maps a key to its own icon (Bento: apps/shop/src/designs/bento/category-icons.ts), and an
// icon's name can change between HugeIcons versions while a key in the DB never does. 'all' is for
// the "All products" chip. The DB does not check the list (decision 7): the API refuses an unknown
// key when the ERP saves one, and a read turns a key this code does not know into null
export const SHOP_CATEGORY_ICONS = [
  'honey',
  'oil',
  'rice',
  'spice',
  'tea',
  'nut',
  'fruit',
  'milk',
  'bakery',
  'meat',
  'fish',
  'baby',
  'beauty',
  'medicine',
  'cleaning',
  'phone',
  'clothes',
  'shoes',
  'books',
  'toys',
  'gifts',
  'leaf',
  'jar',
  'bottle',
  'sack',
  'all',
] as const;
export type ShopCategoryIcon = (typeof SHOP_CATEGORY_ICONS)[number];

// Step 29b: the soft color behind a category's icon (and a card's photo, in Bento). Names only:
// each design keeps the colors in its own tokens, so a design can change a shade without touching
// any shop's data, and the DB never holds a color a tenant could not have picked
export const SHOP_TINTS = [
  'green',
  'honey',
  'amber',
  'clay',
  'olive',
  'date',
  'spice',
  'mint',
  'walnut',
] as const;
export type ShopTint = (typeof SHOP_TINTS)[number];

// Step 29b (8.8): Bento's own options, the four promise cards above its footer. The icons are keys
// for the same reason as the category icons
export const SHOP_PROMISE_ICONS = [
  'origin',
  'delivery',
  'payment',
  'returns',
  'quality',
  'support',
] as const;
export type ShopPromiseIcon = (typeof SHOP_PROMISE_ICONS)[number];
// Step 29b.5b: the most promise cards Bento draws, for the schema and the ERP's "Add card"
export const SHOP_PROMISES_MAX = 4;

// Classic has no options of its own. An object (not "no schema"), so every design is read the same
// way, and z.object strips any key a newer version may have written
export const classicSettingsSchema = z.object({});

export const bentoSettingsSchema = z.object({
  // [] = Bento draws the shop's own facts (its zones, free delivery, payment, tracking), so a new
  // shop never shows four empty cards
  promises: z
    .array(
      z.object({
        icon: z.enum(SHOP_PROMISE_ICONS),
        title: z.string().trim().min(1).max(40),
        line: z.string().trim().max(90),
      }),
    )
    .max(SHOP_PROMISES_MAX)
    .default([]),
});

export interface ShopDesignDef {
  // public: any shop may pick it. granted: only a shop the Omnivo team granted it to (29e)
  availability: 'public' | 'granted';
  features: readonly ShopDesignFeature[];
  // Step 29b: the design's own options. A Zod schema, not a TypeScript type: the API checks what
  // the ERP saves with it, and the public answer reads a stored value through it with .catch, so a
  // shape an older or a newer version wrote never breaks a shop
  settings: z.ZodType<Record<string, unknown>>;
  // The most of each block the design draws: a shop may keep 4 tiles (8.5), and a design draws
  // only its first `tiles` of them
  limits: { tiles: number };
  // Step 29e (F4): the design's own pair of colors, which "Use this design" can save as the shop's
  // two colors. Lower case, like every saved color (hexColorInputSchema), so a plain === compares
  // them. Each pair passes checkThemeContrast (storefront-designs.spec.ts checks it), so saving
  // it never needs the form's contrast list
  colors: { brandColor: string; accentColor: string };
}

// `satisfies` fails the type check when an id has no entry; `as const` keeps each entry's literal
// types, so SHOP_DESIGNS.bento.settings stays Bento's own schema and not the wide ZodType above.
export const SHOP_DESIGNS = {
  classic: {
    availability: 'public',
    // Step 38: Classic has the router and the prefetch too, so its browsing pages may be kept in
    // the browser for a few seconds (apps/shop/src/server/browser-cache.ts)
    features: ['fast_navigation'],
    settings: classicSettingsSchema,
    limits: { tiles: 0 },
    // Figma's Dark Teal and Lime Green: the database's defaults, so a new shop has them already
    colors: { brandColor: '#005859', accentColor: '#b8ef69' },
  },
  bento: {
    // Decision 1: Sunan Mart's for now; 'public' later lets every shop pick it, with no migration
    availability: 'granted',
    features: [
      'variant_chips',
      'alt_names',
      'category_icons',
      'extra_badges',
      'tiles',
      'spotlight',
      'collection_subtitles',
      'online_channels',
      'delivery_slots',
      'language_switch',
      'wishlist',
      'fast_navigation',
      'delivery_area',
    ],
    settings: bentoSettingsSchema,
    limits: { tiles: 2 },
    // Option C's forest green and leaf green (CLAUDE.md → Bento design)
    colors: { brandColor: '#0b3b24', accentColor: '#2bb24c' },
  },
} as const satisfies Record<ShopDesignId, ShopDesignDef>;

export type ClassicSettings = z.infer<typeof classicSettingsSchema>;
export type BentoSettings = z.infer<typeof bentoSettingsSchema>;

export function isShopDesignId(value: string): value is ShopDesignId {
  return (SHOP_DESIGN_IDS as readonly string[]).includes(value);
}

// The design to draw for a value read from the DB. An id this code does not know (written by a newer
// version, then rolled back) is Classic, so a shop always draws something.
export function shopDesignIdOf(value: string): ShopDesignId {
  return isShopDesignId(value) ? value : SHOP_DESIGN_DEFAULT;
}

// The one way to ask about a feature. Screens never compare design ids, like the billing code never
// checks a plan's name: a new design then only needs its feature list.
export function designHas(design: ShopDesignId, feature: ShopDesignFeature): boolean {
  const features: readonly ShopDesignFeature[] = SHOP_DESIGNS[design].features;
  return features.includes(feature);
}

// Step 29e: the designs a shop may pick, in SHOP_DESIGN_IDS' order (the Design card's order). A
// public design for every shop, a granted one only with its grant (storefront_design_grants).
// `granted` is what the grants table holds: plain strings, because a row may name a design this
// version of the code does not know (written by a newer one), and such a row gives nothing
export function usableDesigns(granted: readonly string[]): ShopDesignId[] {
  return SHOP_DESIGN_IDS.filter((id) => canUseDesign(id, granted));
}

export function canUseDesign(design: ShopDesignId, granted: readonly string[]): boolean {
  return SHOP_DESIGNS[design].availability === 'public' || granted.includes(design);
}

// Step 29e (F1): only a granted design is given to one workspace. Granting a public one would add
// a row that changes nothing, and revoking it later would look like it took something away
export function isGrantedDesign(design: ShopDesignId): boolean {
  return SHOP_DESIGNS[design].availability === 'granted';
}

// Step 29e (F4): whether the shop still has its design's own colors, which is how "Use Bento's
// colors too" starts: ticked when the tenant never chose colors of their own (they would lose
// nothing), unticked when they did. Lower case on both sides: the API keeps colors lower case, but
// a color typed into a mock or a test may not be
export function hasDesignColors(
  design: ShopDesignId,
  theme: { brandColor: string; accentColor: string },
): boolean {
  const own = SHOP_DESIGNS[design].colors;
  return (
    theme.brandColor.toLowerCase() === own.brandColor &&
    theme.accentColor.toLowerCase() === own.accentColor
  );
}

// Step 29b: the design part of the public shop answer, one member per design with its own settings
// type, so a design's components get typed settings without a cast (`shop.design.id === 'bento'`
// narrows `settings` to BentoSettings). Each member reads its settings with .catch: a settings
// object this version cannot read (an older shape, or a newer one) is the design's defaults, never
// a failed answer.
const designAnswerSchema = z.discriminatedUnion('id', [
  z.object({
    id: z.literal('classic'),
    settings: classicSettingsSchema.catch(() => classicSettingsSchema.parse({})),
  }),
  z.object({
    id: z.literal('bento'),
    settings: bentoSettingsSchema.catch(() => bentoSettingsSchema.parse({})),
  }),
]);

const CLASSIC_ANSWER = { id: 'classic', settings: {} } as const;

// An answer without a design (an API from before 29a) is Classic, and so is an id this shop app does
// not know (a newer API): .catch takes both, because both fail the union. Without it, one unknown
// value would fail the shop's parse of the answer (shop-api.ts → readAnswer) for every shopper.
// 29a's answer, { id } with no settings, still reads: the member's settings catch the missing value.
export const shopDesignSchema = designAnswerSchema.catch(CLASSIC_ANSWER);

export type ShopDesign = z.infer<typeof shopDesignSchema>;

// The design part as the API and the mock build it: the design, and whatever its settings row holds
// (or {} when the shop has none). The same parse as the shop's, so the API never sends settings
// that the shop would read differently
export function shopDesignOf(id: ShopDesignId, settings: unknown): ShopDesign {
  return shopDesignSchema.parse({ id, settings });
}
