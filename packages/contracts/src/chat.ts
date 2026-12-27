import { z } from 'zod';

import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';

// Step 44a: the shop's chat inbox (docs/step-44a-chat-inbox.en.md). A customer writes to the shop's
// Telegram bot, the message lands in Omnivo, and a member answers from the Inbox. No AI here (44b).

// ---------------------------------------------------------------------------------------------
// The lists

// WhatsApp is 44c: one more word here, one more adapter in the API
export const CHAT_PROVIDERS = ['telegram'] as const;
export type ChatProvider = (typeof CHAT_PROVIDERS)[number];

// What "Check connection" (or a failed send) found wrong:
// - rejected: the token does not work any more (revoked in @BotFather)
// - unreachable: the provider did not answer
// - webhook_taken: another server set its own webhook on the same bot
// - webhook_failing: the provider cannot deliver to our address
export const CHAT_CHANNEL_PROBLEMS = [
  'rejected',
  'unreachable',
  'webhook_taken',
  'webhook_failing',
] as const;
export type ChatChannelProblem = (typeof CHAT_CHANNEL_PROBLEMS)[number];

export const CHAT_CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ChatConversationStatus = (typeof CHAT_CONVERSATION_STATUSES)[number];

export const CHAT_DIRECTIONS = ['in', 'out'] as const;
export type ChatDirection = (typeof CHAT_DIRECTIONS)[number];

// system: the greeting. 44b adds 'assistant'
export const CHAT_AUTHORS = ['customer', 'member', 'system'] as const;
export type ChatAuthor = (typeof CHAT_AUTHORS)[number];

// started: the customer pressed Start. other: a kind we do not know (a poll, a game)
export const CHAT_MESSAGE_KINDS = [
  'text',
  'photo',
  'voice',
  'audio',
  'video',
  'document',
  'sticker',
  'location',
  'contact',
  'started',
  'other',
] as const;
export type ChatMessageKind = (typeof CHAT_MESSAGE_KINDS)[number];

// received: from the customer. The other four are ours, in the order they happen
export const CHAT_MESSAGE_STATUSES = ['received', 'queued', 'sending', 'sent', 'failed'] as const;
export type ChatMessageStatus = (typeof CHAT_MESSAGE_STATUSES)[number];

// Why a message of ours failed. Each one is an error code too (errors.ts), so the page has its words
export const CHAT_SEND_ERRORS = [
  'chat_blocked',
  'chat_channel_off',
  'chat_send_failed',
  'chat_send_refused',
  'chat_send_unsure',
] as const;
export type ChatSendError = (typeof CHAT_SEND_ERRORS)[number];

export const CHAT_PHOTO_STATUSES = ['processing', 'ready', 'failed'] as const;
export type ChatPhotoStatus = (typeof CHAT_PHOTO_STATUSES)[number];

// Telegram takes 4,096 characters. A little less, so a rounding of its count never refuses a reply
export const CHAT_TEXT_MAX = 4000;
export const CHAT_GREETING_MAX = 500;
export const CHAT_PREVIEW_MAX = 120;

// ---------------------------------------------------------------------------------------------
// The channel (the Telegram card on Shop settings)

export const chatChannelSchema = z.object({
  id: z.uuid(),
  provider: z.enum(CHAT_PROVIDERS),
  // The bot's own name and @username, as Telegram said them. Never the token
  name: z.string(),
  username: z.string(),
  greeting: z.string().nullable(),
  connected: z.boolean(),
  connectedAt: z.iso.datetime(),
  lastUpdateAt: z.iso.datetime().nullable(),
  lastCheckedAt: z.iso.datetime().nullable(),
  problem: z.enum(CHAT_CHANNEL_PROBLEMS).nullable(),
  version: z.number().int(),
});
export type ChatChannel = z.infer<typeof chatChannelSchema>;

// null: this workspace never connected a bot
export const chatChannelCardSchema = z.object({ channel: chatChannelSchema.nullable() });
export type ChatChannelCard = z.infer<typeof chatChannelCardSchema>;

// "123456789:AA…", as @BotFather writes it. Checked here so a cut copy fails under the box, before
// any call to Telegram
export const TELEGRAM_TOKEN_PATTERN = /^\d{5,16}:[A-Za-z0-9_-]{30,64}$/;

// The same shape anywhere in a text
const TOKEN_INSIDE = /\d{5,16}:[A-Za-z0-9_-]{30,64}/;

// '' from an empty box, and null from another client, are both "no greeting"
const greetingSchema = z
  .string()
  .trim()
  .max(CHAT_GREETING_MAX, errorCode('too_long'))
  // The greeting goes to every new customer, and the audit log keeps it for good: a token pasted
  // into this box (it is the only one a connected bot's card has) would give the bot away
  .refine((value) => !TOKEN_INSIDE.test(value), errorCode('chat_greeting_token'))
  .transform((value) => (value === '' ? null : value))
  .nullable();

export const connectTelegramInputSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1, errorCode('required'))
    .regex(TELEGRAM_TOKEN_PATTERN, errorCode('chat_token_format')),
  greeting: greetingSchema,
});
export type ConnectTelegramInput = z.infer<typeof connectTelegramInputSchema>;

export const updateChatChannelInputSchema = z.object({
  greeting: greetingSchema,
  version: versionSchema,
});
export type UpdateChatChannelInput = z.infer<typeof updateChatChannelInputSchema>;

export const chatChannelVersionInputSchema = z.object({ version: versionSchema });

// ---------------------------------------------------------------------------------------------
// The conversations

const chatMemberSchema = z.object({ id: z.uuid(), name: z.string() });

export const chatConversationSchema = z.object({
  id: z.uuid(),
  provider: z.enum(CHAT_PROVIDERS),
  // What the customer calls themselves on Telegram. Not a customer of the books
  contactName: z.string(),
  contactUsername: z.string().nullable(),
  status: z.enum(CHAT_CONVERSATION_STATUSES),
  needsReply: z.boolean(),
  waitingSince: z.iso.datetime().nullable(),
  assignedTo: chatMemberSchema.nullable(),
  // The customer blocked the bot: nothing we send arrives
  blocked: z.boolean(),
  // false when blocked or when the bot is disconnected: the page then shows no text box
  canReply: z.boolean(),
  lastMessageAt: z.iso.datetime(),
  lastMessage: z.object({
    direction: z.enum(CHAT_DIRECTIONS),
    kind: z.enum(CHAT_MESSAGE_KINDS),
    text: z.string().nullable(),
  }),
});
export type ChatConversation = z.infer<typeof chatConversationSchema>;

export const chatMessageSchema = z.object({
  id: z.uuid(),
  direction: z.enum(CHAT_DIRECTIONS),
  author: z.enum(CHAT_AUTHORS),
  // The member's name; null for the customer, the greeting and a member whose account is gone
  authorName: z.string().nullable(),
  kind: z.enum(CHAT_MESSAGE_KINDS),
  text: z.string().nullable(),
  // Only on a photo. The url works for an hour or two and is null until the photo is ready
  photo: z.object({ status: z.enum(CHAT_PHOTO_STATUSES), url: z.string().nullable() }).nullable(),
  status: z.enum(CHAT_MESSAGE_STATUSES),
  error: z.enum(CHAT_SEND_ERRORS).nullable(),
  // When it happened: the provider's own time for a customer's message, when it was written for ours
  at: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const CHAT_VIEWS = ['waiting', 'mine', 'open', 'closed'] as const;
export type ChatView = (typeof CHAT_VIEWS)[number];

export const chatListQuerySchema = pageQuerySchema.extend({
  view: z.enum(CHAT_VIEWS).default('waiting'),
  search: z.string().trim().max(100).optional(),
});
export type ChatListQuery = z.infer<typeof chatListQuerySchema>;

export const chatConversationPageSchema = pageOf(chatConversationSchema);
export type ChatConversationPage = z.infer<typeof chatConversationPageSchema>;

// Newest first. The page turns them round
export const chatMessagePageSchema = pageOf(chatMessageSchema);
export type ChatMessagePage = z.infer<typeof chatMessagePageSchema>;

export const chatCountSchema = z.object({ waiting: z.number().int() });
export type ChatCount = z.infer<typeof chatCountSchema>;

export const sendChatMessageInputSchema = z.object({
  // Made by the page when the box is filled, once per message: a second click or a lost answer sends
  // the same key, and the API answers the message it has already
  clientKey: z.uuid(),
  text: z.string().trim().min(1, errorCode('required')).max(CHAT_TEXT_MAX, errorCode('too_long')),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageInputSchema>;

export const assignChatInputSchema = z.object({ to: z.enum(['me', 'nobody']) });
export const chatStatusInputSchema = z.object({ status: z.enum(CHAT_CONVERSATION_STATUSES) });

// ---------------------------------------------------------------------------------------------
// The webhook

// Any object passes. A shape we refuse would be a 4xx, and Telegram would send it again and again
export const telegramWebhookSchema = z.looseObject({});

// ---------------------------------------------------------------------------------------------
// The routes

const idParamsSchema = z.object({ id: z.uuid() });
const messageParamsSchema = z.object({ id: z.uuid(), messageId: z.uuid() });

export const chatRoutes = {
  getChannel: defineRoute({
    method: 'GET',
    path: '/storefront/chat-channel',
    summary: "The shop's chat bot (never its token)",
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    response: chatChannelCardSchema,
  }),
  // "create…" on purpose: gating.spec reads the name, and connecting a bot starts new work
  createTelegram: defineRoute({
    method: 'POST',
    path: '/storefront/chat-channel/telegram',
    summary: 'Connect a Telegram bot by its token, or connect it again',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 201,
    body: connectTelegramInputSchema,
    response: chatChannelSchema,
  }),
  updateChannel: defineRoute({
    method: 'PUT',
    path: '/storefront/chat-channel/:id',
    summary: 'Change the greeting',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    params: idParamsSchema,
    body: updateChatChannelInputSchema,
    response: chatChannelSchema,
  }),
  checkChannel: defineRoute({
    method: 'POST',
    path: '/storefront/chat-channel/:id/check',
    summary: 'Ask the provider whether the bot still works',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    params: idParamsSchema,
    response: chatChannelSchema,
  }),
  disconnectChannel: defineRoute({
    method: 'POST',
    path: '/storefront/chat-channel/:id/disconnect',
    summary: 'Forget the token and stop the messages; the conversations stay',
    auth: 'bearer',
    permission: 'storefront.manage',
    status: 200,
    params: idParamsSchema,
    body: chatChannelVersionInputSchema,
    response: chatChannelSchema,
  }),
  list: defineRoute({
    method: 'GET',
    path: '/storefront/chats',
    summary: 'The conversations of one view, a page at a time',
    auth: 'bearer',
    permission: 'storefront.chat.read',
    status: 200,
    query: chatListQuerySchema,
    response: chatConversationPageSchema,
  }),
  // Not /storefront/chats/count: "count" would be read as an id
  count: defineRoute({
    method: 'GET',
    path: '/storefront/chat-count',
    summary: 'How many conversations wait for an answer',
    auth: 'bearer',
    permission: 'storefront.chat.read',
    status: 200,
    response: chatCountSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/storefront/chats/:id',
    summary: 'One conversation',
    auth: 'bearer',
    permission: 'storefront.chat.read',
    status: 200,
    params: idParamsSchema,
    response: chatConversationSchema,
  }),
  messages: defineRoute({
    method: 'GET',
    path: '/storefront/chats/:id/messages',
    summary: "A conversation's messages, newest first",
    auth: 'bearer',
    permission: 'storefront.chat.read',
    status: 200,
    params: idParamsSchema,
    query: pageQuerySchema,
    response: chatMessagePageSchema,
  }),
  // 201: the message is made and queued. The worker sends it, and its status says how that went
  send: defineRoute({
    method: 'POST',
    path: '/storefront/chats/:id/messages',
    summary: 'Answer the customer; the worker sends it',
    auth: 'bearer',
    permission: 'storefront.chat.reply',
    status: 201,
    params: idParamsSchema,
    body: sendChatMessageInputSchema,
    response: chatMessageSchema,
  }),
  resend: defineRoute({
    method: 'POST',
    path: '/storefront/chats/:id/messages/:messageId/resend',
    summary: 'Send a failed message again',
    auth: 'bearer',
    permission: 'storefront.chat.reply',
    status: 200,
    params: messageParamsSchema,
    response: chatMessageSchema,
  }),
  assign: defineRoute({
    method: 'POST',
    path: '/storefront/chats/:id/assign',
    summary: 'Take a conversation, or give it back',
    auth: 'bearer',
    permission: 'storefront.chat.reply',
    status: 200,
    params: idParamsSchema,
    body: assignChatInputSchema,
    response: chatConversationSchema,
  }),
  setStatus: defineRoute({
    method: 'POST',
    path: '/storefront/chats/:id/status',
    summary: 'Close a conversation, or open it again',
    auth: 'bearer',
    permission: 'storefront.chat.reply',
    status: 200,
    params: idParamsSchema,
    body: chatStatusInputSchema,
    response: chatConversationSchema,
  }),
  // Telegram calls this. The channel's id is in the address, and its secret is in a header that the
  // handler checks before it reads the body
  telegramWebhook: defineRoute({
    method: 'POST',
    path: '/public/v1/chat/telegram/:id',
    summary: "Telegram's news for one bot (Telegram only, with the channel's secret)",
    auth: 'public',
    status: 200,
    params: idParamsSchema,
    body: telegramWebhookSchema,
    response: z.object({ ok: z.literal(true) }),
  }),
};
