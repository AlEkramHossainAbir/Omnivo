import { describe, expect, it } from 'vitest';

import { readChat } from './assistant-prompt.js';

type Message = Parameters<typeof readChat>[0][number];

let last = 0;
function message(
  author: Message['author'],
  text: string | null,
  more: Partial<Message> = {},
): Message {
  last += 1;
  return {
    id: String(last).padStart(4, '0'),
    direction: author === 'customer' ? 'in' : 'out',
    author,
    kind: 'text',
    text,
    status: author === 'customer' ? 'received' : 'sent',
    ...more,
  };
}

describe('readChat', () => {
  it('puts the open question last, after the greeting that was saved behind it', () => {
    const chat = [
      message('customer', 'Hi'),
      message('assistant', 'Hello!'),
      message('customer', 'Soap?'),
      message('system', 'Welcome'),
    ];
    expect(readChat(chat, null)).toEqual({
      turns: [
        { role: 'customer', text: 'Hi' },
        { role: 'shop', text: 'Hello!\nWelcome' },
        { role: 'customer', text: 'Soap?' },
      ],
      newest: chat[2]?.id,
    });
  });

  it('starts with the customer, joins their lines and names what is no text', () => {
    const chat = [
      message('system', 'Welcome'),
      message('customer', null, { kind: 'sticker' }),
      message('customer', 'Soap?'),
    ];
    expect(readChat(chat, null)).toMatchObject({
      turns: [{ role: 'customer', text: '[sticker]\nSoap?' }],
    });
  });

  it('opens a question again when its answer did not arrive', () => {
    const chat = [message('customer', 'Soap?'), message('assistant', 'Yes', { status: 'failed' })];
    expect(readChat(chat, null)).toMatchObject({ turns: [{ role: 'customer', text: 'Soap?' }] });
  });

  it('passes on a photo nobody answered, but not an answered one', () => {
    const photo = message('customer', null, { kind: 'photo' });
    expect(readChat([photo], null)).toBe('not_text');
    const later = [photo, message('member', 'That is our soap'), message('customer', 'Price?')];
    expect(readChat(later, null)).toMatchObject({
      turns: [{ text: '[photo]' }, { role: 'shop' }, { text: 'Price?' }],
    });
  });

  it('finds nothing when everything is answered', () => {
    const chat = [message('customer', 'Hi'), message('member', 'Hello')];
    expect(readChat(chat, null)).toBe('nothing');
    expect(readChat(chat.slice(0, 1), chat[0]?.id ?? '')).toBe('nothing');
  });
});
