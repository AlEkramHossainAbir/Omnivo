import { describe, expect, it } from 'vitest';

import { MOCK_ACCOUNT_CODE } from '../data/mock/accounts';
import { mockDemoOrders } from '../data/mock/demo-orders';
import { createMockSource } from '../data/mock/mock-source';
import type { ShopSource } from '../data/types';
import {
  accountDone,
  answerAccountForm,
  answerSignIn,
  joinedOrders,
  shopperIfAny,
  type AccountRedirect,
} from './account';
import { answerReorder, answerSaved } from './account-api';

// Step 35a: the account pages' forms and the two routes a script calls, against the mock source, as
// the pages meet them.

const HOME = '203.0.113.7';
const OPTIONS = { secure: true };
const EMAIL = 'farhana@example.com';
// A demo order of the mock shop, with its phone
const SYLHET = { phone: '01786120356', orderNo: 'W-000123' };
const NEEM = 'lst-himalaya-purifying-neem-face-wash-150ml';

function form(path: string, body: Record<string, string>, cookie = ''): Request {
  return new Request(`http://shop.test${path}`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: new URLSearchParams(body),
  });
}

function json(body: object, cookie = ''): Request {
  return new Request('http://shop.test/api/account', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// "shop_account=…; Path=/; …" → "shop_account=…", as a browser sends it back
function sent(cookies: string[]): string {
  return cookies
    .map((cookie) => cookie.split(';')[0] ?? '')
    .filter((pair) => !pair.endsWith('='))
    .join('; ');
}

function newSource(): ShopSource {
  return createMockSource(undefined, mockDemoOrders);
}

const askSignIn = (source: ShopSource, body: Record<string, string>, cookie = '') =>
  answerSignIn(form('/account/sign-in', body, cookie), source, HOME, OPTIONS);

// Both steps. Gives the Cookie header of the signed-in browser
async function signedIn(source: ShopSource, email = EMAIL): Promise<string> {
  const code = await askSignIn(source, { step: 'email', email });
  if (code.kind !== 'form' || code.step !== 'code') throw new Error('no code was sent');
  const done = await askSignIn(
    source,
    { step: 'code', email, code: MOCK_ACCOUNT_CODE },
    sent(code.cookies),
  );
  if (done.kind !== 'redirect') throw new Error('not signed in');
  return sent(done.cookies);
}

const askAccount = (source: ShopSource, body: Record<string, string>, cookie: string) =>
  answerAccountForm(form('/account', body, cookie), source, HOME, OPTIONS);

describe('signing in', () => {
  it('sends a code, then puts the session into an httpOnly cookie', async () => {
    const source = newSource();
    const code = await askSignIn(source, { step: 'email', email: ' Farhana@Example.com ' });
    expect(code).toMatchObject({ kind: 'form', step: 'code', email: EMAIL, error: null });
    if (code.kind !== 'form') return;
    expect(code.cookies[0]).toMatch(/^shop_account_code=[\w-]{22};.*HttpOnly/);
    // Bangla digits and the space people read a code with
    const done = await askSignIn(
      source,
      { step: 'code', email: EMAIL, code: '৬৫৪ ৩২১' },
      sent(code.cookies),
    );
    expect(done).toMatchObject({ kind: 'redirect', to: '/account' });
    if (done.kind !== 'redirect') return;
    expect(done.cookies[0]).toMatch(/^shop_account=[\w-]{22};.*HttpOnly/);
    // The code's cookie has done its work
    expect(done.cookies[1]).toMatch(/^shop_account_code=;.*Max-Age=0/);
  });

  it('keeps what was typed when the email is wrong', async () => {
    expect(await askSignIn(newSource(), { step: 'email', email: 'farhana' })).toMatchObject({
      step: 'email',
      email: 'farhana',
      error: { code: 'email_invalid' },
      cookies: [],
    });
  });

  it('counts a wrong code, but not a slip of the keyboard', async () => {
    const source = newSource();
    const code = await askSignIn(source, { step: 'email', email: EMAIL });
    const cookie = code.kind === 'form' ? sent(code.cookies) : '';
    const type = (value: string) =>
      askSignIn(source, { step: 'code', email: EMAIL, code: value }, cookie);
    expect(await type('12')).toMatchObject({ error: { code: 'shop_account_code_format' } });
    for (const triesLeft of [4, 3, 2, 1]) {
      expect(await type('000000')).toMatchObject({
        step: 'code',
        error: { code: 'shop_account_code_wrong', params: { triesLeft } },
      });
    }
    const last = await type('000000');
    expect(last).toMatchObject({ error: { code: 'shop_account_code_ended' } });
    if (last.kind === 'form') expect(last.cookies[0]).toMatch(/^shop_account_code=;/);
  });

  it('asks for a new code when the cookie is gone', async () => {
    const answer = await askSignIn(newSource(), { step: 'code', email: EMAIL, code: '654321' });
    expect(answer).toMatchObject({ step: 'code', error: { code: 'shop_account_code_ended' } });
  });

  it('says "try again" when the API does not answer', async () => {
    const source = newSource();
    source.accounts.requestCode = () => Promise.reject(new Error('down'));
    expect(await askSignIn(source, { step: 'email', email: EMAIL })).toMatchObject({
      step: 'email',
      error: { code: 'internal_error' },
    });
  });
});

describe("the account's forms", () => {
  const ADDRESS = {
    form: 'address',
    id: '',
    name: 'Farhana Rahman',
    phone: '01812 345678',
    address: 'House 7, Road 2, Dhanmondi',
    zoneId: 'inside_dhaka',
  };

  it('sends a guest to the sign-in page', async () => {
    const answer = await askAccount(newSource(), { form: 'details' }, '');
    expect(answer).toMatchObject({ kind: 'redirect', to: '/account/sign-in' });
  });

  it('drops the cookie of a session that is gone', async () => {
    const dead = `shop_account=${'A'.repeat(22)}`;
    const answer = await askAccount(
      newSource(),
      { form: 'details', name: 'Farhana', phone: '' },
      dead,
    );
    expect(answer).toMatchObject({ kind: 'redirect', to: '/account/sign-in' });
    expect((answer as AccountRedirect).cookies[0]).toMatch(/^shop_account=;.*Max-Age=0/);
  });

  it('saves the details, with the consent only when the box came', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    const request = form('/account', {}, cookie);
    const save = (body: Record<string, string>) =>
      askAccount(source, { form: 'details', ...body }, cookie);
    expect(await save({ name: 'Farhana', phone: '', marketing: 'yes' })).toMatchObject({
      to: '/account?done=details',
    });
    expect(await shopperIfAny(request, source)).toMatchObject({ name: 'Farhana', marketing: true });
    await save({ name: 'Farhana', phone: '+880 1812-345678' });
    expect(await shopperIfAny(request, source)).toMatchObject({
      phone: '01812345678',
      marketing: false,
    });
    expect(await save({ name: 'Farhana', phone: '123', marketing: 'yes' })).toEqual({
      kind: 'again',
      form: 'details',
      values: { name: 'Farhana', phone: '123', marketing: 'yes' },
      fieldErrors: { phone: ['shop_phone_format'] },
      refusal: null,
    });
  });

  it('saves and deletes an address, and puts a zone that is gone under its box', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    expect(await askAccount(source, ADDRESS, cookie)).toMatchObject({
      to: '/account?done=address',
    });
    const account = await shopperIfAny(form('/account', {}, cookie), source);
    expect(account?.addresses).toMatchObject([{ name: 'Farhana Rahman', isDefault: true }]);
    expect(await askAccount(source, { ...ADDRESS, zoneId: 'the-moon' }, cookie)).toMatchObject({
      kind: 'again',
      form: 'address',
      fieldErrors: { zoneId: ['shop_zone_unknown'] },
      refusal: null,
    });
    const id = account?.addresses[0]?.id ?? '';
    expect(await askAccount(source, { form: 'address-delete', id }, cookie)).toMatchObject({
      to: '/account?done=address-deleted',
    });
    expect((await shopperIfAny(form('/account', {}, cookie), source))?.addresses).toEqual([]);
  });

  it('adds an older order, without its name, phone or address', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    const add = (body: object) => askAccount(source, { form: 'add-order', ...body }, cookie);
    expect(await add({ ...SYLHET, phone: '01711284519' })).toMatchObject({
      kind: 'again',
      refusal: { code: 'shop_track_not_found' },
    });
    expect(await add(SYLHET)).toMatchObject({ to: '/account?done=order-added' });
    const session = cookie.split('=')[1] ?? '';
    expect(await source.accounts.order(session, SYLHET.orderNo)).toMatchObject({
      ok: true,
      value: { name: null, phone: null, address: null },
    });
    // Another shopper who knows the pair too
    const other = await signedIn(source, 'karim@example.com');
    expect(await askAccount(source, { form: 'add-order', ...SYLHET }, other)).toMatchObject({
      refusal: { code: 'shop_account_order_taken' },
    });
  });

  it('deletes the account only with the tick', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    const request = form('/account', {}, cookie);
    expect(await askAccount(source, { form: 'delete' }, cookie)).toMatchObject({ to: '/account' });
    expect(await shopperIfAny(request, source)).not.toBeNull();
    const gone = await askAccount(source, { form: 'delete', sure: 'yes' }, cookie);
    expect(gone).toMatchObject({ to: '/' });
    expect(await shopperIfAny(request, source)).toBeNull();
  });

  it('signs out this browser even when the API does not answer', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    source.accounts.signOut = () => Promise.reject(new Error('down'));
    const answer = await askAccount(source, { form: 'sign-out' }, cookie);
    expect((answer as AccountRedirect).cookies[0]).toMatch(/^shop_account=;.*Max-Age=0/);
  });
});

describe("the page's lines", () => {
  it('takes only our own words and small numbers from the address', () => {
    const url = (query: string) => new URL(`http://shop.test/account?${query}`);
    expect(accountDone(url('done=address'))).toBe('address');
    expect(accountDone(url('done=<b>'))).toBeNull();
    expect(joinedOrders(url('joined=3'))).toBe(3);
    for (const bad of ['joined=0', 'joined=-1', 'joined=999', 'joined=3a', '']) {
      expect(joinedOrders(url(bad))).toBe(0);
    }
  });
});

describe('the checkout', () => {
  it('goes on as a guest when the API does not answer', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    source.accounts.view = () => Promise.reject(new Error('down'));
    expect(await shopperIfAny(form('/checkout', {}, cookie), source)).toBeNull();
  });
});

describe('order again', () => {
  it('answers what the shop has today, and names the rest', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    await askAccount(source, { form: 'add-order', ...SYLHET }, cookie);
    const ask = () => answerReorder(json({ orderNo: SYLHET.orderNo }, cookie), source);
    const all = (await (await ask()).json()) as { lines: unknown[]; missing: string[] };
    expect(all.missing).toEqual([]);
    expect(all.lines.length).toBeGreaterThan(0);
    source.lookup = () => Promise.resolve([]);
    const none = (await (await ask()).json()) as { lines: unknown[]; missing: string[] };
    expect(none.lines).toEqual([]);
    expect(none.missing).toHaveLength(all.lines.length);
  });

  it("does not open an order that is not this browser's", async () => {
    const response = await answerReorder(json({ orderNo: SYLHET.orderNo }), newSource());
    expect(response.status).toBe(404);
  });
});

describe('the saved items', () => {
  it('answers the whole list, and drops the cookie of a dead session', async () => {
    const source = newSource();
    const cookie = await signedIn(source);
    const answer = await answerSaved(json({ add: [NEEM] }, cookie), source, OPTIONS);
    expect(await answer.json()).toEqual({ ids: [NEEM] });
    const read = await answerSaved(json({}, cookie), source, OPTIONS);
    expect(await read.json()).toEqual({ ids: [NEEM] });
    const dead = await answerSaved(json({}, `shop_account=${'A'.repeat(22)}`), source, OPTIONS);
    expect(dead.status).toBe(404);
    expect(dead.headers.get('Set-Cookie')).toMatch(/^shop_account=;/);
  });
});
