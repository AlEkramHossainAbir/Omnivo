import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { SignUpInput } from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, sessionOf, signUp } from '../testing/http.js';
import { joinWithoutRoles } from '../testing/workspace.js';

// Step 41 (U1, U2): every token AuthService makes marks its workspace as used, at most once an
// hour, and only that workspace. The cleanup job (workspace-cleanup.ts) reads nothing else, so a
// write that goes missing here is a workspace deleted while people use it.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// Moves the clock back and reads the column from outside the API
let superuser: postgres.Sql;

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  superuser = postgres(pg.superuserUrl, { max: 1 });
}, 120_000);

afterAll(async () => {
  await superuser.end();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

function owner(slug: string): SignUpInput {
  return {
    companyName: `${slug} Ltd.`,
    workspaceSlug: slug,
    fullName: 'Sumi Akter',
    email: `sumi@${slug}.com`,
    password: 'correct horse battery staple',
  };
}

// As if nobody had used it for `hours`
async function ageWorkspace(slug: string, hours: number): Promise<void> {
  // In minutes: make_interval takes whole numbers, and a test needs half an hour
  await superuser`
    UPDATE tenants SET last_active_at = now() - make_interval(mins => ${Math.round(hours * 60)})
    WHERE slug = ${slug}`;
}

async function lastActiveOf(slug: string): Promise<Date> {
  const [row] = await superuser<{ at: Date }[]>`
    SELECT last_active_at AS at FROM tenants WHERE slug = ${slug}`;
  if (row === undefined) throw new Error(`no workspace ${slug}`);
  return row.at;
}

// Within a minute of now: the write uses the database's clock
function isNow(at: Date): boolean {
  return Math.abs(Date.now() - at.getTime()) < 60_000;
}

function refresh(refreshToken: string) {
  return app.inject({ method: 'POST', url: '/auth/refresh', cookies: { omnivo_rt: refreshToken } });
}

describe('workspace activity', () => {
  it('marks the workspace used at sign-in, at refresh and on the email link', async () => {
    const input = owner('activity-signin');
    // The sign-up's email link gives the first token
    const session = await signUp(app, input);
    expect(isNow(await lastActiveOf(input.workspaceSlug))).toBe(true);

    await ageWorkspace(input.workspaceSlug, 48);
    const refreshed = await refresh(session.refreshToken);
    expect(refreshed.statusCode).toBe(200);
    expect(isNow(await lastActiveOf(input.workspaceSlug))).toBe(true);

    await ageWorkspace(input.workspaceSlug, 48);
    await logIn(app, { email: input.email, password: input.password, keepSignedIn: true });
    expect(isNow(await lastActiveOf(input.workspaceSlug))).toBe(true);
  });

  it('writes at most once an hour', async () => {
    const input = owner('activity-hourly');
    const session = await signUp(app, input);
    // 30 minutes ago: inside the hour, so a refresh leaves it as it is
    await ageWorkspace(input.workspaceSlug, 0.5);
    const before = await lastActiveOf(input.workspaceSlug);
    expect((await refresh(session.refreshToken)).statusCode).toBe(200);
    expect((await lastActiveOf(input.workspaceSlug)).getTime()).toBe(before.getTime());
  });

  it('counts nothing for a refresh that is refused', async () => {
    const input = owner('activity-refused');
    const session = await signUp(app, input);
    await ageWorkspace(input.workspaceSlug, 48);
    const before = await lastActiveOf(input.workspaceSlug);
    // The membership removed: the next refresh is access_revoked
    await superuser`
      UPDATE memberships SET deleted_at = now()
      WHERE tenant_id = (SELECT id FROM tenants WHERE slug = ${input.workspaceSlug})`;
    const refused = await refresh(session.refreshToken);
    expect(refused.statusCode).toBe(401);
    expect(refused.json()).toMatchObject({ code: 'access_revoked' });
    expect((await lastActiveOf(input.workspaceSlug)).getTime()).toBe(before.getTime());
  });

  it('marks only the workspace the token is for', async () => {
    const first = owner('activity-first');
    const second = owner('activity-second');
    await signUp(app, first);
    await signUp(app, second);
    // The first owner is also a member of the second workspace
    await joinWithoutRoles(pg.superuserUrl, {
      email: first.email,
      workspace: second.workspaceSlug,
    });
    await ageWorkspace(first.workspaceSlug, 48);
    await ageWorkspace(second.workspaceSlug, 48);
    const secondBefore = await lastActiveOf(second.workspaceSlug);

    const session = await logIn(app, {
      email: first.email,
      password: first.password,
      keepSignedIn: true,
      workspace: first.workspaceSlug,
    });
    expect(isNow(await lastActiveOf(first.workspaceSlug))).toBe(true);
    expect((await lastActiveOf(second.workspaceSlug)).getTime()).toBe(secondBefore.getTime());

    // The switch into the second one marks it
    const [target] = await superuser<{ id: string }[]>`
      SELECT id FROM tenants WHERE slug = ${second.workspaceSlug}`;
    const switched = await app.inject({
      method: 'POST',
      url: '/auth/switch-tenant',
      headers: bearer(session.accessToken),
      cookies: { omnivo_rt: session.refreshToken },
      payload: { tenantId: target?.id },
    });
    expect(switched.statusCode).toBe(200);
    sessionOf(switched);
    expect(isNow(await lastActiveOf(second.workspaceSlug))).toBe(true);
  });
});
