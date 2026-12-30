import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { chatConversationPageSchema } from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, testConfig } from '../../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import { insertedId, launchShop, tenantIdOf } from '../../testing/storefront.js';

// Step 44a: a chat holds what a customer wrote in private, so no other workspace and no shop page
// may ever read one
const DENIED = '42501'; // insufficient_privilege (no grant, or a row RLS refuses)
const TABLES = [
  'chat_channels',
  'chat_conversations',
  'chat_messages',
  // Step 44b: a draft holds a name, a phone number and an address
  'chat_order_drafts',
  'chat_assistant_runs',
] as const;

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let superuser: postgres.Sql;
let appRole: postgres.Sql;
let acme: SignedIn;
let sunan: SignedIn;
let acmeId: string;
let sunanId: string;
let acmeChat: string;
let acmeChannel: string;

async function as<T>(
  role: 'omnivo_app' | 'omnivo_public' | 'omnivo_shop',
  tenant: string | null,
  run: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T | { failed: string }> {
  try {
    // begin() types its answer as the rows of a query; `run` answers rows already
    return (await appRole.begin(async (tx) => {
      if (tenant !== null) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
      if (role !== 'omnivo_app') await tx.unsafe(`SET LOCAL ROLE ${role}`);
      return run(tx);
    })) as T;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return { failed: error.code };
    throw error;
  }
}

async function chatRows(tenantId: string, bot: string) {
  const [channel] = await superuser<{ id: string }[]>`
    INSERT INTO chat_channels (id, tenant_id, provider, external_id, name, username,
      token_sealed, key_version, webhook_secret_hash, connected_at)
    VALUES (gen_random_uuid(), ${tenantId}, 'telegram', ${bot}, 'Bot', ${`bot_${bot}`},
      decode(repeat('ab', 40), 'hex'), 1, ${bot.padEnd(64, '0')}, now())
    RETURNING id::text`;
  if (channel === undefined) throw new Error('no channel');
  const [chat] = await superuser<{ id: string }[]>`
    INSERT INTO chat_conversations (id, tenant_id, channel_id, external_chat_id, contact_name,
      last_message_at, last_message_direction, last_message_kind, last_message_text)
    VALUES (gen_random_uuid(), ${tenantId}, ${channel.id}, '1', ${`Customer of ${bot}`}, now(),
      'in', 'text', 'Hello')
    RETURNING id::text`;
  if (chat === undefined) throw new Error('no chat');
  await superuser`
    INSERT INTO chat_messages (id, tenant_id, conversation_id, direction, author, kind, text,
      status, external_id, provider_at)
    VALUES (gen_random_uuid(), ${tenantId}, ${chat.id}, 'in', 'customer', 'text', 'Hello',
      'received', '1', now())`;
  await superuser`
    INSERT INTO chat_order_drafts (id, tenant_id, conversation_id, lines, name)
    VALUES (gen_random_uuid(), ${tenantId}, ${chat.id}, '[]', ${`Customer of ${bot}`})`;
  await superuser`
    INSERT INTO chat_assistant_runs (id, tenant_id, conversation_id, model, outcome, steps,
      input_tokens, cache_read_tokens, cache_write_tokens, output_tokens)
    VALUES (gen_random_uuid(), ${tenantId}, ${chat.id}, 'fake', 'answered', 1, 1, 0, 0, 1)`;
  return { channel: channel.id, chat: chat.id };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  superuser = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  appRole = postgres(pg.appUrl, { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  const make = (workspaceSlug: string, fullName: string) =>
    signUp(app, {
      companyName: workspaceSlug,
      workspaceSlug,
      fullName,
      email: `owner@${workspaceSlug}.test`,
      password: `${workspaceSlug}-secret-2026`,
    });
  acme = await make('acme', 'Abdul Karim');
  sunan = await make('sunan', 'Sadia Sunan');
  acmeId = await tenantIdOf(superuser, 'acme');
  sunanId = await tenantIdOf(superuser, 'sunan');
  ({ chat: acmeChat, channel: acmeChannel } = await chatRows(acmeId, '111'));
  await chatRows(sunanId, '222');
}, 180_000);

afterAll(async () => {
  await Promise.all([superuser.end(), appRole.end()]);
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the tables', () => {
  it.each(TABLES)('%s shows a workspace its own rows, and none without one', async (table) => {
    const seen = (tx: postgres.TransactionSql) =>
      tx<{ tenant: string }[]>`SELECT tenant_id::text AS tenant FROM ${tx(table)}`;
    expect(await as('omnivo_app', acmeId, seen)).toEqual([{ tenant: acmeId }]);
    expect(await as('omnivo_app', null, seen)).toEqual([]);
  });

  // `*`, not 1: since step 45 the two roles may read six named columns of chat_channels (below)
  it.each(TABLES)('%s is closed to the shop’s two roles', async (table) => {
    const seen = (tx: postgres.TransactionSql) => tx`SELECT * FROM ${tx(table)}`;
    expect(await as('omnivo_public', acmeId, seen)).toEqual({ failed: DENIED });
    expect(await as('omnivo_shop', acmeId, seen)).toEqual({ failed: DENIED });
  });

  it("refuses a row in another workspace's name", async () => {
    const stolen = await as(
      'omnivo_app',
      sunanId,
      (tx) => tx`
        INSERT INTO chat_messages (id, tenant_id, conversation_id, direction, author, kind, text,
          status, external_id, provider_at)
        VALUES (gen_random_uuid(), ${acmeId}, ${acmeChat}, 'in', 'customer', 'text', 'x',
          'received', '9', now())`,
    );
    expect(stolen).toEqual({ failed: DENIED });
  });

  it('answers the webhook’s question for one known id only, and only to the API', async () => {
    const ask = (id: string) => (tx: postgres.TransactionSql) =>
      tx<{ tenant: string }[]>`
        SELECT tenant_id::text AS tenant FROM chat_channel_for_webhook(${id}, 'telegram')`;
    expect(await as('omnivo_app', null, ask(acmeChannel))).toEqual([{ tenant: acmeId }]);
    expect(await as('omnivo_app', null, ask(acmeChat))).toEqual([]);
    expect(await as('omnivo_public', null, ask(acmeChannel))).toEqual({ failed: DENIED });
    expect(await as('omnivo_shop', null, ask(acmeChannel))).toEqual({ failed: DENIED });
  });
});

// Step 45: the shop links to its own bot
describe('the bot, as the shop reads it', () => {
  const ROLES = ['omnivo_public', 'omnivo_shop'] as const;
  const bots = (tx: postgres.TransactionSql) =>
    tx<{ username: string }[]>`SELECT username FROM chat_channels`;
  const ACME_BOT = [{ username: 'bot_111' }];

  beforeAll(async () => {
    // Both owners ticked the button, and only Acme's shop is open
    await superuser`UPDATE chat_channels SET shop_button = true`;
    const warehouseId = insertedId(
      await superuser`SELECT id::text FROM warehouses WHERE tenant_id = ${acmeId} LIMIT 1`,
    );
    await launchShop(superuser, { tenantId: acmeId, subdomain: 'acme', name: 'Acme', warehouseId });
  });

  it('shows an open shop its own bot, and never another workspace’s', async () => {
    for (const role of ROLES) {
      expect(await as(role, acmeId, bots)).toEqual(ACME_BOT);
      expect(await as(role, sunanId, bots)).toEqual([]);
      expect(await as(role, null, bots)).toEqual([]);
    }
  });

  it.each([
    'token_sealed',
    'webhook_secret_hash',
    'greeting',
    'assistant_notes',
    'external_id',
    'name',
  ])('never shows the shop %s', async (column) => {
    const read = (tx: postgres.TransactionSql) => tx`SELECT ${tx(column)} FROM chat_channels`;
    for (const role of ROLES) expect(await as(role, acmeId, read)).toEqual({ failed: DENIED });
  });

  it('shows no bot that is not ticked, or is dead', async () => {
    const set = (values: { shop_button?: boolean; problem?: string | null }) =>
      superuser`UPDATE chat_channels SET ${superuser(values)} WHERE tenant_id = ${acmeId}`;
    const seen = () => as('omnivo_public', acmeId, bots);
    await set({ shop_button: false });
    expect(await seen()).toEqual([]);
    await set({ shop_button: true });
    for (const problem of ['rejected', 'webhook_taken']) {
      await set({ problem });
      expect(await seen(), problem).toEqual([]);
    }
    for (const problem of ['unreachable', 'webhook_failing', null]) {
      await set({ problem });
      expect(await seen(), String(problem)).toEqual(ACME_BOT);
    }
  });

  it('never lets the shop change it', async () => {
    const write = (tx: postgres.TransactionSql) => tx`UPDATE chat_channels SET shop_button = false`;
    for (const role of ROLES) expect(await as(role, acmeId, write)).toEqual({ failed: DENIED });
  });

  it('never lets another workspace tick it', async () => {
    const answer = await app.inject({
      method: 'PUT',
      url: `/storefront/chat-channel/${acmeChannel}`,
      headers: bearer(sunan.accessToken),
      payload: { greeting: null, shopButton: false, version: 1 },
    });
    expect(answer.statusCode).toBe(404);
  });
});

describe('the routes', () => {
  // Step 44b
  it('never turns another workspace’s AI on', async () => {
    const answer = await app.inject({
      method: 'PUT',
      url: `/storefront/chat-channel/${acmeChannel}/assistant`,
      headers: bearer(sunan.accessToken),
      payload: { on: true, notes: null, version: 1 },
    });
    expect(answer.statusCode).toBe(404);
  });

  const get = (url: string, who: SignedIn) =>
    app.inject({ method: 'GET', url, headers: bearer(who.accessToken) });

  it('lists only the workspace’s own chats', async () => {
    const list = await get('/storefront/chats?view=open', acme);
    expect(chatConversationPageSchema.parse(list.json()).items.map(({ id }) => id)).toEqual([
      acmeChat,
    ]);
  });

  it('answers 404 for another workspace’s chat, on every route', async () => {
    const post = (path: string, payload: object) =>
      app.inject({
        method: 'POST',
        url: `/storefront/chats/${acmeChat}${path}`,
        headers: bearer(sunan.accessToken),
        payload,
      });
    const answers = await Promise.all([
      get(`/storefront/chats/${acmeChat}`, sunan),
      get(`/storefront/chats/${acmeChat}/messages`, sunan),
      post('/messages', { clientKey: '7f1b9a52-6f0e-4c52-9f8e-1f2f8f6b7c11', text: 'Hi' }),
      post('/assign', { to: 'me' }),
      post('/status', { status: 'closed' }),
    ]);
    expect(answers.map((res) => res.statusCode)).toEqual([404, 404, 404, 404, 404]);
  });
});
