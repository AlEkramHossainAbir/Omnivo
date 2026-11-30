import { staffMeRoutes, type StaffMe } from '@omnivo/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_URL, call } from './api';
import { sessionStore } from './session-store';

// fetch stubbed by hand: the console has no MSW until part 8, and these tests need only to count
// requests and pick each answer

const ME: StaffMe = {
  user: {
    id: '0b6a2f8e-4c1d-4e5a-9b7c-3d2e1f0a9b8c',
    email: 'nusrat@omnivosoft.com',
    fullName: 'Nusrat Jahan',
  },
  role: 'catalog_manager',
  permissions: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  recoveryCodesLeft: 10,
  sessionExpiresAt: '2026-11-30T18:00:00.000Z',
};

const SESSION = { accessToken: 'new-token', accessTokenExpiresAt: '2026-11-30T06:15:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function problem(status: number, code: string): Response {
  return json({ title: 'Refused', status, detail: code, code }, status);
}

// The request's path and its Bearer token, for each call fetch got
interface Sent {
  path: string;
  token: string | null;
}

function stubFetch(answer: (sent: Sent) => Response): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: URL, init: RequestInit) => {
      const headers = new Headers(init.headers);
      const authorization = headers.get('authorization');
      const one = {
        path: input.pathname,
        token: authorization === null ? null : authorization.replace('Bearer ', ''),
      };
      sent.push(one);
      return Promise.resolve(answer(one));
    }),
  );
  return sent;
}

beforeEach(() => {
  sessionStore.getState().signOut();
  sessionStore.setState({ notice: null });
  sessionStore.getState().setAccessToken('old-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('call', () => {
  it('sends the staff token and parses the answer with the contract', async () => {
    const sent = stubFetch(() => json(ME));
    await expect(call(staffMeRoutes.me)).resolves.toEqual(ME);
    expect(sent).toEqual([{ path: '/admin/me', token: 'old-token' }]);
    expect(API_URL).toBe('http://localhost:3000');
  });

  it('refreshes once for two requests that got a 401 together, then sends both again', async () => {
    const sent = stubFetch(({ path, token }) => {
      if (path === '/staff-auth/refresh') return json(SESSION);
      return token === 'new-token' ? json(ME) : problem(401, 'unauthorized');
    });
    const [first, second] = await Promise.all([call(staffMeRoutes.me), call(staffMeRoutes.me)]);
    expect(first).toEqual(ME);
    expect(second).toEqual(ME);
    // A second refresh would send the cookie the first one already rotated: the API would take it
    // for a copied cookie and end the whole sign-in
    expect(sent.filter((one) => one.path === '/staff-auth/refresh')).toHaveLength(1);
    expect(sessionStore.getState().accessToken).toBe('new-token');
  });

  it('signs out with session_ended when the refresh is refused', async () => {
    stubFetch(({ path }) =>
      path === '/staff-auth/refresh' ? problem(401, 'session_ended') : problem(401, 'unauthorized'),
    );
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ status: 401 });
    expect(sessionStore.getState()).toMatchObject({
      status: 'signed-out',
      accessToken: null,
      notice: 'session_ended',
    });
  });

  it('stays signed in when the refresh gets no answer (a 502 while the API restarts)', async () => {
    stubFetch(({ path }) =>
      path === '/staff-auth/refresh'
        ? new Response('Bad gateway', { status: 502 })
        : problem(401, 'unauthorized'),
    );
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ code: 'internal_error' });
    expect(sessionStore.getState()).toMatchObject({ accessToken: 'old-token', notice: null });
  });

  it('never refreshes for a 401 without a token (a wrong password is an answer)', async () => {
    sessionStore.getState().signOut();
    const sent = stubFetch(() => problem(401, 'invalid_credentials'));
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(sent.map((one) => one.path)).toEqual(['/admin/me']);
  });
});
