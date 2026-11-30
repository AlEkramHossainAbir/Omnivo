import type { StaffMe } from '@omnivo/contracts';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Why the sign-in page shows, when the person did not sign out themself: the sign-in reached its
// 12 hours, or a super admin reset or removed them (the refresh was refused)
export type SignOutNotice = 'session_ended';

interface SessionState {
  // unknown = the console has just opened, and the refresh cookie has not been tried yet
  status: 'unknown' | 'signed-in' | 'signed-out';
  // In memory only. In localStorage any script that ever ran on the page (XSS) could read it
  accessToken: string | null;
  me: StaffMe | null;
  notice: SignOutNotice | null;
  setAccessToken: (accessToken: string) => void;
  signIn: (me: StaffMe) => void;
  signOut: (notice?: SignOutNotice) => void;
}

// A vanilla store: api.ts and the router's beforeLoad read it with getState(), outside React
export const sessionStore = createStore<SessionState>()((set) => ({
  status: 'unknown',
  accessToken: null,
  me: null,
  notice: null,
  setAccessToken: (accessToken) => {
    set({ accessToken });
  },
  signIn: (me) => {
    set({ status: 'signed-in', me, notice: null });
  },
  // A sign-out without a reason keeps the one already there: the requests still on their way when
  // the sign-in ended each get a 401 and sign out again, and the notice must stay
  signOut: (notice) => {
    set((state) => ({
      status: 'signed-out',
      accessToken: null,
      me: null,
      notice: notice ?? (state.status === 'signed-out' ? state.notice : null),
    }));
  },
}));

export function useSession<T>(selector: (state: SessionState) => T): T {
  return useStore(sessionStore, selector);
}
