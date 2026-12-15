import { atom, onMount } from 'nanostores';

// Step 29d.7 (wishlist): the listings a shopper saved with a card's heart, kept in this browser like
// the cart (cart.ts). Only listing ids, newest first: never a name or a price, which would go stale.
// The saved items page (/saved) asks the server for their cards each time it opens. Step 35a: a
// signed-in shopper's list is their account's too (saved-account.ts).

const STORAGE_KEY = 'omnivo.shop.saved';

// The same number as SHOP_SAVED_MAX in @omnivo/contracts: the lookup refuses more. Not imported:
// the contracts would bring Zod into every page's script for one number
export const SAVED_MAX = 50;

// The lookup's rule for an id (listingIdSchema: 1 to 64 characters), the cart's too (cart.ts). The
// same here, so an edited list never makes the lookup refuse the whole page
const MAX_ID_LENGTH = 64;
function isListingId(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH;
}

// Anything can be in localStorage (an older format, a hand edit). Unlike the cart, one bad id does
// not throw the list away: the good ones are kept, so a shopper never loses what they saved to one
// broken entry. The same id twice is kept once, in its first place
export function parseSaved(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const ids = value.filter(isListingId);
    return [...new Set(ids)].slice(0, SAVED_MAX);
  } catch {
    return [];
  }
}

function readStored(): string[] {
  try {
    return parseSaved(localStorage.getItem(STORAGE_KEY));
  } catch {
    // Private mode or blocked storage: an empty list that still works for this page view
    return [];
  }
}

function writeStored(ids: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Not saved: the hearts still work until the tab closes
  }
}

export const $saved = atom<readonly string[]>([]);

let loaded = false;
function load(): void {
  if (loaded) return;
  loaded = true;
  $saved.set(readStored());
}

// The first subscriber (the header's count) loads the list and follows other tabs, as the cart does
onMount($saved, () => {
  load();
  const onStorage = (event: StorageEvent): void => {
    if (event.key === STORAGE_KEY) $saved.set(readStored());
  };
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
  };
});

// Saved or not. A new one goes first (the page shows the newest first); at the limit the oldest
// one makes room, because a heart that does nothing on a click would look broken
export function withToggled(ids: readonly string[], listingId: string): readonly string[] {
  if (ids.includes(listingId)) return ids.filter((id) => id !== listingId);
  return [listingId, ...ids].slice(0, SAVED_MAX);
}

// The ids the page's lookup did not find: taken out of the shop, or deleted. The same array when
// nothing goes, so nothing is stored
export function withoutMissing(
  ids: readonly string[],
  found: ReadonlySet<string>,
  asked: readonly string[],
): readonly string[] {
  // Only the ids this lookup asked about: one saved in another tab meanwhile stays
  const gone = new Set(asked.filter((id) => !found.has(id)));
  if (gone.size === 0) return ids;
  return ids.filter((id) => !gone.has(id));
}

function update(change: (ids: readonly string[]) => readonly string[]): void {
  load();
  const current = $saved.get();
  const next = change(current);
  if (next === current) return;
  $saved.set(next);
  writeStored(next);
}

export function toggleSaved(listingId: string): void {
  // A heart's id comes from the page's markup; one that is not a listing id is never stored
  if (!isListingId(listingId)) return;
  update((ids) => withToggled(ids, listingId));
}

export function dropMissing(found: ReadonlySet<string>, asked: readonly string[]): void {
  update((ids) => withoutMissing(ids, found, asked));
}

// The list as it is now, loaded if nothing has asked yet (the saved page's first look)
export function savedNow(): readonly string[] {
  load();
  return $saved.get();
}

// Step 35a: the account's list takes this one's place (saved-account.ts). The same list changes
// nothing, so two tabs that follow each other come to rest
export function replaceSaved(ids: readonly string[]): void {
  update((current) =>
    ids.length === current.length && ids.every((id, index) => id === current[index])
      ? current
      : ids,
  );
}
