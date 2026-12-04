import { z } from 'zod';

// Step 29a: the shop's designs (docs/step-29-storefront-designs.en.md). One shop app, one data
// model, many looks: a shop picks one design, and Classic (CLAUDE.md → Storefront design system)
// is the default everywhere. In code it is "design", never "theme": publicShopSchema.theme already
// means the tenant's two colors.

// The designs this code can draw, in the order the ERP's Design card lists them. Adding one: its id
// here, its entry in SHOP_DESIGNS, its folder in apps/shop/src/designs/ and its case in each
// dispatcher there (the type check names every dispatcher that misses it).
export const SHOP_DESIGN_IDS = ['classic'] as const;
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
] as const;
export type ShopDesignFeature = (typeof SHOP_DESIGN_FEATURES)[number];

export interface ShopDesignDef {
  // public: any shop may pick it. granted: only a shop the Omnivo team granted it to (29e)
  availability: 'public' | 'granted';
  features: readonly ShopDesignFeature[];
  // The most of each block the design draws (29b's tiles)
  limits: { tiles: number };
}

// `satisfies` fails the type check when an id has no entry; `as const` keeps each entry's literal
// types. Each design's own settings schema joins its entry in step 29b.
export const SHOP_DESIGNS = {
  classic: { availability: 'public', features: [], limits: { tiles: 0 } },
} as const satisfies Record<ShopDesignId, ShopDesignDef>;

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

// The design part of the public shop answer. An answer without it (an older API) is Classic, and
// an id this shop app does not know (a newer API) is Classic too. Without these two, one unknown
// value would fail the shop's parse of the answer (shop-api.ts → readAnswer) for every shopper.
export const shopDesignSchema = z
  .object({ id: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT) })
  .default({ id: SHOP_DESIGN_DEFAULT });

export type ShopDesign = z.infer<typeof shopDesignSchema>;
