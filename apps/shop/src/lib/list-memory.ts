// Step 29c.5: what a Bento list remembers of its "Load more" cards, so Back from a product finds the
// list as the shopper left it (docs/step-29c-bento-pages.en.md § 1.8, open point D8). The router
// fetches the list's page again on Back, and that page has only its first 20 cards; the browser
// would then put the shopper's scroll place past the page's end. So after each "Load more" the list
// keeps the added cards' HTML and the next page's links here, and list-controls.ts puts them back
// into the page before the router restores the scroll place.
// Pure functions over a storage (sessionStorage in the browser, a Map in the tests), with no browser
// or Astro import. sessionStorage, not localStorage: it is this tab's, and it ends with the tab.
// Shared by both designs since step 38 (Classic's lib/classic-list-controls.ts uses it too).

// "Load more"'s two links: the page after these cards (for a shopper without the script) and its
// partial (what the script fetches)
export interface NextPage {
  href: string;
  more: string;
}

export interface KeptList {
  // Each added card's <li>, as the partial drew it, oldest first
  cards: string[];
  // null after the last page: the list then has no "Load more"
  next: NextPage | null;
}

interface Entry extends KeptList {
  // The list's address, path and search (/c/honey?sort=price_asc): one list, one entry
  address: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const LIST_MEMORY_KEY = 'omnivo.shop.bento.lists';
// The last five lists the shopper used "Load more" on. A shopper going Back further than that gets
// the list's first page, as without this file
export const KEEP_LISTS = 5;
// 200 cards of about 2 KB of HTML each, five times: 2 MB, well inside the 5 MB a tab may keep. A list
// grown past that is forgotten, never cut: a cut list would need the cursor after its 200th card,
// which nobody has
export const KEEP_CARDS = 200;

function isNextPage(value: unknown): value is NextPage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'href' in value &&
    typeof value.href === 'string' &&
    'more' in value &&
    typeof value.more === 'string'
  );
}

// The storage holds text anyone (an extension, an older version of this file) may have written, so
// every entry is checked before it is used, and anything else is left out
function isEntry(value: unknown): value is Entry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'address' in value &&
    typeof value.address === 'string' &&
    'cards' in value &&
    Array.isArray(value.cards) &&
    value.cards.every((card: unknown) => typeof card === 'string') &&
    'next' in value &&
    (value.next === null || isNextPage(value.next))
  );
}

function read(store: Store): Entry[] {
  try {
    const text = store.getItem(LIST_MEMORY_KEY);
    if (text === null) return [];
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    // Text that is not JSON, or a storage the browser refuses (private mode on an old Safari)
    return [];
  }
}

function write(store: Store, entries: Entry[]): void {
  try {
    if (entries.length === 0) store.removeItem(LIST_MEMORY_KEY);
    else store.setItem(LIST_MEMORY_KEY, JSON.stringify(entries));
  } catch {
    // A full or refused storage: nothing is kept, and Back shows the first page, as before 29c.
    // Never thrown: "Load more" has already added the cards, and the shopper must not lose them
  }
}

// After a "Load more": the cards it added and the page after them, added to what the list kept
export function keepMore(
  store: Store,
  address: string,
  cards: readonly string[],
  next: NextPage | null,
): void {
  const entries = read(store);
  const old = entries.find((entry) => entry.address === address);
  const others = entries.filter((entry) => entry.address !== address);
  const all = [...(old?.cards ?? []), ...cards];
  if (all.length > KEEP_CARDS) {
    write(store, others);
    return;
  }
  // The list just used goes last, so the oldest one is the first to go
  write(store, [...others, { address, cards: all, next }].slice(-KEEP_LISTS));
}

export function keptList(store: Store, address: string): KeptList | null {
  const entry = read(store).find((candidate) => candidate.address === address);
  return entry === undefined ? null : { cards: entry.cards, next: entry.next };
}

// A visit to the list that is not Back starts from its first page (spec § 1.8), so what it kept
// from an earlier visit goes: the next Back must find what this visit added, not the last one's
export function forgetList(store: Store, address: string): void {
  const entries = read(store);
  const others = entries.filter((entry) => entry.address !== address);
  if (others.length !== entries.length) write(store, others);
}
