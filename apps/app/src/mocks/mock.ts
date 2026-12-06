import type { ErrorCode, HttpMethod, Problem, RouteDef, RouteResponse } from '@omnivo/contracts';
import { http, type HttpHandler, type HttpResponseResolver } from 'msw';
import type { z } from 'zod';

import { API_URL } from '../lib/api';

const ON = {
  GET: http.get,
  POST: http.post,
  PUT: http.put,
  PATCH: http.patch,
  DELETE: http.delete,
} satisfies Record<HttpMethod, typeof http.get>;

// Step 24c: a check that runs before every route's own handler, like the API's global guards. The
// plan's guard (subscription-data.ts → planRefusal) is set by handlers.ts, which knows the workspace
// signed in; this file stays free of the mock's data. null = the route's handler answers
type RouteGate = (route: RouteDef) => Response | null;
let gate: RouteGate = () => null;

export function setRouteGate(next: RouteGate): void {
  gate = next;
}

// চুক্তির method আর path থেকেই MSW-এর handler — URL হাতে লেখা হয় না, তাই চুক্তির path বদলালে
// mock-ও সাথে সাথে বদলায়। MSW-ও Nest-এর মতো ":id" লেখে, রূপান্তর লাগে না
export function mock(route: RouteDef, resolver: HttpResponseResolver): HttpHandler {
  // Read when the request comes, not when the handler is made: the gate is set after the handlers
  return ON[route.method](`${API_URL}${route.path}`, (info) => gate(route) ?? resolver(info));
}

// data-র টাইপ চুক্তির response থেকে (ভুল ফিল্ড = compile error), আর runtime-এ schema দিয়ে
// যাচাই — fixture কখনো আসল API-র আকার থেকে সরে যেতে পারে না
export function reply<R extends RouteDef>(route: R, data: RouteResponse<R>): Response {
  route.response.parse(data);
  if (route.status === 204) return new Response(null, { status: 204 });
  return Response.json(data, { status: route.status });
}

// handler যা ছুড়ে দেয় আর problem() যা পাঠায় — status + code (+ ঘর)
export class MockProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly fieldErrors?: Record<string, ErrorCode[]>,
    // The values inside the text, like the API's: "Drafts dated in this year: {{count}}"
    readonly params?: Record<string, string | number>,
  ) {
    super(code);
  }
}

// আসল API-র মতোই RFC 9457 problem — UI-র error-পথ mock দিয়েও দেখা যায়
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

// ক্লায়েন্ট যা পাঠাল তা চুক্তির schema দিয়ে পড়া — আসল সার্ভারের মতোই parse করা মান
export function readQuery<S extends z.ZodObject>(schema: S, request: Request): z.output<S> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

export async function readBody<S extends z.ZodType>(
  schema: S,
  request: Request,
): Promise<z.output<S>> {
  return schema.parse(await request.json());
}
