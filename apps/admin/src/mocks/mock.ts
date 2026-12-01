import type { ErrorCode, HttpMethod, Problem, RouteDef, RouteResponse } from '@omnivo/contracts';
import { http, type HttpHandler, type HttpResponseResolver } from 'msw';
import type { z } from 'zod';

import { API_URL } from '../lib/api';

// Step 23b.8: the ERP app's mock helpers (apps/app/src/mocks/mock.ts), for the console's routes.
// The same five functions, so a handler here reads like one there.

const ON = {
  GET: http.get,
  POST: http.post,
  PUT: http.put,
  PATCH: http.patch,
  DELETE: http.delete,
} satisfies Record<HttpMethod, typeof http.get>;

// The handler's method and path come from the contract, never typed by hand: a path changed in the
// contract changes the mock with it. MSW writes a parameter as ":id", like Nest
export function mock(route: RouteDef, resolver: HttpResponseResolver): HttpHandler {
  return ON[route.method](`${API_URL}${route.path}`, resolver);
}

// The data's type is the contract's answer (a wrong field is a compile error), and the schema
// checks it at run time too: a fixture can never drift from the real API's shape
export function reply<R extends RouteDef>(route: R, data: RouteResponse<R>): Response {
  route.response.parse(data);
  if (route.status === 204) return new Response(null, { status: 204 });
  return Response.json(data, { status: route.status });
}

// What the mock's data functions throw, and the handlers turn into problem(): status and code, and
// the box it belongs to, and the values inside its words ({{triesLeft}}, {{minutes}})
export class MockProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly fieldErrors?: Record<string, ErrorCode[]>,
    readonly params?: Record<string, string | number>,
  ) {
    super(code);
  }
}

// An RFC 9457 problem like the real API's, so the console's error paths can be seen in mock mode
export function problem(
  status: number,
  code: ErrorCode,
  fieldErrors?: Record<string, ErrorCode[]>,
  params?: Record<string, string | number>,
): Response {
  const body: Problem = {
    title: 'Mocked error',
    status,
    detail: `Mocked ${code}`,
    code,
    requestId: crypto.randomUUID(),
    ...(fieldErrors && { fieldErrors }),
    ...(params && { params }),
  };
  return Response.json(body, { status, headers: { 'content-type': 'application/problem+json' } });
}

// What the console sent, read with the contract's schema: the parsed values, as the real server
// gets them
export function readQuery<S extends z.ZodObject>(schema: S, request: Request): z.output<S> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

export async function readBody<S extends z.ZodType>(
  schema: S,
  request: Request,
): Promise<z.output<S>> {
  return schema.parse(await request.json());
}
