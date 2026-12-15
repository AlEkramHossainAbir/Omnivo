import type { SourceResult } from '../types';
import { ShopApiError, type ShopApiResult } from './shop-api';

// How an API answer becomes a source's answer. Out of api-source.ts since step 35a, so the accounts'
// half of the source (api-accounts.ts) uses the same three

function refusedError(result: Extract<ShopApiResult<unknown>, { ok: false }>, what: string) {
  return new ShopApiError(result.status, `${what} was refused (${result.code ?? 'unknown code'})`);
}

// A refusal where the page has no use for one: shop() refused is not "no shop" (that is a
// ShopMissingError already), it is an API that breaks its own contract
export function must<T>(result: ShopApiResult<T>, what: string): T {
  if (result.ok) return result.value;
  throw refusedError(result, what);
}

// Step 27a: the API's answer as a source's answer. A refusal in `codes` is one the page knows how to
// tell the shopper (a wrong code, a changed price); any other is a mistake on one side or the
// other, so it throws, and the route answers internal_error. `codes` is a list, not "any
// ShopRefusalCode": verify() has no reason to get shop_order_limit, and a page that got it would
// show words that do not fit
export function answerOf<T, C extends string>(
  result: ShopApiResult<T>,
  codes: readonly C[],
  what: string,
): SourceResult<T, C> {
  if (result.ok) return { ok: true, value: result.value };
  const code = codes.find((candidate) => candidate === result.code);
  if (code === undefined) throw refusedError(result, what);
  // `params` only when there are any, as the mock answers: the routes copy them into the problem
  return Object.keys(result.params).length === 0
    ? { ok: false, code }
    : { ok: false, code, params: result.params };
}

// The answer, or null for the one refusal that means "no such order" for this route
export function orNull<T>(result: ShopApiResult<T>, notFound: string, what: string): T | null {
  if (!result.ok && result.code === notFound) return null;
  return must(result, what);
}
