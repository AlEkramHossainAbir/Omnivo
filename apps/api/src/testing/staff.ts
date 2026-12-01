import { setTimeout as sleep } from 'node:timers/promises';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, hotp, totpStep } from '@omnivo/auth';
import {
  authSessionSchema,
  type StaffSignInResult,
  staffSignInResultSchema,
  staffTwoStepSetupResultSchema,
  TWO_STEP_CODE_DIGITS,
  TWO_STEP_PERIOD_SECONDS,
} from '@omnivo/contracts';
import { expect } from 'vitest';

import { TEST_ADMIN_ORIGIN } from './app.js';

// Step 23b: the Admin console's side of the staff sign-in, for the API's tests. The console sends
// these requests from a browser; here they are app.inject calls with the console's Origin.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

export const STAFF_COOKIE = 'omnivo_admin_rt';

export function staffCookieOf(response: InjectResponse): string {
  const cookie = response.cookies.find((c) => c.name === STAFF_COOKIE);
  if (!cookie) {
    throw new Error(`no ${STAFF_COOKIE} cookie in ${String(response.statusCode)} ${response.body}`);
  }
  return cookie.value;
}

// An authenticator app on a phone. The API accepts each 30-second step once (totp_last_step), and
// a code of the step before or after the server's own, so a test that signs one person in twice
// within the same 30 seconds needs the next step's code. `code()` hands out each step once, newest
// last, and waits for the clock when it would have to go two steps ahead
export class TestAuthenticator {
  private readonly key: Buffer;
  private lastStep = -1;

  constructor(readonly secret: string) {
    const key = base32Decode(secret);
    if (!key) throw new Error(`Not a Base32 secret: ${secret}`);
    this.key = key;
  }

  async code(): Promise<string> {
    let now = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS);
    // Never the step before the server's: the clock may move on between here and the server's
    // check, and two steps back is outside the window. The next step is safe for the same reason
    while (this.lastStep + 1 > now + 1) {
      await sleep(1_000);
      now = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS);
    }
    const step = Math.max(now, this.lastStep + 1);
    this.lastStep = step;
    return hotp(this.key, step, TWO_STEP_CODE_DIGITS);
  }

  // A code the server refuses: five steps (2.5 minutes) ahead is far outside its window. It may
  // still equal a right one by chance, one time in about 300,000
  wrongCode(): string {
    const step = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS) + 5;
    return hotp(this.key, step, TWO_STEP_CODE_DIGITS);
  }
}

export interface StaffSignedIn {
  accessToken: string;
  // The refresh cookie's value
  cookie: string;
}

// The console's requests from one address. The sign-in limits count per address too (20 misses
// in 15 minutes), so each group of tests uses its own: light-my-request takes remoteAddress as
// the socket's address, which is what the API reads with no proxy in front (trustProxy off)
export class StaffConsole {
  constructor(
    private readonly app: NestFastifyApplication,
    readonly address: string,
  ) {}

  // A POST as the console's page sends it. origin null = no Origin header at all
  post(
    url: string,
    {
      body,
      cookie,
      origin = TEST_ADMIN_ORIGIN,
    }: { body?: object; cookie?: string; origin?: string | null } = {},
  ): Promise<InjectResponse> {
    return this.app.inject({
      method: 'POST',
      url,
      remoteAddress: this.address,
      headers: origin === null ? {} : { origin },
      ...(cookie !== undefined && { cookies: { [STAFF_COOKIE]: cookie } }),
      ...(body !== undefined && { payload: body }),
    });
  }

  // The password step, which must work (200)
  async signIn(email: string, password: string): Promise<StaffSignInResult> {
    const response = await this.post('/staff-auth/sign-in', { body: { email, password } });
    expect(response.statusCode, response.body).toBe(200);
    return staffSignInResultSchema.parse(response.json());
  }

  // A whole sign-in. Without an authenticator the person has none yet: the API asks for the
  // setup, and the new app (with its recovery codes) comes back to the test
  async signInFully(
    email: string,
    password: string,
    authenticator?: TestAuthenticator,
  ): Promise<{
    signedIn: StaffSignedIn;
    authenticator: TestAuthenticator;
    recoveryCodes: string[];
  }> {
    const result = await this.signIn(email, password);
    if (result.step === 'setup') {
      if (authenticator) throw new Error(`${email} has an app, but the API asked for a setup`);
      const app = new TestAuthenticator(result.secret);
      const response = await this.post('/staff-auth/two-step/setup', {
        body: { challenge: result.challenge, code: await app.code() },
      });
      expect(response.statusCode, response.body).toBe(200);
      const body = staffTwoStepSetupResultSchema.parse(response.json());
      return {
        signedIn: { accessToken: body.session.accessToken, cookie: staffCookieOf(response) },
        authenticator: app,
        recoveryCodes: body.recoveryCodes,
      };
    }
    if (!authenticator) throw new Error(`${email} has an app the test does not know`);
    const response = await this.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: result.challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(200);
    return {
      signedIn: {
        accessToken: authSessionSchema.parse(response.json()).accessToken,
        cookie: staffCookieOf(response),
      },
      authenticator,
      recoveryCodes: [],
    };
  }
}
