import {
  shopAccountAddressInputSchema,
  shopAccountCodeRequestSchema,
  shopAccountCodeSchema,
  shopAccountUpdateSchema,
  shopTrackRequestSchema,
  type ErrorCode,
  type ShopAccount,
} from '@omnivo/contracts';

import type { AccountResult, ShopSource } from '../data/types';
import type { AccountFormName } from '../lib/account-forms';
import {
  accountCodeCookie,
  accountCodeToken,
  accountCookie,
  accountSession,
  clearAccountCodeCookie,
  clearAccountCookie,
  orderTokens,
  type CookieOptions,
} from './cookies';
import { fieldErrorsOf, parseOptions } from './problem';

// Step 35a: the account pages' forms, without Astro around them, like track.ts. They are plain HTML
// forms that post to their own page, so signing in, saving an address and deleting the account all
// work with no script, and the email stays in the request's body.

export const SIGN_IN_PATH = '/account/sign-in';

// The words of a refusal: t(`errors.${code}`, params)
export interface AccountRefusal {
  code: ErrorCode;
  params?: Record<string, string | number>;
}

// A browser goes on with a GET after a form (303), so a reload never sends the form twice
export interface AccountRedirect {
  kind: 'redirect';
  to: string;
  cookies: string[];
}

function redirect(to: string, ...cookies: string[]): AccountRedirect {
  return { kind: 'redirect', to, cookies };
}

export function redirectResponse({ to, cookies }: AccountRedirect): Response {
  const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

async function formOf(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    // Not a form body: the same as a form with empty boxes, which the schemas then refuse
    return new FormData();
  }
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

// The source failed (the API is down): logged here, "try again" for the shopper
function failed(what: string, error: unknown): AccountRefusal {
  console.error(`${what} failed`, error);
  return { code: 'internal_error' };
}

// ---------------------------------------------------------------------------------------------
// /account/sign-in

// What the page draws: the email box, or the code box for this email
export interface SignInForm {
  kind: 'form';
  step: 'email' | 'code';
  email: string;
  // One line under the box on screen: the page has one box at a time
  error: AccountRefusal | null;
  cookies: string[];
}

export const EMPTY_SIGN_IN: SignInForm = {
  kind: 'form',
  step: 'email',
  email: '',
  error: null,
  cookies: [],
};

export async function answerSignIn(
  request: Request,
  source: ShopSource,
  address: string,
  options: CookieOptions,
): Promise<SignInForm | AccountRedirect> {
  const form = await formOf(request);
  const email = text(form, 'email');
  // "Send a new code" is the email step again, with the email in its hidden box
  if (text(form, 'step') !== 'code') return sendCode(source, email, address, options);

  const ask = (error: AccountRefusal, cookies: string[] = []): SignInForm => ({
    kind: 'form',
    step: 'code',
    email,
    error,
    cookies,
  });
  const token = accountCodeToken(request);
  // The cookie's ten minutes are the code's
  if (token === null) return ask({ code: 'shop_account_code_ended' });
  // Not six digits: a slip of the keyboard, which costs no try
  const code = shopAccountCodeSchema.safeParse(text(form, 'code'));
  if (!code.success) return ask({ code: 'shop_account_code_format' });

  let result;
  try {
    const orders = [...orderTokens(request)].map(([orderNo, key]) => ({ orderNo, token: key }));
    result = await source.accounts.signIn({ token, code: code.data, orders });
  } catch (error) {
    return ask(failed('account sign-in', error));
  }
  if (result.ok) {
    const { session, linkedOrders } = result.value;
    return redirect(
      linkedOrders > 0 ? `/account?joined=${String(linkedOrders)}` : '/account',
      accountCookie(session, options),
      clearAccountCodeCookie(options),
    );
  }
  return ask(
    result,
    result.code === 'shop_account_code_ended' ? [clearAccountCodeCookie(options)] : [],
  );
}

async function sendCode(
  source: ShopSource,
  email: string,
  address: string,
  options: CookieOptions,
): Promise<SignInForm> {
  const ask = (error: AccountRefusal): SignInForm => ({ ...EMPTY_SIGN_IN, email, error });
  const parsed = shopAccountCodeRequestSchema.safeParse({ email }, parseOptions);
  if (!parsed.success) {
    return ask({ code: fieldErrorsOf(parsed.error).email?.[0] ?? 'email_invalid' });
  }
  let result;
  try {
    result = await source.accounts.requestCode(parsed.data, address);
  } catch (error) {
    return ask(failed('account code', error));
  }
  if (!result.ok) return ask(result);
  return {
    kind: 'form',
    step: 'code',
    email: parsed.data.email,
    error: null,
    cookies: [accountCodeCookie(result.value.token, options)],
  };
}

// ---------------------------------------------------------------------------------------------
// /account and /account/orders/<no>

// Nobody is signed in: to the sign-in page, with the dead cookie dropped
export function signedOut(options: CookieOptions): AccountRedirect {
  return redirect(SIGN_IN_PATH, clearAccountCookie(options));
}

// The two refusals that end a visit: the session is gone, or the owner turned accounts off
export function endsSession(result: Extract<AccountResult<unknown>, { ok: false }>): boolean {
  return result.code === 'shop_account_signed_out' || result.code === 'shop_accounts_off';
}

// A form to draw again: what was typed, and what to fix
export interface AccountFormAgain {
  kind: 'again';
  form: AccountFormName;
  values: Record<string, string>;
  fieldErrors: Record<string, ErrorCode[]>;
  refusal: AccountRefusal | null;
}

// "Saved": the line the page shows after a form (?done=…). A closed list, so the address can only
// pick one of our own lines
export const ACCOUNT_DONE = ['details', 'address', 'address-deleted', 'order-added'] as const;
export type AccountDone = (typeof ACCOUNT_DONE)[number];

export function accountDone(url: URL): AccountDone | null {
  const value = url.searchParams.get('done');
  return ACCOUNT_DONE.find((done) => done === value) ?? null;
}

// "3 orders from this browser are in your account now" (?joined=3, after the sign-in). Only a small
// whole number: the address is the shopper's to edit, and the line is ours
export function joinedOrders(url: URL): number {
  const value = url.searchParams.get('joined') ?? '';
  return /^[1-9]\d?$/.test(value) ? Number(value) : 0;
}

export async function answerAccountForm(
  request: Request,
  source: ShopSource,
  address: string,
  options: CookieOptions,
): Promise<AccountRedirect | AccountFormAgain> {
  const session = accountSession(request);
  if (session === null) return signedOut(options);
  const { accounts } = source;
  const form = await formOf(request);
  const name = text(form, 'form');

  // What every form does with the source's answer
  async function send<T>(
    what: { form: AccountFormName; values: Record<string, string> },
    ask: () => Promise<AccountResult<T>>,
    done: AccountDone,
  ): Promise<AccountRedirect | AccountFormAgain> {
    let result: AccountResult<T>;
    try {
      result = await ask();
    } catch (error) {
      return again(what, {}, failed(`account ${what.form}`, error));
    }
    if (result.ok) return redirect(`/account?done=${done}`);
    if (endsSession(result)) return signedOut(options);
    // The one refusal that belongs to a box
    if (result.code === 'shop_zone_unknown') return again(what, { zoneId: [result.code] }, null);
    return again(what, {}, result);
  }

  switch (name) {
    case 'sign-out':
      try {
        await accounts.signOut(session);
      } catch (error) {
        // The cookie goes either way: the shopper asked this browser to forget them
        console.error('account sign-out failed', error);
      }
      return redirect('/', clearAccountCookie(options));

    case 'delete': {
      // A box to tick, not only a button: deleting cannot be taken back, and the form has no dialog.
      // The browser asks for the tick itself (`required`); this is for a post without it
      if (text(form, 'sure') !== 'yes') return redirect('/account');
      const result = await accounts.deleteAccount(session);
      if (!result.ok && !endsSession(result)) throw new Error(`delete account: ${result.code}`);
      return redirect('/', clearAccountCookie(options));
    }

    case 'details': {
      const values = { name: text(form, 'name'), phone: text(form, 'phone') };
      const marketing = text(form, 'marketing') === 'yes';
      const what = {
        form: name,
        values: { ...values, marketing: marketing ? 'yes' : '' },
      } as const;
      const parsed = shopAccountUpdateSchema.safeParse(
        { ...values, phone: values.phone.trim(), marketing },
        parseOptions,
      );
      if (!parsed.success) return again(what, fieldErrorsOf(parsed.error), null);
      return send(what, () => accounts.update(session, parsed.data), 'details');
    }

    case 'address': {
      const values = {
        name: text(form, 'name'),
        phone: text(form, 'phone'),
        address: text(form, 'address'),
        zoneId: text(form, 'zoneId'),
      };
      const id = text(form, 'id');
      const isDefault = text(form, 'isDefault') === 'yes';
      const what = {
        form: name,
        values: { ...values, id, isDefault: isDefault ? 'yes' : '' },
      } as const;
      const parsed = shopAccountAddressInputSchema.safeParse(values, parseOptions);
      if (!parsed.success) return again(what, fieldErrorsOf(parsed.error), null);
      const ids = id === '' ? {} : { id };
      return send(
        what,
        () => accounts.saveAddress(session, { ...parsed.data, ...ids, isDefault }),
        'address',
      );
    }

    case 'address-delete': {
      const result = await accounts.deleteAddress(session, text(form, 'id'));
      if (!result.ok && endsSession(result)) return signedOut(options);
      // Deleted in another tab already: gone is what was asked for
      return redirect('/account?done=address-deleted');
    }

    case 'add-order': {
      const values = { phone: text(form, 'phone'), orderNo: text(form, 'orderNo') };
      const what = { form: name, values } as const;
      const parsed = shopTrackRequestSchema.safeParse(values, parseOptions);
      if (!parsed.success) return again(what, fieldErrorsOf(parsed.error), null);
      return send(what, () => accounts.addOrder(session, parsed.data, address), 'order-added');
    }

    default:
      return redirect('/account');
  }
}

function again(
  { form, values }: { form: AccountFormName; values: Record<string, string> },
  fieldErrors: Record<string, ErrorCode[]>,
  refusal: AccountRefusal | null,
): AccountFormAgain {
  return { kind: 'again', form, values, fieldErrors, refusal };
}

// The signed-in shopper for a page that works without one (the checkout, an order's page): null for
// a guest, for a session that ended, and when the API does not answer. An account must never stop a
// shopper from buying
export async function shopperIfAny(
  request: Request,
  source: ShopSource,
): Promise<ShopAccount | null> {
  const session = accountSession(request);
  if (session === null) return null;
  try {
    const result = await source.accounts.view(session);
    return result.ok ? result.value : null;
  } catch (error) {
    console.error('account for the checkout failed', error);
    return null;
  }
}
