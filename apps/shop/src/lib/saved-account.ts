import { $saved, replaceSaved, savedNow } from './saved';

// Step 35a: a signed-in shopper's saved items live in their account, so a heart pressed on the phone
// shows on the laptop. The device keeps its copy (saved.ts) and stays the one the page reads: the
// hearts never wait for the network. This module only keeps the two the same.
//
// - The first page after a sign-in adds the device's list to the account (nobody loses what they
//   saved as a guest), and a mark in localStorage says it was done
// - Every change after that is sent as what was added and what was taken out
// - A change that did not arrive takes the mark away, so the next page sends the whole list again
// - Signed out: the list leaves the device with the mark. It is the account's, and the next person
//   at this browser must not see it

const MARK_KEY = 'omnivo.shop.savedAccount';

// The layout writes this <meta> when the request carried a sign-in (designs/bento/Layout.astro): the
// cookie itself is httpOnly, so no script can look
function isSignedIn(): boolean {
  return document.querySelector('meta[name="shop-account"]') !== null;
}

function isMarked(): boolean {
  try {
    return localStorage.getItem(MARK_KEY) !== null;
  } catch {
    return false;
  }
}

function mark(on: boolean): void {
  try {
    if (on) localStorage.setItem(MARK_KEY, '1');
    else localStorage.removeItem(MARK_KEY);
  } catch {
    // Blocked storage: the whole list is sent on every page, which changes nothing twice
  }
}

// What one list has and the other has not
export function savedChange(
  before: readonly string[],
  after: readonly string[],
): { add: string[]; remove: string[] } {
  return {
    add: after.filter((id) => !before.includes(id)),
    remove: before.filter((id) => !after.includes(id)),
  };
}

function idsOf(value: unknown): string[] | null {
  if (typeof value !== 'object' || value === null || !('ids' in value)) return null;
  const { ids } = value;
  return Array.isArray(ids) && ids.every((id): id is string => typeof id === 'string') ? ids : null;
}

// Counts the device's changes: an answer is used only when nothing changed since its question
let changes = 0;
// The account's answer is going into the list: not a change to send back
let applying = false;

async function send(change: { add: readonly string[]; remove: readonly string[] }): Promise<void> {
  const asked = changes;
  try {
    const response = await fetch('/api/account/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(change),
    });
    const ids = response.ok ? idsOf(await response.json()) : null;
    if (ids === null) throw new Error(`saved items answered ${String(response.status)}`);
    mark(true);
    if (asked !== changes) return;
    applying = true;
    replaceSaved(ids);
    applying = false;
  } catch (error) {
    console.error(error);
    mark(false);
  }
}

export function startSavedAccount(): void {
  let before = savedNow();
  $saved.listen((ids) => {
    const change = savedChange(before, ids);
    before = ids;
    if (applying || !isSignedIn()) return;
    changes += 1;
    void send(change);
  });

  let read = false;
  document.addEventListener('astro:page-load', () => {
    if (!isSignedIn()) {
      if (!isMarked()) return;
      mark(false);
      replaceSaved([]);
      read = false;
      return;
    }
    if (!isMarked()) void send({ add: savedNow(), remove: [] });
    // Once per visit: another device may have changed the list
    else if (!read) void send({ add: [], remove: [] });
    read = true;
  });
}
