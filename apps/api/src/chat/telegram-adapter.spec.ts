import { afterEach, describe, expect, it, vi } from 'vitest';

import { TelegramAdapter } from './telegram-adapter.js';

const TOKEN = '123456789:AAabcdefghijklmnopqrstuvwxyz0123456';
const adapter = new TelegramAdapter();
const send = () => adapter.send(TOKEN, '5501', 'Hello');

function answers(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
}
function fails(error: Error) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(error)),
  );
}
const refusal = (code: number) => ({ ok: false, error_code: code, description: 'x' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TelegramAdapter.send', () => {
  it('answers the message id', async () => {
    answers(200, { ok: true, result: { message_id: 42 } });
    expect(await send()).toEqual({ kind: 'sent', externalId: '42' });
  });

  it.each([
    [401, 'rejected'],
    [403, 'blocked'],
    [400, 'refused'],
    [429, 'later'],
    [502, 'unsure'],
  ])('reads %i as %s', async (code, kind) => {
    answers(code, refusal(code));
    expect(await send()).toEqual({ kind });
  });

  it('tries again only when the request never left', async () => {
    fails(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }));
    expect(await send()).toEqual({ kind: 'later' });
    // The connection broke after the request went out: Telegram may have sent it
    fails(new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } }));
    expect(await send()).toEqual({ kind: 'unsure' });
    fails(new DOMException('timed out', 'TimeoutError'));
    expect(await send()).toEqual({ kind: 'unsure' });
  });

  it('is unsure about a 200 it cannot read', async () => {
    answers(200, 'not what we expect');
    expect(await send()).toEqual({ kind: 'unsure' });
  });
});

describe('TelegramAdapter.health', () => {
  const url = 'https://api.example.com/hook';
  it.each([
    [{ url }, null],
    [{ url: 'https://other.example.com' }, 'webhook_taken'],
    [{ url, last_error_date: 1, pending_update_count: 3 }, 'webhook_failing'],
    // An old error with nothing waiting is over
    [{ url, last_error_date: 1, pending_update_count: 0 }, null],
  ])('reads %j', async (result, problem) => {
    answers(200, { ok: true, result });
    expect(await adapter.health(TOKEN, url)).toBe(problem);
  });
});
