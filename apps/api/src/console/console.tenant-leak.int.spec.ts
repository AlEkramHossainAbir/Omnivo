import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  billingQuoteSchema,
  consoleCouponRoutes,
  consolePaymentRoutes,
  consolePaymentSchema,
  consoleWorkspacePageSchema,
  consoleWorkspaceRoutes,
  consoleWorkspaceSchema,
  platformDayOf,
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

// Step 24d (D4, D7, D10): what the console may and may not reach. A workspace's member never
// reaches a console route; the console's answers carry only what D4 lists (no address, no phone, no
// books); the team's notes and the reminders' rows are closed to the roles the workspaces' routes
// and the shop run as (0100); and a member's own view of a bank transfer shows none of what only
// the team sees.

const DENIED = '42501'; // insufficient_privilege

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let superuser: postgres.Sql;
// The API's own login, as the leak tests of the platform's tables use it (platform-grants)
let appRole: postgres.Sql;
let finance: Send;
let farhana: SignedIn;
let tenantId: string;
let paymentId: string;

// The SQLSTATE a statement fails with, or null when it ran. As omnivo_app inside Rahman's tenant
// context unless a role is named; each statement in its own transaction
async function failureOf(
  run: (sql: postgres.TransactionSql) => Promise<unknown>,
  role?: 'omnivo_platform' | 'omnivo_public' | 'omnivo_shop',
) {
  try {
    await appRole.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      // The role name is one of the three above, never a value from outside the test
      if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
      await run(tx);
    });
    return null;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return error.code;
    throw error;
  }
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  superuser = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  appRole = postgres(pg.appUrl, { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  await publishTestRelease(superuser);
  finance = sender(
    app,
    (
      await staffMember(app, superuser, {
        email: 'jamil@omnivosoft.com',
        fullName: 'Jamil Hossain',
        role: 'finance',
      })
    ).token,
  );
  farhana = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Gazipur-knit-2026',
  });
  tenantId = await tenantIdOf(superuser, 'rahman');
  // The company's own details, which the console must never show
  await superuser`
    UPDATE tenant_settings SET legal_name = 'Rahman Garments Ltd.', phone = '+8801711000000'
    WHERE tenant_id = ${tenantId}`;

  // A bank transfer with the team's note, and the reminder row the job would write
  const choice = { planCode: 'growth', interval: 'month', addons: [] };
  const quote = await answered(
    finance('POST', `/admin/workspaces/${tenantId}/bank-transfers/quote`, choice),
    200,
    billingQuoteSchema,
  );
  const payment = await answered(
    finance('POST', `/admin/workspaces/${tenantId}/bank-transfers`, {
      ...choice,
      total: quote.total,
      receivedOn: platformDayOf(new Date()),
      bankReference: 'DBBL-FT-2612030042',
      note: 'Owner promised the rest by Friday',
    }),
    201,
    consolePaymentSchema,
  );
  paymentId = payment.id;
  await superuser`
    INSERT INTO subscription_reminders (tenant_id, kind, ends_at, day)
    SELECT tenant_id, 'before_end', access_ends_at, 7 FROM tenant_subscriptions
    WHERE tenant_id = ${tenantId}`;
}, 240_000);

afterAll(async () => {
  await app.close();
  await appRole.end();
  await superuser.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the console’s routes', () => {
  it('never answer a workspace member’s token', async () => {
    const routes = [
      ...Object.values(consoleWorkspaceRoutes),
      ...Object.values(consolePaymentRoutes),
      ...Object.values(consoleCouponRoutes),
    ];
    for (const route of routes) {
      // The member's own workspace in the address: still not theirs to read here
      const url = route.path.replace(':tenantId', tenantId).replaceAll(/:[A-Za-z]+/g, paymentId);
      const problem = await refused(
        app.inject({
          method: route.method,
          url,
          headers: bearer(farhana.accessToken),
          ...(route.method !== 'GET' && { payload: {} }),
        }),
        401,
      );
      expect(problem.code, `${route.method} ${route.path}`).toBe('staff_only');
    }
  });

  it('answer with what D4 lists and nothing more of the workspace', async () => {
    const res = await finance('GET', `/admin/workspaces/${tenantId}`);
    expect(res.statusCode, res.body).toBe(200);
    // The raw answer's keys, not the parsed one's: zod would drop a key the schema does not name
    const body: unknown = res.json();
    expect(keysOf(body)).toEqual(keysOf(consoleWorkspaceSchema.parse(body)));
    expect(keysOf(body)).toEqual([
      'createdAt',
      // Step 41 (41.5): the cleanup's open warning, its three dates only
      'deletionNotice',
      // Step 29e (F1): the shop's design and the designs granted, nothing else of the shop
      'designs',
      'id',
      'name',
      'owners',
      'serverTime',
      'subdomain',
      'subscription',
      'timeZone',
      'usage',
    ]);
    expect(keysOf(z.object({ designs: z.unknown() }).parse(body).designs)).toEqual([
      'granted',
      'shop',
    ]);
    // The company's own details are the workspace's data
    expect(res.body).not.toContain('Rahman Garments Ltd.');
    expect(res.body).not.toContain('+8801711000000');

    const list = await finance('GET', '/admin/workspaces');
    const raw = z.object({ items: z.array(z.unknown()) }).parse(list.json());
    const page = consoleWorkspacePageSchema.parse(list.json());
    expect(keysOf(raw.items[0])).toEqual(keysOf(page.items[0]));
    expect(list.body).not.toContain('Rahman Garments Ltd.');
  });
});

// An object's keys, sorted
function keysOf(value: unknown): string[] {
  return Object.keys(z.record(z.string(), z.unknown()).parse(value)).toSorted();
}

describe('a member’s own view of a bank transfer', () => {
  it('shows none of the team’s notes, the bank reference or who typed it', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/billing/payments/${paymentId}`,
      headers: bearer(farhana.accessToken),
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain('Owner promised the rest by Friday');
    expect(res.body).not.toContain('DBBL-FT-2612030042');
    expect(res.body).not.toContain('Jamil Hossain');
    expect(keysOf(res.json())).not.toContain('notes');
  });
});

describe('the console’s own tables (0100)', () => {
  it('are closed to the workspaces’ role, the shop’s roles, in the workspace’s own context', async () => {
    for (const role of [undefined, 'omnivo_public', 'omnivo_shop'] as const) {
      const label = role ?? 'omnivo_app';
      expect(
        await failureOf((tx) => tx`SELECT text FROM subscription_payment_notes`, role),
        label,
      ).toBe(DENIED);
      expect(await failureOf((tx) => tx`SELECT day FROM subscription_reminders`, role), label).toBe(
        DENIED,
      );
      expect(
        await failureOf((tx) => tx`SELECT user_id FROM platform_workspace_owners`, role),
        label,
      ).toBe(DENIED);
      expect(
        await failureOf(
          (tx) => tx`SELECT * FROM platform_workspace_usage(${tenantId}::uuid)`,
          role,
        ),
        label,
      ).toBe(DENIED);
    }
  });

  it('let the platform add notes and reminders, but never change or delete one', async () => {
    const platform = 'omnivo_platform';
    expect(
      await failureOf((tx) => tx`SELECT text FROM subscription_payment_notes`, platform),
    ).toBeNull();
    expect(
      await failureOf((tx) => tx`UPDATE subscription_payment_notes SET text = 'Changed'`, platform),
    ).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM subscription_payment_notes`, platform)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`UPDATE subscription_reminders SET day = 3`, platform)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`DELETE FROM subscription_reminders`, platform)).toBe(DENIED);
    // The bank's reference is part of what the workspace paid (0100's guard; no grant either)
    expect(
      await failureOf(
        (tx) => tx`UPDATE subscription_payments SET bank_reference = 'X' WHERE id = ${paymentId}`,
        platform,
      ),
    ).toBe(DENIED);
    // Nothing above went through: the note and the row are as they were
    const notes = await superuser`SELECT text FROM subscription_payment_notes`;
    expect(notes.map((note) => note.text as string)).toEqual(['Owner promised the rest by Friday']);
    expect(await superuser`SELECT 1 FROM subscription_reminders`).toHaveLength(1);
  });

  it('give the platform no other column of a workspace', async () => {
    const platform = 'omnivo_platform';
    expect(await failureOf((tx) => tx`SELECT legal_name FROM tenant_settings`, platform)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`SELECT timezone FROM tenant_settings`, platform)).toBeNull();
    // The made-up id finds nothing, but the function may run
    expect(
      await failureOf(
        (tx) => tx`SELECT * FROM platform_workspace_usage(${randomUUID()}::uuid)`,
        platform,
      ),
    ).toBeNull();
  });

  // Step 31a: 0113's grants show the People page's columns and nothing else, and the view of a
  // person's workspaces is the platform's alone. A later migration that widens them fails here
  it('give the People page only its own columns', async () => {
    const platform = 'omnivo_platform';
    expect(
      await failureOf((tx) => tx`SELECT email_verified, disabled_at FROM users`, platform),
    ).toBeNull();
    expect(await failureOf((tx) => tx`SELECT image FROM users`, platform)).toBe(DENIED);
    expect(await failureOf((tx) => tx`SELECT token FROM sessions`, platform)).toBe(DENIED);
    expect(await failureOf((tx) => tx`SELECT token_hash FROM email_verifications`, platform)).toBe(
      DENIED,
    );
    expect(
      await failureOf((tx) => tx`SELECT * FROM platform_person_workspaces`, platform),
    ).toBeNull();
    expect(await failureOf((tx) => tx`SELECT * FROM platform_person_workspaces`)).toBe(DENIED);
  });
});

describe('the delete functions (0123)', () => {
  it('are closed to the workspaces’ role and the shop’s roles, and the workspace stays', async () => {
    const [owner] = z
      .array(z.object({ id: z.string() }))
      .parse(
        await superuser`SELECT user_id::text AS id FROM memberships WHERE tenant_id = ${tenantId} LIMIT 1`,
      );
    const userId = owner?.id ?? '';
    for (const role of [undefined, 'omnivo_public', 'omnivo_shop'] as const) {
      const label = role ?? 'omnivo_app';
      for (const call of [
        (tx: postgres.TransactionSql) => tx`SELECT platform_delete_workspace(${tenantId}::uuid)`,
        (tx: postgres.TransactionSql) => tx`SELECT platform_delete_user(${userId}::uuid)`,
        (tx: postgres.TransactionSql) => tx`SELECT platform_workspace_contents(${tenantId}::uuid)`,
        (tx: postgres.TransactionSql) =>
          tx`SELECT platform_person_delete_blockers(${userId}::uuid, ${tenantId}::uuid)`,
        (tx: postgres.TransactionSql) =>
          tx`SELECT platform_workspace_delete_blockers(${tenantId}::uuid)`,
      ]) {
        expect(await failureOf(call, role), label).toBe(DENIED);
      }
    }
    const [left] = z
      .array(z.object({ n: z.number() }))
      .parse(await superuser`SELECT count(*)::int AS n FROM tenants WHERE id = ${tenantId}`);
    expect(left?.n).toBe(1);
  });
});

// Step 41 (0126): the cleanup's warnings are the platform's alone. A workspace's own code never
// reads or writes that it was warned, and the platform may only close a warning, once
describe('the cleanup’s warnings (0126)', () => {
  it('are closed to the workspaces’ role and the shop’s roles', async () => {
    for (const role of [undefined, 'omnivo_public', 'omnivo_shop'] as const) {
      const label = role ?? 'omnivo_app';
      expect(
        await failureOf((tx) => tx`SELECT id FROM workspace_deletion_notices`, role),
        label,
      ).toBe(DENIED);
      expect(
        await failureOf(
          (tx) => tx`
            INSERT INTO workspace_deletion_notices (id, tenant_id, last_active_at, deletes_at)
            VALUES (gen_random_uuid(), ${tenantId}, now() - interval '100 days', now() + interval '7 days')`,
          role,
        ),
        label,
      ).toBe(DENIED);
      expect(
        await failureOf((tx) => tx`SELECT platform_workspace_people(${tenantId}::uuid)`, role),
        label,
      ).toBe(DENIED);
    }
    // Writing the column the job reads is the app's (workspace-activity.ts); reading it is not
    // a secret of the workspace's own
    expect(
      await failureOf((tx) => tx`UPDATE tenants SET last_active_at = now() WHERE id = ${tenantId}`),
    ).toBeNull();
  });

  it('let the platform close a warning once, and change nothing else', async () => {
    const platform = 'omnivo_platform';
    const [notice] = z.array(z.object({ id: z.string() })).parse(
      await superuser`
        INSERT INTO workspace_deletion_notices (id, tenant_id, last_active_at, warned_at, deletes_at)
        VALUES (gen_random_uuid(), ${tenantId}, now() - interval '100 days', now(), now() + interval '7 days')
        RETURNING id::text`,
    );
    const id = notice?.id ?? '';
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE workspace_deletion_notices SET deletes_at = now() + interval '1 day' WHERE id = ${id}`,
        platform,
      ),
    ).toBe(DENIED);
    expect(
      await failureOf(
        (tx) => tx`DELETE FROM workspace_deletion_notices WHERE id = ${id}`,
        platform,
      ),
    ).toBe(DENIED);
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE workspace_deletion_notices SET closed_at = now(), closed_reason = 'used' WHERE id = ${id}`,
        platform,
      ),
    ).toBeNull();
    // Closed once: the trigger refuses opening or changing it again
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE workspace_deletion_notices SET closed_reason = 'blocked' WHERE id = ${id}`,
        platform,
      ),
    ).toBe('23514');
    expect(
      await failureOf((tx) => tx`SELECT platform_workspace_people(${tenantId}::uuid)`, platform),
    ).toBeNull();
  });
});
