import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type ConsoleWorkspace,
  consoleWorkspaceSchema,
  problemSchema,
  storefrontDesignChoiceSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createTestApp, testConfig } from '../testing/app.js';
import {
  answered,
  publishTestRelease,
  refused,
  type Send,
  sender,
  staffMember,
} from '../testing/console.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { tenantIdOf } from '../testing/storefront.js';

// Step 29e (F1): the console's Shop designs card. Grant and revoke as the team does it, who may
// do it, the platform's log, the refusal while the shop draws the design, and the race between a
// revoke and the owner's switch. Sunan Mart has set its shop up; Rahman Garments has not. The
// describes run in order and build on each other.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let sql: postgres.Sql;
const as = {} as Record<'superAdmin' | 'catalog' | 'support', Send>;
let nadiaId: string;
let sadia: SignedIn;
let farhana: SignedIn;
let sunanId: string;
let rahmanId: string;

const grantOf = (tenantId: string, design: string, send: Send = as.superAdmin) =>
  send('POST', `/admin/workspaces/${tenantId}/designs/grant`, { design });
const revokeOf = (tenantId: string, design: string, send: Send = as.superAdmin) =>
  send('POST', `/admin/workspaces/${tenantId}/designs/revoke`, { design });

async function page(tenantId: string): Promise<ConsoleWorkspace> {
  return answered(as.support('GET', `/admin/workspaces/${tenantId}`), 200, consoleWorkspaceSchema);
}

// The owner's own Design card and switch (29e.3's routes, as the ERP sends them)
function asSadia(method: 'GET' | 'PUT', payload?: object) {
  return app.inject({
    method,
    url: '/storefront/design',
    headers: bearer(sadia.accessToken),
    ...(payload && { payload }),
  });
}

async function switchTo(design: 'classic' | 'bento') {
  const card = storefrontDesignChoiceSchema.parse((await asSadia('GET')).json());
  return asSadia('PUT', { design, version: card.version, useDesignColors: false });
}

// The platform's log rows of one action for Sunan, oldest first
async function platformRows(action: string) {
  return z.array(z.object({ actor: z.string().nullable(), changes: z.unknown() })).parse(
    await sql`
        SELECT actor_user_id::text AS actor, payload->'changes' AS changes
        FROM platform_audit_logs WHERE workspace_id = ${sunanId} AND action = ${action}
        ORDER BY created_at, id`,
  );
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  await publishTestRelease(sql);

  const people = [
    ['superAdmin', 'nadia@omnivosoft.com', 'Nadia Islam', 'super_admin'],
    ['catalog', 'rafi@omnivosoft.com', 'Rafi Ahmed', 'catalog_manager'],
    ['support', 'sumi@omnivosoft.com', 'Sumi Akter', 'support'],
  ] as const;
  for (const [key, email, fullName, role] of people) {
    const made = await staffMember(app, sql, { email, fullName, role });
    as[key] = sender(app, made.token);
    if (key === 'superAdmin') nadiaId = made.userId;
  }

  sadia = await signUp(app, {
    companyName: 'Sunan Mart',
    workspaceSlug: 'sunan',
    fullName: 'Sadia Sunan',
    email: 'sadia@sunanmart.com',
    password: 'Sunan-mart-2026',
  });
  sunanId = await tenantIdOf(sql, 'sunan');
  // Set up, not launched: what the console's card cares about is that a design is drawn
  await sql`
    INSERT INTO storefront_settings (tenant_id, subdomain, name, hotline, address, delivery_zones)
    VALUES (${sunanId}, 'sunan', 'Sunan Mart', '09612-111111', 'Dhanmondi 27, Dhaka',
      ${sql.json([{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '60' }])})`;

  farhana = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Rahman-garments-2026',
  });
  rahmanId = await tenantIdOf(sql, 'rahman');
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the Shop designs card on the workspace page', () => {
  it('names the design the shop draws, or none before the shop is set up', async () => {
    expect((await page(sunanId)).designs).toEqual({ shop: 'classic', granted: [] });
    expect((await page(rahmanId)).designs).toEqual({ shop: null, granted: [] });
  });
});

describe('who may grant', () => {
  it('is the super admin alone (platform.designs.manage)', async () => {
    for (const send of [as.support, as.catalog]) {
      const grant = await refused(grantOf(sunanId, 'bento', send), 403);
      expect(grant.code).toBe('staff_permission_missing');
      const revoke = await refused(revokeOf(sunanId, 'bento', send), 403);
      expect(revoke.code).toBe('staff_permission_missing');
    }
    // A workspace's own member has no staff token at all
    const member = await app.inject({
      method: 'POST',
      url: `/admin/workspaces/${sunanId}/designs/grant`,
      headers: bearer(sadia.accessToken),
      payload: { design: 'bento' },
    });
    expect(problemSchema.parse(member.json()).code).toBe('staff_only');
    expect(member.statusCode).toBe(401);
    expect((await page(sunanId)).designs.granted).toEqual([]);
  });

  it('refuses a public design and an unknown workspace', async () => {
    expect((await refused(grantOf(sunanId, 'classic'), 400)).fieldErrors).toEqual({
      design: ['console_design_public'],
    });
    const nobody = '0192f0c4-7b6e-7c1a-9d2e-000000000000';
    expect((await refused(grantOf(nobody, 'bento'), 404)).code).toBe('not_found');
  });
});

describe('grant', () => {
  it('lets the shop pick Bento, names who granted it, and logs it once', async () => {
    const after = await answered(grantOf(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(after.designs.shop).toBe('classic');
    // grantedAt is checked by the schema's datetime; its value is the database's clock
    expect(after.designs.granted.map(({ design, grantedBy }) => ({ design, grantedBy }))).toEqual([
      { design: 'bento', grantedBy: { id: nadiaId, fullName: 'Nadia Islam' } },
    ]);

    // The owner's card offers it at once
    const card = storefrontDesignChoiceSchema.parse((await asSadia('GET')).json());
    expect(card.designs).toEqual(['classic', 'bento']);

    // A second click: the same page, no second row and no second log line
    const again = await answered(grantOf(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(again.designs).toEqual(after.designs);
    expect(await platformRows('workspace.design_granted')).toEqual([
      { actor: nadiaId, changes: { design: { from: null, to: 'bento' } } },
    ]);
    // Never the workspace's own log: the workspace did not do this
    const [own] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_logs
      WHERE tenant_id = ${sunanId} AND action LIKE '%design%'`;
    expect(own?.n).toBe(0);
  });

  it('touches no other workspace', async () => {
    expect((await page(rahmanId)).designs.granted).toEqual([]);
    const card = await app.inject({
      method: 'GET',
      url: '/storefront/design',
      headers: bearer(farhana.accessToken),
    });
    // Rahman has no shop yet: the card says so, and never lists Sunan's grant
    expect(problemSchema.parse(card.json()).code).toBe('storefront_not_set_up');
  });

  it('leaves out a grant row naming a design this console does not know', async () => {
    await sql`
      INSERT INTO storefront_design_grants (tenant_id, design, granted_by)
      VALUES (${sunanId}, 'marble', gen_random_uuid())`;
    const designs = (await page(sunanId)).designs;
    expect(designs.granted.map((row) => row.design)).toEqual(['bento']);
    await sql`DELETE FROM storefront_design_grants WHERE design = 'marble'`;
  });
});

describe('revoke', () => {
  it('is refused while the shop draws the design, and the grant stays', async () => {
    expect((await switchTo('bento')).statusCode).toBe(200);
    expect((await page(sunanId)).designs.shop).toBe('bento');
    expect((await refused(revokeOf(sunanId, 'bento'), 409)).code).toBe('console_design_in_use');
    expect((await page(sunanId)).designs.granted.map((row) => row.design)).toEqual(['bento']);
    expect(await platformRows('workspace.design_revoked')).toEqual([]);
  });

  it('keeps the trigger as the net under the check', async () => {
    // The DELETE the service would make, as its role, with the check skipped
    const failure = await sql
      .begin(async (tx) => {
        await tx`SET LOCAL ROLE omnivo_platform`;
        await tx`DELETE FROM storefront_design_grants WHERE tenant_id = ${sunanId}`;
      })
      .then(
        () => null,
        (error: unknown) =>
          error instanceof postgres.PostgresError ? [error.code, error.constraint_name] : error,
      );
    expect(failure).toEqual(['23514', 'storefront_design_grants_in_use']);
  });

  it('takes the design back once the shop left it, and logs it once', async () => {
    expect((await switchTo('classic')).statusCode).toBe(200);
    const after = await answered(revokeOf(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(after.designs).toEqual({ shop: 'classic', granted: [] });
    // A second click is not an error, and logs nothing
    await answered(revokeOf(sunanId, 'bento'), 200, consoleWorkspaceSchema);
    expect(await platformRows('workspace.design_revoked')).toEqual([
      { actor: nadiaId, changes: { design: { from: 'bento', to: null } } },
    ]);
    // The owner can't switch to it any more
    const refusedSwitch = await switchTo('bento');
    expect(refusedSwitch.statusCode).toBe(403);
    expect(problemSchema.parse(refusedSwitch.json()).code).toBe('storefront_design_not_granted');
  });
});

describe('a revoke and a switch at the same moment', () => {
  it('never leaves a shop drawing a design it has no grant for', async () => {
    for (let round = 0; round < 6; round += 1) {
      await answered(grantOf(sunanId, 'bento'), 200, consoleWorkspaceSchema);
      const [switched, revoked] = await Promise.all([
        switchTo('bento'),
        revokeOf(sunanId, 'bento'),
      ]);
      // One of the two wins, never both: the switch with the grant still there and the revoke
      // refused, or the revoke and then the switch refused
      const outcome = [switched.statusCode, revoked.statusCode];
      expect([
        [200, 409],
        [403, 200],
      ]).toContainEqual(outcome);
      const [row] = await sql<{ design: string; granted: boolean }[]>`
        SELECT s.design, EXISTS (
          SELECT 1 FROM storefront_design_grants g
          WHERE g.tenant_id = s.tenant_id AND g.design = s.design) AS granted
        FROM storefront_settings s WHERE s.tenant_id = ${sunanId}`;
      expect(row?.design === 'classic' || row?.granted).toBe(true);
      // Back to the start for the next round
      if (row?.design === 'bento') expect((await switchTo('classic')).statusCode).toBe(200);
    }
  });
});
