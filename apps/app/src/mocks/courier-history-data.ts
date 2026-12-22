import type { CourierHistoryAnswer } from '@omnivo/contracts';

import { MockProblem } from './mock';
import type { MockCourierAccount, MockShopOrder } from './storefront-seed';

// Step 39: the Steadfast phone check in mock mode. The same rule as the API's FakePhoneHistory
// (apps/api/src/shipping/fake-phone-history.ts): the phone's last three digits pick the answer, so
// the e2e test and a demo can show every case
//   …000  no parcels yet           …111  often cancels (2 delivered, 8 cancelled)
//   …999  the panel refuses        …998  the panel's page changed
//   else  takes its parcels (18 delivered, 2 cancelled)

// What was checked, per workspace and phone, like the API's Redis copy (no 24-hour end here: a
// reload of the mock starts empty anyway)
const kept = new Map<string, CourierHistoryAnswer>();

function keyOf(tenantId: string, phone: string): string {
  return `${tenantId}:${phone}`;
}

// The account the API would sign in with: the default when it has a panel sign-in, else the first
function panelAccount(accounts: readonly MockCourierAccount[]): MockCourierAccount | null {
  const usable = accounts.filter(
    (account) =>
      account.provider === 'steadfast' &&
      account.archivedAt === null &&
      account.panelLogin !== null,
  );
  return usable.find((account) => account.isDefault) ?? usable[0] ?? null;
}

export function keptCourierHistory(
  tenantId: string,
  accounts: readonly MockCourierAccount[],
  order: MockShopOrder,
): CourierHistoryAnswer {
  if (panelAccount(accounts) === null) return { kind: 'unavailable' };
  return kept.get(keyOf(tenantId, order.phone)) ?? { kind: 'none' };
}

export function checkCourierHistory(
  tenantId: string,
  accounts: readonly MockCourierAccount[],
  order: MockShopOrder,
): CourierHistoryAnswer {
  if (panelAccount(accounts) === null) return { kind: 'unavailable' };
  const end = order.phone.slice(-3);
  if (end === '999') throw new MockProblem(422, 'courier_panel_login_failed');
  if (end === '998') throw new MockProblem(503, 'courier_panel_unreadable');
  const [delivered, cancelled] = end === '000' ? [0, 0] : end === '111' ? [2, 8] : [18, 2];
  const answer: CourierHistoryAnswer = {
    kind: 'history',
    courier: 'steadfast',
    history: { delivered, cancelled, total: delivered + cancelled },
    checkedAt: new Date().toISOString(),
  };
  kept.set(keyOf(tenantId, order.phone), answer);
  return answer;
}
