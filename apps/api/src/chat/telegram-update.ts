import { CHAT_TEXT_MAX, type ChatMessageKind } from '@omnivo/contracts';
import { z } from 'zod';

import type { ChatNews } from './chat.js';

// Step 44a: one Telegram update as our own news. Pure, so the fake adapter and the tests use it too.
// Only the fields we use, and every one that may be missing is optional: Telegram adds fields all
// the time, and an update we cannot read must become 'ignored', never an error (a 4xx or a 5xx makes
// Telegram send it again).

const chatSchema = z.object({ id: z.number().int(), type: z.string() });
const personSchema = z.object({
  first_name: z.string().default(''),
  last_name: z.string().optional(),
  username: z.string().optional(),
});
const fileSchema = z.object({ file_id: z.string() });

const messageSchema = z.object({
  message_id: z.number().int(),
  date: z.number().int(),
  chat: chatSchema,
  from: personSchema.optional(),
  text: z.string().optional(),
  caption: z.string().optional(),
  // The same photo in several sizes, the biggest last
  photo: z.array(fileSchema).optional(),
  voice: fileSchema.optional(),
  audio: fileSchema.optional(),
  video: fileSchema.optional(),
  document: fileSchema.optional(),
  sticker: fileSchema.extend({ emoji: z.string().optional() }).optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  contact: z.object({ phone_number: z.string(), first_name: z.string() }).optional(),
});
type TelegramMessage = z.infer<typeof messageSchema>;

const updateSchema = z.object({
  message: messageSchema.optional(),
  my_chat_member: z
    .object({ chat: chatSchema, new_chat_member: z.object({ status: z.string() }) })
    .optional(),
});

// Postgres cannot store the NUL character in a text column. One in a message would fail the INSERT,
// answer 500, and Telegram would send the same update until it gives up
function clean(text: string | undefined, max: number): string | null {
  // eslint-disable-next-line no-control-regex -- the NUL is what this line is about
  const value = (text ?? '').replace(/\u0000/g, '').trim();
  // Array.from counts whole characters, so an emoji is never cut in two
  return value === '' ? null : Array.from(value).slice(0, max).join('');
}

function read(message: TelegramMessage): {
  kind: ChatMessageKind;
  text: string | null;
  fileId: string | null;
} {
  const caption = clean(message.caption, CHAT_TEXT_MAX);
  if (message.text !== undefined) {
    // "/start", or "/start abc" from a t.me link. The customer pressed a button; they wrote nothing
    if (/^\/start(\s|$)/.test(message.text)) return { kind: 'started', text: null, fileId: null };
    return { kind: 'text', text: clean(message.text, CHAT_TEXT_MAX), fileId: null };
  }
  const photo = message.photo?.at(-1);
  if (photo !== undefined) return { kind: 'photo', text: caption, fileId: photo.file_id };
  for (const kind of ['voice', 'audio', 'video', 'document'] as const) {
    const file = message[kind];
    if (file !== undefined) return { kind, text: caption, fileId: file.file_id };
  }
  if (message.sticker !== undefined) {
    const { emoji, file_id: fileId } = message.sticker;
    return { kind: 'sticker', text: clean(emoji, 16), fileId };
  }
  if (message.location !== undefined) {
    const { latitude, longitude } = message.location;
    return { kind: 'location', text: `${String(latitude)}, ${String(longitude)}`, fileId: null };
  }
  if (message.contact !== undefined) {
    const { first_name: name, phone_number: phone } = message.contact;
    return { kind: 'contact', text: clean(`${name} ${phone}`, 200), fileId: null };
  }
  return { kind: 'other', text: caption, fileId: null };
}

export function readTelegramUpdate(body: unknown): ChatNews {
  const update = updateSchema.safeParse(body);
  if (!update.success) return { kind: 'ignored' };
  const { message, my_chat_member: member } = update.data;
  if (member?.chat.type === 'private') {
    return {
      kind: 'blocked',
      externalChatId: String(member.chat.id),
      blocked: member.new_chat_member.status === 'kicked',
    };
  }
  // Private chats only. In a group, everyone would read the shop's answers to one customer
  if (message?.chat.type !== 'private') return { kind: 'ignored' };
  const { from } = message;
  const name = clean(`${from?.first_name ?? ''} ${from?.last_name ?? ''}`, 120);
  return {
    kind: 'message',
    externalChatId: String(message.chat.id),
    externalId: String(message.message_id),
    contactName: name ?? from?.username ?? 'Telegram',
    contactUsername: from?.username ?? null,
    at: new Date(message.date * 1000),
    message: read(message),
  };
}
