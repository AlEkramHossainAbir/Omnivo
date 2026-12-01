import { describe, expect, it } from 'vitest';

import { buildOpenApiDocument } from './openapi.js';
import { routes } from './routes.js';
import { SHOP_KEY_HEADER } from './storefront.js';

const document = buildOpenApiDocument(routes, { version: '0.0.0' });

describe('OpenAPI document', () => {
  it('has one operation per route, named after its place in the registry', () => {
    const ids = Object.values(document.paths).flatMap((methods) =>
      Object.values(methods).map((operation) => operation.operationId),
    );
    const expected = Object.entries(routes).flatMap(([tag, group]) =>
      Object.keys(group).map((name) => `${tag}.${name}`),
    );
    expect(ids.sort()).toEqual(expected.sort());
  });

  it('describes query parameters one by one, with their defaults', () => {
    const list = document.paths['/members']?.get;
    expect(list?.parameters.map((parameter) => parameter.name)).toEqual([
      'limit',
      'cursor',
      'sort',
    ]);
    expect(list?.parameters.every((parameter) => !parameter.required)).toBe(true);
    expect(list?.security).toEqual([{ bearer: [] }]);
  });

  it('marks public routes as needing no token and documents 204 without a body', () => {
    const logout = document.paths['/auth/logout']?.post;
    expect(logout?.security).toEqual([]);
    expect(logout?.responses['204']).toEqual({ description: 'No content' });
  });

  it("marks the Admin console's routes with the staff token and the staff permission", () => {
    const publish = document.paths['/admin/plan-releases']?.post;
    expect(publish?.security).toEqual([{ staffBearer: [] }]);
    expect(publish).toMatchObject({ 'x-staff-permission': 'platform.plans.publish' });
    expect(publish).not.toHaveProperty('x-permission');
    expect(document.components.securitySchemes.staffBearer).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
    expect(document.paths['/public/v1/plans']?.get?.security).toEqual([]);
  });

  it('says in words that a staff route with no permission is open to the whole team', () => {
    // Step 23b: no x-staff-permission at all, so no tool reads "null" as a key
    const me = document.paths['/admin/me']?.get;
    expect(me?.security).toEqual([{ staffBearer: [] }]);
    expect(me).not.toHaveProperty('x-staff-permission');
    expect(me?.description).toBe('Any member of the Omnivo team.');
    expect(document.paths['/staff-auth/sign-in']?.post?.security).toEqual([]);
  });

  it("marks the shop server's routes with its key, and names the key's header", () => {
    expect(document.paths['/public/v1/orders']?.post?.security).toEqual([{ shopKey: [] }]);
    expect(document.paths['/public/v1/shop']?.get?.security).toEqual([]);
    expect(document.components.securitySchemes.shopKey).toEqual({
      type: 'apiKey',
      in: 'header',
      name: SHOP_KEY_HEADER,
    });
  });

  it('names the permission a route needs, for tools and for people', () => {
    const invite = document.paths['/invitations']?.post;
    expect(invite).toMatchObject({
      'x-permission': 'core.user.invite',
      description: 'Requires the `core.user.invite` permission.',
    });
    expect(document.paths['/roles']?.get).not.toHaveProperty('x-permission');
  });

  it('has no environment-specific server unless asked for one', () => {
    expect('servers' in document).toBe(false);
    expect(buildOpenApiDocument(routes, { version: '1', serverUrl: 'http://x' }).servers).toEqual([
      { url: 'http://x' },
    ]);
  });
});
