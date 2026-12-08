import type {
  PublicShop,
  ShopCategory,
  ShopHome,
  ShopListingPage,
  ShopListingQuery,
  ShopProduct,
  ShopListing,
} from '@omnivo/contracts';

import type { ShopLocale } from '../lib/locale';

// Step 29a: what each part of a page receives, whatever the shop's design
// (docs/step-29-storefront-designs.en.md). The page files in src/pages load the data once and pass
// it through a dispatcher in this folder, which draws the shop's design. Each design's part declares
// `type Props = <one of these>`, so a design can never be handed less than the page loaded, and a
// page can never forget a prop one design needs.

// The frame of every page. A page passes the shop and its locale, worked out once in the page
export interface LayoutProps {
  shop: PublicShop;
  locale: ShopLocale;
  title: string;
  // Step 26f.5: the page's line for search engines and link previews (product.seo.description).
  // An empty one is left out: it would say nothing, and without the tag a search engine writes its
  // own line from the page's text
  description?: string;
  // Step 29b.6: the whole address (https://…) search engines should keep for this page. Only the
  // product page of a design with size chips sends one: each size has its own page, and they point
  // to the product's first one (decision 2). Left out, the page has no canonical link, as before.
  // `| undefined` because exactOptionalPropertyTypes is on: the product page passes the value it
  // worked out, which is undefined for a Classic shop, rather than leaving the attribute out
  canonical?: string | undefined;
  // Step 26d.3: the words of the search on screen, which the header's box shows again
  search?: string | null;
  // Step 26d.4: every category, for the category drawer. Required, not fetched here: the layout
  // stays free of the data source, and most pages have the list already (the filter row, the
  // product's trail). A page that forgets it fails the type check instead of drawing an empty drawer
  categories: ShopCategory[];
  // The slug of the list on screen ('all' on /c/all), so the drawer marks it and opens its group.
  // Left out on a page that is not a category's list
  currentList?: string | null;
}

// The home page inside the frame
export interface HomeBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
  home: ShopHome;
  // The filter row works from the defaults on the home page, so every chip leads to /c/all
  query: ShopListingQuery;
}

// A category's list, /c/all and a search, inside the frame
export interface ListBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  title: string;
  query: ShopListingQuery;
  page: ShopListingPage;
  categories: ShopCategory[];
}

// One product's page inside the frame
export interface ProductBodyProps {
  shop: PublicShop;
  locale: ShopLocale;
  product: ShopProduct;
  related: ShopListing[];
  // The product's own category, for "Load More" under the related row. Missing when the category
  // was taken away between the two reads
  category: ShopCategory | undefined;
  // The end of a sale still running, else null: worked out once in the page, so every part agrees
  // on "now"
  saleUntil: Date | null;
}
