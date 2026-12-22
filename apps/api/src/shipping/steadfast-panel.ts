import { Logger } from '@nestjs/common';
import { z } from 'zod';

import type { PanelLogin, PhoneHistoryAnswer, PhoneHistoryReader } from './phone-history.js';

// Step 39: Steadfast's merchant panel (steadfast.com.bd), signed in with the merchant's own email
// and password, for its "Fraud check" page. Steadfast has no API for it (P1). Written from an
// open-source reader of the same page (courier-fraud-checker-bd), not from Steadfast: the guide's
// open point is to check every step below with a real merchant account before the first live shop.
// Four calls: the login page (its CSRF token and first cookies), the sign-in, the check, and the
// sign-out.

const PANEL = 'https://steadfast.com.bd';

// Each call. Four in a row, so a check takes at most about 32 seconds; most take 2 to 5. A member
// waits on it (P4), like "Test connection"
const TIMEOUT_MS = 8_000;

// Laravel's @csrf field. The name comes before the value in its output; a page that writes them
// the other way finds nothing here, and the check answers 'unreadable', which the log names
const TOKEN_PATTERN = /name="_token"\s+value="([^"]+)"/;

// Only the two numbers. PHP often sends numbers as strings ("12"), so coerce takes both; int and
// min refuse a minus or "N/A", which becomes 'unreadable', never a wrong number on screen. Anything
// else the page sends is ignored and never kept
const checkSchema = z.object({
  total_delivered: z.coerce.number().int().min(0),
  total_cancelled: z.coerce.number().int().min(0),
});

// A tiny cookie jar: name → value, for one check on one host. No paths and no expiry: the jar
// lives for four calls. getSetCookie() gives each cookie on its own (the plain header joins them
// with commas, which breaks a cookie whose value holds a date)
class Jar {
  private readonly cookies = new Map<string, string>();

  take(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(';', 1)[0] ?? '';
      const at = pair.indexOf('=');
      if (at > 0) this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
  }

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  get(name: string): string | null {
    return this.cookies.get(name) ?? null;
  }
}

export class SteadfastPanel implements PhoneHistoryReader {
  private readonly logger = new Logger(SteadfastPanel.name);

  // The fetch is passed in, so the unit test answers each call without the network
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async check(login: PanelLogin, phone: string): Promise<PhoneHistoryAnswer> {
    const jar = new Jar();
    try {
      // 1. The login page: its CSRF token and the session's first cookies
      const page = await this.send(jar, '/login', { method: 'GET' });
      if (page.status >= 500) return { kind: 'problem', problem: 'unreachable' };
      const token = TOKEN_PATTERN.exec(await page.text())?.[1];
      if (token === undefined) return this.unreadable('no _token on the login page');

      // 2. The sign-in. Laravel answers a good one with a 302 to the dashboard and a wrong one with
      //    a 302 back to /login
      const signIn = await this.send(jar, '/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ _token: token, email: login.email, password: login.password }),
      });
      if (signIn.status >= 500) return { kind: 'problem', problem: 'unreachable' };
      const to = signIn.headers.get('location') ?? '';
      if (signIn.status !== 302 || /\/login\/?$/.test(to)) return { kind: 'login_failed' };

      // 3. The check
      const answer = await this.send(jar, `/user/frauds/check/${encodeURIComponent(phone)}`, {
        method: 'GET',
        headers: { accept: 'application/json' },
      });
      // A redirect here is the session not taken; 401 and 419 (Laravel's "page expired", a CSRF
      // token it did not take) too: the same as a refused sign-in
      if (answer.status === 302 || answer.status === 401 || answer.status === 419) {
        return { kind: 'login_failed' };
      }
      if (answer.status >= 500) return { kind: 'problem', problem: 'unreachable' };
      const body: unknown = await answer.json().catch(() => null);
      const parsed = checkSchema.safeParse(body);
      if (!parsed.success) return this.unreadable(`HTTP ${String(answer.status)}`);
      return {
        kind: 'history',
        delivered: parsed.data.total_delivered,
        cancelled: parsed.data.total_cancelled,
      };
    } catch (error) {
      this.logger.warn(
        `Steadfast's panel did not answer: ${error instanceof Error ? error.name : 'unknown error'}`,
      );
      return { kind: 'problem', problem: 'unreachable' };
    } finally {
      // Whatever happened: no session is left open when one was made
      await this.signOut(jar);
    }
  }

  // Never follows a redirect: a followed 302 would hide where the sign-in went (so a wrong
  // password would look like a good one) and drop the cookies the 302 set. Honest about who calls:
  // never a browser's name
  private async send(jar: Jar, path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    const cookie = jar.header();
    if (cookie !== '') headers.set('cookie', cookie);
    headers.set('user-agent', 'Omnivo');
    const response = await this.fetchFn(`${PANEL}${path}`, {
      ...init,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    jar.take(response);
    return response;
  }

  // Best effort, with Laravel's XSRF-TOKEN cookie as the header its CSRF check takes. A session
  // left open ends by itself. Never throws
  private async signOut(jar: Jar): Promise<void> {
    const xsrf = jar.get('XSRF-TOKEN');
    if (xsrf === null) return;
    try {
      await this.send(jar, '/logout', {
        method: 'POST',
        headers: { 'x-xsrf-token': decodeURIComponent(xsrf) },
      });
    } catch {
      // Nothing to do: the check's answer is already decided
    }
  }

  private unreadable(why: string): PhoneHistoryAnswer {
    // Says what changed, never the phone or the sign-in
    this.logger.warn(`Steadfast's panel is not readable: ${why}`);
    return { kind: 'unreadable' };
  }
}
