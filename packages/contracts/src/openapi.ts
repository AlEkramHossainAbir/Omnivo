import { z } from 'zod';

import { problemSchema } from './errors.js';
import { planFeatureOf, runsWhenReadOnly } from './gating.js';
import type { RouteDef } from './http.js';

type JsonSchema = z.core.JSONSchema.BaseSchema;

// Zod 4 নিজেই JSON Schema (draft 2020-12) লেখে — OpenAPI 3.1-এর schema হুবহু এটাই।
// io: request-এ 'input' (ক্লায়েন্ট যা পাঠায়, default-ওয়ালা ফিল্ড ঐচ্ছিক), response-এ 'output'।
// unrepresentable: 'any' — refine()-এর মতো যা JSON Schema-য় লেখা যায় না তা বাদ, throw না
function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const json = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
    // output-এ Zod প্রতিটা object-এ additionalProperties: false লেখে। তাহলে response-এ নতুন
    // ফিল্ড যোগ করা (যা আসলে নিরাপদ বদল) কড়া client-এর কাছে "ভাঙা" হয়ে যেত
    override: ({ jsonSchema: node }) => {
      if (io === 'output' && node.additionalProperties === false) delete node.additionalProperties;
    },
  });
  // "$schema" (কোন JSON Schema সংস্করণ) প্রতিটা schema-য় লাগে না — OpenAPI 3.1 নিজেই 2020-12
  delete json.$schema;
  return json;
}

// query-র object schema → OpenAPI-র আলাদা আলাদা parameter (?limit=50&cursor=...)
function parameters(schema: z.ZodObject | undefined, location: 'query' | 'path') {
  if (!schema) return [];
  const object = jsonSchema(schema, 'input');
  const required = new Set(object.required ?? []);
  return Object.entries(object.properties ?? {}).map(([name, property]) => ({
    name,
    in: location,
    // path parameter সবসময় বাধ্যতামূলক (OpenAPI-র নিয়ম)
    required: location === 'path' || required.has(name),
    schema: property,
  }));
}

// খালি array = লগইন লাগে না; নাহলে global Bearer
// Step 27a: 'shop' routes name the shop server's key, so a reader of the document sees that they
// are not open to everyone like the 'public' ones. Step 23: 'staff' routes name the Admin console's
// token, a JWT like the app's but for another audience, so a member's token does not open them.
// A Record, so a new kind of auth is a type error here until the document can say it
const SECURITY: Readonly<Record<RouteDef['auth'], Record<string, []>[]>> = {
  public: [],
  shop: [{ shopKey: [] }],
  bearer: [{ bearer: [] }],
  staff: [{ staffBearer: [] }],
};

function operation(tag: string, name: string, route: RouteDef) {
  // Step 24 (gating.ts): the plan flag the route needs, and whether a write still runs while the
  // workspace is read only. Extensions only: the description keeps the permission's one sentence
  const feature = planFeatureOf(route);
  const readOnlyWrite =
    route.auth === 'bearer' && route.method !== 'GET' && runsWhenReadOnly(route);
  return {
    operationId: `${tag}.${name}`,
    tags: [tag],
    summary: route.summary,
    security: SECURITY[route.auth],
    // OpenAPI-র নিজের "কোন permission" ঘর নেই; x- দিয়ে শুরু হওয়া extension যেকোনো tool মেনে নেয়।
    // description-এও লেখা, কারণ Scalar-এর মতো viewer extension দেখায় না
    ...(route.permission !== undefined && {
      description: `Requires the \`${route.permission}\` permission.`,
      'x-permission': route.permission,
    }),
    // Step 23: a staff route's permission is a staff key (platform.ts), named apart so nobody reads
    // it as a workspace role's
    ...(route.staffPermission !== undefined &&
      route.staffPermission !== null && {
        description: `Requires a staff role with \`${route.staffPermission}\`.`,
        'x-staff-permission': route.staffPermission,
      }),
    // Step 23b: null = any member of the team (http.ts). Said in words, with no extension: a tool
    // that reads x-staff-permission must not take a missing one for "nobody may"
    ...(route.staffPermission === null && { description: 'Any member of the Omnivo team.' }),
    ...(feature !== undefined && { 'x-plan-feature': feature }),
    ...(readOnlyWrite && { 'x-runs-when-read-only': true }),
    parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
    ...(route.body && {
      requestBody: {
        required: true,
        // Step 24b: a payment gateway's post is a form, not JSON (http.ts bodyType)
        content: {
          [route.bodyType === 'form' ? 'application/x-www-form-urlencoded' : 'application/json']: {
            schema: jsonSchema(route.body, 'input'),
          },
        },
      },
    }),
    responses: {
      [String(route.status)]: successResponse(route),
      // প্রতিটা error একই আকারে — তাই প্রতি status আলাদা করে না লিখে একটা default
      default: { $ref: '#/components/responses/Problem' },
    },
  };
}

// The answer a route gives when it works. A 303 has no body: the browser follows Location
function successResponse(route: RouteDef) {
  if (route.status === 204) return { description: 'No content' };
  if (route.status === 303) {
    return {
      description: 'See other: the browser goes on to Location',
      headers: { Location: { schema: { type: 'string', format: 'uri' } } },
    };
  }
  return {
    description: 'Success',
    content: { 'application/json': { schema: jsonSchema(route.response, 'output') } },
  };
}

export interface OpenApiOptions {
  version: string;
  // চলমান API যে ঠিকানায় আছে; commit করা ফাইলে থাকে না, কারণ সেটা পরিবেশ-নির্ভর
  serverUrl?: string;
}

type RouteRegistry = Readonly<Record<string, Readonly<Record<string, RouteDef>>>>;

export function buildOpenApiDocument(registry: RouteRegistry, options: OpenApiOptions) {
  const paths: Record<string, Record<string, ReturnType<typeof operation>>> = {};
  for (const [tag, group] of Object.entries(registry)) {
    for (const [name, route] of Object.entries(group)) {
      // Nest/MSW-এর ":id" → OpenAPI-র "{id}"
      const path = route.path.replace(/:(\w+)/g, '{$1}');
      paths[path] = { ...paths[path], [route.method.toLowerCase()]: operation(tag, name, route) };
    }
  }

  return {
    openapi: '3.1.0',
    info: { title: 'Omnivo API', version: options.version },
    ...(options.serverUrl !== undefined && { servers: [{ url: options.serverUrl }] }),
    tags: Object.keys(registry).map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        // The header's name is written out, not imported from storefront.ts: this file knows only
        // routes, and openapi.spec.ts checks that the two names agree
        shopKey: { type: 'apiKey', in: 'header', name: 'x-shop-key' },
        staffBearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: { Problem: jsonSchema(problemSchema, 'output') },
      responses: {
        Problem: {
          description: 'Error, as RFC 9457 problem details',
          content: {
            'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } },
          },
        },
      },
    },
  };
}

export type OpenApiDocument = ReturnType<typeof buildOpenApiDocument>;
