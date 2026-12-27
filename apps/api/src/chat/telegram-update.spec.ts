import { describe, expect, it } from 'vitest';

import { readTelegramUpdate } from './telegram-update.js';

const chat = { id: 5501, type: 'private' };
const from = { id: 5501, first_name: 'Farhana', last_name: 'Rahman', username: 'farhana_r' };
const message = (fields: object) => ({
  update_id: 1,
  message: { message_id: 7, date: 1_798_300_000, chat, from, ...fields },
});
function read(fields: object) {
  const news = readTelegramUpdate(message(fields));
  if (news.kind !== 'message') throw new Error(`expected a message, got ${news.kind}`);
  return news;
}

describe('readTelegramUpdate', () => {
  it('reads a text, with who and when', () => {
    expect(read({ text: 'দাম কত?' })).toEqual({
      kind: 'message',
      externalChatId: '5501',
      externalId: '7',
      contactName: 'Farhana Rahman',
      contactUsername: 'farhana_r',
      at: new Date(1_798_300_000_000),
      message: { kind: 'text', text: 'দাম কত?', fileId: null },
    });
  });

  it('reads /start as pressing Start, not as a question', () => {
    expect(read({ text: '/start' }).message.kind).toBe('started');
    expect(read({ text: '/start abc' }).message.kind).toBe('started');
    expect(read({ text: '/started' }).message.kind).toBe('text');
  });

  it('takes the biggest size of a photo, and its caption', () => {
    const photo = [{ file_id: 'small' }, { file_id: 'big' }];
    expect(read({ photo, caption: 'this one' }).message).toEqual({
      kind: 'photo',
      text: 'this one',
      fileId: 'big',
    });
  });

  it('drops the NUL character and never cuts an emoji in two', () => {
    expect(read({ text: 'a\u0000b' }).message.text).toBe('ab');
    const long = '😀'.repeat(5000);
    expect(read({ text: long }).message.text).toBe('😀'.repeat(4000));
  });

  it('names a kind it does not know', () => {
    expect(read({ poll: { id: '1' } }).message.kind).toBe('other');
  });

  it('reads a block and an unblock', () => {
    const member = (status: string) => ({
      update_id: 2,
      my_chat_member: { chat, new_chat_member: { status } },
    });
    expect(readTelegramUpdate(member('kicked'))).toEqual({
      kind: 'blocked',
      externalChatId: '5501',
      blocked: true,
    });
    expect(readTelegramUpdate(member('member'))).toMatchObject({ blocked: false });
  });

  it('ignores a group, and anything it cannot read', () => {
    const group = message({ text: 'hi', chat: { id: -100, type: 'group' } });
    expect(readTelegramUpdate(group).kind).toBe('ignored');
    for (const body of [null, 'x', {}, { message: { text: 1 } }]) {
      expect(readTelegramUpdate(body).kind).toBe('ignored');
    }
  });
});
