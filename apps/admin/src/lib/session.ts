import {
  type AuthSession,
  staffAuthRoutes,
  staffMeRoutes,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  type StaffTwoStepSetupResult,
} from '@omnivo/contracts';

import { call, refreshSession } from './api';
import { queryClient } from './query-client';
import { sessionStore } from './session-store';

// A token in hand: ask who it belongs to, then show the console. Nothing a person saw before
// (the team list, the audit log) may show for a moment in the next person's sign-in, so the cache
// is cleared before the store says signed in
export async function startSession(session: AuthSession): Promise<void> {
  sessionStore.getState().setAccessToken(session.accessToken);
  try {
    const me = await call(staffMeRoutes.me);
    queryClient.clear();
    sessionStore.getState().signIn(me);
  } catch (error) {
    // A token with no `me` is no sign-in: it must not stay in the store for the next request
    sessionStore.getState().signOut();
    throw error;
  }
}

// A reload loses the token in memory; the httpOnly refresh cookie brings a new one. One promise at
// module level: StrictMode and two routes asking together still send one refresh
let restoring: Promise<void> | null = null;

export function restoreSession(): Promise<void> {
  restoring ??= (async () => {
    try {
      const session = await refreshSession();
      if (session) {
        await startSession(session);
        return;
      }
    } catch {
      // No answer (the API is down, no connection): the sign-in page, where a try says why.
      // Rejecting here would break every route's beforeLoad for good
    }
    sessionStore.getState().signOut();
  })();
  return restoring;
}

// The password step (decision 2). The answer says which step comes next: the code, or the setup
// of the authenticator app at the first sign-in. No token yet, and nothing in the store changes
export function checkPassword(input: StaffSignInInput): Promise<StaffSignInResult> {
  return call(staffAuthRoutes.signIn, { body: input });
}

// The code step, with the app's code or a recovery code: the sign-in starts
export async function finishSignIn(input: StaffTwoStepInput): Promise<void> {
  await startSession(await call(staffAuthRoutes.twoStep, { body: input }));
}

// The setup's code. The answer holds the session and the ten recovery codes, but the session does
// not start here: the codes page shows first, and the console opens only after the person says
// they saved them (startSession then). A reload in between still signs in, with the cookie the
// answer set, but the codes are gone; the page warns before it is left
export function setUpTwoStep(input: StaffTwoStepSetupInput): Promise<StaffTwoStepSetupResult> {
  return call(staffAuthRoutes.setUpTwoStep, { body: input });
}

// The server ends the sign-in behind the cookie and clears it. Any failure still signs out here:
// the token goes from memory, and the cookie's sign-in ends by itself within 12 hours
export async function signOut(): Promise<void> {
  try {
    await call(staffAuthRoutes.signOut);
  } catch {
    // Nothing to do: the person asked to leave, and leaves
  }
  queryClient.clear();
  sessionStore.getState().signOut();
}
