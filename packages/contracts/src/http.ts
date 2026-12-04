import { z } from 'zod';

import type { PermissionKey } from './permissions.js';
import type { StaffPermission } from './platform.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// একটা endpoint-এর পুরো চুক্তি: কোন method আর path, কী পাঠাতে হবে, কী ফেরত আসবে।
// API এটা দিয়ে রুট বানায় আর যাচাই করে, app এটা দিয়ে request পাঠায়, OpenAPI এটা থেকে লেখা হয়
interface RouteBase {
  method: HttpMethod;
  // Nest আর MSW দুজনেই ":id" লেখে; OpenAPI-তে "{id}" হয়ে যায় (openapi.ts)
  path: `/${string}`;
  // OpenAPI-র এক লাইনের বিবরণ
  summary: string;
  // Step 24b: 303 = the answer sends the browser on (a payment gateway's return, which posts a
  // form from the gateway's page and must end on the app). Its response is redirectSchema: the API
  // writes the url into the Location header and sends no body
  status: 200 | 201 | 204 | 303;
  params?: z.ZodObject;
  // querystring-এর সব মান string হয়ে আসে — সংখ্যা হলে z.coerce লাগবে
  query?: z.ZodObject;
  body?: z.ZodType;
  // Step 24b: how the body comes. 'json' (left out) for every route the apps call. 'form' only
  // for a payment gateway's posts (SSLCommerz posts application/x-www-form-urlencoded), and only
  // on a 'public' route. The API refuses a form body on every other route (415), so a form on
  // another site can never post to a route that expects the app's JSON
  bodyType?: 'json' | 'form';
  // JSON যেমন তারের উপর যায় ঠিক তেমন (transform ছাড়া); 204 হলে z.void()
  response: z.ZodType;
}

// A workspace's route, or one with no person behind it
interface WorkspaceRouteDef extends RouteBase {
  // 'public' = লগইন ছাড়া; বাকি সব Bearer টোকেন চায় (API-র global AuthGuard)
  // Step 27a: 'shop' = no login either, but only the shop's own server may call it: it sends the
  // key in SHOP_KEY_HEADER (storefront.ts), which the API checks before anything else
  auth: 'public' | 'shop' | 'bearer';
  // এই কাজে কোন permission লাগে। API-র @Endpoint এখান থেকেই guard বসায় (আলাদা decorator নেই, তাই
  // চুক্তি আর পাহারা কখনো আলাদা হয় না), আর OpenAPI-তে x-permission হয়ে দেখায়। না থাকলে = শুধু লগইন
  permission?: PermissionKey;
  staffPermission?: never;
}

// Step 23: a route of the Admin console. 'staff' = a staff token (the admin audience, platform.ts),
// never a workspace member's: a member's token is refused there, and a staff token everywhere else.
// The permission is required, because every staff route guards something of the whole platform,
// and it is a staff key, never a workspace one: a workspace role can never grant it.
// Step 23b: null = any member of the team, written out instead of left out, so a route with no
// permission is a choice someone made, never one they forgot. Only the console's own routes
// (who am I) take it; a spec keeps it there
interface StaffRouteDef extends RouteBase {
  auth: 'staff';
  staffPermission: StaffPermission | null;
  permission?: never;
}

// A union, so a route can't mix the two: `permission` on a staff route, or a staff key on a
// workspace route, is a type error where the route is written
export type RouteDef = WorkspaceRouteDef | StaffRouteDef;

// runtime-এ কিছু করে না। R extends RouteDef চুক্তির আকার যাচাই করে, আর `const` literal
// টাইপ ('GET', '/members') ধরে রাখে — নাহলে method হয়ে যেত সাধারণ string
export function defineRoute<const R extends RouteDef>(route: R): R {
  return route;
}

// Step 24b: the response of a 303 route. The handler returns where the browser goes next; it is
// parsed like every response, so a handler can't send someone to an address that is not a URL
export const redirectSchema = z.object({ url: z.url() });
export type Redirect = z.infer<typeof redirectSchema>;

type Part = 'params' | 'query' | 'body';

// সার্ভার যা পায়: parse-এর পরের মান (trim/lowercase/default বসানো) — z.output।
// অংশটা চুক্তিতে না থাকলে unknown: intersection-এ unknown কিছুই যোগ করে না (A & unknown = A)
type ParsedPart<R, K extends Part> =
  R extends Record<K, infer S extends z.ZodType> ? Record<K, z.output<S>> : unknown;

// ক্লায়েন্ট যা পাঠায়: parse-এর আগের মান — z.input। সব key ঐচ্ছিক হলে পুরো অংশটাই ঐচ্ছিক
// (যেমন pagination-এর query: কিছু না দিলেও চলে)। চুক্তিতে অংশটা না থাকলে `?: never` —
// GET /auth/me-তে ভুল করে body পাঠালে compile error
type SentPart<R, K extends Part> =
  R extends Record<K, infer S extends z.ZodType>
    ? Partial<z.input<S>> extends z.input<S>
      ? Partial<Record<K, z.input<S>>>
      : Record<K, z.input<S>>
    : Partial<Record<K, never>>;

export type RouteInput<R> = ParsedPart<R, 'params'> &
  ParsedPart<R, 'query'> &
  ParsedPart<R, 'body'>;

export type RouteRequest<R> = SentPart<R, 'params'> & SentPart<R, 'query'> & SentPart<R, 'body'>;

// handler যা ফেরত দেয় (z.input), আর ক্লায়েন্ট parse করে যা পায় (z.output)
export type RouteResponse<R extends RouteDef> = z.input<R['response']>;
export type RouteResult<R extends RouteDef> = z.output<R['response']>;

// path-এর ":id" জায়গায় মান বসানো; encodeURIComponent — মানে "/" থাকলে অন্য রুটে চলে যেত
export function buildPath(path: string, params: Record<string, string> = {}): string {
  return path.replace(/:(\w+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${path}`);
    return encodeURIComponent(value);
  });
}
