import { randomUUID } from 'node:crypto';

import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type ChatChannel,
  chatChannelCardSchema,
  chatChannelSchema,
  type ChatConversation,
  chatConversationPageSchema,
  chatConversationSchema,
  chatCountSchema,
  type ChatMessage,
  chatMessagePageSchema,
  chatMessageSchema,
  publicShopSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { ChatAdapter, ChatAdapters, SendAnswer } from '../../chat/chat.js';
import {
  FAKE_BLOCKED_TEXT,
  FAKE_REJECTED_BOT,
  FAKE_UNREACHABLE_BOT,
  FAKE_UNSURE_TEXT,
} from '../../chat/fake-chat.js';
import { CHATS } from '../../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../../testing/app.js';
import {
  startPostgres,
  startRedis,
  startStorage,
  type TestPostgres,
  type TestRedis,
  type TestStorage,
} from '../../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../../testing/http.js';
import { insertedId, launchShop, tenantIdOf } from '../../testing/storefront.js';
import { joinWithoutRoles } from '../../testing/workspace.js';

// Step 44a on the real stack: Postgres, Redis, MinIO, the API and the worker, with the fake chat
let pg: TestPostgres;
let redis: TestRedis;
let storage: TestStorage;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let other: SignedIn;
let channel: ChatChannel;
// The API's adapter: the test reads the secret from its setWebhook call
let secret: string;

const tokenOf = (bot: string) => `${bot}:AAabcdefghijklmnopqrstuvwxyz0123456`;
const BOT = '777000111';

function send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, who = owner) {
  return app.inject({
    method,
    url,
    headers: bearer(who.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });
}

const connect = (bot: string, greeting = '', who = owner) =>
  send('POST', '/storefront/chat-channel/telegram', { token: tokenOf(bot), greeting }, who);

function update(body: object, key: string | null = secret, id = channel.id) {
  return app.inject({
    method: 'POST',
    url: `/public/v1/chat/telegram/${id}`,
    headers: key === null ? {} : { 'x-telegram-bot-api-secret-token': key },
    payload: body,
  });
}

// A customer writes. Each test has its own chat id, so no two tests share a conversation
let messageId = 0;
async function customer(chat: number, fields: object, id = ++messageId) {
  const res = await update({
    update_id: id,
    message: {
      message_id: id,
      date: 1_798_300_000,
      chat: { id: chat, type: 'private' },
      from: { id: chat, first_name: `Customer ${String(chat)}`, username: `c${String(chat)}` },
      ...fields,
    },
  });
  expect(res.statusCode, res.body).toBe(200);
  return id;
}

async function find(chat: number): Promise<ChatConversation> {
  for (const view of ['open', 'closed']) {
    const res = await send('GET', `/storefront/chats?view=${view}&search=c${String(chat)}`);
    const [found] = chatConversationPageSchema.parse(res.json()).items;
    if (found !== undefined) return found;
  }
  throw new Error(`no conversation ${String(chat)}`);
}

async function messagesOf(id: string): Promise<ChatMessage[]> {
  const res = await send('GET', `/storefront/chats/${id}/messages`);
  return chatMessagePageSchema.parse(res.json()).items.reverse();
}

const reply = (id: string, text: string, clientKey = randomUUID(), who = owner) =>
  send('POST', `/storefront/chats/${id}/messages`, { clientKey, text }, who);

// Waits until the last message has this status
const lastIs = (id: string, status: string) =>
  eventually(async () => {
    const last = (await messagesOf(id)).at(-1);
    expect(last?.status).toBe(status);
    return last;
  });

const bells = async (id: string) =>
  z.array(z.object({ n: z.number() })).parse(
    await sql`SELECT count(*)::int AS n FROM notifications
        WHERE type = 'storefront.chat_waiting' AND params->>'id' = ${id}`,
  )[0]?.n;

beforeAll(async () => {
  [pg, redis, storage] = await Promise.all([startPostgres(), startRedis(), startStorage()]);
  const urls = { databaseUrl: pg.appUrl, redisUrl: redis.url, storageUrl: storage.url };
  app = await createTestApp(testConfig(urls));
  worker = await createTestWorker(testWorkerConfig({ ...urls, workerDatabaseUrl: pg.workerUrl }));
  sql = postgres(pg.superuserUrl, { max: 2 });
  owner = await signUp(app, {
    companyName: 'Nirvor',
    workspaceSlug: 'nirvor',
    fullName: 'Nusrat Jahan',
    email: 'nusrat@nirvor.test',
    password: 'long-enough-password',
  });
  other = await signUp(app, {
    companyName: 'Acme',
    workspaceSlug: 'acme',
    fullName: 'Karim Hossain',
    email: 'karim@acme.test',
    password: 'long-enough-password',
  });
  const hook = vi.spyOn(app.get<ChatAdapters>(CHATS).telegram, 'setWebhook');
  const res = await connect(BOT, 'Welcome to Nirvor!');
  expect(res.statusCode, res.body).toBe(201);
  channel = chatChannelSchema.parse(res.json());
  secret = hook.mock.calls[0]?.[2] ?? '';
  hook.mockRestore();
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop(), storage.container.stop()]);
});

describe('the Telegram card', () => {
  it('never answers the token, and keeps it sealed', async () => {
    const res = await send('GET', '/storefront/chat-channel');
    expect(chatChannelCardSchema.parse(res.json()).channel).toMatchObject({ connected: true });
    expect(res.body).not.toContain(tokenOf(BOT));
    const [row] = await sql`SELECT row_to_json(c)::text AS text FROM chat_channels c`;
    expect(JSON.stringify(row)).not.toContain('AAabcdef');
    const audits = await sql`SELECT payload::text AS text FROM audit_logs
      WHERE entity_type = 'chat_channel'`;
    expect(JSON.stringify(audits)).not.toContain('AAabcdef');
  });

  it('says what is wrong with a token', async () => {
    const problems = [
      [await connect('1'), 400, 'invalid_input'],
      [await connect(FAKE_REJECTED_BOT), 422, 'chat_token_rejected'],
      [await connect(FAKE_UNREACHABLE_BOT), 503, 'chat_provider_unreachable'],
      [await connect('888'.repeat(3)), 409, 'chat_channel_exists'],
    ] as const;
    for (const [res, status, code] of problems) {
      expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([status, code]);
    }
  });

  it('refuses a bot another workspace has, before it touches the bot’s webhook', async () => {
    const hook = vi.spyOn(app.get<ChatAdapters>(CHATS).telegram, 'setWebhook');
    const res = await connect(BOT, '', other);
    expect([res.statusCode, res.json<{ code: string }>().code]).toEqual([409, 'chat_bot_taken']);
    expect(hook).not.toHaveBeenCalled();
  });
});

describe('the webhook', () => {
  it('refuses a missing, a wrong and an unknown secret with one answer', async () => {
    const wrong = [
      await update({}, null),
      await update({}, 'nope'),
      await update({}, secret, randomUUID()),
    ];
    for (const res of wrong) expect(res.statusCode).toBe(401);
  });

  it('answers 200 to a body it does not know', async () => {
    expect((await update({ update_id: 1, poll: {} })).statusCode).toBe(200);
  });

  it('saves a message once, however often Telegram sends it', async () => {
    const id = await customer(1001, { text: 'Price of the face wash?' });
    await Promise.all([1, 2, 3].map(() => customer(1001, { text: 'again' }, id)));
    const chat = await find(1001);
    const texts = (await messagesOf(chat.id)).map(({ text }) => text);
    expect(texts).toEqual(['Price of the face wash?', 'Welcome to Nirvor!']);
    expect(chat).toMatchObject({ needsReply: true, status: 'open', contactName: 'Customer 1001' });
  });

  it('rings the bell once for one wait', async () => {
    await customer(1002, { text: 'Hello' });
    await customer(1002, { text: 'Anyone?' });
    const { id } = await find(1002);
    await eventually(async () => {
      expect(await bells(id)).toBe(1);
    });
    await reply(id, 'Yes!');
    await customer(1002, { text: 'Thanks' });
    await eventually(async () => {
      expect(await bells(id)).toBe(2);
    });
  });

  it('greets who pressed Start, and nobody has to answer them', async () => {
    await customer(1003, { text: '/start' });
    const chat = await find(1003);
    expect(chat.needsReply).toBe(false);
    expect(await lastIs(chat.id, 'sent')).toMatchObject({ author: 'system' });
    // Only once
    await customer(1003, { text: '/start' });
    expect(await messagesOf(chat.id)).toHaveLength(3);
  });

  it('copies a photo into our storage', async () => {
    await customer(1004, { photo: [{ file_id: 'fake_photo' }], caption: 'This one' });
    const { id } = await find(1004);
    const photo = await eventually(async () => {
      const [first] = await messagesOf(id);
      expect(first?.photo?.status).toBe('ready');
      return first?.photo;
    });
    const file = await fetch(photo?.url ?? '');
    expect(file.headers.get('content-type')).toBe('image/png');
    await customer(1004, { photo: [{ file_id: 'fake_gone' }] });
    await eventually(async () => {
      const photos = (await messagesOf(id)).flatMap((message) => message.photo ?? []);
      expect(photos.map(({ status }) => status)).toEqual(['ready', 'failed']);
    });
  });
});

describe('answering', () => {
  it('sends a reply, and takes the chat', async () => {
    await customer(2001, { text: 'Do you deliver to Sylhet?' });
    const { id } = await find(2001);
    const res = await reply(id, 'Yes, in 2 days.');
    expect(res.statusCode, res.body).toBe(201);
    expect(chatMessageSchema.parse(res.json())).toMatchObject({
      author: 'member',
      authorName: 'Nusrat Jahan',
      status: 'queued',
    });
    await lastIs(id, 'sent');
    expect(await find(2001)).toMatchObject({
      needsReply: false,
      waitingSince: null,
      assignedTo: { name: 'Nusrat Jahan' },
    });
  });

  it('makes one message of two clicks', async () => {
    await customer(2002, { text: 'Hi' });
    const { id } = await find(2002);
    const key = randomUUID();
    const both = await Promise.all([reply(id, 'Hello!', key), reply(id, 'Hello!', key)]);
    const ids = both.map((res) => chatMessageSchema.parse(res.json()).id);
    expect(ids[0]).toBe(ids[1]);
  });

  it('sends in the order it was written, though five jobs run at once', async () => {
    await customer(2003, { text: 'Tell me all' });
    const { id } = await find(2003);
    await eventually(async () => {
      expect((await messagesOf(id)).every(({ status }) => status !== 'queued')).toBe(true);
    });
    const sent: string[] = [];
    // The first ones are the slowest: without the claim the later ones would overtake them
    const slow = async (_token: string, _chat: string, text: string): Promise<SendAnswer> => {
      await new Promise((done) => setTimeout(done, 60 - Number(text) * 10));
      sent.push(text);
      return { kind: 'sent', externalId: `order-${text}` };
    };
    const adapter: ChatAdapter = worker.get<ChatAdapters>(CHATS).telegram;
    vi.spyOn(adapter, 'send').mockImplementation(slow);
    for (const text of ['1', '2', '3', '4', '5']) await reply(id, text);
    await eventually(() => {
      expect(sent).toHaveLength(5);
      return Promise.resolve();
    });
    expect(sent).toEqual(['1', '2', '3', '4', '5']);
  });

  it('never sends an unsure message again by itself, and puts the chat back in Waiting', async () => {
    await customer(2004, { text: 'Hi' });
    const { id } = await find(2004);
    const spy = vi.spyOn(worker.get<ChatAdapters>(CHATS).telegram, 'send');
    await reply(id, FAKE_UNSURE_TEXT);
    const failed = await lastIs(id, 'failed');
    expect(failed?.error).toBe('chat_send_unsure');
    expect(spy.mock.calls.filter(([, , text]) => text === FAKE_UNSURE_TEXT)).toHaveLength(1);
    expect((await find(2004)).needsReply).toBe(true);
    // A person may
    spy.mockResolvedValue({ kind: 'sent', externalId: 'again' });
    const again = await send('POST', `/storefront/chats/${id}/messages/${failed?.id ?? ''}/resend`);
    expect(again.statusCode, again.body).toBe(200);
    await lastIs(id, 'sent');
  });

  it('waits its turn after "too many messages", and gives up in the end', async () => {
    await customer(2005, { text: 'Hi' });
    const { id } = await find(2005);
    const spy = vi
      .spyOn(worker.get<ChatAdapters>(CHATS).telegram, 'send')
      .mockResolvedValueOnce({ kind: 'later' });
    await reply(id, 'One');
    await lastIs(id, 'sent');
    spy.mockResolvedValue({ kind: 'later' });
    await reply(id, 'Two');
    expect((await lastIs(id, 'failed'))?.error).toBe('chat_send_failed');
  });

  it('stops when the customer blocks the bot, and starts again when they write', async () => {
    await customer(2006, { text: 'Hi' });
    const { id } = await find(2006);
    await reply(id, FAKE_BLOCKED_TEXT);
    await lastIs(id, 'failed');
    expect(await find(2006)).toMatchObject({ blocked: true, canReply: false, needsReply: false });
    const refused = await reply(id, 'Hello?');
    expect([refused.statusCode, refused.json<{ code: string }>().code]).toEqual([
      409,
      'chat_blocked',
    ]);
    await customer(2006, { text: 'I am back' });
    expect(await find(2006)).toMatchObject({ blocked: false, canReply: true, needsReply: true });
  });

  it('closes a chat, and the next message opens it', async () => {
    await customer(2007, { text: 'Thanks' });
    const { id } = await find(2007);
    const closed = await send('POST', `/storefront/chats/${id}/status`, { status: 'closed' });
    expect(chatConversationSchema.parse(closed.json())).toMatchObject({ needsReply: false });
    await customer(2007, { text: 'One more thing' });
    expect(await find(2007)).toMatchObject({ status: 'open', needsReply: true });
  });
});

describe('a worker that died', () => {
  it('fails what it was sending as unsure, and sends the next one', async () => {
    await customer(2008, { text: 'Hi' });
    const { id } = await find(2008);
    await eventually(async () => {
      expect((await messagesOf(id)).at(-1)?.status).toBe('sent');
    });
    const [dead] = z.array(z.object({ id: z.uuid() })).parse(
      await sql`INSERT INTO chat_messages (id, tenant_id, conversation_id, direction, author, kind,
          text, status, claimed_at)
        SELECT gen_random_uuid(), tenant_id, id, 'out', 'member', 'text', 'Lost', 'sending',
          now() - interval '2 minutes'
        FROM chat_conversations WHERE id = ${id}
        RETURNING id::text`,
    );
    await reply(id, 'Next');
    await eventually(async () => {
      const all = await messagesOf(id);
      expect(all.find((message) => message.id === dead?.id)?.error).toBe('chat_send_unsure');
      expect(all.find(({ text }) => text === 'Next')?.status).toBe('sent');
    });
  });
});

describe('the list', () => {
  it('pages the waiting chats, the longest wait first, each one once', async () => {
    for (const chat of [3001, 3002, 3003]) await customer(chat, { text: 'Hello' });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const next: string = cursor === null ? '' : `&cursor=${cursor}`;
      const res = await send('GET', `/storefront/chats?view=waiting&limit=1${next}`);
      const page = chatConversationPageSchema.parse(res.json());
      seen.push(...page.items.map(({ contactName }) => contactName));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.slice(-3)).toEqual(['Customer 3001', 'Customer 3002', 'Customer 3003']);
    const count = await send('GET', '/storefront/chat-count');
    expect(chatCountSchema.parse(count.json()).waiting).toBe(seen.length);
  });

  it('is closed to a member without the permission, and empty for another workspace', async () => {
    const { id } = await find(3001);
    await joinWithoutRoles(pg.superuserUrl, { email: 'karim@acme.test', workspace: 'nirvor' });
    const guest = await logIn(app, {
      email: 'karim@acme.test',
      password: 'long-enough-password',
      workspace: 'nirvor',
      keepSignedIn: false,
    });
    expect((await send('GET', '/storefront/chats', undefined, guest)).statusCode).toBe(403);
    expect((await reply(id, 'Hi', randomUUID(), guest)).statusCode).toBe(403);
    expect((await send('GET', `/storefront/chats/${id}`, undefined, other)).statusCode).toBe(404);
    expect((await reply(id, 'Hi', randomUUID(), other)).statusCode).toBe(404);
  });
});

describe('the greeting', () => {
  it('refuses a bot token, which every new customer would get', async () => {
    const greeting = `Welcome!\n\n${tokenOf(BOT)}`;
    const res = await send('PUT', `/storefront/chat-channel/${channel.id}`, {
      greeting,
      version: channel.version,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ fieldErrors: unknown }>().fieldErrors).toEqual({
      greeting: ['chat_greeting_token'],
    });
  });
});

// Step 45: the shop's pages link to the bot, once the owner ticks it
const shopChats = async () => {
  const res = await app.inject({
    method: 'GET',
    url: '/public/v1/shop',
    headers: { 'x-shop-host': 'nirvor.localhost:4331' },
  });
  expect(res.statusCode, res.body).toBe(200);
  return publicShopSchema.parse(res.json()).chats;
};

describe('the button in the shop', () => {
  const save = async (body: object) => {
    const res = await send('PUT', `/storefront/chat-channel/${channel.id}`, {
      greeting: channel.greeting,
      version: channel.version,
      ...body,
    });
    expect(res.statusCode, res.body).toBe(200);
    channel = chatChannelSchema.parse(res.json());
  };
  const link = (username = `fake_${BOT}_bot`) => [
    { provider: 'telegram', url: `https://t.me/${username}` },
  ];

  beforeAll(async () => {
    const tenantId = await tenantIdOf(sql, 'nirvor');
    const warehouseId = insertedId(
      await sql`SELECT id::text FROM warehouses WHERE tenant_id = ${tenantId} LIMIT 1`,
    );
    await launchShop(sql, { tenantId, subdomain: 'nirvor', name: 'Nirvor Shop', warehouseId });
  });

  it('is off until the owner ticks it, and the audit log says who did', async () => {
    expect(channel.shopButton).toBe(false);
    expect(await shopChats()).toEqual([]);
    await save({ shopButton: true });
    expect(await shopChats()).toEqual(link());
    const audits = await sql`SELECT payload->'changes'->'shopButton' AS change FROM audit_logs
      WHERE entity_type = 'chat_channel' AND action = 'chat_channel.updated'`;
    expect(audits).toEqual([{ change: { from: 'off', to: 'on' } }]);
  });

  it('stays as it was when an older app saves the greeting without it', async () => {
    await save({ greeting: 'Welcome back!' });
    expect(channel).toMatchObject({ greeting: 'Welcome back!', shopButton: true });
    expect(await shopChats()).toEqual(link());
  });

  it('follows a bot renamed in Telegram after a check', async () => {
    vi.spyOn(app.get<ChatAdapters>(CHATS).telegram, 'bot').mockResolvedValue({
      kind: 'bot',
      bot: { externalId: BOT, username: 'nirvor_new_bot', name: 'Nirvor' },
    });
    const res = await send('POST', `/storefront/chat-channel/${channel.id}/check`);
    // The version stays: a form open in another tab can still be saved
    expect(chatChannelSchema.parse(res.json())).toMatchObject({
      username: 'nirvor_new_bot',
      version: channel.version,
    });
    expect(await shopChats()).toEqual(link('nirvor_new_bot'));
  });

  it('goes while the token is refused, and stays when Telegram only did not answer', async () => {
    const bot = vi.spyOn(app.get<ChatAdapters>(CHATS).telegram, 'bot');
    const check = () => send('POST', `/storefront/chat-channel/${channel.id}/check`);
    bot.mockResolvedValue({ kind: 'problem', problem: 'rejected' });
    await check();
    expect(await shopChats()).toEqual([]);
    bot.mockResolvedValue({ kind: 'problem', problem: 'unreachable' });
    await check();
    // The name Telegram last said is kept
    expect(await shopChats()).toEqual(link('nirvor_new_bot'));
    bot.mockRestore();
    await check();
    expect(await shopChats()).toEqual(link());
  });
});

// Last: it takes the bot away from every test above
describe('disconnecting', () => {
  it('forgets the token, keeps the chats, and connects the same row again', async () => {
    const { id } = await find(3001);
    const res = await send('POST', `/storefront/chat-channel/${channel.id}/disconnect`, {
      version: channel.version,
    });
    expect(chatChannelSchema.parse(res.json()).connected).toBe(false);
    // Step 45: no dead link in the shop
    expect(await shopChats()).toEqual([]);
    expect((await update({})).statusCode).toBe(401);
    expect((await find(3001)).canReply).toBe(false);
    expect((await reply(id, 'Hi')).json<{ code: string }>().code).toBe('chat_channel_off');
    const again = chatChannelSchema.parse((await connect(BOT)).json());
    expect(again).toMatchObject({ id: channel.id, connected: true });
    expect((await find(3001)).canReply).toBe(true);
  });
});
