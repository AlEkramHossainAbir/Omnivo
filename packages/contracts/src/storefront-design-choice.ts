import { z } from 'zod';

import { errorCode } from './errors.js';
import { defineRoute } from './http.js';
import { isShopDesignId, SHOP_DESIGN_DEFAULT, SHOP_DESIGN_IDS } from './storefront-designs.js';

// Step 29e: a shop's design in the ERP (docs/step-29-storefront-designs.en.md § 11). The ERP's
// Design card shows the shop's design and previews it; the shop's server turns a preview link into
// a cookie.
//
// Its own file, not storefront-appearance.ts: a contracts file's top-level zod calls are never
// tree-shaken (24a.5's lesson), and the Appearance page's chunk is at 164.8 of its 165 KB. Only
// the Design card, a lazy chunk of its own (decision F5), imports this file.

// ---------------------------------------------------------------------------------------------
// The preview (decisions F2, F3)

// How long a preview link and its cookie work. Long enough to show the client and talk it over,
// short enough that a link pasted into a chat stops working the same day
export const SHOP_DESIGN_PREVIEW_MINUTES = 30;

// The link the ERP opens: the shop's own address with ?design-preview=<token>. The shop's server
// takes the token out of the address at once (a redirect), so it never stays in the address bar,
// the browser's history or a Referer header
export const SHOP_DESIGN_PREVIEW_PARAM = 'design-preview';

// While the preview cookie is there, the shop's server sends the token to the API in this header on
// every call. A header, not a query parameter, for the same reason as SHOP_HOST_HEADER: an address
// ends up in logs. The API answers in the previewed design only when the token matches the shop
// that the host header names
export const SHOP_DESIGN_PREVIEW_HEADER = 'x-shop-design-preview';

// 128 random bits as base64url, like an order's token: 22 characters. Only its hash is kept (in
// Redis, with the tenant and the design), so a leaked Redis dump opens no shop
export const shopDesignPreviewTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{22}$/, errorCode('shop_preview_invalid'));

// What the shop's server posts once, when the link is opened. In the body, never in the API's
// address (the API's address would land in its own logs)
export const shopDesignPreviewInputSchema = z.object({ token: shopDesignPreviewTokenSchema });
export type ShopDesignPreviewInput = z.infer<typeof shopDesignPreviewInputSchema>;

// The API's answer: which design the token shows, and until when. The shop sets its cookie to end
// at the same moment. A design this shop app does not know (a newer API) is Classic, the same
// tolerant read as shopDesignSchema: one bad parse must never break a shop
export const shopDesignPreviewSchema = z.object({
  design: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT),
  expiresAt: z.iso.datetime(),
});
export type ShopDesignPreview = z.infer<typeof shopDesignPreviewSchema>;

// ---------------------------------------------------------------------------------------------
// The ERP's Design card
//
// Step 42: it only shows. The Omnivo team's super admin gives each workspace its one template in
// the console (console.ts → consoleDesignRoutes), so a shop never sees the other designs

// A design id from the card. An id that is not in SHOP_DESIGN_IDS is its own code, not the plain
// invalid_value: it means the tab is older or newer than the API, and the words say to reload
const designIdInputSchema = z.enum(SHOP_DESIGN_IDS, {
  error: errorCode('storefront_design_unknown'),
});

// The ids in an answer that this app knows, in their order. An open tab is older than a deploy
// for a while, and an API that adds a design must not break the card's parse. A preprocess, not a
// transform, so openapi.json still lists the ids
const knownDesignIdsSchema = z.preprocess(
  (value) =>
    Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string' && isShopDesignId(id))
      : value,
  z.array(z.enum(SHOP_DESIGN_IDS)),
);

// The card's one read
export const storefrontDesignChoiceSchema = z.object({
  // The shop's design now. Unknown = Classic, as everywhere (shopDesignIdOf)
  design: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT),
  // Always just [design] since step 42. Kept for an ERP tab older than the deploy, whose card
  // lists these and would fail without them
  designs: knownDesignIdsSchema,
  // The shop's two colors now, for the same older tab
  brandColor: z.string(),
  accentColor: z.string(),
  // The settings row's version. The design and the colors are columns of storefront_settings, so a
  // change and a save on Shop settings or Logo and colors can't overwrite each other unseen
  version: z.number().int(),
  updatedAt: z.iso.datetime(),
});
export type StorefrontDesignChoice = z.infer<typeof storefrontDesignChoiceSchema>;

// "Preview": the shop's own design only (step 42), to see a shop before it opens. The body still
// names it, so a tab that shows an old design is refused and not shown another one
export const previewStorefrontDesignInputSchema = z.object({ design: designIdInputSchema });
export type PreviewStorefrontDesignInput = z.infer<typeof previewStorefrontDesignInputSchema>;

// The link the card opens in a new tab, and when it stops working
export const storefrontDesignPreviewLinkSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});
export type StorefrontDesignPreviewLink = z.infer<typeof storefrontDesignPreviewLinkSchema>;

// ---------------------------------------------------------------------------------------------
// The routes (routes.ts: storefrontDesign, publicDesignPreview)

export const storefrontDesignRoutes = {
  getDesign: defineRoute({
    method: 'GET',
    path: '/storefront/design',
    summary: "The shop's design, which the Omnivo team picks",
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    response: storefrontDesignChoiceSchema,
  }),
  previewDesign: defineRoute({
    method: 'POST',
    path: '/storefront/design/preview',
    summary: 'A 30-minute link that opens the shop in a design, for this browser only',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 201,
    body: previewStorefrontDesignInputSchema,
    response: storefrontDesignPreviewLinkSchema,
  }),
};

// The shop's server calls it when a preview link is opened. Public, like the shop's other reads:
// the token is the secret, and all it opens is the shop's own pages in another look
export const publicDesignPreviewRoutes = {
  openPreview: defineRoute({
    method: 'POST',
    path: '/public/v1/design-preview',
    summary: 'Check a design preview token for the shop the X-Shop-Host header names (no login)',
    auth: 'public',
    status: 200,
    body: shopDesignPreviewInputSchema,
    response: shopDesignPreviewSchema,
  }),
};
