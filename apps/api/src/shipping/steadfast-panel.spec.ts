import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeHistoryOf } from './fake-phone-history.js';
import { SteadfastPanel } from './steadfast-panel.js';

const LOGIN = { email: 'orders@sunanmart.com.bd', password: 'Pa55-w0rd!' };
const PHONE = '01786120356';
const LOGIN_PAGE = '<form><input type="hidden" name="_token" value="csrf-123"></form>';

// One answer for each call, in order, and what each call asked
interface Step {
  status: number;
  body?: string;
  headers?: Record<string, string>;
}

function panel(steps: Step[]) {
  const calls: { url: string; method: string; headers: Headers; body: string }[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body: init?.body instanceof URLSearchParams ? init.body.toString() : '',
    });
    const step = steps.shift();
    if (step === undefined) return Promise.reject(new Error('No answer scripted for this call'));
    const headers = new Headers();
    for (const [name, value] of Object.entries(step.headers ?? {})) headers.append(name, value);
    return Promise.resolve(new Response(step.body ?? null, { status: step.status, headers }));
  };
  return { calls, reader: new SteadfastPanel(fetchFn) };
}

const page: Step = {
  status: 200,
  body: LOGIN_PAGE,
  headers: { 'set-cookie': 'steadfast_session=s1; path=/; httponly' },
};
const signedIn: Step = {
  status: 302,
  headers: {
    location: 'https://steadfast.com.bd/user/dashboard',
    'set-cookie': 'XSRF-TOKEN=x%3D1; path=/',
  },
};
const signedOut: Step = { status: 302, headers: { location: 'https://steadfast.com.bd/login' } };

describe('Steadfast panel (step 39)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('signs in, reads the two numbers, and signs out', async () => {
    const { calls, reader } = panel([
      page,
      signedIn,
      { status: 200, body: JSON.stringify({ total_delivered: 10, total_cancelled: '2' }) },
      signedOut,
    ]);
    await expect(reader.check(LOGIN, PHONE)).resolves.toEqual({
      kind: 'history',
      delivered: 10,
      cancelled: 2,
    });
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET https://steadfast.com.bd/login',
      'POST https://steadfast.com.bd/login',
      `GET https://steadfast.com.bd/user/frauds/check/${PHONE}`,
      'POST https://steadfast.com.bd/logout',
    ]);
    // The form carries the page's token, and every call after the first the session's cookies
    expect(new URLSearchParams(calls[1]?.body)).toEqual(
      new URLSearchParams({ _token: 'csrf-123', email: LOGIN.email, password: LOGIN.password }),
    );
    expect(calls[1]?.headers.get('cookie')).toBe('steadfast_session=s1');
    expect(calls[2]?.headers.get('cookie')).toBe('steadfast_session=s1; XSRF-TOKEN=x%3D1');
    // Laravel's sign-out takes the XSRF cookie, decoded, as its header
    expect(calls[3]?.headers.get('x-xsrf-token')).toBe('x=1');
  });

  it('answers login_failed when the sign-in goes back to /login', async () => {
    const { calls, reader } = panel([page, signedOut]);
    await expect(reader.check(LOGIN, PHONE)).resolves.toEqual({ kind: 'login_failed' });
    // No XSRF cookie came, so there is no session to end
    expect(calls).toHaveLength(2);
  });

  it('answers login_failed when the check is sent back to sign in', async () => {
    const { reader } = panel([page, signedIn, signedOut, signedOut]);
    await expect(reader.check(LOGIN, PHONE)).resolves.toEqual({ kind: 'login_failed' });
  });

  it('answers unreadable when the login page has no token, or the check no numbers', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const first = panel([{ status: 200, body: '<form></form>' }]);
    await expect(first.reader.check(LOGIN, PHONE)).resolves.toEqual({ kind: 'unreadable' });
    const second = panel([
      page,
      signedIn,
      { status: 200, body: JSON.stringify({ total_delivered: 'N/A', total_cancelled: 1 }) },
      signedOut,
    ]);
    await expect(second.reader.check(LOGIN, PHONE)).resolves.toEqual({ kind: 'unreadable' });
    // The log says what changed, never the phone or the sign-in
    const logged = warn.mock.calls.map((args) => String(args[0])).join('\n');
    expect(logged).not.toContain(PHONE);
    expect(logged).not.toContain(LOGIN.email);
    expect(logged).not.toContain(LOGIN.password);
  });

  it('answers unreachable on a server error or no answer', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const down = panel([{ status: 503 }]);
    await expect(down.reader.check(LOGIN, PHONE)).resolves.toEqual({
      kind: 'problem',
      problem: 'unreachable',
    });
    const silent = new SteadfastPanel(() =>
      Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    );
    await expect(silent.check(LOGIN, PHONE)).resolves.toEqual({
      kind: 'problem',
      problem: 'unreachable',
    });
  });
});

describe('the fake panel (step 39)', () => {
  it('picks its answer by the last three digits', () => {
    expect(fakeHistoryOf('01700000000')).toEqual({ kind: 'history', delivered: 0, cancelled: 0 });
    expect(fakeHistoryOf('01711111111')).toEqual({ kind: 'history', delivered: 2, cancelled: 8 });
    expect(fakeHistoryOf('01799999999')).toEqual({ kind: 'login_failed' });
    expect(fakeHistoryOf('01799999998')).toEqual({ kind: 'unreadable' });
    expect(fakeHistoryOf(PHONE)).toEqual({ kind: 'history', delivered: 18, cancelled: 2 });
  });
});
