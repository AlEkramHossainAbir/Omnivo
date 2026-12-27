import { Logger } from '@nestjs/common';
import type { ChatChannelProblem } from '@omnivo/contracts';
import { z } from 'zod';

import type { BotAnswer, ChatAdapter, ChatNews, FileAnswer, SendAnswer } from './chat.js';
import { readTelegramUpdate } from './telegram-update.js';

// Step 44a: Telegram's Bot API (core.telegram.org/bots/api). The token is part of every address, so
// no address is ever logged, kept or sent to a browser: only the method's name and the outcome.
const BASE_URL = 'https://api.telegram.org';
const TIMEOUT_MS = 15_000;

const answerSchema = z.object({
  ok: z.boolean(),
  result: z.unknown(),
  error_code: z.number().optional(),
});
const botSchema = z.object({ id: z.number(), first_name: z.string(), username: z.string() });
const sentSchema = z.object({ message_id: z.number() });
const webhookInfoSchema = z.object({
  url: z.string(),
  pending_update_count: z.number().default(0),
  last_error_date: z.number().optional(),
});
const filePathSchema = z.object({
  file_path: z.string().optional(),
  file_size: z.number().optional(),
});

// These errors happen before the request leaves this machine, so Telegram cannot have acted on it
const NEVER_LEFT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

type Call =
  | { kind: 'ok'; result: unknown }
  | { kind: 'error'; code: number }
  // lost: the request left and no answer came
  | { kind: 'not_sent' | 'lost' };

function codeOf(error: unknown): string {
  // fetch wraps the real reason: TypeError("fetch failed") with the network error as its cause
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
}

export class TelegramAdapter implements ChatAdapter {
  private readonly logger = new Logger(TelegramAdapter.name);

  async bot(token: string): Promise<BotAnswer> {
    const call = await this.call(token, 'getMe', {});
    if (call.kind !== 'ok') return { kind: 'problem', problem: problemOf(call) };
    const bot = botSchema.safeParse(call.result);
    if (!bot.success) return { kind: 'problem', problem: 'unreachable' };
    const { id, username, first_name: name } = bot.data;
    return { kind: 'bot', bot: { externalId: String(id), username, name } };
  }

  async setWebhook(token: string, url: string, secret: string): Promise<ChatChannelProblem | null> {
    const call = await this.call(token, 'setWebhook', {
      url,
      secret_token: secret,
      // One at a time, so two messages of one customer arrive in the order they were written
      max_connections: 1,
      allowed_updates: ['message', 'my_chat_member'],
    });
    if (call.kind === 'ok') return null;
    // 400: Telegram does not take our address (no https, a private name). Our side, not the token
    return call.kind === 'error' && call.code === 400 ? 'webhook_failing' : problemOf(call);
  }

  async removeWebhook(token: string): Promise<void> {
    // Best effort: with the token gone from our side, a late update is a 401 anyway
    await this.call(token, 'deleteWebhook', { drop_pending_updates: true });
  }

  async health(token: string, url: string): Promise<ChatChannelProblem | null> {
    const call = await this.call(token, 'getWebhookInfo', {});
    if (call.kind !== 'ok') return problemOf(call);
    const info = webhookInfoSchema.safeParse(call.result);
    if (!info.success) return 'unreachable';
    if (info.data.url !== url) return 'webhook_taken';
    // last_error_date stays after the problem is over. Only an error with updates still waiting is
    // one now
    return info.data.last_error_date !== undefined && info.data.pending_update_count > 0
      ? 'webhook_failing'
      : null;
  }

  async send(token: string, externalChatId: string, text: string): Promise<SendAnswer> {
    // No parse_mode: a "*" or a "<" a member typed is that character, never formatting that
    // Telegram refuses when it is not closed
    const call = await this.call(token, 'sendMessage', { chat_id: externalChatId, text });
    switch (call.kind) {
      case 'ok': {
        const sent = sentSchema.safeParse(call.result);
        return sent.success
          ? { kind: 'sent', externalId: String(sent.data.message_id) }
          : { kind: 'unsure' };
      }
      case 'not_sent':
        return { kind: 'later' };
      case 'lost':
        return { kind: 'unsure' };
      case 'error':
        if (call.code === 429) return { kind: 'later' };
        if (call.code === 401 || call.code === 404) return { kind: 'rejected' };
        if (call.code === 403) return { kind: 'blocked' };
        // A 5xx comes from a server that may have sent it before it broke
        return { kind: call.code >= 500 ? 'unsure' : 'refused' };
    }
  }

  async file(token: string, fileId: string, maxBytes: number): Promise<FileAnswer> {
    const call = await this.call(token, 'getFile', { file_id: fileId });
    if (call.kind !== 'ok') {
      const gone = call.kind === 'error' && call.code < 500 && call.code !== 429;
      return { kind: gone ? 'gone' : 'later' };
    }
    const file = filePathSchema.safeParse(call.result);
    if (!file.success || file.data.file_path === undefined) return { kind: 'gone' };
    if ((file.data.file_size ?? 0) > maxBytes) return { kind: 'gone' };
    try {
      const response = await fetch(`${BASE_URL}/file/bot${token}/${file.data.file_path}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return { kind: response.status >= 500 ? 'later' : 'gone' };
      const body = new Uint8Array(await response.arrayBuffer());
      return body.byteLength > maxBytes ? { kind: 'gone' } : { kind: 'file', body };
    } catch (error) {
      this.logger.warn(`file: ${error instanceof Error ? error.name : 'failed'}`);
      return { kind: 'later' };
    }
  }

  readNews(body: unknown): ChatNews {
    return readTelegramUpdate(body);
  }

  private async call(token: string, method: string, body: object): Promise<Call> {
    let response: Response;
    try {
      response = await fetch(`${BASE_URL}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const code = codeOf(error);
      // The name and the network code only: some errors carry the address, and it holds the token
      this.logger.warn(`${method}: ${error instanceof Error ? error.name : 'failed'} ${code}`);
      return { kind: NEVER_LEFT.has(code) ? 'not_sent' : 'lost' };
    }
    const answer = answerSchema.safeParse(await response.json().catch(() => null));
    if (answer.success && answer.data.ok) return { kind: 'ok', result: answer.data.result };
    const code = (answer.success ? answer.data.error_code : undefined) ?? response.status;
    this.logger.warn(`${method}: Telegram answered ${String(code)}`);
    // A 200 we cannot read says nothing about what Telegram did
    return code < 400 ? { kind: 'lost' } : { kind: 'error', code };
  }
}

function problemOf(call: Exclude<Call, { kind: 'ok' }>): ChatChannelProblem {
  // Telegram answers 401 for a token it does not know, and 404 for one with a broken shape
  const rejected = call.kind === 'error' && (call.code === 401 || call.code === 404);
  return rejected ? 'rejected' : 'unreachable';
}
