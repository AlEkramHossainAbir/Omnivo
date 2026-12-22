import type { PanelLogin, PhoneHistoryAnswer, PhoneHistoryReader } from './phone-history.js';

// Step 39: Steadfast's panel in fake mode (COURIER_MODE=fake: development, CI, the demo), like the
// fake courier. It calls nobody. The phone's last three digits pick the answer, so a test and the
// demo can show every case:
//   …000  no parcels yet
//   …111  a phone that often cancels: 2 delivered, 8 cancelled
//   …999  the panel refuses the sign-in
//   …998  the panel's page changed
//   else  a phone that takes its parcels: 18 delivered, 2 cancelled
// Refused in production with the fake courier (config.ts)
export class FakePhoneHistory implements PhoneHistoryReader {
  check(_login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer> {
    return Promise.resolve(fakeHistoryOf(phone));
  }
}

export function fakeHistoryOf(phone: string): PhoneHistoryAnswer {
  switch (phone.slice(-3)) {
    case '000':
      return { kind: 'history', delivered: 0, cancelled: 0 };
    case '111':
      return { kind: 'history', delivered: 2, cancelled: 8 };
    case '999':
      return { kind: 'login_failed' };
    case '998':
      return { kind: 'unreadable' };
    default:
      return { kind: 'history', delivered: 18, cancelled: 2 };
  }
}
