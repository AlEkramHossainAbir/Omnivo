// Step 29c.5: two small rules about a product photo on Bento's pages (docs/step-29c-bento-pages.en.md
// § 1.7, layer D). Their own file with no browser or Astro import, so the unit tests run them and
// both the server (the gallery) and the browser (card-controls.ts) use the same ones.
// Shared by both designs since step 38 (Classic's gallery uses smallPhotoOf()).

// The API writes every photo at three sizes under one folder (apps/api/src/storefront/media.ts:
// storefront/<id>/small.webp, large.webp, wide.webp). A card shows small.webp; the product page
// gets large.webp. The gallery puts the small one under the large one, so after a swap the photo
// the shopper just saw on the card shows at once (it is in the browser's cache) and the sharp one
// covers it when it arrives. null when the address is not the API's large size (the mock's
// pictures, a photo from before the image job): the gallery then has nothing to put under it.
const LARGE = '/large.webp';
const SMALL = '/small.webp';

export function smallPhotoOf(url: string): string | null {
  return url.endsWith(LARGE) ? `${url.slice(0, -LARGE.length)}${SMALL}` : null;
}

// The name the View Transitions API pairs the card's photo box and the gallery's photo box by
// (spec D7): the photo then slides and grows from the card into place. One name per listing, so
// the gallery and the card that leads to it agree. A view-transition-name must be a CSS identifier,
// and an id is the API's (a UUID) or the mock's (`lst-neem`): anything else is dropped, so a strange
// id can never break the style attribute it is written into.
export function photoTransitionName(listingId: string): string {
  return `photo-${listingId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}
