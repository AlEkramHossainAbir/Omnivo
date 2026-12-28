import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type ChatChannel,
  chatChannelSchema,
  type ChatConversation,
  chatConversationPageSchema,
  type ChatMessage,
  chatMessagePageSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Assistant } from '../../../assistant/assistant.js';
import type { ChatAdapters } from '../../../chat/chat.js';
import { FAKE_UNSURE_TEXT } from '../../../chat/fake-chat.js';
import { ASSISTANT, CHATS } from '../../../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../../../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../../testing/http.js';
import { orderShop, type OrderShop, phoneOf } from '../../../testing/shop-orders.js';
import { ShopOrdersService } from '../../orders/shop-orders.service.js';

// Step 44b on the real stack, with the fake chat and the fake AI: what the customer writes decides
// what the AI does (assistant/fake-assistant.ts)
let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
let owner: SignedIn;
let shop: OrderShop;
let channel: ChatChannel;
let secret: string;

const send = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  app.inject({
    method,
    url,
    headers: bearer(owner.accessToken),
    ...(payload === undefined ? {} : { payload }),
  });

async function turn(on: boolean, notes = ''): Promise<void> {
  const url = `/storefront/chat-channel/${channel.id}/assistant`;
  const res = await send('PUT', url, { on, notes, version: channel.version });
  expect(res.statusCode, res.body).toBe(200);
  channel = chatChannelSchema.parse(res.json());
}

let messageId = 0;
async function customer(chat: number, text: string | null, fields: object = {}): Promise<void> {
  messageId += 1;
  const res = await app.inject({
    method: 'POST',
    url: `/public/v1/chat/telegram/${channel.id}`,
    headers: { 'x-telegram-bot-api-secret-token': secret },
    payload: {
      update_id: messageId,
      message: {
        message_id: messageId,
        date: 1_798_300_000,
        chat: { id: chat, type: 'private' },
        from: { id: chat, first_name: `Customer ${String(chat)}`, username: `c${String(chat)}` },
        ...(text === null ? {} : { text }),
        ...fields,
      },
    },
  });
  expect(res.statusCode, res.body).toBe(200);
}

async function find(chat: number): Promise<ChatConversation> {
  const res = await send('GET', `/storefront/chats?view=open&search=c${String(chat)}`);
  const [found] = chatConversationPageSchema.parse(res.json()).items;
  if (found === undefined) throw new Error(`no conversation ${String(chat)}`);
  return found;
}

async function messagesOf(chat: number): Promise<ChatMessage[]> {
  const { id } = await find(chat);
  const res = await send('GET', `/storefront/chats/${id}/messages`);
  return chatMessagePageSchema.parse(res.json()).items.reverse();
}

// The AI's n-th message in this chat, once it was sent
const said = (chat: number, n = 1) =>
  eventually(async () => {
    const mine = (await messagesOf(chat)).filter(({ author }) => author === 'assistant');
    expect(mine).toHaveLength(n);
    expect(mine.at(-1)?.status).toBe('sent');
    return mine.at(-1)?.text ?? '';
  });

const handedOver = (chat: number, handover: ChatConversation['handover']) =>
  eventually(async () => {
    const found = await find(chat);
    expect(found).toMatchObject({ handover, needsReply: true, withAssistant: false });
    return found;
  });

const orderText = (phone: string, more: object = {}) =>
  `fake: order ${JSON.stringify({
    lines: [{ id: shop.listingId, quantity: 2 }],
    name: 'Nusrat Jahan',
    phone,
    address: 'House 12, Road 5, Mirpur 10, Dhaka',
    zoneId: 'inside_dhaka',
    deliveryTime: null,
    couponCode: null,
    ...more,
  })}`;

const ordersOf = (phone: string) =>
  sql<{ status: string; cod_check: string; total: string; chat_draft_id: string | null }[]>`
    SELECT status, cod_check, total, chat_draft_id FROM storefront_orders WHERE phone = ${phone}`;

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  const urls = { databaseUrl: pg.appUrl, redisUrl: redis.url };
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
  const hook = vi.spyOn(app.get<ChatAdapters>(CHATS).telegram, 'setWebhook');
  const res = await send('POST', '/storefront/chat-channel/telegram', {
    token: '777000111:AAabcdefghijklmnopqrstuvwxyz0123456',
    greeting: '',
  });
  expect(res.statusCode, res.body).toBe(201);
  channel = chatChannelSchema.parse(res.json());
  secret = hook.mock.calls[0]?.[2] ?? '';
  hook.mockRestore();
  // Before the shop is open there is nothing the AI could sell
  const early = await send('PUT', `/storefront/chat-channel/${channel.id}/assistant`, {
    on: true,
    notes: '',
    version: channel.version,
  });
  expect(early.json<{ code: string }>().code).toBe('chat_assistant_shop_closed');
  shop = await orderShop(app, sql, owner, { slug: 'nirvor', name: 'Nirvor Shop', stock: 500 });
  await turn(true, 'We exchange a size within 3 days.');
}, 120_000);

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await sql.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who answers', () => {
  it('answers with the shop’s own price, says once that it is an AI, and rings no bell', async () => {
    await customer(1, 'fake: search neem');
    expect(await said(1)).toBe(
      'Hi! I am the AI assistant of Nirvor Shop. Write “person” to talk to our team.\n\nNeem Face Wash: ৳229',
    );
    await customer(1, 'Thanks');
    expect(await said(1, 2)).toBe('You said: Thanks');
    const chat = await find(1);
    expect(chat).toMatchObject({ needsReply: false, withAssistant: true, handover: null });
    const [bells] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM notifications
      WHERE type = 'storefront.chat_waiting' AND params->>'id' = ${chat.id}`;
    expect(bells?.n).toBe(0);
    const runs = await sql<
      { outcome: string; steps: number }[]
    >`SELECT outcome, steps FROM chat_assistant_runs
      WHERE conversation_id = ${chat.id} ORDER BY id`;
    expect(runs.map((run) => [run.outcome, run.steps])).toEqual([
      ['answered', 2],
      ['answered', 1],
    ]);
  });

  it.each([
    [11, 'fake: person', 'asked'],
    [12, 'fake: lie', 'unsure'],
    [13, 'fake: refuse', 'failed'],
    [14, 'fake: down', 'failed'],
  ] as const)('passes chat %i on after “%s”', async (chat, text, reason) => {
    await customer(chat, text);
    await handedOver(chat, reason);
    expect(await said(chat)).toContain('I have passed this to our team');
    // It is quiet from here on
    await customer(chat, 'Hello?');
    expect((await messagesOf(chat)).filter(({ author }) => author === 'assistant')).toHaveLength(1);
  });

  it('passes on a voice message without asking the model', async () => {
    const start = vi.spyOn(worker.get<Assistant>(ASSISTANT), 'start');
    await customer(15, null, { voice: { file_id: 'fake_voice' } });
    await handedOver(15, 'not_text');
    expect(start).not.toHaveBeenCalled();
  });

  it('passes on when its message did not arrive', async () => {
    vi.spyOn(worker.get<Assistant>(ASSISTANT), 'start').mockReturnValue(
      answering(() => ({ kind: 'answer', text: FAKE_UNSURE_TEXT })),
    );
    // The intro would come first in a new chat, and the fake chat knows its text exactly
    vi.spyOn(worker.get<ChatAdapters>(CHATS).telegram, 'send').mockResolvedValue({
      kind: 'unsure',
    });
    await customer(16, 'Hi');
    await handedOver(16, 'failed');
  });

  it('is off where the owner turned it off', async () => {
    await turn(false);
    await customer(17, 'fake: search neem');
    expect(await find(17)).toMatchObject({ needsReply: true, withAssistant: false });
    expect((await messagesOf(17)).length).toBe(1);
    await turn(true);
  });

  it('stops at the day’s limit of a chat', async () => {
    await customer(18, 'Hi');
    await said(18);
    const { id } = await find(18);
    await sql`INSERT INTO chat_assistant_runs (id, tenant_id, conversation_id, model, outcome, steps,
        input_tokens, cache_read_tokens, cache_write_tokens, output_tokens)
      SELECT gen_random_uuid(), ${shop.tenantId}, ${id}, 'fake', 'answered', 1, 0, 0, 0, 0
      FROM generate_series(1, 60)`;
    await customer(18, 'Again');
    await handedOver(18, 'limit');
  });
});

describe('a member and the AI', () => {
  it('throws its answer away when a member answers while it thinks', async () => {
    const gate = held();
    vi.spyOn(worker.get<Assistant>(ASSISTANT), 'start').mockReturnValue(gate.run);
    await customer(21, 'Hi');
    await gate.asked;
    const { id } = await find(21);
    const reply = await send('POST', `/storefront/chats/${id}/messages`, {
      clientKey: crypto.randomUUID(),
      text: 'Hello from Nusrat',
    });
    expect(reply.statusCode, reply.body).toBe(201);
    gate.open();
    await eventually(async () => {
      const [run] = await sql<
        { outcome: string }[]
      >`SELECT outcome FROM chat_assistant_runs WHERE conversation_id = ${id}`;
      expect(run?.outcome).toBe('dropped');
    });
    expect((await messagesOf(21)).map(({ author }) => author)).toEqual(['customer', 'member']);
    vi.restoreAllMocks();
    // The chat is the member's now, until they give it back
    await customer(21, 'And?');
    expect(await find(21)).toMatchObject({ needsReply: true, withAssistant: false });
    await send('POST', `/storefront/chats/${id}/messages`, {
      clientKey: crypto.randomUUID(),
      text: 'Yes',
    });
    await send('POST', `/storefront/chats/${id}/assign`, { to: 'nobody' });
    await customer(21, 'Thanks');
    expect(await said(21)).toContain('You said: Thanks');
  });

  it('puts a chat in Waiting when a member takes it before the AI answered', async () => {
    const gate = held();
    vi.spyOn(worker.get<Assistant>(ASSISTANT), 'start').mockReturnValue(gate.run);
    await customer(22, 'Hi');
    await gate.asked;
    const { id } = await find(22);
    const taken = await send('POST', `/storefront/chats/${id}/assign`, { to: 'me' });
    expect(taken.json()).toMatchObject({ needsReply: true, withAssistant: false });
    gate.open();
  });

  it('answers both messages when the second comes while it thinks', async () => {
    const gate = held();
    const start = vi.spyOn(worker.get<Assistant>(ASSISTANT), 'start').mockReturnValueOnce(gate.run);
    await customer(23, 'Do you have');
    await gate.asked;
    await customer(23, 'soap?');
    gate.open();
    expect(await said(23)).toContain('You said: Do you have\nsoap?');
    expect(start).toHaveBeenCalledTimes(2);
  });
});

describe('an order', () => {
  it('needs the summary and a yes, and is a normal shop order', async () => {
    const phone = phoneOf(4401);
    await customer(31, orderText(phone));
    const summary = await said(31);
    expect(summary).toContain('Neem Face Wash');
    expect(summary).toContain('Total: ৳538 (Cash on Delivery)');
    expect(await ordersOf(phone)).toHaveLength(0);
    await customer(31, 'yes');
    expect(await said(31, 2)).toMatch(/Your order W-\d{6} is placed\. Keep ৳538 ready/);
    const [order] = await ordersOf(phone);
    // The shop asks for an SMS code; a chat has no page for one, so a member calls
    expect(order).toMatchObject({ status: 'confirmed', cod_check: 'call', total: '538.0000' });
    const chat = await find(31);
    expect(chat.lastOrder?.orderNo).toMatch(/^W-/);
    const page = await send('GET', `/storefront/orders/${chat.lastOrder?.id ?? ''}`);
    expect(page.json()).toMatchObject({ chatId: chat.id });
    // A second yes has nothing to agree to
    await customer(31, 'yes');
    expect(await said(31, 3)).toContain('It failed');
    expect(await ordersOf(phone)).toHaveLength(1);
  });

  it('is not placed on a yes to an older price', async () => {
    const phone = phoneOf(4402);
    await customer(32, orderText(phone));
    await said(32);
    await sql`UPDATE storefront_listings SET price_override = 249 WHERE id = ${shop.listingId}`;
    await customer(32, 'yes');
    expect(await said(32, 2)).toContain('Call show_order first');
    await sql`UPDATE storefront_listings SET price_override = NULL WHERE id = ${shop.listingId}`;
    expect(await ordersOf(phone)).toHaveLength(0);
  });

  it('is not shown while something is missing or wrong', async () => {
    await customer(33, orderText('12345'));
    const answer = await said(33);
    expect(answer).toContain('"missing":["phone"]');
  });

  it('is placed once and still confirmed when the worker dies right after it', async () => {
    const phone = phoneOf(4404);
    await customer(34, orderText(phone));
    await said(34);
    const orders = worker.get(ShopOrdersService);
    const real = orders.place.bind(orders);
    vi.spyOn(orders, 'place').mockImplementationOnce(async (...args) => {
      await real(...args);
      throw new Error('the worker died');
    });
    await customer(34, 'yes');
    expect(await said(34, 2)).toMatch(/Your order W-\d{6} is placed/);
    expect(await ordersOf(phone)).toHaveLength(1);
  });
});

// A run that gives what the test says
function answering(next: () => AnswerOf): ReturnType<Assistant['start']> {
  const usage = { input: 1, cacheRead: 0, cacheWrite: 0, output: 1 };
  return {
    ask: () => Promise.resolve({ ...next(), usage }),
    give: () => undefined,
    correct: () => undefined,
  };
}
interface AnswerOf {
  kind: 'answer';
  text: string;
}

function gate() {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// A run that thinks until the test opens the gate
function held() {
  const opened = gate();
  const asked = gate();
  const run = answering(() => ({ kind: 'answer', text: 'Hello!' }));
  return {
    asked: asked.promise,
    open: () => {
      opened.resolve();
    },
    run: {
      ...run,
      ask: async (timeoutMs: number) => {
        asked.resolve();
        await opened.promise;
        return run.ask(timeoutMs);
      },
    },
  };
}
