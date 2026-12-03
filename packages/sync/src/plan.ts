import type { WorkspacePlan } from '@omnivo/contracts';

import type { LocalCopy } from './copy.js';
import type { KeptPlan } from './database.js';

// Step 24c (decision C12): the workspace's plan, kept on the device so the app still knows offline
// which menu items are locked, what the banner says and whether the workspace is read only. One
// row: the newest answer of GET /billing/plan. Sealed like every row (the sealed-copy rule): what a
// business pays for and until when is its own. Type imports only, like dashboard.ts: the app's
// shell reads it on every page, and must load no Dexie and no schema for it.

const KEY = 'plan';

// receivedAt: the device's clock when the answer arrived. A parameter so the specs can set it; the
// app leaves it out.
export async function keepPlan(
  copy: LocalCopy,
  plan: WorkspacePlan,
  receivedAt: number = Date.now(),
): Promise<void> {
  const kept: KeptPlan = { plan, receivedAt };
  // Sealed before the transaction: Web Crypto is not IndexedDB, and an IndexedDB transaction that
  // waits for anything else commits on its own (Dexie then fails the next read in it)
  const box = await copy.seal('plan', KEY, kept);
  const { db } = copy;
  await db.transaction('rw', db.plan, async () => {
    // Two tabs ask at once (each has its own query cache), and the answers can arrive in either
    // order. The one the server made later wins: an answer from before a payment must never
    // replace the one after it, or the device would show the read-only banner the payment ended
    const row = await db.plan.get(KEY);
    if (row && Date.parse(row.serverTime) > Date.parse(plan.serverTime)) return;
    await db.plan.put({ key: KEY, serverTime: plan.serverTime, box });
  });
}

// null = nothing kept yet (a device that was never online since step 24c), or a row that does not
// open. A row that does not open was changed on the disk (crypto.ts): the next answer online
// replaces it, and until then the app acts as if nothing was kept, so nothing is locked (C12).
export async function keptPlan(copy: LocalCopy): Promise<KeptPlan | null> {
  const row = await copy.db.plan.get(KEY);
  if (!row) return null;
  try {
    return await copy.open('plan', KEY, row.box);
  } catch {
    return null;
  }
}

// The server's time now, as well as the device can tell it: the device's clock, moved by how far
// it was from the server's when the answer arrived. A device whose clock is a day slow then still
// turns read only on the right day offline, and one whose clock is a day fast does not turn read
// only a day early. The answer's trip over the network makes it a few seconds late at most, which
// no banner counts in.
//
// Never earlier than the answer's own serverTime: a clock set back after the answer (by hand, to
// win more days offline) can't bring back a status the server had already left. The API refuses
// the work anyway once the device pushes it; this keeps the screens honest until then.
export function planNow(kept: KeptPlan, deviceNow: number = Date.now()): Date {
  const serverTime = Date.parse(kept.plan.serverTime);
  return new Date(Math.max(deviceNow + (serverTime - kept.receivedAt), serverTime));
}
