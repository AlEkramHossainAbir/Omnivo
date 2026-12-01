import {
  type AuthSession,
  buildPath,
  type ErrorCode,
  isErrorCode,
  type Problem,
  problemSchema,
  type RouteDef,
  type RouteRequest,
  type RouteResult,
  staffAuthRoutes,
} from '@omnivo/contracts';
import type { z } from 'zod';

import { sessionStore } from './session-store';

// The ERP app's api.ts, cut down to what the console needs: no offline opening, no device copy, no
// write listeners. The refresh is the staff one (/staff-auth/refresh), with the staff cookie.

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

// Every failure of a request has this one shape: the server's problem, no connection, or an
// answer that breaks the contract
export class ApiRequestError extends Error {
  readonly status: number;
  // A known code; a newer server's unknown code becomes 'unknown_error' (which has words)
  readonly code: ErrorCode;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail);
    this.name = 'ApiRequestError';
    this.status = problem.status;
    this.code = isErrorCode(problem.code) ? problem.code : 'unknown_error';
    this.problem = problem;
  }
}

// A failure the server sent no problem for. Status 0 = the request never reached the server
function clientError(status: number, code: ErrorCode, detail: string): ApiRequestError {
  return new ApiRequestError({ title: 'Client error', status, detail, code });
}

async function toError(response: Response): Promise<ApiRequestError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = problemSchema.safeParse(body);
  if (parsed.success) return new ApiRequestError(parsed.data);
  // A proxy's own HTML error page (502, 504), not our shape
  return clientError(
    response.status,
    response.status >= 500 ? 'internal_error' : 'unknown_error',
    `HTTP ${String(response.status)} without a problem body`,
  );
}

// The loose shape the implementation works with. The types are checked by call()'s overload
interface RequestParts {
  params?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

async function send(
  route: RouteDef,
  input: RequestParts,
  accessToken: string | null,
): Promise<Response> {
  const url = new URL(`${API_URL}${buildPath(route.path, input.params)}`);
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const headers = new Headers();
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  if (input.body !== undefined) headers.set('content-type', 'application/json');
  try {
    return await fetch(url, {
      method: route.method,
      headers,
      // The staff refresh cookie rides only on /staff-auth/* (its path), but `include` on every
      // request keeps one rule: the browser decides what to send, never this file
      credentials: 'include',
      body: input.body === undefined ? null : JSON.stringify(input.body),
    });
  } catch {
    // fetch throws only when no answer came (offline, DNS, CORS)
    throw clientError(0, 'network_error', `${route.method} ${route.path} did not reach the server`);
  }
}

// The answer parsed with the contract's schema: the type comes from the contract, and a server that
// breaks the contract is caught here. S is the response schema itself, so z.output<S> is known
async function read<S extends z.ZodType>(
  route: RouteDef & { response: S },
  response: Response,
): Promise<z.output<S>> {
  if (!response.ok) throw await toError(response);
  const body: unknown = response.status === 204 ? undefined : await response.json();
  const parsed = route.response.safeParse(body);
  if (!parsed.success) {
    throw clientError(
      response.status,
      'unexpected_response',
      `${route.method} ${route.path} returned a body that breaks its contract`,
    );
  }
  return parsed.data;
}

// One refresh at a time, however many requests got a 401 together. The API rotates the cookie at
// every refresh, and a second refresh with the old cookie looks like a stolen one: the API then
// ends the whole sign-in (staff-auth.int.spec.ts, "a copied cookie ends the family")
let refreshInFlight: Promise<AuthSession | null> | null = null;

export function refreshSession(): Promise<AuthSession | null> {
  refreshInFlight ??= navigator.locks
    // Web Locks: two tabs of the console refresh one after the other too, never together. Its own
    // name: the ERP app's lock ('omnivo-refresh') is on another address, so the two never meet,
    // but one name per cookie keeps that true if they ever share one. send(), not call(): call()
    // asks for a refresh itself on a 401, and would wait for this lock from inside it
    .request('omnivo-admin-refresh', async () => {
      const response = await send(staffAuthRoutes.refresh, {}, null);
      // A 502 while the API restarts is no answer: it throws like a lost connection, and the
      // person stays signed in. Only a refusal (4xx) means the sign-in is over
      if (response.status >= 500) throw await toError(response);
      if (!response.ok) return null;
      return read(staffAuthRoutes.refresh, response);
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

// The second argument may be left out when the route has no input (or only optional input).
// `& RequestParts` changes nothing for the caller (the contract's type is stricter), and lets
// TypeScript see that the overload's input fits the implementation's, with no cast
type CallArgs<R extends RouteDef> =
  Partial<RouteRequest<R>> extends RouteRequest<R>
    ? [input?: RouteRequest<R> & RequestParts]
    : [input: RouteRequest<R> & RequestParts];

// Every API call: call(staffTeamRoutes.list). Path, method, input and answer all come from the
// contract. The staff token goes as a Bearer; a 401 with a token refreshes once and tries again
export function call<R extends RouteDef>(route: R, ...args: CallArgs<R>): Promise<RouteResult<R>>;
export async function call(route: RouteDef, input: RequestParts = {}): Promise<unknown> {
  const tokenBefore = sessionStore.getState().accessToken;
  let response = await send(route, input, tokenBefore);

  // A 401 with a token = the 15 minutes are over. A 401 without one (a wrong password) is an
  // answer, and a refresh would not change it
  if (response.status === 401 && tokenBefore) {
    const session = await refreshSession();
    if (!session) {
      // The 12 hours are over, or a super admin reset or removed this person (decision 54). The
      // sign-in page says why (session-store.ts)
      sessionStore.getState().signOut('session_ended');
      throw await toError(response);
    }
    sessionStore.getState().setAccessToken(session.accessToken);
    response = await send(route, input, session.accessToken);
  }

  return read(route, response);
}
