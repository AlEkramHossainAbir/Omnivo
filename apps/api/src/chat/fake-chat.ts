import { randomInt } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { ChatChannelProblem } from '@omnivo/contracts';

import type { BotAnswer, ChatAdapter, ChatNews, FileAnswer, SendAnswer } from './chat.js';
import { readTelegramUpdate } from './telegram-update.js';

// Step 44a: the chat of development, CI and the tests, like FakeCourier. It calls nobody. A token
// makes a bot from its number, so the same token is always the same bot. Two bot numbers and a few
// texts act out a bad day. Refused in production (config.ts).
export const FAKE_REJECTED_BOT = '40100000';
export const FAKE_UNREACHABLE_BOT = '50300000';
export const FAKE_BLOCKED_TEXT = 'fake: blocked';
export const FAKE_REFUSED_TEXT = 'fake: refused';
export const FAKE_UNSURE_TEXT = 'fake: unsure';

// A 1 × 1 PNG, the photo of every fake file id
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

export class FakeChat implements ChatAdapter {
  private readonly logger = new Logger(FakeChat.name);

  bot(token: string): Promise<BotAnswer> {
    const problem = problemOf(token);
    if (problem !== null) return Promise.resolve({ kind: 'problem', problem });
    const id = idOf(token);
    return Promise.resolve({
      kind: 'bot',
      bot: { externalId: id, username: `fake_${id}_bot`, name: `Fake bot ${id}` },
    });
  }

  setWebhook(token: string, url: string, secret: string): Promise<ChatChannelProblem | null> {
    // Development only: nobody will call the webhook, so the log says how to call it by hand
    this.logger.log(`Webhook of bot ${idOf(token)}: ${url} (secret ${secret})`);
    return Promise.resolve(problemOf(token));
  }

  removeWebhook(): Promise<void> {
    return Promise.resolve();
  }

  health(token: string): Promise<ChatChannelProblem | null> {
    return Promise.resolve(problemOf(token));
  }

  send(token: string, _externalChatId: string, text: string): Promise<SendAnswer> {
    if (problemOf(token) === 'rejected') return Promise.resolve({ kind: 'rejected' });
    if (text === FAKE_BLOCKED_TEXT) return Promise.resolve({ kind: 'blocked' });
    if (text === FAKE_REFUSED_TEXT) return Promise.resolve({ kind: 'refused' });
    if (text === FAKE_UNSURE_TEXT) return Promise.resolve({ kind: 'unsure' });
    // High numbers, far from the ids a person types into a curl by hand
    return Promise.resolve({ kind: 'sent', externalId: String(randomInt(1e9, 2e9)) });
  }

  file(_token: string, fileId: string): Promise<FileAnswer> {
    return Promise.resolve(
      fileId === 'fake_gone' ? { kind: 'gone' } : { kind: 'file', body: new Uint8Array(PIXEL) },
    );
  }

  readNews(body: unknown): ChatNews {
    return readTelegramUpdate(body);
  }
}

function idOf(token: string): string {
  return token.split(':', 1)[0] ?? token;
}

function problemOf(token: string): ChatChannelProblem | null {
  if (idOf(token) === FAKE_REJECTED_BOT) return 'rejected';
  return idOf(token) === FAKE_UNREACHABLE_BOT ? 'unreachable' : null;
}
