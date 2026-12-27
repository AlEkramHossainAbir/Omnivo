import { describe, expect, it } from 'vitest';

import {
  chatAssistantInputSchema,
  connectTelegramInputSchema,
  updateChatChannelInputSchema,
} from './chat.js';

const TOKEN = '123456789:AAEhBOweik6ad9r_QXMENQjcrGbqCr4K-bc';

describe('the greeting', () => {
  it('refuses a bot token anywhere in it, on both forms', () => {
    const greeting = `Welcome!\n\n${TOKEN}`;
    for (const parsed of [
      updateChatChannelInputSchema.safeParse({ greeting, version: 1 }),
      connectTelegramInputSchema.safeParse({ token: TOKEN, greeting }),
    ]) {
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]).toMatchObject({
        path: ['greeting'],
        message: 'chat_greeting_token',
      });
    }
  });

  it('takes a phone number, a time and a link, and turns an empty box into none', () => {
    const save = (greeting: string | null) =>
      updateChatChannelInputSchema.parse({ greeting, version: 1 }).greeting;
    const text = 'Call 01805529517, 10:00 to 20:00. https://www.sunanshop.com:443/c/all';
    expect(save(text)).toBe(text);
    expect(save('  ')).toBeNull();
    expect(save(null)).toBeNull();
  });
});

describe("the AI's notes", () => {
  it('refuses a bot token in them too', () => {
    const parsed = chatAssistantInputSchema.safeParse({
      on: true,
      notes: `We exchange a size within 3 days. ${TOKEN}`,
      version: 1,
    });
    expect(parsed.error?.issues[0]).toMatchObject({
      path: ['notes'],
      message: 'chat_notes_token',
    });
  });
});
