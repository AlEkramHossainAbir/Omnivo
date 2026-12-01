import {
  formatRecoveryCode,
  RECOVERY_CODE_ALPHABET,
  type StaffRole,
  STAFF_RECOVERY_CODE_COUNT,
} from '@omnivo/contracts';

// Step 23b.8: who is on the Omnivo team in mock mode (`pnpm dev:mock`, the e2e tests), and the
// words they sign in with. The e2e tests import this file too (e2e/helpers.ts), so it holds only
// data and plain functions: no MSW and nothing of the browser but sessionStorage, read inside a
// function.

// Everyone's password, and the code every "authenticator app" shows. A real code changes every 30
// seconds (TOTP); a fixed one lets a test and a person in `pnpm dev:mock` type it, like the shop
// mock's 123456. A wrong code is any other six digits
export const MOCK_PASSWORD = 'staff-password';
export const MOCK_TWO_STEP_CODE = '123456';

// The secret the setup shows to a person who has no app yet. The well-known example of RFC 4648's
// Base32 ("Hello!\xDE\xAD\xBE\xEF"), so it is clearly not a real one
export const MOCK_SETUP_SECRET = 'JBSWY3DPEHPK3PXP';

// Twelve characters from the recovery alphabet: a person's four letters, one that counts up, and
// seven the same for everyone. Upper case without dashes, as the API keeps them before hashing
function recoveryCodes(prefix: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${RECOVERY_CODE_ALPHABET.charAt(index)}7KQ2M9X`,
  );
}

export interface MockStaff {
  userId: string;
  email: string;
  fullName: string;
  role: StaffRole;
  twoStep: 'on' | 'not_set_up';
  // The codes not used yet. recoveryCodesLeft is their count, as the API counts its unused rows
  recoveryCodes: string[];
  addedAt: string;
  lastSignedInAt: string | null;
}

// One person per role, plus Sabbir, who was added by the staff command and has not signed in yet:
// his first sign-in sets up the app (the setup screens). Rafiq has two codes left, so his account
// page asks for a reset. Oldest first, the order of the team page
export const STAFF: readonly MockStaff[] = [
  {
    userId: 'fa1b04aa-a189-4bc6-aa4c-a8f2552bf3b9',
    email: 'nusrat@omnivosoft.com',
    fullName: 'Nusrat Jahan',
    role: 'super_admin',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('NJ4H', STAFF_RECOVERY_CODE_COUNT),
    addedAt: '2026-09-01T04:00:00.000Z',
    lastSignedInAt: '2026-11-29T03:15:00.000Z',
  },
  {
    userId: '00fc1e7b-bfe9-42e2-8f27-354cbb8f37af',
    email: 'tanvir@omnivosoft.com',
    fullName: 'Tanvir Ahmed',
    role: 'catalog_manager',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('TA7M', 8),
    addedAt: '2026-09-15T05:30:00.000Z',
    lastSignedInAt: '2026-11-28T08:40:00.000Z',
  },
  {
    userId: '79d25899-f5cc-4b9f-b506-6e5fb9074a4f',
    email: 'rafiq@omnivosoft.com',
    fullName: 'Rafiq Islam',
    role: 'support',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('RI3K', 2),
    addedAt: '2026-10-01T04:10:00.000Z',
    lastSignedInAt: '2026-11-27T10:05:00.000Z',
  },
  {
    userId: 'f91060d7-24d1-4fc9-b244-93f1db600c3d',
    email: 'mitu@omnivosoft.com',
    fullName: 'Mitu Akter',
    role: 'finance',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('MA9P', STAFF_RECOVERY_CODE_COUNT),
    addedAt: '2026-10-12T06:00:00.000Z',
    lastSignedInAt: '2026-11-25T09:20:00.000Z',
  },
  {
    userId: '2ef853fb-728a-4220-8d4a-b020a0cadb60',
    email: 'sabbir@omnivosoft.com',
    fullName: 'Sabbir Hossain',
    role: 'support',
    twoStep: 'not_set_up',
    recoveryCodes: [],
    addedAt: '2026-11-26T07:45:00.000Z',
    lastSignedInAt: null,
  },
];

// The person a test signs in as, by role, with their email. Each role has one person who has the
// app set up; Sabbir (support, not set up) is only for the setup's own tests
export const STAFF_BY_ROLE = {
  super_admin: 'nusrat@omnivosoft.com',
  catalog_manager: 'tanvir@omnivosoft.com',
  support: 'rafiq@omnivosoft.com',
  finance: 'mitu@omnivosoft.com',
} as const satisfies Record<StaffRole, string>;

export const SETUP_EMAIL = 'sabbir@omnivosoft.com';

// Nusrat's first recovery code, as it is printed on her paper
const firstCode = STAFF[0]?.recoveryCodes[0];
if (firstCode === undefined) throw new Error('Nusrat needs recovery codes in the mock');
export const MOCK_RECOVERY_CODE = formatRecoveryCode(firstCode);

// The ten codes a setup hands out, formatted, as the API sends them
export const MOCK_NEW_RECOVERY_CODES = recoveryCodes('SB5T', STAFF_RECOVERY_CODE_COUNT).map(
  formatRecoveryCode,
);

// ---------------------------------------------------------------------------------------------
// What a test leaves in sessionStorage before the console starts (e2e/helpers.ts). The handlers
// run in the page (MSW's worker hands each request to them there), so they read the page's
// storage. sessionStorage, not localStorage: each test is a new browser context anyway, and a tab
// of `pnpm dev:mock` keeps its own sign-in, as two tabs never share a real one in a test. Mock
// mode only: nothing in the console reads these keys.

// The user id of the person whose "refresh cookie" this tab holds. The real cookie is httpOnly and
// survives a reload; this key does the same for the mock's /staff-auth/refresh. A sign-in writes
// it, a sign-out removes it, and a test writes it to start signed in (helpers.ts → signedInAs)
export const MOCK_SIGNED_IN_KEY = 'omnivo.admin.mock.signedIn';

// Someone else publishes first: the next Publish finds a release made since the page loaded, the
// way two people at two desks meet. Two tabs can't show it in mock mode, because each tab has its
// own handlers and its own data
export const MOCK_OTHER_PUBLISHER_KEY = 'omnivo.admin.mock.otherPublisher';

// A key that can't be read (storage off) is no key: the mock must not break `pnpm dev:mock`
export function readMockKey(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeMockKey(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Nothing to keep: the next reload starts signed out, as a browser without cookies would
  }
}
