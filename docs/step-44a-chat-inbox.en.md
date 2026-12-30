# Step 44a: chat inbox (Telegram), answered by the team

Status: agreed and built 2026-12-27, with no difference from the code below. Not tried against the real Telegram yet: do
the list in § 12 on the demo first.

## 1. What this step does

A customer opens the shop's Telegram bot and writes. The message shows in Omnivo, on a new page, **Shop → Inbox**. A
member of the team reads it and answers there. The customer gets the answer in Telegram.

There is **no AI in this step**. 44a builds the road that the AI drives on later:

| Step | What it adds |
|---|---|
| **44a** (this one) | The Telegram bot, the Inbox, answers by the team |
| 44b | The AI: from the greeting to a finished order, on Telegram. It stops when a member answers |
| 44c | WhatsApp (the official Cloud API, never a QR login) |
| 44d | A product from a photo, voice messages, the plan's monthly limit and the add-on |

Why this order: an AI needs a person to hand a hard question to. Without the Inbox there is nobody to hand it to. And
if the road loses a message, sends one twice or mixes up the order, a clever AI on top makes it worse, not better.

The way in and the way out:

```
customer writes in Telegram
  └─ Telegram POSTs to /public/v1/chat/telegram/<channel id>, with our secret in a header
API, in the request: ChatWebhooks
  ├─ checks the secret
  ├─ saves the conversation and the message
  ├─ emits chat.waiting        (only when a wait starts)   → the bell
  ├─ emits chat.photo_received (only for a photo)          → copies the photo
  └─ answers 200

member answers in the Inbox
  └─ POST /storefront/chats/<id>/messages: saves the message as "queued", emits chat.message_queued
worker, queue "chat": ChatSendHandler
  ├─ takes the oldest queued message of this chat ("sending")
  ├─ calls Telegram's sendMessage
  └─ writes how it ended: sent, or failed with a reason
```

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| C1 | **One bot per workspace. The owner makes it in @BotFather and pastes its token** on a "Telegram" card on Shop settings. | The bot has the shop's own name and picture. One shared Omnivo bot could not tell which shop a customer means. |
| C2 | **The token only goes in.** It is sealed with `CREDENTIALS_KEY`, and no answer, log or audit row ever has it. Of the webhook's secret, only the SHA-256 is kept. | Whoever has the token runs the bot and can read what customers write. |
| C3 | **Private chats only.** Groups, edits and unknown updates are answered 200 and left alone. | In a group everyone would read the shop's answer to one customer. |
| C4 | **An incoming message is saved in the request**, before the 200. No queue on the way in. | If our database is down we answer 500, and Telegram sends the update again. Its own retry is the safety net. |
| C5 | **An outgoing message is sent by the worker**, on a queue of its own, and the messages of one chat go in the order they were written. | Telegram can take 15 seconds. The page must not wait for it, and a slow report must not hold up an answer. |
| C6 | **A send whose answer was lost is never repeated by itself.** It fails with "may have arrived", and a person presses Send again. | Telegram has no key that makes a repeated send harmless. A customer who gets the same price twice is confused; one who gets an order text twice may pay twice. |
| C7 | **An optional greeting**, sent once to each new customer. It does not count as an answer. | A bot that says nothing after Start looks broken. |
| C8 | **Photos are copied into our storage and shown.** Voice, video, files and the rest are only named. We send text only. | A photo of a product is the most common question. Playing voice comes with 44d, which also reads it. The file ids are kept for that. |
| C9 | **The Inbox is shared by the team.** Views: Waiting (the longest wait first), Mine, Open, Closed. | One list, one truth. Who waits longest is answered first. |
| C10 | **Answering takes the chat** when nobody has it. A member may take it, give it back, close it and open it again. A new message opens a closed chat. | Two members do not answer the same customer, and nobody has to press an extra button first. |
| C11 | **The page asks again every few seconds** (3 s for the open chat, 10 s for the list, 30 s for the menu's count). No live connection. | The app already works like this for approvals and shop orders. An open stream per tab is new infrastructure for a gain of two seconds. |
| C12 | **The bell rings once per wait**, not once per message: the chat's own member, else everyone who may read the Inbox. It names the customer, never the text. No email. | Five short lines are one question. A bell is read over a shoulder. |
| C13 | **Two new permissions:** `storefront.chat.read` and `storefront.chat.reply`. The Shop manager and Manager templates get them, for new workspaces only. The card needs `storefront.manage`. | A packer can answer customers without seeing the shop's settings. In a workspace that exists already, the owner ticks them on the role. |
| C14 | **`feature.storefront` closes only "connect a bot".** Reading, answering and incoming messages stay open. A read-only workspace can't answer, like every other change. | The rule of step 24a: a flag closes what starts work, never what finishes it. |
| C15 | **Disconnecting forgets the token and keeps the conversations.** The same bot connected again is the same row, so its chats go on. | The chats are the shop's records. |
| C16 | **No audit row per answer.** Connecting, the greeting and disconnecting are audited. | The message itself already says who wrote it and when. |
| C17 | **`CHAT_MODE` is `fake` or `live`**, like `COURIER_MODE`. Production refuses `fake`. | Development, CI and the tests never call Telegram. |

### What is not built

AI, orders from the chat, WhatsApp and Messenger, sending a photo, playing voice, edited messages, groups, "read"
marks per member, deleting a conversation, saved answers, and a link between a chat and a customer of the books.

### Open points

- **The real Telegram was never called.** § 3 marks what its documentation does not say. Try one bot on the demo
  first.
- **A conversation is kept for good.** Names and messages are personal data. A rule for deleting old ones can come
  with 44b, when it is clear how much history the AI needs.

## 3. What Telegram does

From the [Bot API's documentation](https://core.telegram.org/bots/api), read in December 2026 (version 10.5):

- Every call is `POST https://api.telegram.org/bot<token>/<method>` with JSON. **The token is part of the address**,
  so an address must never reach a log, a browser or our database.
- `setWebhook` tells Telegram where to POST a bot's updates. The address must be HTTPS, on port 443, 80, 88 or 8443.
  `secret_token` comes back in the header `X-Telegram-Bot-Api-Secret-Token` of every update. That is how we know it is
  Telegram.
- A bot has **one** webhook, and the last `setWebhook` wins. So the demo and production can't share a bot, and neither
  can two workspaces.
- An answer that is not 2XX makes Telegram send the update again, "a reasonable number of attempts". The documentation
  gives no number and no timing. Updates are kept for at most 24 hours.
- `message_id` is unique inside its chat only, not in the whole bot.
- `sendMessage` takes 1 to 4,096 characters. The limits are about one message a second in one chat, and about 30 a
  second for the bot. Over it: error 429.
- A bot can't write first. The customer must press Start or write.
- `getFile` gives an address that works for at least one hour, for files up to 20 MB. **That address has the token in
  it.**

What the documentation does not say, and what this code assumes:

- **403 on `sendMessage` means the customer blocked the bot.** This is the well-known "bot was blocked by the user",
  but the documentation has no list of errors. A deactivated account may answer 403 as well. For us both mean the
  same: nothing arrives.
- **`my_chat_member` with the status `kicked` in a private chat means the customer blocked the bot.**

Check both on the demo with a second phone.

## 4. The order to build in

| Part | What | Section |
|---|---|---|
| 44a.1 | Contracts: lists, schemas, routes, permissions, error codes | § 5 |
| 44a.2 | Three tables and two migrations | § 6 |
| 44a.3 | The Telegram adapter, the fake, the config | § 7 |
| 44a.4 | The API and the worker | § 8 |
| 44a.5 | The app: the card, the Inbox, the menu, the bell, the mock | § 9 |
| 44a.6 | Tests and checks | § 10, § 11 |

After each part, run the type check. The parts depend on each other in this order. After part 1 the i18n package fails
its type check until the new words are in (§ 9.7), because every error code and permission needs words. So add the
words right after part 1.

A block marked `diff` changes a file that exists: a line with `+` is new, one with `-` goes away. Every other block is
new code. A long new file is shown in pieces, in order: put the pieces one after the other.

## 5. Contracts (44a.1)

### 5.1 `packages/contracts/src/chat.ts` (new)

The lists first:

```ts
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
```

- **`CHAT_PROVIDERS` has one word.** The database check, the adapter list and the schemas are all made from it. 44c
  adds `'whatsapp'`, and the type check then names every place that must learn it.
- **`CHAT_SEND_ERRORS` are error codes too**, so the page writes `errorText(message.error)` and needs no second list
  of sentences.
- **`CHAT_TEXT_MAX` is 4,000, not 4,096.** Our count and Telegram's may differ on emoji. A reply that our form accepts
  and Telegram refuses is the worst place to find that out.

The card's schemas:

```ts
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

// '' from an empty box, and null from another client, are both "no greeting"
const greetingSchema = z
  .string()
  .trim()
  .max(CHAT_GREETING_MAX, errorCode('too_long'))
  .transform((value) => (value === '' ? null : value))
  .nullable();

// "123456789:AA…", as @BotFather writes it. Checked here so a cut copy fails under the box, before
// any call to Telegram
export const TELEGRAM_TOKEN_PATTERN = /^\d{5,16}:[A-Za-z0-9_-]{30,64}$/;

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
```

- **No schema of an answer has the token.** Not even a masked one: the answer's Zod schema is what the API may send,
  so a mistake in the service can't leak it.
- **The greeting turns `''` into `null` in the schema.** An empty text box sends `''`. Without this the database check
  (1 to 500 characters) would refuse a save that only means "no greeting".
- **The token's pattern is checked here** so that half a copied token fails under the box at once, with no call.

The conversations and the messages:

```ts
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
```

- **`canReply` is worked out by the API.** The page does not have to know the two reasons (blocked, disconnected) to
  hide the box, and 44c adds a third one there (WhatsApp's 24 hours) without touching the page.
- **`clientKey`** is what makes a second click harmless. The page makes one per text; the API has a unique index on
  it.
- **`telegramWebhookSchema` accepts any object.** This is on purpose. If a strict schema refused an update, the answer
  would be 400, and Telegram would send the same update again and again, and hold the ones behind it.

The routes:

```ts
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
```

- **`createTelegram`** is named "create" because `gating.spec.ts` reads the names: a create route of a gated feature
  must be in the gated list, or the test fails.
- **`/storefront/chat-count` is not `/storefront/chats/count`.** The router could read `count` as an `:id`.
- **The webhook is `auth: 'public'`.** Telegram has no Omnivo sign-in. Its proof is the secret, which the handler
  checks.

### 5.2 The files that change

`packages/contracts/src/index.ts`:

```diff
@@ line 91 @@
 export * from './storefront-stock.js';
 export * from './shipping.js';
+export * from './chat.js';
 export * from './supplier-payments.js';
 export * from './supplier-refunds.js';
```

`packages/contracts/src/routes.ts`:

```diff
@@ line 46 @@
 } from './storefront-orders.js';
 import { shippingRoutes } from './shipping.js';
+import { chatRoutes } from './chat.js';
 import { storefrontPaymentRoutes } from './storefront-payments.js';
 import { storefrontPayoutRoutes } from './storefront-payouts.js';
@@ line 207 @@
   storefrontDomain: typeof storefrontDomainRoutes;
   shipping: typeof shippingRoutes;
+  chat: typeof chatRoutes;
   // Step 23: the platform's plans. The Admin console's (auth 'staff') and the website's
   adminPlans: typeof adminPlanRoutes;
@@ line 324 @@
   storefrontDomain: storefrontDomainRoutes,
   shipping: shippingRoutes,
+  chat: chatRoutes,
   adminPlans: adminPlanRoutes,
   adminPlanReleases: adminPlanReleaseRoutes,
```

`packages/contracts/src/permissions.ts`:

```diff
@@ line 74 @@
   // orders: a payout moves the courier's money into the bank, so it is the accountant's
   'storefront.payout.manage',
+  // Step 44a: the chat inbox. read: what customers wrote. reply: answer, take and close
+  'storefront.chat.read',
+  'storefront.chat.reply',
 ] as const;
 
@@ line 157 @@
   'storefront.order.manage': 'storefront',
   'storefront.payout.manage': 'storefront',
+  'storefront.chat.read': 'storefront',
+  'storefront.chat.reply': 'storefront',
 } as const satisfies Record<PermissionKey, PermissionGroup>;
```

`packages/contracts/src/gating.ts`:

```diff
@@ line 2 @@
 import { authRoutes } from './auth.js';
 import { billingPaymentRoutes } from './billing-payments.js';
+import { chatRoutes } from './chat.js';
 import { deviceRoutes } from './devices.js';
 import { documentOutputRoutes } from './document-output.js';
@@ line 80 @@
     shippingRoutes.createCourier,
     shippingRoutes.restoreCourier,
+    // Step 44a: connecting a bot. Reading and answering stay open: a customer is waiting
+    chatRoutes.createTelegram,
   ],
   // The worker also stops sending the schedules while the flag is off (they stay, paused in effect)
```

`packages/contracts/src/gating.spec.ts`:

```diff
@@ line 1 @@
 import { describe, expect, it } from 'vitest';
 
+import { chatRoutes } from './chat.js';
 import { approvalRoutes } from './approvals.js';
 import { billRoutes } from './bills.js';
@@ line 64 @@
     storefrontPaymentRoutes,
     shippingRoutes,
+    chatRoutes,
   ],
   'feature.scheduled_reports': [reportScheduleRoutes],
```


Only `createTelegram` goes into `PLAN_GATED_ROUTES`. None goes into `READ_ONLY_ALLOWED_ROUTES`: answering a customer
is a change, and a read-only workspace makes none. The webhook is no bearer route, so read only never stops it, and
the messages wait in the Inbox until the plan is paid.

`packages/contracts/src/attachments.ts`:

```diff
@@ line 6 @@
 // ফাইল কী কাজে লাগবে — প্রতিটার নিজের আকার আর ধরনের সীমা। নতুন কাজ (ইনভয়েস PDF, খরচের রসিদ)
 // = এখানে এক লাইন
-export const ATTACHMENT_PURPOSES = ['company_logo', 'storefront_image'] as const;
+export const ATTACHMENT_PURPOSES = ['company_logo', 'storefront_image', 'chat_photo'] as const;
 export type AttachmentPurpose = (typeof ATTACHMENT_PURPOSES)[number];
 
@@ line 31 @@
     contentTypes: ['image/png', 'image/jpeg', 'image/webp'],
   },
+  // Step 44a: a photo a customer sent in a chat. The worker saves it; no upload route takes one
+  chat_photo: {
+    maxBytes: 10 * 1024 * 1024,
+    contentTypes: ['image/png', 'image/jpeg', 'image/webp'],
+  },
 } satisfies Record<AttachmentPurpose, AttachmentRule>;
```

`chat_photo` is here for its size limit and for the `purpose` column. No upload route takes it: the worker writes the
file itself.

`packages/contracts/src/notifications.ts`:

```diff
@@ line 69 @@
   'storefront.domain_active',
   'storefront.domain_failed',
+  // Step 44a: params { id, name } — a customer waits for an answer in the Inbox
+  'storefront.chat_waiting',
 ] as const;
 export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
```

`packages/contracts/src/audit.ts`:

```diff
@@ line 344 @@
   'courier_account.restored',
   'storefront.default_courier_set',
+  // Step 44a: the shop's chat bot (entity = chat_channel). The token is never in the changes
+  'chat_channel.connected',
+  'chat_channel.updated',
+  'chat_channel.disconnected',
   'storefront_order.shipment_booked',
   'storefront_order.shipment_retried',
@@ line 430 @@
   'storefront_payment_gateway',
   'courier_account',
+  'chat_channel',
   'storefront_payout',
   'subscription_payment',
```

`packages/contracts/src/errors.ts`:

```diff
@@ line 894 @@
   'courier_panel_unreachable',
   'courier_history_limit',
+  // Step 44a: the chat inbox. On the Telegram card: a token with a wrong shape, one Telegram does
+  // not know, Telegram not answering, a bot another workspace has, a second bot here, and a server
+  // without CREDENTIALS_KEY
+  'chat_token_format',
+  'chat_token_rejected',
+  'chat_provider_unreachable',
+  'chat_bot_taken',
+  'chat_channel_exists',
+  'chat_key_missing',
+  // Why a message did not go (CHAT_SEND_ERRORS), and a Send again on one that did not fail
+  'chat_blocked',
+  'chat_channel_off',
+  'chat_send_failed',
+  'chat_send_refused',
+  'chat_send_unsure',
+  'chat_not_failed',
+  // The webhook without its secret, with a wrong one, or for a channel we do not have
+  'chat_webhook_token_invalid',
   // Step 28c: the courier's payout. No courier account picked; a bank account that is not an
   // active account holding money (or is a group, or is the courier's own COD account); no line, or
```


After this part run `pnpm --filter @omnivo/contracts build`, then `pnpm gen:openapi`, which writes
`packages/contracts/openapi.json` again. CI compares it.

## 6. Data (44a.2)

### 6.1 `packages/db/src/schema/chat.ts` (new)

```ts
import {
  CHAT_AUTHORS,
  CHAT_CHANNEL_PROBLEMS,
  CHAT_CONVERSATION_STATUSES,
  CHAT_DIRECTIONS,
  CHAT_GREETING_MAX,
  CHAT_MESSAGE_KINDS,
  CHAT_MESSAGE_STATUSES,
  CHAT_PHOTO_STATUSES,
  CHAT_PROVIDERS,
  CHAT_SEND_ERRORS,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { attachments } from './attachments.js';
import { tenants } from './tenants.js';

// Step 44a: the shop's chat inbox. The bot, the conversations and their messages. Migration 0131
// gives the three tables their rules.

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

// A list from the contracts as SQL. Written by code only, so sql.raw is safe
function sqlList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

// One bot. A disconnected one keeps its row (its conversations name it) and loses its token
export const chatChannels = pgTable(
  'chat_channels',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    provider: text('provider', { enum: CHAT_PROVIDERS }).notNull(),
    // The bot's own id at Telegram, as text: WhatsApp's ids (44c) are not numbers
    externalId: text('external_id').notNull(),
    username: text('username').notNull(),
    name: text('name').notNull(),
    // The bot's token, sealed with CREDENTIALS_KEY. NULL once disconnected
    tokenSealed: bytea('token_sealed'),
    keyVersion: smallint('key_version'),
    // The SHA-256 of the secret Telegram sends with every update. Made by us, never shown
    webhookSecretHash: text('webhook_secret_hash').notNull(),
    greeting: text('greeting'),
    connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
    lastUpdateAt: timestamp('last_update_at', { withTimezone: true }),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
    problem: text('problem', { enum: CHAT_CHANNEL_PROBLEMS }),
  },
  (table) => [
    unique('chat_channels_tenant_id_key').on(table.tenantId, table.id),
    // The same bot pasted again is the same row, so its old conversations go on
    unique('chat_channels_bot_key').on(table.tenantId, table.provider, table.externalId),
    // One workspace per bot, across all workspaces: Telegram sends a bot's news to one address
    uniqueIndex('chat_channels_connected_bot_idx')
      .on(table.provider, table.externalId)
      .where(sql`${table.disconnectedAt} IS NULL`),
    // One connected bot per workspace and provider
    uniqueIndex('chat_channels_connected_idx')
      .on(table.tenantId, table.provider)
      .where(sql`${table.disconnectedAt} IS NULL`),
    check(
      'chat_channels_values_check',
      sql`${table.provider} IN (${sqlList(CHAT_PROVIDERS)})
        AND (${table.problem} IS NULL OR ${table.problem} IN (${sqlList(CHAT_CHANNEL_PROBLEMS)}))
        AND (${table.greeting} IS NULL OR char_length(${table.greeting}) BETWEEN 1 AND ${sql.raw(String(CHAT_GREETING_MAX))})
        AND ${table.webhookSecretHash} ~ '^[0-9a-f]{64}$'`,
    ),
    // A connected bot has its token; a disconnected one has none
    check(
      'chat_channels_token_check',
      sql`CASE WHEN ${table.disconnectedAt} IS NULL
          THEN num_nonnulls(${table.tokenSealed}, ${table.keyVersion}) = 2
            AND octet_length(${table.tokenSealed}) BETWEEN 29 AND 256
          ELSE num_nonnulls(${table.tokenSealed}, ${table.keyVersion}) = 0
        END`,
    ),
  ],
);
```

- **Two partial unique indexes, and they say different things.** `chat_channels_connected_bot_idx` is across *all*
  workspaces: one bot, one workspace. `chat_channels_connected_idx` is inside one: one connected bot. Both have `WHERE
  disconnected_at IS NULL`, so a bot can move to another workspace after the first one disconnects it.
- **`chat_channels_bot_key` has no `WHERE`.** That is what makes the same bot, connected again, the same row (C15).
  Without it each reconnect would start an empty Inbox and leave the old chats on a dead channel.
- **`chat_channels_token_check`** says in the database what C2 and C15 say in words: connected means a token,
  disconnected means none. A bug can't leave a token behind.

```ts
// One customer's chat with one bot
export const chatConversations = pgTable(
  'chat_conversations',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    channelId: uuid('channel_id').notNull(),
    externalChatId: text('external_chat_id').notNull(),
    contactName: text('contact_name').notNull(),
    contactUsername: text('contact_username'),
    status: text('status', { enum: CHAT_CONVERSATION_STATUSES }).notNull().default('open'),
    needsReply: boolean('needs_reply').notNull().default(false),
    // The first message nobody answered yet
    waitingSince: timestamp('waiting_since', { withTimezone: true }),
    // A user's id with no foreign key, like created_by: a person's account can be deleted (31b)
    assignedTo: uuid('assigned_to'),
    blockedAt: timestamp('blocked_at', { withTimezone: true }),
    // A copy of the last message, so the list never reads the messages
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull(),
    lastMessageDirection: text('last_message_direction', { enum: CHAT_DIRECTIONS }).notNull(),
    lastMessageKind: text('last_message_kind', { enum: CHAT_MESSAGE_KINDS }).notNull(),
    lastMessageText: text('last_message_text'),
  },
  (table) => [
    unique('chat_conversations_tenant_id_key').on(table.tenantId, table.id),
    unique('chat_conversations_chat_key').on(table.tenantId, table.channelId, table.externalChatId),
    foreignKey({
      name: 'chat_conversations_channel_fk',
      columns: [table.tenantId, table.channelId],
      foreignColumns: [chatChannels.tenantId, chatChannels.id],
    }),
    // Open, Mine and Closed: newest first
    index('chat_conversations_list_idx').on(
      table.tenantId,
      table.status,
      table.lastMessageAt,
      table.id,
    ),
    // Waiting, and the menu's count: longest wait first
    index('chat_conversations_waiting_idx')
      .on(table.tenantId, table.waitingSince, table.id)
      .where(sql`${table.needsReply}`),
    check(
      'chat_conversations_values_check',
      sql`${table.status} IN (${sqlList(CHAT_CONVERSATION_STATUSES)})
        AND ${table.lastMessageDirection} IN (${sqlList(CHAT_DIRECTIONS)})
        AND ${table.lastMessageKind} IN (${sqlList(CHAT_MESSAGE_KINDS)})`,
    ),
    // Waiting and its start go together, and a closed chat never waits
    check(
      'chat_conversations_waiting_check',
      sql`${table.needsReply} = (${table.waitingSince} IS NOT NULL)
        AND (NOT ${table.needsReply} OR ${table.status} = 'open')`,
    ),
  ],
);
```

- **`last_message_*` is a copy.** The list shows 30 chats with their last line. Without the copy, each poll of each
  open tab would search 30 times in the biggest table.
- **`waiting_since` is the first message without an answer, not the last.** With the last one, a customer who writes
  again because nobody answers would go to the *end* of the line.
- **`assigned_to` has no foreign key.** Step 31b deletes people. A foreign key would block that delete, and
  `created_by` has none for the same reason.
- **`chat_conversations_waiting_check`** keeps "waiting" and its time together, and says a closed chat never waits.
  The first bug in this area would be a chat that is closed and still counted in the menu, and nobody could find it.
- **The list index has no `DESC`.** Postgres reads it backwards for "newest first". Writing `.desc()` in Drizzle makes
  `DESC NULLS LAST`, which does not match the query's plain `ORDER BY … DESC`, so the index would not be used for the
  order.

```ts
export const chatMessages = pgTable(
  'chat_messages',
  {
    // uuidv7, so ids go up with time: the order on the screen and the order of sending
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    conversationId: uuid('conversation_id').notNull(),
    direction: text('direction', { enum: CHAT_DIRECTIONS }).notNull(),
    author: text('author', { enum: CHAT_AUTHORS }).notNull(),
    authorUserId: uuid('author_user_id'),
    kind: text('kind', { enum: CHAT_MESSAGE_KINDS }).notNull(),
    text: text('text'),
    // Telegram's message_id: unique inside one chat, not in the whole bot
    externalId: text('external_id'),
    // Telegram's own time of the message. Shown, never used for the order
    providerAt: timestamp('provider_at', { withTimezone: true }),
    // Telegram's id of the file, kept for the kinds 44a only names (44d: voice)
    externalFileId: text('external_file_id'),
    photoStatus: text('photo_status', { enum: CHAT_PHOTO_STATUSES }),
    attachmentId: uuid('attachment_id'),
    // The page's key of one reply, so a second click makes no second message
    clientKey: uuid('client_key'),
    status: text('status', { enum: CHAT_MESSAGE_STATUSES }).notNull(),
    error: text('error', { enum: CHAT_SEND_ERRORS }),
    // When the worker started to send it
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: 'chat_messages_conversation_fk',
      columns: [table.tenantId, table.conversationId],
      foreignColumns: [chatConversations.tenantId, chatConversations.id],
    }),
    foreignKey({
      name: 'chat_messages_attachment_fk',
      columns: [table.tenantId, table.attachmentId],
      foreignColumns: [attachments.tenantId, attachments.id],
    }),
    // One page of a chat
    index('chat_messages_page_idx').on(table.tenantId, table.conversationId, table.id),
    // Telegram sends an update again when it is not sure we got it: the second one finds this row
    uniqueIndex('chat_messages_external_idx')
      .on(table.tenantId, table.conversationId, table.externalId)
      .where(sql`${table.externalId} IS NOT NULL`),
    uniqueIndex('chat_messages_client_key_idx')
      .on(table.tenantId, table.conversationId, table.clientKey)
      .where(sql`${table.clientKey} IS NOT NULL`),
    // What the worker still has to send
    index('chat_messages_unsent_idx')
      .on(table.tenantId, table.conversationId, table.id)
      .where(sql`${table.status} IN ('queued', 'sending')`),
    check(
      'chat_messages_values_check',
      sql`${table.author} IN (${sqlList(CHAT_AUTHORS)})
        AND ${table.kind} IN (${sqlList(CHAT_MESSAGE_KINDS)})
        AND ${table.status} IN (${sqlList(CHAT_MESSAGE_STATUSES)})
        AND (${table.photoStatus} IS NULL OR ${table.photoStatus} IN (${sqlList(CHAT_PHOTO_STATUSES)}))
        AND (${table.error} IS NULL OR ${table.error} IN (${sqlList(CHAT_SEND_ERRORS)}))`,
    ),
    // In = the customer's and received; out = ours, with a text and a sending status
    check(
      'chat_messages_direction_check',
      sql`CASE ${table.direction}
          WHEN 'in' THEN ${table.author} = 'customer' AND ${table.status} = 'received'
          WHEN 'out' THEN ${table.author} <> 'customer' AND ${table.status} <> 'received'
            AND ${table.kind} = 'text' AND ${table.text} IS NOT NULL
          ELSE false
        END`,
    ),
    check(
      'chat_messages_error_check',
      sql`(${table.status} = 'failed') = (${table.error} IS NOT NULL)`,
    ),
  ],
);
```

- **The order is the order of `id`** (uuidv7, ours), never Telegram's time. Telegram counts in whole seconds, so two
  quick messages can have the same time, and our own messages have a different clock.
- **`chat_messages_external_idx`** is per conversation, because `message_id` is unique per chat only. It is what makes
  Telegram's second try harmless.
- **`chat_messages_direction_check`** makes a wrong mix impossible: a customer's message is always `received`, ours
  always has a text and a sending status.

### 6.2 The files that change

`packages/db/src/schema/index.ts`:

```diff
@@ line 61 @@
 export * from './storefront-payments.js';
 export * from './storefront-shipping.js';
+export * from './chat.js';
 export * from './storefront-domains.js';
 export * from './storefront-payouts.js';
```

`packages/db/src/schema/outbox-events.ts`:

```diff
@@ line 64 @@
   // emails its owners, each in their own language, unless the warning was closed meanwhile
   'workspace.deletion_warning',
+  // Step 44a: messages to send in a chat, a customer who waits, a customer's photo to fetch
+  'chat.message_queued',
+  'chat.waiting',
+  'chat.photo_received',
 ] as const;
 export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];
```

`packages/db/src/permission-catalog.ts`:

```diff
@@ line 82 @@
   'storefront.payout.manage':
     "Record the couriers' payouts of the shop's cash on delivery money into the bank, and void them",
+  'storefront.chat.read': "Read the shop's chats with its customers",
+  'storefront.chat.reply': "Answer the shop's customers in the chat, and take and close chats",
 } satisfies Record<PermissionKey, string>;
```


### 6.3 Migrations

`0130` is made by Drizzle. `0131` is written by hand, because Drizzle knows no policies and no functions:

```sh
MIGRATOR_DATABASE_URL=postgres://unused pnpm --filter @omnivo/db exec drizzle-kit generate --name=chat
pnpm --filter @omnivo/db exec drizzle-kit generate --custom --name=chat-rules
```

`generate` does not connect to a database, but `drizzle.config.ts` wants the variable to be there. Use the one from
your `.env` if it is loaded. If another step took `0130` first, the numbers move; nothing else depends on them.

`packages/db/migrations/0131_chat-rules.sql`:

```sql
-- Custom SQL migration file, put your code below! --
-- Step 44a: who may read and write the chat tables 0130 made.

-- 1) The tenant rules (as in 0078), and the delete of a whole workspace (as in 0126): without
--    workspace_purge the console could not delete a workspace that has a chat
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT unnest(ARRAY['chat_channels', 'chat_conversations', 'chat_messages'])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)
         WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      t
    );
    EXECUTE format(
      'CREATE POLICY workspace_purge ON %I FOR ALL TO omnivo_migrator
         USING (tenant_id = NULLIF(current_setting(''app.purge_tenant'', true), '''')::uuid)',
      t
    );
  END LOOP;
END $$;

-- 2) From a webhook's address to its workspace. Telegram knows only the channel's id, so no
--    app.tenant_id is set yet. The function answers one row for one id: the workspace and the
--    secret's hash. Nothing for an unknown id, a disconnected bot or a deleted workspace.
--    SECURITY DEFINER with a policy for its owner, as 0078's courier_account_for_webhook
CREATE POLICY chat_webhook_lookup ON chat_channels
  FOR SELECT TO omnivo_migrator
  USING (true);

CREATE FUNCTION chat_channel_for_webhook(channel_id uuid, provider_name text)
  RETURNS TABLE (tenant_id uuid, webhook_secret_hash text)
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = pg_catalog, public
AS $$
  SELECT c.tenant_id, c.webhook_secret_hash
  FROM chat_channels c
  JOIN tenants t ON t.id = c.tenant_id
  WHERE c.id = channel_id AND c.provider = provider_name AND c.disconnected_at IS NULL
    AND t.deleted_at IS NULL
$$;

REVOKE EXECUTE ON FUNCTION chat_channel_for_webhook(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION chat_channel_for_webhook(uuid, text) TO omnivo_app;

-- 3) No grant to omnivo_public or omnivo_shop: the shop's website never reads a chat
```

- **`workspace_purge` on all three tables.** Step 31b deletes a workspace through this policy. Without it, a workspace
  with a chat could not be deleted, and `rls-coverage` and `console-people-delete.int.spec.ts` fail.
- **`chat_channel_for_webhook()`**: when Telegram calls, no workspace is known yet, so row level security shows no
  row. This function answers one narrow question for one id. It returns the *hash* of the secret, never the token, and
  only `omnivo_app` may run it.
- **`disconnected_at IS NULL` is inside the function**, so a disconnected bot gets the same 401 as an unknown id.
- **Both migrations only add.** The old API keeps running while they run and does not see the new tables.

## 7. The adapter and the config (44a.3)

The folder `apps/api/src/chat/` knows Telegram and nothing about our tables. The folder
`apps/api/src/storefront/chat/` (§ 8) knows our tables and nothing about Telegram. This is the couriers' split, and
44c is then one more class.

### 7.1 `apps/api/src/chat/chat.ts` (new)

```ts
import type { ChatChannelProblem, ChatMessageKind, ChatProvider } from '@omnivo/contracts';

// Step 44a: what a chat provider can do for us, in our own words. Telegram is the first; WhatsApp
// (44c) is another class with the same methods. Nothing outside this folder knows a provider's API.

export interface ChatBot {
  externalId: string;
  username: string;
  name: string;
}

export type BotAnswer =
  { kind: 'bot'; bot: ChatBot } | { kind: 'problem'; problem: ChatChannelProblem };

// How one send ended:
// - sent: the provider's id of the message
// - blocked: the customer blocked the bot. Nothing we send arrives until they come back
// - refused: the provider will never take this message
// - rejected: the token does not work any more
// - later: nothing was sent, and a later try may work (too many messages, no connection)
// - unsure: the request went out and no answer came. It may have been sent, so nobody tries again
//   by themselves
export type SendAnswer =
  | { kind: 'sent'; externalId: string }
  | { kind: 'blocked' | 'refused' | 'rejected' | 'later' | 'unsure' };

export type FileAnswer =
  | { kind: 'file'; body: Uint8Array }
  // gone: no such file, or it is too big. later: try again
  | { kind: 'gone' }
  | { kind: 'later' };

// One update from the provider, read
export type ChatNews =
  | {
      kind: 'message';
      externalChatId: string;
      externalId: string;
      contactName: string;
      contactUsername: string | null;
      at: Date;
      message: { kind: ChatMessageKind; text: string | null; fileId: string | null };
    }
  | { kind: 'blocked'; externalChatId: string; blocked: boolean }
  // A group, an edit, a shape we do not know: answered 200 and left alone
  | { kind: 'ignored' };

export interface ChatAdapter {
  // Whose token this is
  bot(token: string): Promise<BotAnswer>;
  // Send the bot's news to our address, with the secret in every request
  setWebhook(token: string, url: string, secret: string): Promise<ChatChannelProblem | null>;
  removeWebhook(token: string): Promise<void>;
  // Does the news still come to our address?
  health(token: string, url: string): Promise<ChatChannelProblem | null>;
  send(token: string, externalChatId: string, text: string): Promise<SendAnswer>;
  file(token: string, fileId: string, maxBytes: number): Promise<FileAnswer>;
  readNews(body: unknown): ChatNews;
}

export type ChatAdapters = Record<ChatProvider, ChatAdapter>;
```

**`SendAnswer` is the most important type of this step.** The easy version has two words, "ok" and "error". Then the
worker must guess: try again (and maybe send twice) or not (and maybe send never). `later` means "nothing went out,
try again". `unsure` means "maybe it went out, don't". The adapter knows the difference, so the adapter says it.

### 7.2 `apps/api/src/chat/telegram-update.ts` (new)

```ts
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
```

- **`safeParse` and `ignored`, never `parse`.** An error here would be a 500, and Telegram would send the same update
  until it gives up, with the newer ones waiting behind it.
- **The NUL character** can't be stored in a Postgres `text`. One in a message would break the `INSERT` the same way.
- **`Array.from(value)`** cuts by whole characters. `value.slice(0, 4000)` can cut an emoji in half, and the half is
  not valid text.
- **`/start` is its own kind.** Telegram's Start button sends that text. As a normal message, every curious person who
  opens the bot would be "waiting for an answer".

### 7.3 `apps/api/src/chat/telegram-adapter.ts` (new)

```ts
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
```

- **`NEVER_LEFT`** lists the network errors that happen before the request leaves: no such host, connection refused.
  Only these, and 429, are `later`. A timeout is **not** in the list: the message may have arrived and only the answer
  was lost.
- **5xx is `unsure`** for the same reason. A server that broke may have sent it before it broke.
- **The log has the method's name and a code only.** Some network errors carry the whole address in their text, and
  the address holds the token.
- **`max_connections: 1`** makes Telegram deliver one update at a time. With the default (40), "Do you have it in XL?"
  and "the blue one" can arrive at the same moment and be saved the wrong way round. The price is speed: a bot that
  gets many messages a second would wait. For one shop that is far away, and it is one number to change.
- **No `parse_mode`.** With Markdown on, a member who types `5*3` gets an error from Telegram, because the `*` is
  never closed.
- **`health()` looks at `pending_update_count` too.** Telegram keeps `last_error_date` after the trouble is over.
  Alone it would say "failing" for good after one bad minute.
- **`webhook_taken`** finds the case where someone pasted the same token into another program: Telegram then sends the
  messages there, and our side sees only silence.

### 7.4 `apps/api/src/chat/fake-chat.ts` and `create-chats.ts` (new)

```ts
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
```

```ts
import type { ChatConfig } from '../config.js';
import type { ChatAdapters } from './chat.js';
import { FakeChat } from './fake-chat.js';
import { TelegramAdapter } from './telegram-adapter.js';

// Step 44a: this process's chat adapters, by CHAT_MODE. The API and the worker both provide it as
// CHATS, like COURIERS
export function createChats(config: ChatConfig): ChatAdapters {
  return { telegram: config.mode === 'fake' ? new FakeChat() : new TelegramAdapter() };
}
```


The fake reads updates with the real `readTelegramUpdate`, so development and the tests run the real reading code. It
prints the webhook's address and secret, so you can be the customer:

```sh
curl -X POST http://localhost:3000/public/v1/chat/telegram/<channel id> \
  -H 'content-type: application/json' -H 'x-telegram-bot-api-secret-token: <secret>' \
  -d '{"message":{"message_id":1,"date":1798300000,"chat":{"id":5,"type":"private"},"from":{"first_name":"Farhana"},"text":"Do you have it in XL?"}}'
```

Raise `message_id` for each new message: the same number is "Telegram sent it twice" and is dropped.

### 7.5 The config

`apps/api/src/config.ts`:

```diff
@@ line 74 @@
 });
 
+// Step 44a: the chat inbox. fake: chat/fake-chat.ts, for development, CI and the tests. live:
+// Telegram's own API. Left out: live in production, fake everywhere else, like COURIER_MODE. Both
+// processes read it: the API connects a bot, and the worker sends the messages
+const chatEnvSchema = z.object({ CHAT_MODE: z.enum(['fake', 'live']).optional() });
+
 // Step 29f: a shop on its own domain (docs/step-29-storefront-designs.en.md § 15, decisions G3 and
 // G8). Both processes read it, through one function (domainsConfig), so the two never disagree: the
@@ line 110 @@
   .extend(paymentEnvSchema.shape)
   .extend(shippingEnvSchema.shape)
+  .extend(chatEnvSchema.shape)
   .extend(domainsEnvSchema.shape)
   .extend({
@@ line 157 @@
   .extend(paymentEnvSchema.shape)
   .extend(shippingEnvSchema.shape)
+  .extend(chatEnvSchema.shape)
   .extend(domainsEnvSchema.shape)
   .extend({
@@ line 272 @@
 export type ShippingConfig = ReturnType<typeof shippingConfig>;
 
+// Step 44a: the chat's mode, and CREDENTIALS_KEY for the bots' tokens (sealed for 'chat_channels')
+function chatConfig(
+  e: z.output<typeof chatEnvSchema> & { NODE_ENV: string },
+  payments: PaymentsConfig,
+) {
+  const production = e.NODE_ENV === 'production';
+  const mode = e.CHAT_MODE ?? (production ? 'live' : 'fake');
+  // The fake says "sent" and sends nothing: on a live shop every customer would wait for good
+  if (production && mode === 'fake') {
+    throw new Error(
+      'Invalid environment — CHAT_MODE=fake sends nothing for real, so production cannot use it.',
+    );
+  }
+  return { mode, credentialsKey: payments.credentialsKey };
+}
+
+export type ChatConfig = ReturnType<typeof chatConfig>;
+
 // The SMS's mail server (SMS_SMTP_URL above). In development and the tests SMTP_URL is Mailpit, so
 // the SMS go there too. Production must name it: there SMTP_URL may be the real email service, and
@@ line 402 @@
     // Step 28a: the couriers (fake or live) and the same key, for the courier accounts' keys
     shipping: shippingConfig(e, payments),
+    // Step 44a: the chat inbox
+    chat: chatConfig(e, payments),
     // Step 29f: the shops' own domains (the card's words; the API never calls Cloudflare)
     domains: domainsConfig(e),
@@ line 473 @@
     // Step 28a: the worker books the API parcels and polls the ones on their way
     shipping: shippingConfig(e, payments),
+    // Step 44a: the chat inbox
+    chat: chatConfig(e, payments),
     // Step 29f: the shops' own domains: the worker makes and checks them at Cloudflare
     domains: domainsConfig(e),
@@ line 502 @@
       backoffMs: 60_000,
     },
+    // Step 44a: a chat message tries again after 5, 10, 20, 40 and 80 seconds, about 2.5 minutes in
+    // all. Long enough for Telegram's "wait" after too many messages; short enough that the member
+    // still has the chat open when it says "not sent"
+    chatRetry: {
+      attempts: 6,
+      backoffMs: 5_000,
+    },
     // Published outbox rows are kept this long for debugging ("did the event go out?"), then
     // deleted by an hourly job
```

`.env.example`:

```diff
@@ line 66 @@
 # keys are sealed with CREDENTIALS_KEY above
 # COURIER_MODE=fake
+# Step 44a: the chat inbox, read by the API and the worker. CHAT_MODE is fake (calls nobody; write as
+# a customer by posting to the webhook) or live (Telegram itself, which can only call an https
+# address); left out, fake outside production and live in production, which refuses fake
+# CHAT_MODE=fake
 # Step 26f.5: the shop's server (apps/shop) reads these, not the API. Left out, it shows the mock
 # shop. To see a launched shop from the API: SHOP_SOURCE=api SHOP_API_URL=http://localhost:3000
```

- **Production refuses `fake` at start.** The fake says "sent" and sends nothing. A live shop would believe it
  answered.
- **`chatRetry` is 6 tries over about 2.5 minutes.** It must be longer than the worker's 60-second "stale" limit (§
  8.4), or the tries would end before a dead worker's message can be cleared. It should be short, because the member
  still has the chat open and must learn that the answer did not go.

`apps/api/src/infra/tokens.ts`:

```diff
@@ line 22 @@
 export const SHIPPING_CONFIG = Symbol('SHIPPING_CONFIG');
 export const COURIERS = Symbol('COURIERS');
+// Step 44a: the chat's part of the config, and the adapters made from it (chat/chat.ts)
+export const CHAT_CONFIG = Symbol('CHAT_CONFIG');
+export const CHATS = Symbol('CHATS');
 // Step 39: the Steadfast panel reader for the phone check (shipping/phone-history.ts). API only
 export const PHONE_HISTORY = Symbol('PHONE_HISTORY');
```

`apps/api/src/infra/infra.module.ts`:

```diff
@@ line 15 @@
 import { StorageService } from '../storage/storage.service.js';
 import { createGateway } from '../payments/create-gateway.js';
+import { createChats } from '../chat/create-chats.js';
 import { createCouriers, createPhoneHistory } from '../shipping/create-couriers.js';
 import {
   AUTH,
   CONFIG,
+  CHAT_CONFIG,
+  CHATS,
   COURIERS,
   DB,
@@ line 74 @@
         { provide: SHIPPING_CONFIG, useValue: config.shipping },
         { provide: COURIERS, useFactory: () => createCouriers(config.shipping) },
+        // Step 44a: the chat adapters: connecting a bot and reading its webhook
+        { provide: CHAT_CONFIG, useValue: config.chat },
+        { provide: CHATS, useFactory: () => createChats(config.chat) },
         // Step 39: the panel reader for the phone check on a shop order
         { provide: PHONE_HISTORY, useFactory: () => createPhoneHistory(config.shipping) },
@@ line 89 @@
         SHIPPING_CONFIG,
         COURIERS,
+        CHAT_CONFIG,
+        CHATS,
         PHONE_HISTORY,
       ],
```

`apps/api/src/payments/credentials.ts`:

```diff
@@ line 22 @@
 // ('courier_accounts.panel'), so its box and the keys' box can't be swapped in the row and opened
 export type SealedTable =
-  'storefront_payment_gateways' | 'courier_accounts' | 'courier_accounts.panel' | 'platform_staff';
+  | 'storefront_payment_gateways'
+  | 'courier_accounts'
+  | 'courier_accounts.panel'
+  | 'platform_staff'
+  | 'chat_channels';
 
 // What the seal is tied to, besides the key: the table and the workspace. GCM checks this
```

`'chat_channels'` in `SealedTable` ties the seal to this table. A sealed box copied from another table, or from
another workspace, does not open.

## 8. The API and the worker (44a.4)

### 8.1 `apps/api/src/storefront/chat/chat-keys.ts` (new)

```ts
import { type CredentialsKey, openSecret, sealSecret } from '../../payments/credentials.js';

// Step 44a: a bot's token in its own box, sealed for this table and this workspace: a box copied to
// another table or another workspace does not open
export function sealBotToken(
  key: CredentialsKey,
  tenantId: string,
  token: string,
): { tokenSealed: Buffer; keyVersion: number } {
  const { sealed, keyVersion } = sealSecret(key, 'chat_channels', tenantId, token);
  return { tokenSealed: sealed, keyVersion };
}

// null: disconnected, no CREDENTIALS_KEY here, or a box sealed by another key
export function openBotToken(
  key: CredentialsKey | null,
  row: { tenantId: string; tokenSealed: Buffer | null; keyVersion: number | null },
): string | null {
  if (key === null || row.tokenSealed === null || row.keyVersion === null) return null;
  return openSecret(key, 'chat_channels', row.tenantId, row.tokenSealed, row.keyVersion);
}
```


### 8.2 `channels.service.ts` (new): the card

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ChatChannel,
  type ChatChannelCard,
  type ChatChannelProblem,
  type ConnectTelegramInput,
  routes,
  type UpdateChatChannelInput,
} from '@omnivo/contracts';
import { chatChannels } from '@omnivo/db';
import { and, desc, eq, sql } from 'drizzle-orm';

import type { ChatAdapters } from '../../chat/chat.js';
import { audit, created, diff } from '../../common/audit/audit.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { AppError, notFound, versionConflict } from '../../common/http/app-error.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { ChatConfig, Config } from '../../config.js';
import { CHAT_CONFIG, CHATS, CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import type { CredentialsKey } from '../../payments/credentials.js';
import { newToken, tokenHash } from '../orders/order-secrets.js';
import { openBotToken, sealBotToken } from './chat-keys.js';

type ChannelRow = typeof chatChannels.$inferSelect;

// What the audit log says. Never the token
function snapshot(row: ChannelRow) {
  return {
    provider: row.provider,
    bot: `@${row.username}`,
    greeting: row.greeting,
    status: row.disconnectedAt === null ? 'connected' : 'disconnected',
  };
}

function connectProblem(problem: ChatChannelProblem): AppError {
  return problem === 'rejected'
    ? new AppError(422, 'chat_token_rejected', 'Telegram does not know this token.', {
        fieldErrors: { token: ['chat_token_rejected'] },
      })
    : new AppError(503, 'chat_provider_unreachable', 'Telegram did not connect the bot.');
}

// Step 44a: the Telegram card on Shop settings. storefront.manage on every route
@Injectable()
export class ChatChannelsService {
  private readonly logger = new Logger(ChatChannelsService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(CHAT_CONFIG) private readonly chat: ChatConfig,
    @Inject(CHATS) private readonly chats: ChatAdapters,
  ) {}

  card(): Promise<ChatChannelCard> {
    return this.withTenant(async (tx) => {
      // The connected one, else the one disconnected last
      const [row] = await tx
        .select()
        .from(chatChannels)
        .where(eq(chatChannels.tenantId, getTenantId()))
        .orderBy(sql`${chatChannels.disconnectedAt} DESC NULLS FIRST`, desc(chatChannels.id))
        .limit(1);
      return { channel: row === undefined ? null : toChannel(row) };
    });
  }

  // Ask Telegram who the bot is, save the row, then point the bot at us. In this order: the row's
  // unique index is what says "another workspace has this bot", so it must be asked before
  // setWebhook takes the bot's messages away from that workspace
  async connect(input: ConnectTelegramInput): Promise<ChatChannel> {
    const key = this.key();
    const answer = await this.chats.telegram.bot(input.token);
    if (answer.kind === 'problem') throw connectProblem(answer.problem);
    const { bot } = answer;
    const secret = newToken();
    const now = new Date();
    const row = await this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const { userId } = currentPrincipal();
      const values = {
        username: bot.username,
        name: bot.name,
        ...sealBotToken(key, tenantId, input.token),
        webhookSecretHash: tokenHash(secret),
        greeting: input.greeting,
        connectedAt: now,
        disconnectedAt: null,
        lastCheckedAt: now,
        problem: null,
        updatedBy: userId,
      };
      const saved = await tx
        .insert(chatChannels)
        .values({
          tenantId,
          provider: 'telegram',
          externalId: bot.externalId,
          createdBy: userId,
          ...values,
        })
        .onConflictDoUpdate({
          target: [chatChannels.tenantId, chatChannels.provider, chatChannels.externalId],
          set: { ...values, version: sql`${chatChannels.version} + 1`, updatedAt: now },
        })
        .returning()
        .catch((error: unknown) => {
          throw takenError(error) ?? error;
        });
      const [first] = saved;
      if (first === undefined) throw new Error('Chat channel insert returned no row');
      await audit(tx, {
        action: 'chat_channel.connected',
        entityType: 'chat_channel',
        entityId: first.id,
        changes: created(snapshot(first)),
      });
      return first;
    });
    const problem = await this.chats.telegram.setWebhook(
      input.token,
      this.webhookUrl(row.id),
      secret,
    );
    if (problem !== null) {
      // A bot that gets no messages must not look connected
      await this.markDisconnected(row.id, row.version, problem);
      throw connectProblem(problem);
    }
    return toChannel(row);
  }

  update(id: string, input: UpdateChatChannelInput): Promise<ChatChannel> {
    return this.withTenant(async (tx) => {
      const before = await this.lock(tx, id, input.version);
      const after = await this.save(tx, id, { greeting: input.greeting });
      await audit(tx, {
        action: 'chat_channel.updated',
        entityType: 'chat_channel',
        entityId: id,
        changes: diff(snapshot(before), snapshot(after)),
      });
      return toChannel(after);
    });
  }

  // Telegram is asked outside any transaction, so no row is locked while it thinks
  async check(id: string): Promise<ChatChannel> {
    const row = await this.withTenant((tx) => this.find(tx, id));
    if (row.disconnectedAt !== null) return toChannel(row);
    const token = openBotToken(this.chat.credentialsKey, row);
    if (token === null) this.logger.error(`The token of chat channel ${id} cannot be opened`);
    let problem: ChatChannelProblem | null = 'rejected';
    if (token !== null) {
      const bot = await this.chats[row.provider].bot(token);
      problem =
        bot.kind === 'problem'
          ? bot.problem
          : await this.chats[row.provider].health(token, this.webhookUrl(id));
    }
    return this.withTenant(async (tx) => {
      const [after] = await tx
        .update(chatChannels)
        // No version bump: a check changes nothing the form holds
        .set({ lastCheckedAt: new Date(), problem })
        .where(and(eq(chatChannels.tenantId, getTenantId()), eq(chatChannels.id, id)))
        .returning();
      if (after === undefined) throw notFound('Chat channel');
      return toChannel(after);
    });
  }

  async disconnect(id: string, version: number): Promise<ChatChannel> {
    const before = await this.withTenant((tx) => this.find(tx, id));
    if (before.disconnectedAt !== null) return toChannel(before);
    const token = openBotToken(this.chat.credentialsKey, before);
    const after = await this.markDisconnected(id, version, null);
    // After our side: if Telegram does not answer, its messages meet a 401 and nothing is saved
    if (token !== null) await this.chats[before.provider].removeWebhook(token);
    return toChannel(after);
  }

  private markDisconnected(
    id: string,
    version: number,
    problem: ChatChannelProblem | null,
  ): Promise<ChannelRow> {
    return this.withTenant(async (tx) => {
      const before = await this.lock(tx, id, version);
      const after = await this.save(tx, id, {
        disconnectedAt: new Date(),
        tokenSealed: null,
        keyVersion: null,
        problem,
      });
      await audit(tx, {
        action: 'chat_channel.disconnected',
        entityType: 'chat_channel',
        entityId: id,
        changes: diff(snapshot(before), snapshot(after)),
      });
      return after;
    });
  }

  private async save(
    tx: Transaction,
    id: string,
    values: Partial<typeof chatChannels.$inferInsert>,
  ): Promise<ChannelRow> {
    const [after] = await tx
      .update(chatChannels)
      .set({
        ...values,
        version: sql`${chatChannels.version} + 1`,
        updatedBy: currentPrincipal().userId,
      })
      .where(and(eq(chatChannels.tenantId, getTenantId()), eq(chatChannels.id, id)))
      .returning();
    if (after === undefined) throw notFound('Chat channel');
    return after;
  }

  private async lock(tx: Transaction, id: string, version: number): Promise<ChannelRow> {
    const [row] = await tx
      .select()
      .from(chatChannels)
      .where(and(eq(chatChannels.tenantId, getTenantId()), eq(chatChannels.id, id)))
      .for('update');
    if (row === undefined) throw notFound('Chat channel');
    if (row.version !== version) throw versionConflict();
    return row;
  }

  private async find(tx: Transaction, id: string): Promise<ChannelRow> {
    const [row] = await tx
      .select()
      .from(chatChannels)
      .where(and(eq(chatChannels.tenantId, getTenantId()), eq(chatChannels.id, id)));
    if (row === undefined) throw notFound('Chat channel');
    return row;
  }

  private key(): CredentialsKey {
    const key = this.chat.credentialsKey;
    if (key === null) {
      throw new AppError(422, 'chat_key_missing', 'This server has no CREDENTIALS_KEY.');
    }
    return key;
  }

  // From the contract's own path, so the address we give Telegram is the one we serve
  private webhookUrl(id: string): string {
    const base = this.config.apiBaseUrl.replace(/\/+$/, '');
    return `${base}${routes.chat.telegramWebhook.path.replace(':id', id)}`;
  }
}

function takenError(error: unknown): AppError | null {
  if (isUniqueViolation(error, 'chat_channels_connected_bot_idx')) {
    return new AppError(409, 'chat_bot_taken', 'Another workspace uses this bot.', {
      fieldErrors: { token: ['chat_bot_taken'] },
    });
  }
  return isUniqueViolation(error, 'chat_channels_connected_idx')
    ? new AppError(409, 'chat_channel_exists', 'Disconnect the other bot first.')
    : null;
}

function toChannel(row: ChannelRow): ChatChannel {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    username: row.username,
    greeting: row.greeting,
    connected: row.disconnectedAt === null,
    connectedAt: row.connectedAt.toISOString(),
    lastUpdateAt: row.lastUpdateAt?.toISOString() ?? null,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    problem: row.problem,
    version: row.version,
  };
}
```

**The order inside `connect()` is the point of this file:** ask Telegram who the bot is, save the row, then set the
webhook.

- If `setWebhook` came first, pasting *another shop's* bot would take its messages away before our unique index could
  say "taken". That shop's customers would be talking to nobody.
- If `setWebhook` fails after the save, the row is marked disconnected at once. A card that says "Connected" while no
  message can arrive is worse than an error.
- Telegram is called **outside** every transaction. A slow Telegram would else hold a database connection and a row
  lock for up to 15 seconds.

**`disconnect()` does our side first.** If Telegram does not answer, its messages meet a 401 and nothing is saved,
which is what the owner asked for.

**`check()` does not raise `version`.** It changes nothing that the form holds. If it did, pressing "Check connection"
would make a half-typed greeting fail with "someone else changed this".

### 8.3 `chat-webhooks.ts` (new): the way in

```ts
import { timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { CHAT_PREVIEW_MAX, type ChatProvider } from '@omnivo/contracts';
import { chatChannels, chatConversations, chatMessages, type Db } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { ChatAdapters, ChatNews } from '../../chat/chat.js';
import { AppError } from '../../common/http/app-error.js';
import { emit } from '../../common/outbox/outbox.js';
import { runWithTenant } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import { CHATS, DB, WITH_TENANT } from '../../infra/tokens.js';
import { tokenHash } from '../orders/order-secrets.js';

const lookupSchema = z.object({ tenant_id: z.uuid(), webhook_secret_hash: z.string() });

type NewMessage = Extract<ChatNews, { kind: 'message' }>;

function secretInvalid(): AppError {
  return new AppError(401, 'chat_webhook_token_invalid', 'This webhook secret is not right.');
}

// A line of the list: one line, short, whole characters
export function previewOf(text: string | null): string | null {
  if (text === null) return null;
  return Array.from(text.replace(/\s+/g, ' ')).slice(0, CHAT_PREVIEW_MAX).join('');
}

// Step 44a: a provider's webhook. The message is saved right here, in the request, and only then is
// the answer 200. A database that is down answers 500, and Telegram sends the update again: its own
// retry is our safety net, so nothing is lost and no queue is needed for the way in
@Injectable()
export class ChatWebhooks {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CHATS) private readonly chats: ChatAdapters,
  ) {}

  async receive(
    provider: ChatProvider,
    channelId: string,
    secret: string | undefined,
    body: unknown,
  ): Promise<void> {
    const rows = await this.db.execute(
      sql`SELECT tenant_id::text AS tenant_id, webhook_secret_hash
          FROM chat_channel_for_webhook(${channelId}::uuid, ${provider})`,
    );
    const found = lookupSchema.safeParse(rows[0]);
    // The same 401 for every reason: the caller learns nothing about which ids exist
    if (!found.success || secret === undefined) throw secretInvalid();
    const sent = Buffer.from(tokenHash(secret), 'hex');
    const kept = Buffer.from(found.data.webhook_secret_hash, 'hex');
    if (sent.length !== kept.length || !timingSafeEqual(sent, kept)) throw secretInvalid();

    const news = this.chats[provider].readNews(body);
    const tenantId = found.data.tenant_id;
    await runWithTenant(tenantId, async () => {
      // On its own, before the message (the lesson of courier-webhooks.ts): this UPDATE locks the
      // channel's row, and it must be free again before the conversation's row is locked
      await this.withTenant((tx) =>
        tx
          .update(chatChannels)
          .set({ lastUpdateAt: new Date() })
          .where(and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, channelId))),
      );
      if (news.kind === 'ignored') return;
      await this.withTenant((tx) =>
        news.kind === 'blocked'
          ? setBlocked(tx, tenantId, channelId, news.externalChatId, news.blocked)
          : saveMessage(tx, tenantId, channelId, news),
      );
    });
  }
}

async function setBlocked(
  tx: Transaction,
  tenantId: string,
  channelId: string,
  externalChatId: string,
  blocked: boolean,
): Promise<void> {
  // A person who blocks a bot they never wrote to has no conversation: nothing to update
  await tx
    .update(chatConversations)
    .set({ blockedAt: blocked ? new Date() : null })
    .where(
      and(
        eq(chatConversations.tenantId, tenantId),
        eq(chatConversations.channelId, channelId),
        eq(chatConversations.externalChatId, externalChatId),
      ),
    );
}

async function saveMessage(
  tx: Transaction,
  tenantId: string,
  channelId: string,
  news: NewMessage,
): Promise<void> {
  const now = new Date();
  const { kind, text, fileId } = news.message;
  const last = {
    lastMessageAt: now,
    lastMessageDirection: 'in' as const,
    lastMessageKind: kind,
    lastMessageText: previewOf(text),
  };
  const [made] = await tx
    .insert(chatConversations)
    .values({
      tenantId,
      channelId,
      externalChatId: news.externalChatId,
      contactName: news.contactName,
      contactUsername: news.contactUsername,
      ...last,
    })
    .onConflictDoNothing()
    .returning({ id: chatConversations.id });
  // The lock that every writer of a chat takes: a reply, the worker's send, another message
  const [conversation] = await tx
    .select()
    .from(chatConversations)
    .where(
      and(
        eq(chatConversations.tenantId, tenantId),
        eq(chatConversations.channelId, channelId),
        eq(chatConversations.externalChatId, news.externalChatId),
      ),
    )
    .for('update');
  if (conversation === undefined) throw new Error('Chat conversation was not saved');

  const [message] = await tx
    .insert(chatMessages)
    .values({
      tenantId,
      conversationId: conversation.id,
      direction: 'in',
      author: 'customer',
      kind,
      text,
      externalId: news.externalId,
      providerAt: news.at,
      externalFileId: fileId,
      photoStatus: kind === 'photo' ? 'processing' : null,
      status: 'received',
    })
    .onConflictDoNothing()
    .returning({ id: chatMessages.id });
  // Telegram sent it twice. The first one did everything below
  if (message === undefined) return;

  // Pressing Start is not a question: the chat shows in Open, and nobody has to answer it
  const asks = kind !== 'started';
  await tx
    .update(chatConversations)
    .set({
      ...last,
      contactName: news.contactName,
      contactUsername: news.contactUsername,
      // Somebody who writes has not blocked us
      blockedAt: null,
      status: 'open',
      ...(asks ? { needsReply: true, waitingSince: conversation.waitingSince ?? now } : {}),
    })
    .where(
      and(eq(chatConversations.tenantId, tenantId), eq(chatConversations.id, conversation.id)),
    );
  // Once per wait, not once per message: five short lines ring the bell once
  if (asks && !conversation.needsReply) {
    await emit(tx, 'chat.waiting', { conversationId: conversation.id });
  }
  if (kind === 'photo') await emit(tx, 'chat.photo_received', { messageId: message.id });
  if (made !== undefined) await greet(tx, tenantId, channelId, conversation.id);
}

// Once per customer, with their first message. It does not count as an answer
async function greet(
  tx: Transaction,
  tenantId: string,
  channelId: string,
  conversationId: string,
): Promise<void> {
  const [channel] = await tx
    .select({ greeting: chatChannels.greeting })
    .from(chatChannels)
    .where(and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, channelId)));
  if (channel?.greeting == null) return;
  const [greeting] = await tx
    .insert(chatMessages)
    .values({
      tenantId,
      conversationId,
      direction: 'out',
      author: 'system',
      kind: 'text',
      text: channel.greeting,
      status: 'queued',
    })
    .returning({ id: chatMessages.id });
  if (greeting === undefined) throw new Error('the greeting was not saved');
  await emit(tx, 'chat.message_queued', { conversationId, messageId: greeting.id });
}
```

- **One 401 for every reason:** no secret, a wrong one, an unknown channel, a disconnected one. The caller can't use
  it to find out which ids exist. `timingSafeEqual` compares in constant time, so the time of the answer says nothing
  either.
- **`lastUpdateAt` is written in its own transaction.** That `UPDATE` locks the channel's row. In one transaction with
  the message, every customer of the shop would wait for every other one, and the two locks could deadlock with a
  reply. The courier webhook learned this already.
- **`INSERT … ON CONFLICT DO NOTHING`, then `SELECT … FOR UPDATE`.** Two first messages at once make one conversation,
  and then the second waits for the first. From here on the row's lock is the one lock of a chat: replies, sends and
  messages all take it.
- **"`message === undefined`, return"** is Telegram's second try. Everything below already happened.
- **`waitingSince: conversation.waitingSince ?? now`** keeps the first time (§ 6.1).
- **`chat.waiting` only when `needsReply` was false** is C12: once per wait.
- **The greeting goes through the same queue as an answer.** So it keeps its place before a fast member's reply, and
  it gets the same tries.

### 8.4 `send.handler.ts` (new): the way out

This is the hardest file of the step. Read the four rules first:

1. **One chat, one send at a time.** The queue runs five jobs at once. A message becomes `sending` only while no other
   message of that chat is.
2. **No lock while Telegram thinks.** Claim (short transaction), send (no transaction), finish (short transaction).
3. **Every message has its own job, and a job gives up only for its own message.**
4. **Nobody repeats an unsure send but a person.**

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ChatProvider, ChatSendError } from '@omnivo/contracts';
import { chatChannels, chatConversations, chatMessages } from '@omnivo/db';
import { and, asc, eq, inArray } from 'drizzle-orm';

import type { ChatAdapters, SendAnswer } from '../../chat/chat.js';
import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { ChatConfig } from '../../config.js';
import { CHAT_CONFIG, CHATS, WITH_TENANT } from '../../infra/tokens.js';
import { openBotToken } from './chat-keys.js';

// A send takes 15 seconds at most (the adapter's timeout). One still `sending` after this long
// belongs to a worker that died
const STALE_MS = 60_000;

interface Claimed {
  messageId: string;
  channelId: string;
  provider: ChatProvider;
  token: string;
  externalChatId: string;
  text: string;
}

// Step 44a: sends what waits in ONE chat, oldest first. The queue runs five jobs at once, so two
// jobs of one chat can overlap. The claim keeps the order: under the chat's lock, a message becomes
// `sending` only while no other one is. No lock and no transaction is held while Telegram thinks.
//
// Telegram has no key that makes a repeated send harmless. So a send whose answer was lost is never
// tried again here: it fails with chat_send_unsure, and a person decides
@Injectable()
export class ChatSendHandler implements EventHandler<'chat.message_queued'> {
  private readonly logger = new Logger(ChatSendHandler.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CHAT_CONFIG) private readonly config: ChatConfig,
    @Inject(CHATS) private readonly chats: ChatAdapters,
  ) {}

  async handle({ payload }: OutboxEvent<'chat.message_queued'>): Promise<void> {
    const { conversationId } = payload;
    for (;;) {
      const next = await this.claim(conversationId);
      if (next === 'nothing') return;
      // Usually the other job sends ours too, and this one finds nothing on its next try. If that
      // worker died, a later try finds the message stale and goes on
      if (next === 'busy') throw new Error(`chat ${conversationId}: another job is sending`);
      const answer = await this.chats[next.provider].send(
        next.token,
        next.externalChatId,
        next.text,
      );
      await this.finish(conversationId, next, answer);
      if (answer.kind === 'later') throw new Error(`chat ${conversationId}: try again later`);
    }
  }

  // Every message has its own job, and a job gives up only for its own message. It may have failed
  // while it only waited its turn, so it must not fail a message another job still tries to send
  async onGiveUp({ payload }: OutboxEvent<'chat.message_queued'>): Promise<void> {
    const { conversationId, messageId } = payload;
    await this.withTenant(async (tx) => {
      await lockChat(tx, conversationId);
      await sendingNow(tx, conversationId);
      const [mine] = await tx
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(and(ofChat(conversationId, 'queued'), eq(chatMessages.id, messageId)));
      if (mine !== undefined) await fail(tx, conversationId, [mine.id], 'chat_send_failed');
    });
  }

  private claim(conversationId: string): Promise<Claimed | 'nothing' | 'busy'> {
    return this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const conversation = await lockChat(tx, conversationId);
      if (conversation === undefined) return 'nothing';
      if ((await sendingNow(tx, conversationId)) === 'busy') return 'busy';
      const [message] = await tx
        .select({ id: chatMessages.id, text: chatMessages.text })
        .from(chatMessages)
        .where(ofChat(conversationId, 'queued'))
        .orderBy(asc(chatMessages.id))
        .limit(1);
      if (message === undefined) return 'nothing';
      const [channel] = await tx
        .select()
        .from(chatChannels)
        .where(
          and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, conversation.channelId)),
        );
      const token =
        channel === undefined ? null : openBotToken(this.config.credentialsKey, channel);
      if (channel === undefined || token === null) {
        // Disconnected after the reply was queued, or a key this server cannot open
        this.logger.warn(`Chat channel ${conversation.channelId} has no token to send with`);
        await failQueued(tx, conversationId, 'chat_channel_off');
        return 'nothing';
      }
      await tx
        .update(chatMessages)
        .set({ status: 'sending', claimedAt: new Date() })
        .where(and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.id, message.id)));
      return {
        messageId: message.id,
        channelId: channel.id,
        provider: channel.provider,
        token,
        externalChatId: conversation.externalChatId,
        // The direction check of the table: an outgoing message always has a text
        text: message.text ?? '',
      };
    });
  }

  private finish(conversationId: string, sent: Claimed, answer: SendAnswer): Promise<void> {
    return this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      await lockChat(tx, conversationId);
      const mine = and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.id, sent.messageId));
      switch (answer.kind) {
        case 'sent':
          await tx
            .update(chatMessages)
            .set({ status: 'sent', sentAt: new Date(), externalId: answer.externalId, error: null })
            .where(mine);
          return;
        case 'later':
          // Nothing went out, so it waits again, first in line
          await tx.update(chatMessages).set({ status: 'queued', claimedAt: null }).where(mine);
          return;
        case 'unsure':
          await fail(tx, conversationId, [sent.messageId], 'chat_send_unsure');
          return;
        case 'refused':
          await fail(tx, conversationId, [sent.messageId], 'chat_send_refused');
          return;
        case 'blocked':
          await fail(tx, conversationId, [sent.messageId], 'chat_blocked');
          await failQueued(tx, conversationId, 'chat_blocked');
          // Nobody can answer now, so it must not stay in Waiting
          await tx
            .update(chatConversations)
            .set({ blockedAt: new Date(), needsReply: false, waitingSince: null })
            .where(chatIs(conversationId));
          return;
        case 'rejected':
          await fail(tx, conversationId, [sent.messageId], 'chat_channel_off');
          await failQueued(tx, conversationId, 'chat_channel_off');
          // The card on Shop settings then says the token does not work
          await tx
            .update(chatChannels)
            .set({ problem: 'rejected', lastCheckedAt: new Date() })
            .where(and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, sent.channelId)));
      }
    });
  }
}

function chatIs(conversationId: string) {
  return and(
    eq(chatConversations.tenantId, getTenantId()),
    eq(chatConversations.id, conversationId),
  );
}

function ofChat(conversationId: string, status: 'queued' | 'sending') {
  return and(
    eq(chatMessages.tenantId, getTenantId()),
    eq(chatMessages.conversationId, conversationId),
    eq(chatMessages.status, status),
  );
}

async function lockChat(tx: Transaction, conversationId: string) {
  const [conversation] = await tx
    .select()
    .from(chatConversations)
    .where(chatIs(conversationId))
    .for('update');
  return conversation;
}

// Is another job sending in this chat? One that has been `sending` too long belongs to a worker that
// died between the send and the answer, so nobody knows whether it went
async function sendingNow(tx: Transaction, conversationId: string): Promise<'busy' | 'free'> {
  const [sending] = await tx
    .select({ id: chatMessages.id, claimedAt: chatMessages.claimedAt })
    .from(chatMessages)
    .where(ofChat(conversationId, 'sending'));
  if (sending === undefined) return 'free';
  const age = Date.now() - (sending.claimedAt?.getTime() ?? 0);
  if (age < STALE_MS) return 'busy';
  await fail(tx, conversationId, [sending.id], 'chat_send_unsure');
  return 'free';
}

async function failQueued(
  tx: Transaction,
  conversationId: string,
  error: ChatSendError,
): Promise<void> {
  const queued = await tx
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(ofChat(conversationId, 'queued'));
  await fail(
    tx,
    conversationId,
    queued.map(({ id }) => id),
    error,
  );
}

// A member's answer that did not arrive leaves the customer waiting, so the chat goes back to
// Waiting. A greeting that did not arrive changes nothing: nobody promised it
async function fail(
  tx: Transaction,
  conversationId: string,
  ids: string[],
  error: ChatSendError,
): Promise<void> {
  if (ids.length === 0) return;
  const failed = await tx
    .update(chatMessages)
    .set({ status: 'failed', error })
    .where(and(eq(chatMessages.tenantId, getTenantId()), inArray(chatMessages.id, ids)))
    .returning({ author: chatMessages.author });
  if (error === 'chat_blocked' || !failed.some(({ author }) => author === 'member')) return;
  await tx
    .update(chatConversations)
    .set({ status: 'open', needsReply: true, waitingSince: new Date() })
    .where(and(chatIs(conversationId), eq(chatConversations.needsReply, false)));
}
```

- **Why the loop:** a job sends everything that waits, not only its own message. Then the other jobs find nothing and
  end.
- **Why `busy` throws:** the job goes back to the queue and looks again after 5 seconds. Usually its message was sent
  by then. If it returned instead and the other worker had just died, the message would lie there until the next one.
- **Why rule 3 exists:** the first version had one event per chat, and a job that gave up failed *everything* that
  waited. In the test, a job that had only waited its turn failed messages that another job was about to send. That is
  why the event carries `messageId`.
- **`STALE_MS`:** a send takes at most 15 seconds. After 60, the worker that claimed it is dead, and nobody knows
  whether Telegram got the message. So it ends as `chat_send_unsure`, not as "try again".
- **`fail()` puts the chat back in Waiting** when a *member's* answer did not arrive. Without this the customer waits
  and the list says "Answered". Not after `chat_blocked`: nobody can answer that chat, so it would wait for good.

### 8.5 `waiting.handler.ts` and `photo.handler.ts` (new)

```ts
import { Inject, Injectable } from '@nestjs/common';
import { chatConversations } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../../infra/tokens.js';
import { notify } from '../../notifications/notify.js';
import { membersWhoMay } from '../../notifications/recipients.js';

// Step 44a: the bell. Somebody's chat rings only their bell; a chat of nobody rings everyone's who
// reads the Inbox. Never the message itself: a bell is read over a shoulder
@Injectable()
export class ChatWaitingHandler implements EventHandler<'chat.waiting'> {
  constructor(@Inject(WITH_TENANT) private readonly withTenant: WithTenant) {}

  async handle(event: OutboxEvent<'chat.waiting'>): Promise<void> {
    await this.withTenant(async (tx) => {
      const [chat] = await tx
        .select()
        .from(chatConversations)
        .where(
          and(
            eq(chatConversations.tenantId, getTenantId()),
            eq(chatConversations.id, event.payload.conversationId),
          ),
        );
      // Answered before the job ran
      if (chat?.needsReply !== true) return;
      const members = await membersWhoMay(tx, 'storefront.chat.read');
      // Its member may have left or lost the permission: then it is everyone's again
      const own = members.filter(({ userId }) => userId === chat.assignedTo);
      for (const { userId } of own.length > 0 ? own : members) {
        await notify(tx, {
          userId,
          type: 'storefront.chat_waiting',
          params: { id: chat.id, name: chat.contactName },
          eventId: event.id,
        });
      }
    });
  }
}
```

- **It checks `needsReply` again.** A member may have answered in the second before the job ran.
- **It asks `membersWhoMay` even for the chat's own member.** They may have left the workspace or lost the permission,
  and then the bell would ring for nobody.

```ts
import { Inject, Injectable } from '@nestjs/common';
import { ATTACHMENT_RULES } from '@omnivo/contracts';
import { attachments, chatChannels, chatConversations, chatMessages } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import type { ChatAdapters } from '../../chat/chat.js';
import type { EventHandler, OutboxEvent } from '../../common/outbox/outbox.js';
import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import type { ChatConfig } from '../../config.js';
import { CHAT_CONFIG, CHATS, WITH_TENANT } from '../../infra/tokens.js';
import { StorageService } from '../../storage/storage.service.js';
import { openBotToken } from './chat-keys.js';

// What the bytes say, not what anyone claims: a file that is not one of these three never gets an
// address a browser opens
export function photoTypeOf(body: Uint8Array): { contentType: string; extension: string } | null {
  const starts = (...bytes: number[]) => bytes.every((byte, index) => body[index] === byte);
  if (starts(0xff, 0xd8, 0xff)) return { contentType: 'image/jpeg', extension: 'jpg' };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { contentType: 'image/png', extension: 'png' };
  const webp = starts(0x52, 0x49, 0x46, 0x46) && Buffer.from(body.subarray(8, 12)).equals(WEBP);
  return webp ? { contentType: 'image/webp', extension: 'webp' } : null;
}
const WEBP = Buffer.from('WEBP');

// Step 44a: copies a customer's photo into our storage. Telegram's own address of the file holds the
// bot's token and works for an hour, so it can never go to a browser
@Injectable()
export class ChatPhotoHandler implements EventHandler<'chat.photo_received'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CHAT_CONFIG) private readonly config: ChatConfig,
    @Inject(CHATS) private readonly chats: ChatAdapters,
    private readonly storage: StorageService,
  ) {}

  async handle({ payload }: OutboxEvent<'chat.photo_received'>): Promise<void> {
    const { messageId } = payload;
    const tenantId = getTenantId();
    const [job] = await this.withTenant((tx) =>
      tx
        .select({ message: chatMessages, channel: chatChannels })
        .from(chatMessages)
        .innerJoin(
          chatConversations,
          and(
            eq(chatConversations.tenantId, chatMessages.tenantId),
            eq(chatConversations.id, chatMessages.conversationId),
          ),
        )
        .innerJoin(
          chatChannels,
          and(
            eq(chatChannels.tenantId, chatConversations.tenantId),
            eq(chatChannels.id, chatConversations.channelId),
          ),
        )
        .where(and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.id, messageId))),
    );
    if (job?.message.photoStatus !== 'processing') return;
    const token = openBotToken(this.config.credentialsKey, job.channel);
    const fileId = job.message.externalFileId;
    if (token === null || fileId === null) return this.finishFailed(messageId);

    const rule = ATTACHMENT_RULES.chat_photo;
    const answer = await this.chats[job.channel.provider].file(token, fileId, rule.maxBytes);
    if (answer.kind === 'later') throw new Error(`photo ${messageId}: try again later`);
    if (answer.kind !== 'file') return this.finishFailed(messageId);
    const type = photoTypeOf(answer.body);
    if (type === null) return this.finishFailed(messageId);

    // The message's id names the file and the attachment, so a second run writes the same two again
    // and leaves no lost file
    const at = job.message.createdAt;
    const month = String(at.getUTCMonth() + 1).padStart(2, '0');
    const storageKey = `tenants/${tenantId}/chat_photo/${String(at.getUTCFullYear())}/${month}/${messageId}`;
    await this.storage.put(storageKey, answer.body, type.contentType);
    await this.withTenant(async (tx) => {
      // A row in attachments, like every stored file: the delete of a workspace finds it there (31b)
      await tx
        .insert(attachments)
        .values({
          id: messageId,
          tenantId,
          purpose: 'chat_photo',
          fileName: `photo.${type.extension}`,
          contentType: type.contentType,
          sizeBytes: answer.body.byteLength,
          storageKey,
          status: 'ready',
        })
        .onConflictDoNothing();
      await tx
        .update(chatMessages)
        .set({ photoStatus: 'ready', attachmentId: messageId })
        .where(and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.id, messageId)));
    });
  }

  async onGiveUp({ payload }: OutboxEvent<'chat.photo_received'>): Promise<void> {
    await this.finishFailed(payload.messageId);
  }

  private async finishFailed(messageId: string): Promise<void> {
    await this.withTenant((tx) =>
      tx
        .update(chatMessages)
        .set({ photoStatus: 'failed' })
        .where(
          and(
            eq(chatMessages.tenantId, getTenantId()),
            eq(chatMessages.id, messageId),
            eq(chatMessages.photoStatus, 'processing'),
          ),
        ),
    );
  }
}
```

- **The bytes decide the type.** The file comes from a stranger. If we believed a name or a header, an HTML page
  called "photo.jpg" would open in the member's browser from our storage's address.
- **The message's id is the file's name and the attachment's id.** A second run writes the same file again. A random
  name would leave a lost file in the storage after every failed try.
- **The row in `attachments`** is how the delete of a workspace finds the file (step 31b).

### 8.6 `conversations.service.ts` (new): the Inbox

```ts
import { Inject, Injectable } from '@nestjs/common';
import {
  type ChatConversation,
  type ChatConversationPage,
  type ChatConversationStatus,
  type ChatCount,
  type ChatListQuery,
  type ChatMessage,
  type ChatMessagePage,
  type SendChatMessageInput,
} from '@omnivo/contracts';
import { attachments, chatChannels, chatConversations, chatMessages, users } from '@omnivo/db';
import { and, asc, desc, eq, getTableColumns, isNull, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { containsPattern } from '../../common/db/search.js';
import { AppError, notFound } from '../../common/http/app-error.js';
import { emit } from '../../common/outbox/outbox.js';
import { decodeCursor, toPage } from '../../common/pagination/cursor.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../../infra/tokens.js';
import { StorageService } from '../../storage/storage.service.js';
import { previewOf } from './chat-webhooks.js';

// The time in ISO and the id. Every time compared here was written from a JavaScript Date, so it has
// whole milliseconds and the ISO text loses nothing. A now() from Postgres has microseconds, and a
// cursor made from it would show a row twice
const listCursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
const messageCursorSchema = z.tuple([z.uuid()]);

const conversationColumns = {
  ...getTableColumns(chatConversations),
  provider: chatChannels.provider,
  disconnectedAt: chatChannels.disconnectedAt,
  assignedName: users.fullName,
};
type ConversationRow = typeof chatConversations.$inferSelect &
  Pick<typeof chatChannels.$inferSelect, 'provider' | 'disconnectedAt'> & {
    assignedName: string | null;
  };

const messageColumns = {
  ...getTableColumns(chatMessages),
  authorName: users.fullName,
  storageKey: attachments.storageKey,
  contentType: attachments.contentType,
};
type MessageRow = typeof chatMessages.$inferSelect & {
  authorName: string | null;
  storageKey: string | null;
  contentType: string | null;
};

// Step 44a: the Inbox. A reply is only saved and queued here; the worker sends it (send.handler.ts)
@Injectable()
export class ChatConversationsService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly storage: StorageService,
  ) {}

  list(query: ChatListQuery): Promise<ChatConversationPage> {
    const cursor = decodeCursor(query.cursor, listCursorSchema);
    const waiting = query.view === 'waiting';
    return this.withTenant(async (tx) => {
      const where: (SQL | undefined)[] = [eq(chatConversations.tenantId, getTenantId())];
      if (waiting) where.push(eq(chatConversations.needsReply, true));
      else where.push(eq(chatConversations.status, query.view === 'closed' ? 'closed' : 'open'));
      if (query.view === 'mine') {
        where.push(eq(chatConversations.assignedTo, currentPrincipal().userId));
      }
      if (query.search !== undefined && query.search !== '') {
        const pattern = containsPattern(query.search.replace(/^@/, ''));
        where.push(
          or(
            sql`lower(${chatConversations.contactName}) LIKE ${pattern}`,
            sql`lower(${chatConversations.contactUsername}) LIKE ${pattern}`,
          ),
        );
      }
      // Waiting: the longest wait first. The others: the newest message first
      if (cursor !== undefined) {
        const [at, id] = cursor;
        where.push(
          waiting
            ? sql`(${chatConversations.waitingSince}, ${chatConversations.id}) > (${at}::timestamptz, ${id}::uuid)`
            : sql`(${chatConversations.lastMessageAt}, ${chatConversations.id}) < (${at}::timestamptz, ${id}::uuid)`,
        );
      }
      const rows = await selectConversations(tx)
        .where(and(...where))
        .orderBy(
          ...(waiting
            ? [asc(chatConversations.waitingSince), asc(chatConversations.id)]
            : [desc(chatConversations.lastMessageAt), desc(chatConversations.id)]),
        )
        .limit(query.limit + 1);
      const page = toPage(rows, query.limit, (last) => [
        (waiting ? (last.waitingSince ?? last.lastMessageAt) : last.lastMessageAt).toISOString(),
        last.id,
      ]);
      return { ...page, items: page.items.map(toConversation) };
    });
  }

  count(): Promise<ChatCount> {
    return this.withTenant(async (tx) => ({
      waiting: await tx.$count(
        chatConversations,
        and(eq(chatConversations.tenantId, getTenantId()), eq(chatConversations.needsReply, true)),
      ),
    }));
  }

  get(id: string): Promise<ChatConversation> {
    return this.withTenant((tx) => this.read(tx, id));
  }

  async messages(id: string, limit: number, after: string | undefined): Promise<ChatMessagePage> {
    const cursor = decodeCursor(after, messageCursorSchema);
    const page = await this.withTenant(async (tx) => {
      await this.read(tx, id);
      const rows = await selectMessages(tx)
        .where(
          and(
            eq(chatMessages.tenantId, getTenantId()),
            eq(chatMessages.conversationId, id),
            cursor === undefined ? undefined : sql`${chatMessages.id} < ${cursor[0]}::uuid`,
          ),
        )
        .orderBy(desc(chatMessages.id))
        .limit(limit + 1);
      return toPage(rows, limit, (last) => [last.id]);
    });
    // Signing is local work (no call to the storage), so it needs no transaction
    return { ...page, items: await Promise.all(page.items.map((row) => this.toMessage(row))) };
  }

  async send(id: string, input: SendChatMessageInput): Promise<ChatMessage> {
    const row = await this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const { userId } = currentPrincipal();
      const conversation = await this.lockForReply(tx, id);
      const [made] = await tx
        .insert(chatMessages)
        .values({
          tenantId,
          conversationId: id,
          direction: 'out',
          author: 'member',
          authorUserId: userId,
          kind: 'text',
          text: input.text,
          clientKey: input.clientKey,
          status: 'queued',
        })
        .onConflictDoNothing()
        .returning({ id: chatMessages.id });
      if (made === undefined) {
        // This key was sent before (a second click, a lost answer): the same message, nothing new
        const [before] = await selectMessages(tx).where(
          and(
            eq(chatMessages.tenantId, tenantId),
            eq(chatMessages.conversationId, id),
            eq(chatMessages.clientKey, input.clientKey),
          ),
        );
        if (before === undefined) throw new Error('Chat message was not saved');
        return before;
      }
      await tx
        .update(chatConversations)
        .set({
          status: 'open',
          needsReply: false,
          waitingSince: null,
          // The first person who answers has the chat, until they give it back
          assignedTo: conversation.assignedTo ?? userId,
          lastMessageAt: new Date(),
          lastMessageDirection: 'out',
          lastMessageKind: 'text',
          lastMessageText: previewOf(input.text),
        })
        .where(and(eq(chatConversations.tenantId, tenantId), eq(chatConversations.id, id)));
      await emit(tx, 'chat.message_queued', { conversationId: id, messageId: made.id });
      return this.readMessage(tx, id, made.id);
    });
    return this.toMessage(row);
  }

  // Only a person asks for this. After chat_send_unsure the customer may get it twice, and the page
  // says so before the click
  async resend(id: string, messageId: string): Promise<ChatMessage> {
    const row = await this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      await this.lockForReply(tx, id);
      const before = await this.readMessage(tx, id, messageId);
      if (before.status !== 'failed') {
        throw new AppError(409, 'chat_not_failed', 'Only a message that failed can be sent again.');
      }
      await tx
        .update(chatMessages)
        .set({ status: 'queued', error: null, claimedAt: null })
        .where(and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.id, messageId)));
      await emit(tx, 'chat.message_queued', { conversationId: id, messageId });
      return this.readMessage(tx, id, messageId);
    });
    return this.toMessage(row);
  }

  assign(id: string, to: 'me' | 'nobody'): Promise<ChatConversation> {
    return this.change(id, { assignedTo: to === 'me' ? currentPrincipal().userId : null });
  }

  // Closing answers it: "thanks" needs no reply. The customer's next message opens it again
  setStatus(id: string, status: ChatConversationStatus): Promise<ChatConversation> {
    return this.change(
      id,
      status === 'closed' ? { status, needsReply: false, waitingSince: null } : { status },
    );
  }

  private change(
    id: string,
    values: Partial<typeof chatConversations.$inferInsert>,
  ): Promise<ChatConversation> {
    return this.withTenant(async (tx) => {
      await tx
        .update(chatConversations)
        .set(values)
        .where(and(eq(chatConversations.tenantId, getTenantId()), eq(chatConversations.id, id)));
      return this.read(tx, id);
    });
  }

  private async lockForReply(
    tx: Transaction,
    id: string,
  ): Promise<typeof chatConversations.$inferSelect> {
    const [conversation] = await tx
      .select()
      .from(chatConversations)
      .where(and(eq(chatConversations.tenantId, getTenantId()), eq(chatConversations.id, id)))
      .for('update');
    if (conversation === undefined) throw notFound('Chat');
    if (conversation.blockedAt !== null) {
      throw new AppError(409, 'chat_blocked', 'The customer blocked the bot.');
    }
    const [channel] = await tx
      .select({ id: chatChannels.id })
      .from(chatChannels)
      .where(
        and(
          eq(chatChannels.tenantId, getTenantId()),
          eq(chatChannels.id, conversation.channelId),
          isNull(chatChannels.disconnectedAt),
        ),
      );
    if (channel === undefined) {
      throw new AppError(409, 'chat_channel_off', 'The bot is disconnected.');
    }
    return conversation;
  }

  private async read(tx: Transaction, id: string): Promise<ChatConversation> {
    const [row] = await selectConversations(tx).where(
      and(eq(chatConversations.tenantId, getTenantId()), eq(chatConversations.id, id)),
    );
    if (row === undefined) throw notFound('Chat');
    return toConversation(row);
  }

  private async readMessage(
    tx: Transaction,
    conversationId: string,
    id: string,
  ): Promise<MessageRow> {
    const [row] = await selectMessages(tx).where(
      and(
        eq(chatMessages.tenantId, getTenantId()),
        eq(chatMessages.conversationId, conversationId),
        eq(chatMessages.id, id),
      ),
    );
    if (row === undefined) throw notFound('Message');
    return row;
  }

  private async toMessage(row: MessageRow): Promise<ChatMessage> {
    const url =
      row.storageKey === null || row.contentType === null
        ? null
        : (await this.storage.downloadUrl(row.storageKey, row.contentType)).url;
    return {
      id: row.id,
      direction: row.direction,
      author: row.author,
      authorName: row.authorName,
      kind: row.kind,
      text: row.text,
      photo: row.photoStatus === null ? null : { status: row.photoStatus, url },
      status: row.status,
      error: row.error,
      at: (row.providerAt ?? row.createdAt).toISOString(),
    };
  }
}

function selectConversations(tx: Transaction) {
  return (
    tx
      .select(conversationColumns)
      .from(chatConversations)
      .innerJoin(
        chatChannels,
        and(
          eq(chatChannels.tenantId, chatConversations.tenantId),
          eq(chatChannels.id, chatConversations.channelId),
        ),
      )
      // LEFT JOIN: the person's account may be gone, and the chat stays
      .leftJoin(users, eq(users.id, chatConversations.assignedTo))
      .$dynamic()
  );
}

function selectMessages(tx: Transaction) {
  return tx
    .select(messageColumns)
    .from(chatMessages)
    .leftJoin(users, eq(users.id, chatMessages.authorUserId))
    .leftJoin(
      attachments,
      and(
        eq(attachments.tenantId, chatMessages.tenantId),
        eq(attachments.id, chatMessages.attachmentId),
      ),
    )
    .$dynamic();
}

function toConversation(row: ConversationRow): ChatConversation {
  return {
    id: row.id,
    provider: row.provider,
    contactName: row.contactName,
    contactUsername: row.contactUsername,
    status: row.status,
    needsReply: row.needsReply,
    waitingSince: row.waitingSince?.toISOString() ?? null,
    assignedTo:
      row.assignedTo === null || row.assignedName === null
        ? null
        : { id: row.assignedTo, name: row.assignedName },
    blocked: row.blockedAt !== null,
    canReply: row.blockedAt === null && row.disconnectedAt === null,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessage: {
      direction: row.lastMessageDirection,
      kind: row.lastMessageKind,
      text: row.lastMessageText,
    },
  };
}
```

- **`send()` calls nobody.** It saves the message as `queued` and answers 201 at once. The page then shows "Sending…"
  and learns the end from its next poll.
- **`onConflictDoNothing()` with the `clientKey`** is the second click: the same message comes back, and no new event
  goes out.
- **The cursor uses times that came from JavaScript.** Postgres `now()` has microseconds; an ISO text has
  milliseconds. A cursor made from `now()` would cut the time off and show one row twice.
- **`resend()` refuses a message that did not fail** (409). Two members who press "Send again" at the same moment send
  it once.
- **`read()` first in `messages()`** gives 404 for another workspace's chat, not an empty list.

### 8.7 `chat.controller.ts` (new) and the wiring

```ts
import { Controller, Headers } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { ChatChannelsService } from './channels.service.js';
import { ChatWebhooks } from './chat-webhooks.js';
import { ChatConversationsService } from './conversations.service.js';

type Routes = typeof routes.chat;
type Input<K extends keyof Routes> = RouteInput<Routes[K]>;
type Answer<K extends keyof Routes> = Promise<RouteResponse<Routes[K]>>;

// Step 44a: the Telegram card, the Inbox and the webhook. Permissions are in the contract
@Controller()
export class ChatController {
  constructor(
    private readonly channels: ChatChannelsService,
    private readonly conversations: ChatConversationsService,
    private readonly webhooks: ChatWebhooks,
  ) {}

  @Endpoint(routes.chat.getChannel)
  getChannel(): Answer<'getChannel'> {
    return this.channels.card();
  }

  @Endpoint(routes.chat.createTelegram)
  createTelegram({ body }: Input<'createTelegram'>): Answer<'createTelegram'> {
    return this.channels.connect(body);
  }

  @Endpoint(routes.chat.updateChannel)
  updateChannel({ params, body }: Input<'updateChannel'>): Answer<'updateChannel'> {
    return this.channels.update(params.id, body);
  }

  @Endpoint(routes.chat.checkChannel)
  checkChannel({ params }: Input<'checkChannel'>): Answer<'checkChannel'> {
    return this.channels.check(params.id);
  }

  @Endpoint(routes.chat.disconnectChannel)
  disconnectChannel({ params, body }: Input<'disconnectChannel'>): Answer<'disconnectChannel'> {
    return this.channels.disconnect(params.id, body.version);
  }

  @Endpoint(routes.chat.list)
  list({ query }: Input<'list'>): Answer<'list'> {
    return this.conversations.list(query);
  }

  @Endpoint(routes.chat.count)
  count(): Answer<'count'> {
    return this.conversations.count();
  }

  @Endpoint(routes.chat.get)
  get({ params }: Input<'get'>): Answer<'get'> {
    return this.conversations.get(params.id);
  }

  @Endpoint(routes.chat.messages)
  messages({ params, query }: Input<'messages'>): Answer<'messages'> {
    return this.conversations.messages(params.id, query.limit, query.cursor);
  }

  @Endpoint(routes.chat.send)
  send({ params, body }: Input<'send'>): Answer<'send'> {
    return this.conversations.send(params.id, body);
  }

  @Endpoint(routes.chat.resend)
  resend({ params }: Input<'resend'>): Answer<'resend'> {
    return this.conversations.resend(params.id, params.messageId);
  }

  @Endpoint(routes.chat.assign)
  assign({ params, body }: Input<'assign'>): Answer<'assign'> {
    return this.conversations.assign(params.id, body.to);
  }

  @Endpoint(routes.chat.setStatus)
  setStatus({ params, body }: Input<'setStatus'>): Answer<'setStatus'> {
    return this.conversations.setStatus(params.id, body.status);
  }

  @Endpoint(routes.chat.telegramWebhook)
  async telegramWebhook(
    { params, body }: Input<'telegramWebhook'>,
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
  ): Answer<'telegramWebhook'> {
    await this.webhooks.receive('telegram', params.id, secret, body);
    return { ok: true };
  }
}
```

`apps/api/src/storefront/storefront.module.ts`:

```diff
@@ line 46 @@
 import { ShopOrderMoves } from './orders/order-moves.js';
 import { ShopCodReceipts } from './shipping/cod-receipts.js';
+import { ChatChannelsService } from './chat/channels.service.js';
+import { ChatController } from './chat/chat.controller.js';
+import { ChatWebhooks } from './chat/chat-webhooks.js';
+import { ChatConversationsService } from './chat/conversations.service.js';
 import { CourierAccountsController } from './shipping/courier-accounts.controller.js';
 import { CourierAccountsService } from './shipping/courier-accounts.service.js';
@@ line 97 @@
     CourierAccountsController,
     PayoutsController,
+    // Step 44a: the chat inbox, the Telegram card and Telegram's webhook
+    ChatController,
   ],
   providers: [
@@ line 139 @@
     PayoutBooks,
     PayoutsService,
+    ChatChannelsService,
+    ChatConversationsService,
+    ChatWebhooks,
   ],
 })
```

`apps/api/src/common/outbox/outbox.ts`:

```diff
@@ line 96 @@
   // sends, so a warning closed by a sign-in in between sends nothing
   'workspace.deletion_warning': z.object({ noticeId: z.uuid() }),
+  // Step 44a: this chat has messages to send. The worker reads them in order; never the text here
+  'chat.message_queued': z.object({ conversationId: z.uuid(), messageId: z.uuid() }),
+  // A customer started to wait (never one event per message of theirs)
+  'chat.waiting': z.object({ conversationId: z.uuid() }),
+  'chat.photo_received': z.object({ messageId: z.uuid() }),
 } satisfies Record<OutboxEventType, z.ZodObject>;
```

`apps/api/src/worker/queues.ts`:

```diff
@@ line 7 @@
 import { CONFIG } from '../infra/tokens.js';
 
-export const QUEUE_NAMES = ['email', 'jobs', 'couriers'] as const;
+export const QUEUE_NAMES = ['email', 'jobs', 'couriers', 'chat'] as const;
 export type QueueName = (typeof QUEUE_NAMES)[number];
 
@@ line 53 @@
   'storefront.order_email': 'email',
   'workspace.deletion_warning': 'email',
+  // Step 44a: the replies on a queue of their own: a report that takes a minute must not hold up an
+  // answer a customer waits for
+  'chat.message_queued': 'chat',
+  'chat.waiting': 'jobs',
+  'chat.photo_received': 'chat',
 } satisfies Record<OutboxEventType, QueueName>;
 
@@ line 122 @@
       jobs: new Queue('jobs', { connection }),
       couriers: new Queue('couriers', { connection }),
+      chat: new Queue('chat', { connection }),
     };
     // As in job-runner.ts: without a listener, every failed reconnect is an "unhandled error"
@@ line 135 @@
     for (const name of QUEUE_NAMES) {
       // Step 28a: the couriers' queue has its own tries and pauses (config.ts's courierRetry)
-      const retry = name === 'couriers' ? this.config.courierRetry : this.config.retry;
+      const retry = this.retryOf(name);
       const jobs = rows
         .filter((row) => QUEUE_OF[row.type] === name)
@@ line 164 @@
   }
 
+  private retryOf(name: QueueName): { attempts: number; backoffMs: number } {
+    if (name === 'couriers') return this.config.courierRetry;
+    return name === 'chat' ? this.config.chatRetry : this.config.retry;
+  }
+
   // upsert: every worker process calls this on start. With the same id there is still exactly one
   // schedule, however many workers run or restart.
```

`apps/api/src/worker/handlers.ts`:

```diff
@@ line 26 @@
 import { TaxRatesHandler } from '../setup/tax-rates.handler.js';
 import { WelcomeEmailHandler } from '../setup/welcome-email.handler.js';
+import { ChatPhotoHandler } from '../storefront/chat/photo.handler.js';
+import { ChatSendHandler } from '../storefront/chat/send.handler.js';
+import { ChatWaitingHandler } from '../storefront/chat/waiting.handler.js';
 import { StorefrontImageHandler } from '../storefront/image.handler.js';
 import { OrderConfirmedHandler } from '../storefront/orders/order-confirmed.handler.js';
@@ line 75 @@
     shopOrderEmail: ShopOrderEmailHandler,
     deletionWarning: DeletionWarningEmailHandler,
+    chatSend: ChatSendHandler,
+    chatWaiting: ChatWaitingHandler,
+    chatPhoto: ChatPhotoHandler,
   ) {
     this.byType = {
@@ line 107 @@
       'storefront.order_email': shopOrderEmail,
       'workspace.deletion_warning': deletionWarning,
+      'chat.message_queued': chatSend,
+      'chat.waiting': chatWaiting,
+      'chat.photo_received': chatPhoto,
     };
   }
```

`apps/api/src/worker/worker.module.ts`:

```diff
@@ line 17 @@
 import {
   CONFIG,
+  CHAT_CONFIG,
+  CHATS,
   COURIERS,
   CUSTOM_HOSTNAMES,
@@ line 72 @@
 import { StoragePurgeQueue } from '../storage/storage-purge-queue.js';
 import { StorageService } from '../storage/storage.service.js';
+import { createChats } from '../chat/create-chats.js';
 import { createCouriers } from '../shipping/create-couriers.js';
 import { createHostnames } from '../domains/create-hostnames.js';
@@ line 85 @@
 import { ShopSalesOrderMaker } from '../storefront/orders/sales-order-maker.js';
 import { ShopOrderMoves } from '../storefront/orders/order-moves.js';
+import { ChatPhotoHandler } from '../storefront/chat/photo.handler.js';
+import { ChatSendHandler } from '../storefront/chat/send.handler.js';
+import { ChatWaitingHandler } from '../storefront/chat/waiting.handler.js';
 import { ShipmentBookingHandler } from '../storefront/shipping/booking.handler.js';
 import { ShopCodReceipts } from '../storefront/shipping/cod-receipts.js';
@@ line 221 @@
         { provide: COURIERS, useFactory: () => createCouriers(config.shipping) },
         ShipmentBookingHandler,
+        // Step 44a: the chat's three jobs
+        { provide: CHAT_CONFIG, useValue: config.chat },
+        { provide: CHATS, useFactory: () => createChats(config.chat) },
+        ChatSendHandler,
+        ChatWaitingHandler,
+        ChatPhotoHandler,
         ShipmentPoll,
         ShipmentNews,
```

`apps/api/src/setup/templates.ts`:

```diff
@@ line 198 @@
 // storefront.manage, so an owner can give a packer the orders without the shop's prices
 const SHOP_ORDERS = ['storefront.order.read', 'storefront.order.manage'] as const;
+// Step 44a: the chat inbox, for the same two roles
+const SHOP_CHAT = ['storefront.chat.read', 'storefront.chat.reply'] as const;
 // Step 28c (decision 9, mine 32): the courier's payouts move the shop's COD money into the bank,
 // so they are the accountant's, in every industry, and the two managers' who run a shop. There is
@@ line 773 @@
           ...RUNNING_THE_SHOP,
           ...SHOP_ORDERS,
+          ...SHOP_CHAT,
           ...SHOP_PAYOUTS,
         ],
@@ line 854 @@
           ...RUNNING_THE_SHOP,
           ...SHOP_ORDERS,
+          ...SHOP_CHAT,
           ...SHOP_PAYOUTS,
         ],
```

- **The `chat` queue is its own**, for the couriers' reason: a report that takes a minute must not stand in front of
  an answer. The bell goes on `jobs`; a second later is fine there.
- **The payload has ids only, never the text.** Outbox rows and BullMQ jobs are kept for days for debugging, and a
  customer's words do not belong there.
- **The templates** are read when a workspace is set up. Roles that exist already do not change (C13).

## 9. The app (44a.5)

Build the packages first, or the app's type check reads the old types: `pnpm --filter "@omnivo/app^..." build`.

### 9.1 `apps/app/src/lib/chat.ts` (new): the reads

```ts
import { type ChatView, routes } from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';

// Step 44a: the Inbox's reads. Every key starts with ['storefront', tenantId, 'chats'], so one
// invalidate after a reply refreshes the list, the open chat and the menu's count
// (storefrontChatCountQuery in lib/queries.ts, which is in the first chunk).

// Polled while the tab is visible: React Query stops asking in a hidden tab by itself
const LIST_REFETCH_MS = 10_000;
const CHAT_REFETCH_MS = 3_000;

export function chatsKey(tenantId: string) {
  return ['storefront', tenantId, 'chats'] as const;
}

export interface ChatFilter {
  view: ChatView;
  search: string;
}

export function chatListQuery(tenantId: string, filter: ChatFilter) {
  return infiniteQueryOptions({
    queryKey: [...chatsKey(tenantId), 'list', filter],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.chat.list, {
        query: {
          limit: 30,
          view: filter.view,
          ...(filter.search !== '' && { search: filter.search }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // Another view keeps the old rows until its first page comes: no flash of an empty list
    placeholderData: keepPreviousData,
    refetchInterval: LIST_REFETCH_MS,
    staleTime: 0,
  });
}

export function chatQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: [...chatsKey(tenantId), 'one', id],
    queryFn: () => call(routes.chat.get, { params: { id } }),
    refetchInterval: LIST_REFETCH_MS,
    staleTime: 0,
  });
}

// Newest first. Asking again asks every loaded page again, so an old chat scrolled far back is
// asked less often
export function chatMessagesQuery(tenantId: string, id: string) {
  return infiniteQueryOptions({
    queryKey: [...chatsKey(tenantId), 'messages', id],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.chat.messages, {
        params: { id },
        query: { limit: 50, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: (query) =>
      (query.state.data?.pages.length ?? 1) > 1 ? LIST_REFETCH_MS : CHAT_REFETCH_MS,
    staleTime: 0,
  });
}
```

- **All keys start with the same three parts**, so one `invalidateQueries` after an answer refreshes the list, the
  chat and the menu's count together.
- **An open chat with old pages loaded asks every 10 seconds, not 3.** An infinite query asks *all* its loaded pages
  again. Ten pages every 3 seconds is a lot of traffic for a chat someone only reads.

### 9.2 The Telegram card

`apps/app/src/components/storefront-telegram-card.tsx` (new):

```tsx
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Key01Icon,
  LinkSquare02Icon,
  MinusSignCircleIcon,
  Plug01Icon,
  Unlink01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CHAT_GREETING_MAX,
  type ChatChannel,
  connectTelegramInputSchema,
  contractErrorMap,
  routes,
  updateChatChannelInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  Pill,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { DocumentNotice } from './document-notice';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a (C1, C2): the shop's Telegram bot, on Shop settings. A lazy chunk of its own like the
// "Your own domain" card. The token only goes in: no answer ever brings it back
function chatChannelQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'chat-channel'],
    queryFn: () => call(routes.chat.getChannel),
  });
}

function errorCodeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

function StatusPill({ channel }: { channel: ChatChannel | null }) {
  const { t } = useLocale();
  if (channel?.connected !== true) {
    return (
      <Pill tone="neutral" icon={MinusSignCircleIcon}>
        {t('storefront.telegram.statuses.none')}
      </Pill>
    );
  }
  return channel.problem === null ? (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('storefront.telegram.statuses.connected')}
    </Pill>
  ) : (
    <Pill tone="warn" icon={Alert02Icon}>
      {t('storefront.telegram.statuses.problem')}
    </Pill>
  );
}

// No bot, or one that was disconnected: the same form. The same bot's token brings its chats back
function ConnectForm({
  before,
  onSaved,
}: {
  before: ChatChannel | null;
  onSaved: (channel: ChatChannel) => void;
}) {
  const { t } = useLocale();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(connectTelegramInputSchema, { error: contractErrorMap }),
    defaultValues: { token: '', greeting: before?.greeting ?? '' },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      const channel = await call(routes.chat.createTelegram, { body: values });
      toast(t('storefront.telegram.connected', { username: channel.username }));
      onSaved(channel);
    } catch (error) {
      applyApiError(error, ['token', 'greeting'], setError);
    }
  });
  const serverError = errors.root?.server?.message;
  return (
    <form
      noValidate
      aria-label={t('storefront.telegram.title')}
      onSubmit={(event) => void onSubmit(event)}
    >
      <div className="grid gap-5 p-5">
        {serverError !== undefined && <FormAlert message={serverError} />}
        {before !== null && (
          <DocumentNotice tone="neutral">
            {t('storefront.telegram.wasConnected', { username: before.username })}
          </DocumentNotice>
        )}
        <ol className="grid list-decimal gap-1 pl-5 text-body-sm text-ink-2">
          <li>{t('storefront.telegram.steps.open')}</li>
          <li>{t('storefront.telegram.steps.make')}</li>
          <li>{t('storefront.telegram.steps.copy')}</li>
        </ol>
        {/* type=password: a token on a shared screen is the whole bot. new-password stops the
            browser from filling in the person's own Omnivo password */}
        <TextField
          label={t('storefront.telegram.token')}
          icon={Key01Icon}
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          hint={t('storefront.telegram.tokenHint')}
          {...register('token')}
          error={errors.token?.message}
        />
        <TextAreaField
          label={t('storefront.telegram.greeting')}
          optional
          maxLength={CHAT_GREETING_MAX}
          placeholder={t('storefront.telegram.greetingPlaceholder')}
          hint={t('storefront.telegram.greetingHint')}
          {...register('greeting')}
          error={errors.greeting?.message}
        />
      </div>
      <footer className="flex justify-end border-t border-line px-5 py-4">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('storefront.telegram.connecting') : t('storefront.telegram.connect')}
        </Button>
      </footer>
    </form>
  );
}

function ConnectedView({
  channel,
  onSaved,
}: {
  channel: ChatChannel;
  onSaved: (channel: ChatChannel) => void;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const [asking, setAsking] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(updateChatChannelInputSchema, { error: contractErrorMap }),
    defaultValues: { greeting: channel.greeting ?? '', version: channel.version },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      onSaved(await call(routes.chat.updateChannel, { params: { id: channel.id }, body: values }));
      toast(t('storefront.telegram.saved'));
    } catch (error) {
      applyApiError(error, ['greeting'], setError);
    }
  });
  const check = useMutation({
    mutationFn: () => call(routes.chat.checkChannel, { params: { id: channel.id } }),
    onSuccess: (next) => {
      if (next.problem === null) toast(t('storefront.telegram.works'));
      onSaved(next);
    },
  });
  const disconnect = useMutation({
    mutationFn: () =>
      call(routes.chat.disconnectChannel, {
        params: { id: channel.id },
        body: { version: channel.version },
      }),
    onSuccess: (next) => {
      setAsking(false);
      toast(t('storefront.telegram.disconnected'));
      onSaved(next);
    },
  });
  const serverError = errors.root?.server?.message;
  return (
    <>
      <form
        noValidate
        aria-label={t('storefront.telegram.title')}
        onSubmit={(event) => void onSubmit(event)}
      >
        <div className="grid gap-5 p-5">
          {channel.problem !== null && (
            <DocumentNotice tone="warn" icon={Alert02Icon}>
              {t(`storefront.telegram.problems.${channel.problem}`)}
            </DocumentNotice>
          )}
          {serverError !== undefined && <FormAlert message={serverError} />}
          {check.error && <FormAlert message={errorCodeOf(check.error)} />}
          <div className="grid gap-1">
            <p className="text-body font-medium text-ink">{channel.name}</p>
            <a
              href={`https://t.me/${channel.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-fit items-center gap-1.5 text-body-sm font-medium text-brand underline-offset-3 hover:underline"
            >
              {`t.me/${channel.username}`}
              <HugeiconsIcon icon={LinkSquare02Icon} size={16} strokeWidth={1.5} />
            </a>
            <p className="text-label text-ink-3">
              {channel.lastUpdateAt === null
                ? t('storefront.telegram.noMessageYet')
                : t('storefront.telegram.lastMessage', {
                    date: format.dateTime(new Date(channel.lastUpdateAt), timeZone),
                  })}
            </p>
          </div>
          <TextAreaField
            label={t('storefront.telegram.greeting')}
            optional
            maxLength={CHAT_GREETING_MAX}
            placeholder={t('storefront.telegram.greetingPlaceholder')}
            hint={t('storefront.telegram.greetingHint')}
            {...register('greeting')}
            error={errors.greeting?.message}
          />
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
          <Button
            variant="secondary"
            onClick={() => {
              disconnect.reset();
              setAsking(true);
            }}
          >
            <HugeiconsIcon icon={Unlink01Icon} size={17} strokeWidth={1.5} />
            {t('storefront.telegram.disconnect')}
          </Button>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              disabled={check.isPending}
              onClick={() => {
                check.mutate();
              }}
            >
              <HugeiconsIcon icon={Plug01Icon} size={17} strokeWidth={1.5} />
              {check.isPending ? t('storefront.telegram.checking') : t('storefront.telegram.check')}
            </Button>
            {isDirty && (
              <Button type="submit" disabled={isSubmitting}>
                {t('storefront.telegram.save')}
              </Button>
            )}
          </div>
        </footer>
      </form>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent
          title={t('storefront.telegram.disconnectTitle', { username: channel.username })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">{t('storefront.telegram.keep')}</Button>
              </DialogClose>
              <Button
                disabled={disconnect.isPending}
                onClick={() => {
                  disconnect.mutate();
                }}
              >
                {t('storefront.telegram.disconnect')}
              </Button>
            </>
          }
        >
          <div className="grid gap-4">
            <p className="text-body-sm text-ink-2">{t('storefront.telegram.disconnectBody')}</p>
            {disconnect.error && <FormAlert message={errorCodeOf(disconnect.error)} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function TelegramCard() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const query = useQuery(chatChannelQuery(tenantId));
  const channel = query.data?.channel ?? null;
  const saved = (next: ChatChannel) => {
    queryClient.setQueryData(chatChannelQuery(tenantId).queryKey, { channel: next });
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader
          title={t('storefront.telegram.title')}
          subtitle={t('storefront.telegram.description')}
        />
        {query.data !== undefined && (
          <span className="shrink-0 pt-[18px] pr-5">
            <StatusPill channel={channel} />
          </span>
        )}
      </div>
      {query.isError && (
        <p className="px-5 pt-3 pb-5 text-body-sm text-crit">
          {t('storefront.telegram.loadFailed')}
        </p>
      )}
      {query.data !== undefined &&
        (channel?.connected === true ? (
          // key: a saved greeting or a check starts the form again from the new version
          <ConnectedView
            key={`${channel.id}-${String(channel.version)}`}
            channel={channel}
            onSaved={saved}
          />
        ) : (
          <ConnectForm before={channel} onSaved={saved} />
        ))}
    </Card>
  );
}
```

`apps/app/src/routes/storefront-settings.tsx`:

```diff
@@ line 95 @@
 }));
 
+// Step 44a (C1): the Telegram bot's card, lazy for the same reason
+const TelegramCard = lazy(async () => ({
+  default: (await import('../components/storefront-telegram-card')).TelegramCard,
+}));
+
 // Step 26g: the shop's settings (decision 1). Before the first save there is no shop: the form
 // starts from the workspace's own details and its button says "Set up the shop" (POST). After it,
@@ line 1060 @@
                 <Suspense fallback={null}>
                   <DomainCard />
+                  <TelegramCard />
                 </Suspense>
               )}
```

- **The token's box is `type="password"` with `autocomplete="new-password"`.** The first hides it on a shared screen.
  The second stops the browser from filling in the member's own Omnivo password, which would then go to Telegram.
- **`key={id-version}`** on the connected view starts its form again after a save. Without it the form keeps the old
  `version`, and the second save in a row fails with a conflict.
- **One primary button per state:** "Connect bot" before, "Save greeting" after (only while it changed).

### 9.3 The Inbox: the list

`apps/app/src/components/storefront-chat-parts.tsx` (new):

```tsx
import {
  BubbleChatDoneIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  UserBlock01Icon,
} from '@hugeicons/core-free-icons';
import type { ChatConversation } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

// Step 44a: a chat's one state. brand, not warn, for Waiting: a customer who writes is the shop's
// normal day (the app's pill rule)
export function ChatStatePill({ chat }: { chat: ChatConversation }) {
  const { t } = useLocale();
  if (chat.blocked) {
    return (
      <Pill tone="neutral" icon={UserBlock01Icon}>
        {t('storefront.chat.states.blocked')}
      </Pill>
    );
  }
  if (chat.status === 'closed') {
    return (
      <Pill tone="neutral" icon={BubbleChatDoneIcon}>
        {t('storefront.chat.states.closed')}
      </Pill>
    );
  }
  return chat.needsReply ? (
    <Pill tone="brand" icon={Clock01Icon}>
      {t('storefront.chat.states.waiting')}
    </Pill>
  ) : (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('storefront.chat.states.answered')}
    </Pill>
  );
}
```

`apps/app/src/routes/storefront-inbox.tsx` (new):

```tsx
import { InboxIcon, Search01Icon, UserCheck01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { CHAT_VIEWS, type ChatConversation, type ChatView } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, cn, EmptyState, Input, PageHeader, Pill, SegmentedControl } from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { ChatStatePill } from '../components/storefront-chat-parts';
import { StorefrontOffline } from '../components/storefront-parts';
import { chatListQuery } from '../lib/chat';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a (C9–C11): the shop's Inbox. The list stays while a chat is open beside it, so this page
// is the parent route and the open chat (storefront-chat.tsx) is drawn by the Outlet. On a phone one
// of the two shows at a time.

function Row({ chat, view }: { chat: ChatConversation; view: ChatView }) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const { conversationId } = useParams({ strict: false });
  const open = conversationId === chat.id;
  const { direction, kind, text } = chat.lastMessage;
  const words = text ?? t(`storefront.chat.kinds.${kind}`);
  return (
    <li className="border-t border-line first:border-t-0">
      <Link
        to="/storefront/inbox/$conversationId"
        params={{ conversationId: chat.id }}
        search={view === 'waiting' ? {} : { chats: view }}
        aria-current={open ? 'true' : undefined}
        className={cn(
          'grid gap-1 px-4 py-3 transition-colors duration-150',
          open ? 'bg-brand-soft' : 'hover:bg-subtle',
        )}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-body-sm font-medium text-ink">{chat.contactName}</span>
          <span className="shrink-0 text-caption text-ink-3 tabular-nums">
            {format.dateTime(new Date(chat.waitingSince ?? chat.lastMessageAt), timeZone)}
          </span>
        </span>
        <span className="truncate text-body-sm text-ink-2">
          {direction === 'out' ? t('storefront.chat.youSaid', { text: words }) : words}
        </span>
        <span className="flex flex-wrap gap-1.5">
          <ChatStatePill chat={chat} />
          {chat.assignedTo !== null && (
            <Pill tone="neutral" icon={UserCheck01Icon}>
              {chat.assignedTo.name}
            </Pill>
          )}
        </span>
      </Link>
    </li>
  );
}

export function StorefrontInboxPage() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const online = useOnline();
  const navigate = useNavigate();
  const { chats: view = 'waiting' } = useSearch({ strict: false });
  const { conversationId } = useParams({ strict: false });
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 300);
  const list = useInfiniteQuery({
    ...chatListQuery(tenantId, { view, search: settled }),
    enabled: online,
  });
  const chats = list.data?.pages.flatMap((page) => page.items);
  const chatOpen = conversationId !== undefined;

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-5">
      {/* On a phone the open chat takes the whole page, so the title goes too */}
      <div className={cn(chatOpen && 'hidden lg:block')}>
        <PageHeader
          title={t('storefront.chat.title')}
          description={t('storefront.chat.description')}
        />
      </div>
      {!online && <StorefrontOffline />}
      {online && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className={cn('grid grid-cols-1 gap-3', chatOpen && 'hidden lg:grid')}>
            <Input
              type="search"
              icon={Search01Icon}
              aria-label={t('storefront.chat.searchLabel')}
              placeholder={t('storefront.chat.searchLabel')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <SegmentedControl
              label={t('storefront.chat.view')}
              value={view}
              options={CHAT_VIEWS.map((value) => ({
                value,
                label: t(`storefront.chat.views.${value}`),
              }))}
              onChange={(next) => {
                // The default view has no ?chats=, so the menu's link and this tab are one address
                void navigate({
                  to: '/storefront/inbox',
                  search: next === 'waiting' ? {} : { chats: next },
                  replace: true,
                });
              }}
            />
            {list.isError && (
              <p role="alert" className="text-body-sm text-crit">
                {t('storefront.chat.loadFailed')}
              </p>
            )}
            {chats !== undefined && (
              <div className="overflow-hidden rounded-card border border-line bg-surface shadow-sm">
                {chats.length === 0 ? (
                  <EmptyState
                    icon={settled === '' ? InboxIcon : Search01Icon}
                    title={
                      settled === ''
                        ? t(`storefront.chat.empty.${view}`)
                        : t('storefront.chat.noMatchTitle')
                    }
                    description={
                      settled === ''
                        ? t('storefront.chat.emptyBody')
                        : t('storefront.chat.noMatchBody')
                    }
                  />
                ) : (
                  <ul aria-label={t(`storefront.chat.views.${view}`)}>
                    {chats.map((chat) => (
                      <Row key={chat.id} chat={chat} view={view} />
                    ))}
                  </ul>
                )}
              </div>
            )}
            {list.hasNextPage && (
              <Button
                variant="secondary"
                size="sm"
                disabled={list.isFetchingNextPage}
                onClick={() => {
                  void list.fetchNextPage();
                }}
              >
                {t('storefront.chat.showMore')}
              </Button>
            )}
          </div>
          {chatOpen ? (
            <Outlet />
          ) : (
            <div className="hidden rounded-card border border-line bg-surface py-16 text-center shadow-sm lg:block">
              <HugeiconsIcon
                icon={InboxIcon}
                size={18}
                strokeWidth={1.5}
                className="mx-auto text-ink-3"
              />
              <p className="mt-2 text-body-sm text-ink-2">{t('storefront.chat.pickOne')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
```

- **From `lg` the list and the chat stand side by side; on a phone one of them shows.** The list is only *hidden* on a
  phone (`hidden lg:grid`), not removed, so Back finds it with the same search and the same place.
- **`words = text ?? kind`:** a voice message has no text, so the list says "Voice message". The customer's own words
  are drawn as text by React, never as HTML.

### 9.4 The Inbox: the open chat

`apps/app/src/routes/storefront-chat.tsx` (new):

```tsx
import {
  Alert02Icon,
  ArrowLeft01Icon,
  Attachment01Icon,
  BubbleChatDoneIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Contact01Icon,
  File01Icon,
  Image01Icon,
  Location01Icon,
  Mic01Icon,
  SentIcon,
  SmileIcon,
  UnavailableIcon,
  Undo02Icon,
  Video01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  CHAT_TEXT_MAX,
  type ChatConversation,
  type ChatMessage,
  type ChatMessageKind,
  routes,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, cn, EmptyState, FormAlert, TextAreaField, toast } from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ChatStatePill } from '../components/storefront-chat-parts';
import { ApiRequestError, call } from '../lib/api';
import { chatMessagesQuery, chatQuery, chatsKey } from '../lib/chat';
import { useCan } from '../lib/permissions';
import { useSession } from '../lib/session-store';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a: one open chat, beside the Inbox's list (storefront-inbox.tsx draws it in its Outlet)

const KIND_ICONS = {
  text: SentIcon,
  photo: Image01Icon,
  voice: Mic01Icon,
  audio: Mic01Icon,
  video: Video01Icon,
  document: File01Icon,
  sticker: SmileIcon,
  location: Location01Icon,
  contact: Contact01Icon,
  started: SmileIcon,
  other: Attachment01Icon,
} as const satisfies Record<ChatMessageKind, IconSvgElement>;

function codeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

function useChatsRefresh() {
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: chatsKey(tenantId) });
}

function Photo({ message, name }: { message: ChatMessage; name: string }) {
  const { t } = useLocale();
  if (message.photo?.status === 'ready' && message.photo.url !== null) {
    return (
      <a href={message.photo.url} target="_blank" rel="noopener noreferrer" className="w-fit">
        <img
          src={message.photo.url}
          alt={t('storefront.chat.photoFrom', { name })}
          className="max-h-72 max-w-full rounded-lg border border-line"
        />
      </a>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-body-sm">
      <HugeiconsIcon icon={Image01Icon} size={16} strokeWidth={1.5} />
      {message.photo?.status === 'processing'
        ? t('storefront.chat.photoComing')
        : t('storefront.chat.photoFailed')}
    </span>
  );
}

// Under a message of ours: how the sending goes. Failed says why, and only a person sends it again
function SendState({
  message,
  onResend,
  resending,
}: {
  message: ChatMessage;
  onResend: (() => void) | null;
  resending: boolean;
}) {
  const { t, errorText } = useLocale();
  if (message.status === 'failed') {
    return (
      <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-caption text-crit">
        <span className="flex items-start gap-1">
          <HugeiconsIcon
            icon={Alert02Icon}
            size={13}
            strokeWidth={1.5}
            className="mt-0.5 shrink-0"
          />
          {errorText(message.error ?? 'unknown_error')}
        </span>
        {onResend !== null && (
          <button
            type="button"
            disabled={resending}
            onClick={onResend}
            className="font-medium text-brand underline-offset-3 hover:underline"
          >
            {t('storefront.chat.sendAgain')}
          </button>
        )}
      </span>
    );
  }
  const sent = message.status === 'sent';
  return (
    <span className="flex items-center justify-end gap-1 text-caption text-ink-3">
      <HugeiconsIcon
        icon={sent ? CheckmarkCircle02Icon : Clock01Icon}
        size={13}
        strokeWidth={1.5}
      />
      {sent ? t('storefront.chat.sent') : t('storefront.chat.sending')}
    </span>
  );
}

function Bubble({
  message,
  name,
  resend,
}: {
  message: ChatMessage;
  name: string;
  resend: { run: (id: string) => void; pending: boolean } | null;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const ours = message.direction === 'out';
  const who = ours
    ? (message.authorName ??
      t(message.author === 'system' ? 'storefront.chat.greeting' : 'storefront.chat.member'))
    : name;
  return (
    <li className={cn('grid gap-1', ours ? 'justify-items-end' : 'justify-items-start')}>
      <span className="text-caption text-ink-3 tabular-nums">
        {who} · {format.dateTime(new Date(message.at), timeZone)}
      </span>
      <div
        className={cn(
          'grid max-w-[85%] gap-2 rounded-control border px-3 py-2',
          ours ? 'border-brand-line bg-brand-soft' : 'border-line bg-surface',
        )}
      >
        {message.photo !== null && <Photo message={message} name={name} />}
        {message.photo === null && message.kind !== 'text' && (
          <span className="flex items-center gap-1.5 text-body-sm text-ink-2">
            <HugeiconsIcon icon={KIND_ICONS[message.kind]} size={16} strokeWidth={1.5} />
            {t(`storefront.chat.kinds.${message.kind}`)}
          </span>
        )}
        {/* React writes it as text, so a customer's "<b>" stays "<b>" */}
        {message.text !== null && (
          <p className="text-body-sm wrap-anywhere whitespace-pre-wrap text-ink">{message.text}</p>
        )}
      </div>
      {ours && (
        <SendState
          message={message}
          resending={resend?.pending ?? false}
          onResend={
            resend === null
              ? null
              : () => {
                  resend.run(message.id);
                }
          }
        />
      )}
    </li>
  );
}

// Enter sends only with a real keyboard: on a phone it is the only way to start a new line
function hasKeyboard(): boolean {
  return window.matchMedia('(pointer: fine)').matches;
}

// The page draws a chat with its id as the key, so a text typed for one customer never moves to another
function ReplyBox({ chat }: { chat: ChatConversation }) {
  const { t } = useLocale();
  const refresh = useChatsRefresh();
  // One key per text. A lost answer and a second press send the same key, so the API makes one
  // message; a changed text is another message
  const [draft, setDraft] = useState(() => ({ key: crypto.randomUUID(), text: '' }));
  const send = useMutation({
    mutationFn: () =>
      call(routes.chat.send, {
        params: { id: chat.id },
        body: { clientKey: draft.key, text: draft.text },
      }),
    onSuccess: async () => {
      setDraft({ key: crypto.randomUUID(), text: '' });
      await refresh();
    },
  });
  const ready = draft.text.trim() !== '' && !send.isPending;
  const submit = () => {
    if (ready) send.mutate();
  };
  return (
    <form
      aria-label={t('storefront.chat.reply')}
      className="grid gap-3 border-t border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {send.error && <FormAlert message={codeOf(send.error)} />}
      <TextAreaField
        name="reply"
        label={t('storefront.chat.reply')}
        rows={2}
        maxLength={CHAT_TEXT_MAX}
        hint={hasKeyboard() ? t('storefront.chat.replyHint') : undefined}
        value={draft.text}
        readOnly={send.isPending}
        onChange={(event) => {
          setDraft({ key: crypto.randomUUID(), text: event.target.value });
        }}
        onKeyDown={(event) => {
          // isComposing: the Enter that finishes a Bangla word must not send it
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          if (!hasKeyboard()) return;
          event.preventDefault();
          submit();
        }}
      />
      <Button type="submit" className="justify-self-end" disabled={!ready}>
        <HugeiconsIcon icon={SentIcon} size={17} strokeWidth={1.5} />
        {send.isPending ? t('storefront.chat.sending') : t('storefront.chat.send')}
      </Button>
    </form>
  );
}

function ChatHeader({ chat, canAnswer }: { chat: ChatConversation; canAnswer: boolean }) {
  const { t, errorText } = useLocale();
  const refresh = useChatsRefresh();
  const { chats } = useSearch({ strict: false });
  const myId = useSession((state) => state.me?.user.id);
  const mine = chat.assignedTo !== null && chat.assignedTo.id === myId;
  const refused = (error: unknown) => {
    toast(errorText(codeOf(error)));
  };
  const assign = useMutation({
    mutationFn: (to: 'me' | 'nobody') =>
      call(routes.chat.assign, { params: { id: chat.id }, body: { to } }),
    onSuccess: refresh,
    onError: refused,
  });
  const setStatus = useMutation({
    mutationFn: (status: ChatConversation['status']) =>
      call(routes.chat.setStatus, { params: { id: chat.id }, body: { status } }),
    onSuccess: refresh,
    onError: refused,
  });
  const closed = chat.status === 'closed';
  return (
    <header className="grid gap-3 border-b border-line p-4">
      <Link
        to="/storefront/inbox"
        search={chats === undefined ? {} : { chats }}
        className="flex w-fit items-center gap-1 text-body-sm font-medium text-brand underline-offset-3 hover:underline lg:hidden"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
        {t('storefront.chat.title')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 className="truncate text-h3">{chat.contactName}</h2>
          <span className="flex flex-wrap items-center gap-2 text-label text-ink-3">
            <ChatStatePill chat={chat} />
            {chat.contactUsername !== null && <span>@{chat.contactUsername}</span>}
            <span>
              {chat.assignedTo === null
                ? t('storefront.chat.nobodyHasIt')
                : t('storefront.chat.hasIt', { name: chat.assignedTo.name })}
            </span>
          </span>
        </div>
        {canAnswer && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={assign.isPending}
              onClick={() => {
                assign.mutate(mine ? 'nobody' : 'me');
              }}
            >
              {mine ? t('storefront.chat.giveBack') : t('storefront.chat.take')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={setStatus.isPending}
              onClick={() => {
                setStatus.mutate(closed ? 'open' : 'closed');
              }}
            >
              <HugeiconsIcon
                icon={closed ? Undo02Icon : BubbleChatDoneIcon}
                size={16}
                strokeWidth={1.5}
              />
              {closed ? t('storefront.chat.reopen') : t('storefront.chat.close')}
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}

function OpenChat({ id }: { id: string }) {
  const { t, errorText } = useLocale();
  const tenantId = useTenantId();
  const refresh = useChatsRefresh();
  const canAnswer = useCan()('storefront.chat.reply');
  const chat = useQuery(chatQuery(tenantId, id));
  const messages = useInfiniteQuery(chatMessagesQuery(tenantId, id));
  const resend = useMutation({
    mutationFn: (messageId: string) => call(routes.chat.resend, { params: { id, messageId } }),
    onSuccess: refresh,
    onError: (error) => {
      toast(errorText(codeOf(error)));
    },
  });

  // Data first: one poll that fails must not take an open chat away
  if (chat.data === undefined) {
    if (!chat.isError) return null;
    return (
      <div className="rounded-card border border-line bg-surface shadow-sm">
        <EmptyState
          icon={UnavailableIcon}
          tone="crit"
          title={t('storefront.chat.notFoundTitle')}
          description={errorText(codeOf(chat.error))}
          action={
            <Button variant="secondary" size="sm" onClick={() => void chat.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }
  const conversation = chat.data;
  const rows = messages.data?.pages.flatMap((page) => page.items).reverse() ?? [];
  return (
    <section
      aria-label={t('storefront.chat.with', { name: conversation.contactName })}
      className="flex h-[calc(100dvh-12rem)] min-h-105 flex-col rounded-card border border-line bg-surface shadow-sm"
    >
      <ChatHeader chat={conversation} canAnswer={canAnswer} />
      {/* column-reverse around one list: the browser itself keeps the newest message in sight, and
          the list stays oldest first for a screen reader */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-bg p-4">
        <div className="grid gap-4">
          {messages.hasNextPage && (
            <Button
              variant="secondary"
              size="sm"
              className="justify-self-center"
              disabled={messages.isFetchingNextPage}
              onClick={() => {
                void messages.fetchNextPage();
              }}
            >
              {t('storefront.chat.older')}
            </Button>
          )}
          <ol role="log" aria-label={t('storefront.chat.messages')} className="grid gap-4">
            {rows.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                name={conversation.contactName}
                resend={
                  canAnswer && conversation.canReply
                    ? { run: resend.mutate, pending: resend.isPending }
                    : null
                }
              />
            ))}
          </ol>
        </div>
      </div>
      {canAnswer &&
        (conversation.canReply ? (
          <ReplyBox chat={conversation} />
        ) : (
          <div className="border-t border-line p-4">
            <DocumentNotice tone="neutral">
              {conversation.blocked
                ? t('storefront.chat.blockedNotice')
                : t('storefront.chat.offNotice')}
            </DocumentNotice>
          </div>
        ))}
    </section>
  );
}

export function StorefrontChatPage() {
  const { conversationId = '' } = useParams({ strict: false });
  return <OpenChat key={conversationId} id={conversationId} />;
}
```

- **`<OpenChat key={conversationId}>`** starts everything again for another chat. Without the `key`, a text typed for
  Farhana stays in the box when the member clicks on Rakib, and one Enter sends it to the wrong person.
- **The `clientKey` changes with every change of the text.** The same text sent twice (a lost answer, a second Enter)
  has one key and makes one message. A changed text is a new message, even after an error.
- **`isComposing`:** a Bangla keyboard uses Enter to finish a word. Without this check, that Enter sends half a
  sentence.
- **Enter sends only with `(pointer: fine)`.** On a phone, Enter is the only way to make a new line.
- **`flex-col-reverse` on the scroll box, one normal list inside.** The browser then keeps the newest message in view
  by itself, with no script, and a screen reader still reads oldest to newest.
- **`chat.data === undefined` is checked before `isError`.** One failed poll must not take an open chat, and a
  half-typed answer, off the screen.

### 9.5 The routes and the menu

`apps/app/src/router.tsx`:

```diff
@@ line 12 @@
   type PayoutStatus,
   RESET_PASSWORD_PATH,
+  type ChatView,
   type StorefrontOrderView,
   VERIFY_EMAIL_PATH,
@@ line 1152 @@
 });
 
+// Step 44a: the Inbox. Written here like ORDER_VIEWS above: importing CHAT_VIEWS itself would bring
+// chat.ts's schemas into the first chunk
+const CHAT_VIEW_IDS: readonly ChatView[] = Object.values({
+  waiting: 'waiting',
+  mine: 'mine',
+  open: 'open',
+  closed: 'closed',
+} as const satisfies { [View in ChatView]: View });
+
+// The parent draws the list, and the open chat beside it is its child: the list keeps its search and
+// its place while the person goes from chat to chat
+const storefrontInboxRoute = createRoute({
+  getParentRoute: () => appRoute,
+  path: '/storefront/inbox',
+  // Not `view` (Shop orders) and not `show` (Aging): useSearch({ strict: false }) gives one name one
+  // type over every route, so a shared name would mix two lists' words
+  validateSearch: (search: Record<string, unknown>): { chats?: ChatView } => {
+    const chats = CHAT_VIEW_IDS.find((candidate) => candidate === search.chats);
+    return chats === undefined || chats === 'waiting' ? {} : { chats };
+  },
+  component: lazyRouteComponent(() => import('./routes/storefront-inbox'), 'StorefrontInboxPage'),
+});
+
+const storefrontChatRoute = createRoute({
+  getParentRoute: () => storefrontInboxRoute,
+  path: '/$conversationId',
+  component: lazyRouteComponent(() => import('./routes/storefront-chat'), 'StorefrontChatPage'),
+});
+
 const storefrontOrderRoute = createRoute({
   getParentRoute: () => appRoute,
@@ line 1471 @@
     storefrontOrdersRoute,
     storefrontOrderRoute,
+    storefrontInboxRoute.addChildren([storefrontChatRoute]),
     storefrontListingsRoute,
     storefrontListingRoute,
```

`apps/app/src/lib/nav.ts`:

```diff
@@ line 5 @@
   Book02Icon,
   BookOpen02Icon,
+  BubbleChatIcon,
   CalendarClockIcon,
   CalendarLock01Icon,
@@ line 106 @@
 
 // The counts polled by the shell. A module with one shows a crit dot on its rail item
-export type NavBadge = 'approvals' | 'shopOrders';
+export type NavBadge = 'approvals' | 'shopOrders' | 'chats';
 
 interface NavLeaf {
@@ line 410 @@
             show: (can) => can('storefront.order.read'),
           },
+          // Step 44a: the customers who wait for an answer. No plan lock: a chat that came in is
+          // still answered (gating.ts closes only connecting a bot)
+          {
+            to: '/storefront/inbox',
+            labelKey: 'nav.storefrontInbox',
+            icon: BubbleChatIcon,
+            badge: 'chats',
+            show: (can) => can('storefront.chat.read'),
+          },
           // Step 28c (decision 13): the money those accounts hold. The icon is Bank, not Money
           // receipts' MoneyReceive02 (P1): an accountant sees both
```

`apps/app/src/lib/nav.spec.ts`:

```diff
@@ line 120 @@
 
 describe('waitingIn', () => {
-  const counts = { approvals: 3, shopOrders: 5 };
+  const counts = { approvals: 3, shopOrders: 5, chats: 2 };
 
   it('adds up the counts of the links the person can see', () => {
     expect(waitingIn(moduleById('buy'), nobody, counts)).toBe(3);
     expect(waitingIn(moduleById('shop'), allowing('storefront.order.read'), counts)).toBe(5);
+    expect(waitingIn(moduleById('shop'), allowing('storefront.chat.read'), counts)).toBe(2);
   });
```

`apps/app/src/lib/queries.ts`:

```diff
@@ line 1802 @@
   });
 }
+
+// Step 44a: the chats that wait for an answer, for the menu's count next to "Inbox". Here for the
+// same reason; under ['storefront', tenantId, 'chats'], so a reply refreshes it at once
+export function storefrontChatCountQuery(tenantId: string) {
+  return queryOptions({
+    queryKey: ['storefront', tenantId, 'chats', 'count'],
+    queryFn: async () => (await call(routes.chat.count)).waiting,
+    refetchInterval: 30_000,
+    staleTime: 0,
+  });
+}
```

`apps/app/src/routes/app-shell.tsx`:

```diff
@@ line 58 @@
 import { logout, switchTenant } from '../lib/session';
 import { useCan } from '../lib/permissions';
-import { storefrontOrderCountQuery, waitingCountQuery } from '../lib/queries';
+import {
+  storefrontChatCountQuery,
+  storefrontOrderCountQuery,
+  waitingCountQuery,
+} from '../lib/queries';
 import { useSession } from '../lib/session-store';
 import { useSyncAge, useSyncSummary } from '../lib/sync-summary';
@@ line 462 @@
     enabled: canShopOrders,
   });
-  const counts: BadgeCounts = { approvals: waiting, shopOrders: newOrders };
+  // Step 44a: the customers who wait for an answer in the Inbox, by the same rule
+  const { data: waitingChats = 0 } = useQuery({
+    ...storefrontChatCountQuery(me?.tenant.id ?? ''),
+    enabled: can('storefront.chat.read'),
+  });
+  const counts: BadgeCounts = { approvals: waiting, shopOrders: newOrders, chats: waitingChats };
   // Step 24c: the plan, from this tab's answer or the device's copy (lib/plan.ts). null = nothing
   // known, which locks nothing and shows no banner (C12)
```

- **The address says `?chats=mine`, not `?view=mine`.** `useSearch({ strict: false })` joins the parameters of *all*
  routes by name. `view` is taken by Shop orders and `show` by Aging. With either of them, the type of the other
  page's parameter becomes a mix of both, and the type check fails in files you did not touch.
- **`CHAT_VIEW_IDS` is written out in `router.tsx`.** Importing `CHAT_VIEWS` would pull the chat's Zod schemas into
  the first load. The `satisfies` makes the type check fail when a view is missing here.
- **The count query is in `lib/queries.ts`, not in `lib/chat.ts`,** for the same reason: the shell is in the first
  load.
- **No `feature` on the menu link**, so no lock (C14): the page works without the plan's flag.

### 9.6 The bell

`apps/app/src/components/notification-bell.tsx`:

```diff
@@ line 74 @@
   'storefront.domain_active': '/storefront/settings',
   'storefront.domain_failed': '/storefront/settings',
+  // Step 44a: the Inbox, for a notification without the chat's id; one with it opens the chat
+  'storefront.chat_waiting': '/storefront/inbox',
 } as const satisfies Record<Exclude<NotificationType, DocumentNotificationType>, string>;
 
@@ line 164 @@
 }
 
+// Step 44a: a waiting customer's bell opens the chat
+function chatOf(notification: Notification): string | null {
+  const { id } = notification.params;
+  return notification.type === 'storefront.chat_waiting' && typeof id === 'string' && id !== ''
+    ? id
+    : null;
+}
+
 // The badge stops at 9+: a two-digit count would not fit the 18px circle, and past nine the exact
 // number no longer changes what you do
@@ line 331 @@
                   const orderId = shopOrderOf(notification);
                   const saleId = posSaleOf(notification);
+                  const conversationId = chatOf(notification);
                   if (opensDocument(notification.type)) {
                     void openDocument(notification.params);
@@ line 339 @@
                   } else if (orderId !== null) {
                     void navigate({ to: '/storefront/orders/$orderId', params: { orderId } });
+                  } else if (conversationId !== null) {
+                    void navigate({
+                      to: '/storefront/inbox/$conversationId',
+                      params: { conversationId },
+                    });
                   } else {
                     void navigate({ to: TARGET[notification.type] });
```


### 9.7 The words

New keys go into `packages/i18n/src/locales/en.ts` first:

`packages/i18n/src/locales/en.ts`:

```diff
@@ line 211 @@
     // Step 27b: the shop's orders, first in the group (decision 34)
     storefrontOrders: 'Shop orders',
+    storefrontInbox: 'Inbox',
     // Step 27c: after Catalog, both about the shop's prices (decision 29). "Shop" for the phone's
     // nav row, like the others
@@ line 5746 @@
       loadFailed: "Couldn't load the payment gateway. Refresh the page to try again.",
     },
+    // Step 44a: the Telegram card on Shop settings
+    telegram: {
+      title: 'Telegram',
+      description: 'Customers write to your shop’s bot, and your team answers from the Inbox.',
+      statuses: { none: 'Not connected', connected: 'Connected', problem: 'Needs attention' },
+      wasConnected:
+        'The bot @{{username}} was connected before. Its conversations are still in the Inbox. Paste its token to connect it again.',
+      steps: {
+        open: 'Open Telegram and write to @BotFather.',
+        make: 'Send /newbot and give the bot your shop’s name.',
+        copy: 'Copy the token it gives you and paste it here.',
+      },
+      token: 'Bot token',
+      tokenHint: 'Whoever has it runs the bot, so Omnivo keeps it locked and never shows it again.',
+      greeting: 'Greeting',
+      greetingPlaceholder: 'Welcome to Rahman Fashion! Tell us what you are looking for.',
+      greetingHint: 'Sent once to each new customer. Empty = no greeting.',
+      connect: 'Connect bot',
+      connecting: 'Connecting…',
+      connected: '@{{username}} is connected',
+      save: 'Save greeting',
+      saved: 'Greeting saved',
+      lastMessage: 'Last message from a customer: {{date}}',
+      noMessageYet: 'No customer has written yet. Open the bot and press Start to try it.',
+      check: 'Check connection',
+      checking: 'Checking…',
+      works: 'The bot works',
+      disconnect: 'Disconnect',
+      disconnected: 'The bot is disconnected',
+      disconnectTitle: 'Disconnect @{{username}}?',
+      disconnectBody:
+        'New messages stop coming and nobody can answer. The conversations stay in the Inbox, and the bot stays in Telegram.',
+      keep: 'Keep the bot',
+      problems: {
+        rejected:
+          'Telegram does not take the token any more. Disconnect the bot, then connect it with a new token from @BotFather.',
+        unreachable: 'Telegram did not answer. Check again in a minute.',
+        webhook_taken:
+          'Another program took over this bot, so its messages do not come here. Disconnect the bot, then connect it again.',
+        webhook_failing:
+          'Telegram can’t deliver messages to Omnivo right now. Check again in a few minutes.',
+      },
+      loadFailed: 'The Telegram bot did not load. Reload the page to try again.',
+    },
+    // Step 44a: the Inbox
+    chat: {
+      title: 'Inbox',
+      description: 'What customers write to your shop on Telegram',
+      view: 'Show',
+      views: { waiting: 'Waiting', mine: 'Mine', open: 'Open', closed: 'Closed' },
+      searchLabel: 'Name or @username',
+      states: {
+        waiting: 'Waiting',
+        answered: 'Answered',
+        closed: 'Closed',
+        blocked: 'Blocked the bot',
+      },
+      kinds: {
+        text: 'Message',
+        photo: 'Photo',
+        voice: 'Voice message',
+        audio: 'Audio file',
+        video: 'Video',
+        document: 'File',
+        sticker: 'Sticker',
+        location: 'Location',
+        contact: 'Contact',
+        started: 'Opened the chat',
+        other: 'Something Omnivo can’t show',
+      },
+      youSaid: 'You: {{text}}',
+      empty: {
+        waiting: 'Nobody is waiting',
+        mine: 'You have no conversation',
+        open: 'No open conversation',
+        closed: 'No closed conversation',
+      },
+      emptyBody: 'When a customer writes to your shop’s Telegram bot, the conversation shows here.',
+      noMatchTitle: 'No conversation matches',
+      noMatchBody: 'Try another part of the name, or another tab.',
+      showMore: 'Show more',
+      pickOne: 'Pick a conversation to read it.',
+      loadFailed: 'The conversations did not load. Omnivo tries again by itself.',
+      with: 'Conversation with {{name}}',
+      messages: 'Messages',
+      older: 'Show older messages',
+      nobodyHasIt: 'Nobody has it',
+      hasIt: '{{name}} has it',
+      take: 'Take it',
+      giveBack: 'Give it back',
+      close: 'Close',
+      reopen: 'Open again',
+      reply: 'Your answer',
+      replyHint: 'Enter sends it. Shift and Enter start a new line.',
+      send: 'Send',
+      sending: 'Sending…',
+      sent: 'Sent',
+      sendAgain: 'Send again',
+      greeting: 'Greeting',
+      member: 'Your team',
+      photoFrom: 'Photo from {{name}}',
+      photoComing: 'The photo is coming…',
+      photoFailed: 'The photo could not be loaded',
+      blockedNotice: 'The customer blocked the bot. You can answer again once they write.',
+      offNotice:
+        'The Telegram bot is not connected, so nobody can answer. Connect it in Shop settings.',
+      notFoundTitle: 'This conversation did not open',
+    },
     // Step 29f.6 (G1, G3, G6): Shop settings' "Your own domain" card, storefront.manage. One domain
     // per shop. hostname = www.sunanshop.com; minutes and days come from the contract's constants
@@ line 8149 @@
         manage: 'Record and void the couriers’ payouts of the shop’s COD money into the bank',
       },
+      // Step 44a
+      chat: {
+        read: 'Read the shop’s Inbox: what customers write, and what the team answered',
+        reply: 'Answer customers from the Inbox, and take, close or open a conversation',
+      },
     },
   },
@@ line 8235 @@
       courier_account: 'Shop couriers',
       storefront_payout: 'Courier payouts',
+      chat_channel: 'Shop chat bots',
       subscription_payment: 'Plan payments',
     },
@@ line 8660 @@
         voided: 'Voided a courier’s payout',
       },
+      // Step 44a
+      chat_channel: {
+        connected: 'Connected the shop’s Telegram bot',
+        updated: 'Changed the Telegram bot’s greeting',
+        disconnected: 'Disconnected the shop’s Telegram bot',
+      },
       // Step 24b
       subscription_payment: {
@@ line 9338 @@
         domain_active: 'Your shop now opens at {{hostname}}.',
         domain_failed: '{{hostname}} is not working for your shop. Open Shop settings to see why.',
+        // Step 44a: {{name}} is what the customer calls themselves on Telegram
+        chat_waiting: '{{name}} wrote to your shop. Open the Inbox to answer.',
       },
     },
@@ line 10194 @@
     storefront_domain_missing: 'The shop has no domain now. Reload the page to see the card again.',
     storefront_domains_off: 'Own domains are not available here yet.',
+    chat_token_format:
+      'This does not look like a bot token. Copy the whole line from @BotFather, like 123456789:AAE…',
+    chat_token_rejected:
+      'Telegram does not know this token. Copy it again from @BotFather, or make a new one there.',
+    chat_provider_unreachable: 'Telegram did not answer. Try again in a minute.',
+    chat_bot_taken:
+      'Another shop on Omnivo uses this bot. Make a new bot in @BotFather for this shop.',
+    chat_channel_exists: 'A bot is connected already. Disconnect it first to connect another.',
+    chat_key_missing:
+      'Chat bots can’t be connected yet: this Omnivo server has no key to keep the token safe.',
+    chat_blocked: 'The customer blocked the bot, so nothing reaches them until they write again.',
+    chat_channel_off: 'The Telegram bot is not connected. Connect it in Shop settings.',
+    chat_send_failed: 'Not sent: Telegram did not take it after several tries.',
+    chat_send_refused: 'Telegram refused this message.',
+    chat_send_unsure:
+      'The connection broke while sending, so the customer may have it already. Sending again may send it twice.',
+    chat_not_failed: 'This message is not a failed one. Reload the page to see where it stands.',
+    chat_webhook_token_invalid: 'This webhook’s secret is not correct.',
     storefront_collection_empty: 'Add at least one product to the collection.',
     storefront_listing_twice: 'This product is in the collection twice. Remove one.',
```


Then `bn.ts`, at the same places:

`packages/i18n/src/locales/bn.ts`:

```diff
@@ line 181 @@
     // ধাপ ২৭b: শপের অর্ডার, গ্রুপে প্রথমে (সিদ্ধান্ত ৩৪)
     storefrontOrders: 'শপের অর্ডার',
+    storefrontInbox: 'ইনবক্স',
     // ধাপ ২৭c: ক্যাটালগের পরে, দুটোই শপের দাম নিয়ে (সিদ্ধান্ত ২৯)
     storefrontCoupons: 'শপের কুপন',
@@ line 5308 @@
       loadFailed: 'পেমেন্ট গেটওয়ে আনা যায়নি। পেজটা রিফ্রেশ করে আবার চেষ্টা করুন।',
     },
+    // Step 44a: the Telegram card on Shop settings
+    telegram: {
+      title: 'Telegram',
+      description: 'কাস্টমার আপনার শপের বটে লেখেন, আর আপনার টিম ইনবক্স থেকে উত্তর দেয়।',
+      statuses: { none: 'যুক্ত নেই', connected: 'যুক্ত আছে', problem: 'দেখা দরকার' },
+      wasConnected:
+        'আগে @{{username}} বটটা যুক্ত ছিল। তার কথোপকথন ইনবক্সে এখনো আছে। আবার যুক্ত করতে তার টোকেন দিন।',
+      steps: {
+        open: 'Telegram খুলে @BotFather-কে লিখুন।',
+        make: '/newbot পাঠান, আর বটের নাম দিন আপনার শপের নামে।',
+        copy: 'যে টোকেনটা দেবে, সেটা কপি করে এখানে বসান।',
+      },
+      token: 'বটের টোকেন',
+      tokenHint: 'এটা যার কাছে থাকে, বট তার হাতে। তাই Omnivo এটা তালাবদ্ধ রাখে, আর কখনো দেখায় না।',
+      greeting: 'শুভেচ্ছা',
+      greetingPlaceholder: 'রহমান ফ্যাশনে স্বাগতম! কী খুঁজছেন, আমাদের বলুন।',
+      greetingHint: 'প্রতিটা নতুন কাস্টমারকে একবার যায়। খালি = কোনো শুভেচ্ছা নেই।',
+      connect: 'বট যুক্ত করুন',
+      connecting: 'যুক্ত হচ্ছে…',
+      connected: '@{{username}} যুক্ত হয়েছে',
+      save: 'শুভেচ্ছা সেভ করুন',
+      saved: 'শুভেচ্ছা সেভ হয়েছে',
+      lastMessage: 'কাস্টমারের শেষ মেসেজ: {{date}}',
+      noMessageYet: 'এখনো কোনো কাস্টমার লেখেননি। পরীক্ষা করতে বটটা খুলে Start চাপুন।',
+      check: 'সংযোগ দেখুন',
+      checking: 'দেখা হচ্ছে…',
+      works: 'বট ঠিকমতো কাজ করছে',
+      disconnect: 'বিচ্ছিন্ন করুন',
+      disconnected: 'বট বিচ্ছিন্ন হয়েছে',
+      disconnectTitle: '@{{username}} বিচ্ছিন্ন করবেন?',
+      disconnectBody:
+        'নতুন মেসেজ আসা বন্ধ হবে, আর কেউ উত্তর দিতে পারবেন না। কথোপকথন ইনবক্সে থাকবে, আর বটটা Telegram-এ থাকবে।',
+      keep: 'বট রাখুন',
+      problems: {
+        rejected:
+          'Telegram টোকেনটা আর নিচ্ছে না। বট বিচ্ছিন্ন করে @BotFather-এর নতুন টোকেন দিয়ে আবার যুক্ত করুন।',
+        unreachable: 'Telegram উত্তর দেয়নি। এক মিনিট পর আবার দেখুন।',
+        webhook_taken:
+          'আরেকটা প্রোগ্রাম এই বটটা নিয়ে নিয়েছে, তাই মেসেজ এখানে আসছে না। বট বিচ্ছিন্ন করে আবার যুক্ত করুন।',
+        webhook_failing:
+          'Telegram এখন Omnivo-তে মেসেজ পৌঁছাতে পারছে না। কয়েক মিনিট পর আবার দেখুন।',
+      },
+      loadFailed: 'Telegram বট লোড হয়নি। আবার চেষ্টা করতে পেজটা রিলোড করুন।',
+    },
+    // Step 44a: the Inbox
+    chat: {
+      title: 'ইনবক্স',
+      description: 'কাস্টমার Telegram-এ আপনার শপকে যা লেখেন',
+      view: 'দেখান',
+      views: { waiting: 'অপেক্ষায়', mine: 'আমার', open: 'খোলা', closed: 'বন্ধ' },
+      searchLabel: 'নাম বা @username',
+      states: {
+        waiting: 'অপেক্ষায়',
+        answered: 'উত্তর দেওয়া হয়েছে',
+        closed: 'বন্ধ',
+        blocked: 'বট ব্লক করেছেন',
+      },
+      kinds: {
+        text: 'মেসেজ',
+        photo: 'ছবি',
+        voice: 'ভয়েস মেসেজ',
+        audio: 'অডিও ফাইল',
+        video: 'ভিডিও',
+        document: 'ফাইল',
+        sticker: 'স্টিকার',
+        location: 'লোকেশন',
+        contact: 'কন্টাক্ট',
+        started: 'চ্যাট খুলেছেন',
+        other: 'এমন কিছু যা Omnivo দেখাতে পারে না',
+      },
+      youSaid: 'আপনি: {{text}}',
+      empty: {
+        waiting: 'কেউ অপেক্ষায় নেই',
+        mine: 'আপনার কাছে কোনো কথোপকথন নেই',
+        open: 'কোনো খোলা কথোপকথন নেই',
+        closed: 'কোনো বন্ধ কথোপকথন নেই',
+      },
+      emptyBody: 'কাস্টমার আপনার শপের Telegram বটে লিখলে কথোপকথন এখানে দেখা যাবে।',
+      noMatchTitle: 'কোনো কথোপকথন মেলেনি',
+      noMatchBody: 'নামের অন্য অংশ লিখে দেখুন, বা অন্য ট্যাবে দেখুন।',
+      showMore: 'আরো দেখান',
+      pickOne: 'পড়তে একটা কথোপকথন বেছে নিন।',
+      loadFailed: 'কথোপকথন লোড হয়নি। Omnivo নিজেই আবার চেষ্টা করছে।',
+      with: '{{name}}-এর সঙ্গে কথোপকথন',
+      messages: 'মেসেজ',
+      older: 'পুরোনো মেসেজ দেখান',
+      nobodyHasIt: 'কারো কাছে নেই',
+      hasIt: '{{name}}-এর কাছে আছে',
+      take: 'আমি নিচ্ছি',
+      giveBack: 'ছেড়ে দিন',
+      close: 'বন্ধ করুন',
+      reopen: 'আবার খুলুন',
+      reply: 'আপনার উত্তর',
+      replyHint: 'Enter চাপলে যাবে। নতুন লাইনের জন্য Shift আর Enter।',
+      send: 'পাঠান',
+      sending: 'পাঠানো হচ্ছে…',
+      sent: 'পাঠানো হয়েছে',
+      sendAgain: 'আবার পাঠান',
+      greeting: 'শুভেচ্ছা',
+      member: 'আপনার টিম',
+      photoFrom: '{{name}}-এর ছবি',
+      photoComing: 'ছবি আসছে…',
+      photoFailed: 'ছবিটা আনা যায়নি',
+      blockedNotice: 'কাস্টমার বটটা ব্লক করেছেন। তিনি আবার লিখলে উত্তর দিতে পারবেন।',
+      offNotice: 'Telegram বট যুক্ত নেই, তাই উত্তর দেওয়া যাচ্ছে না। শপ সেটিংসে গিয়ে যুক্ত করুন।',
+      notFoundTitle: 'কথোপকথনটা খোলা যায়নি',
+    },
     // Step 28a
     domain: {
@@ line 7423 @@
         manage: 'শপের COD টাকা ব্যাংকে আসার কুরিয়ার পেআউট লেখা আর বাতিল করা',
       },
+      // Step 44a
+      chat: {
+        read: 'শপের ইনবক্স পড়া: কাস্টমার কী লিখেছেন, টিম কী উত্তর দিয়েছে',
+        reply: 'ইনবক্স থেকে কাস্টমারকে উত্তর দেওয়া, আর কথোপকথন নেওয়া, বন্ধ করা বা আবার খোলা',
+      },
     },
   },
@@ line 7509 @@
       courier_account: 'শপের কুরিয়ার',
       storefront_payout: 'কুরিয়ার পেআউট',
+      chat_channel: 'শপের চ্যাট বট',
       subscription_payment: 'Plan-এর পেমেন্ট',
     },
@@ line 7919 @@
         voided: 'কুরিয়ারের একটা পেআউট বাতিল করেছেন',
       },
+      // Step 44a
+      chat_channel: {
+        connected: 'শপের Telegram বট যুক্ত করেছেন',
+        updated: 'Telegram বটের শুভেচ্ছা বদলেছেন',
+        disconnected: 'শপের Telegram বট বিচ্ছিন্ন করেছেন',
+      },
       // Step 24b
       subscription_payment: {
@@ line 8536 @@
         domain_failed:
           '{{hostname}} আপনার শপের জন্য কাজ করছে না। কেন, তা দেখতে Shop settings খুলুন।',
+        // Step 44a
+        chat_waiting: '{{name}} আপনার শপে লিখেছেন। উত্তর দিতে ইনবক্স খুলুন।',
       },
     },
@@ line 9353 @@
     storefront_domain_missing: 'শপের এখন কোনো ডোমেইন নেই। কার্ডটা আবার দেখতে পেজটা রিলোড করুন।',
     storefront_domains_off: 'নিজের ডোমেইন এখানে এখনো চালু নেই।',
+    chat_token_format:
+      'এটা বটের টোকেনের মতো লাগছে না। @BotFather থেকে পুরো লাইনটা কপি করুন, যেমন 123456789:AAE…',
+    chat_token_rejected:
+      'Telegram এই টোকেন চেনে না। @BotFather থেকে আবার কপি করুন, বা সেখানে নতুন একটা বানান।',
+    chat_provider_unreachable: 'Telegram উত্তর দেয়নি। এক মিনিট পর আবার চেষ্টা করুন।',
+    chat_bot_taken:
+      'Omnivo-র আরেকটা শপ এই বট ব্যবহার করছে। এই শপের জন্য @BotFather-এ নতুন একটা বট বানান।',
+    chat_channel_exists: 'একটা বট আগে থেকেই যুক্ত আছে। আরেকটা যুক্ত করতে আগে সেটা বিচ্ছিন্ন করুন।',
+    chat_key_missing:
+      'এখনো চ্যাট বট যুক্ত করা যাচ্ছে না: টোকেন নিরাপদে রাখার চাবি এই Omnivo সার্ভারে নেই।',
+    chat_blocked: 'কাস্টমার বটটা ব্লক করেছেন। তিনি আবার না লেখা পর্যন্ত তাঁর কাছে কিছু পৌঁছাবে না।',
+    chat_channel_off: 'Telegram বট যুক্ত নেই। শপ সেটিংসে গিয়ে যুক্ত করুন।',
+    chat_send_failed: 'পাঠানো যায়নি: কয়েকবার চেষ্টার পরও Telegram নেয়নি।',
+    chat_send_refused: 'Telegram এই মেসেজটা নেয়নি।',
+    chat_send_unsure:
+      'পাঠানোর সময় সংযোগ কেটে গেছে, তাই কাস্টমার হয়তো পেয়ে গেছেন। আবার পাঠালে দুইবার যেতে পারে।',
+    chat_not_failed: 'এই মেসেজটা ব্যর্থ হয়নি। এখন কী অবস্থা দেখতে পেজটা রিলোড করুন।',
+    chat_webhook_token_invalid: 'এই webhook-এর গোপন কোড ঠিক নেই।',
     storefront_collection_empty: 'কালেকশনে অন্তত একটা প্রোডাক্ট দিন।',
     storefront_listing_twice: 'এই প্রোডাক্ট কালেকশনে দুইবার আছে। একটা সরান।',
```


Three sentences matter more than the rest. `chat_send_unsure` must say that a second send may arrive twice, because
the member decides on it. `webhook_taken` must say what to do, because the owner sees only silence. And the token's
hint says why the box is empty after a save.

### 9.8 The bundle budgets

`apps/app/scripts/check-bundle-size.ts`:

```diff
@@ line 33 @@
 // password reset's words and contracts, and the sign-in page's link, took it to 265.3 KB; the two
 // new pages are lazy chunks.
-const INITIAL_BUDGET = 270 * 1024;
+// Step 44a: 275 KB. The Inbox's and the Telegram card's words and the chat routes took it to 271.4 KB;
+// the pages and the card are lazy chunks.
+const INITIAL_BUDGET = 275 * 1024;
 // Step 17d: a lazy chunk is 105 KB for now. Almost every page loads the contracts' whole route
 // table (about 28 KB gz) to call the API, and 17d's three documents grew it enough to push pages
@@ line 61 @@
 // console's grants) grew the route table, and Shop appearance went from 164.8 to 165.3 KB without
 // changing; its Design card is a lazy chunk of its own, and the page adds only its lazy() line.
-const CHUNK_BUDGET = 170 * 1024;
+// Step 44a: 175 KB. The chat routes grew the route table, and the listing's editor went to 170.8 KB
+// without changing.
+const CHUNK_BUDGET = 175 * 1024;
 // Step 19a: everything the service worker downloads the first time, gz (the fonts do not shrink).
 // 1.3 MB at 19a. It is downloaded once per device; a new version downloads only the files that
```


Measured: the first load is **271.4 KB** (budget 270), and the shop listing editor is **170.8 KB** (budget 170),
though this step does not touch that page. The Inbox itself is lazy. What grows is what every page loads: all the
words and the contracts' whole route table.

The owner chose 275 and 175 on 2026-12-27. The real cure is to load each module's words and routes with its own pages;
that is a step of its own, and it gets more useful with every feature.

### 9.9 The mock

`apps/app/src/mocks/storefront-seed.ts`:

```diff
@@ line 38 @@
 } from '@omnivo/contracts';
 
+import type { MockChat } from './storefront-chat-data';
 import { mockCodCalls, mockShopDesign } from './fixtures';
 import { findVariant } from './stock-data';
@@ line 357 @@
   // Step 29f.6: the shop's own domain, null until one is added (storefront-domain-data.ts)
   domain: StorefrontDomain | null;
+  // Step 44a: the Telegram bot and its chats (storefront-chat-data.ts)
+  chat: MockChat;
 }
 
@@ line 382 @@
     payouts: { items: [], counter: 0 },
     domain: null,
+    chat: { channel: null, conversations: [] },
   };
 }
```

`apps/app/src/mocks/handlers.ts`:

```diff
@@ line 224 @@
   updateTile,
 } from './storefront-appearance-data';
+import {
+  assignChat,
+  chatCardOf,
+  chatMessagesOf,
+  chatOf,
+  chatPage,
+  checkBot,
+  connectBot,
+  disconnectBot,
+  resendChat,
+  sendChat,
+  setChatStatus,
+  updateBot,
+  waitingChats,
+} from './storefront-chat-data';
 import { addDomain, checkDomain, domainCardOf, removeDomain } from './storefront-domain-data';
 import {
@@ line 6381 @@
   ),
 
+  // Step 44a: the Telegram card and the Inbox (storefront-chat-data.ts)
+  mock(
+    routes.chat.getChannel,
+    guarded(async () => {
+      const data = shopData();
+      await delay();
+      return reply(routes.chat.getChannel, chatCardOf(data));
+    }),
+  ),
+
+  mock(
+    routes.chat.createTelegram,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.chat.createTelegram.body, request);
+      await delay();
+      return reply(routes.chat.createTelegram, connectBot(data, body));
+    }),
+  ),
+
+  mock(
+    routes.chat.updateChannel,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.chat.updateChannel.body, request);
+      await delay();
+      return reply(routes.chat.updateChannel, updateBot(data, body));
+    }),
+  ),
+
+  mock(
+    routes.chat.checkChannel,
+    guarded(async () => {
+      const data = shopData();
+      await delay();
+      return reply(routes.chat.checkChannel, checkBot(data));
+    }),
+  ),
+
+  mock(
+    routes.chat.disconnectChannel,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.chat.disconnectChannel.body, request);
+      await delay();
+      return reply(routes.chat.disconnectChannel, disconnectBot(data, body.version));
+    }),
+  ),
+
+  mock(
+    routes.chat.list,
+    guarded(async ({ request }) => {
+      const data = shopOrderData(routes.chat.list.permission);
+      const query = readQuery(routes.chat.list.query, request);
+      await delay();
+      return reply(routes.chat.list, chatPage(data, query));
+    }),
+  ),
+
+  mock(
+    routes.chat.count,
+    guarded(async () => {
+      const data = shopOrderData(routes.chat.count.permission);
+      await delay();
+      return reply(routes.chat.count, { waiting: waitingChats(data).length });
+    }),
+  ),
+
+  mock(
+    routes.chat.get,
+    guarded(async ({ params }) => {
+      const data = shopOrderData(routes.chat.get.permission);
+      const { id } = routes.chat.get.params.parse(params);
+      await delay();
+      return reply(routes.chat.get, chatOf(data, id));
+    }),
+  ),
+
+  mock(
+    routes.chat.messages,
+    guarded(async ({ params, request }) => {
+      const data = shopOrderData(routes.chat.messages.permission);
+      const { id } = routes.chat.messages.params.parse(params);
+      const query = readQuery(routes.chat.messages.query, request);
+      await delay();
+      return reply(routes.chat.messages, chatMessagesOf(data, id, query));
+    }),
+  ),
+
+  mock(
+    routes.chat.send,
+    guarded(async ({ params, request }) => {
+      const data = shopOrderData(routes.chat.send.permission);
+      const { id } = routes.chat.send.params.parse(params);
+      const body = await readBody(routes.chat.send.body, request);
+      await delay();
+      return reply(routes.chat.send, sendChat(data, id, body));
+    }),
+  ),
+
+  mock(
+    routes.chat.resend,
+    guarded(async ({ params }) => {
+      const data = shopOrderData(routes.chat.resend.permission);
+      const { id, messageId } = routes.chat.resend.params.parse(params);
+      await delay();
+      return reply(routes.chat.resend, resendChat(data, id, messageId));
+    }),
+  ),
+
+  mock(
+    routes.chat.assign,
+    guarded(async ({ params, request }) => {
+      const data = shopOrderData(routes.chat.assign.permission);
+      const { id } = routes.chat.assign.params.parse(params);
+      const body = await readBody(routes.chat.assign.body, request);
+      await delay();
+      return reply(routes.chat.assign, assignChat(data, id, body.to));
+    }),
+  ),
+
+  mock(
+    routes.chat.setStatus,
+    guarded(async ({ params, request }) => {
+      const data = shopOrderData(routes.chat.setStatus.permission);
+      const { id } = routes.chat.setStatus.params.parse(params);
+      const body = await readBody(routes.chat.setStatus.body, request);
+      await delay();
+      return reply(routes.chat.setStatus, setChatStatus(data, id, body.status));
+    }),
+  ),
+
   // Step 29f.6: the "Your own domain" card (storefront-domain-data.ts)
   mock(
```

`apps/app/src/mocks/storefront-chat-data.ts` (new):

```ts
import type {
  ChatChannel,
  ChatChannelCard,
  ChatConversation,
  ChatConversationPage,
  ChatListQuery,
  ChatMessage,
  ChatMessagePage,
  ConnectTelegramInput,
  SendChatMessageInput,
  UpdateChatChannelInput,
} from '@omnivo/contracts';

import { OWNER } from './fixtures';
import { MockProblem } from './mock';
import { pageOf } from './sales-document-data';
import { notSetUp, now } from './storefront-data';
import { checkVersion, record, type WorkspaceData } from './workspace-data';

// Step 44a: the Telegram card and the Inbox, with the API's rules (apps/api/src/storefront/chat/).
// A workspace starts with no bot, so the other tests see the menu they always saw. Connecting one
// brings three customers at once. The mock has no worker: a reply is "Sending…" once, then sent.
// The API's fake (chat/fake-chat.ts) lends its bad days:
// - a token that starts with 40100000 is one Telegram does not know
// - a token that starts with 777000 belongs to another shop's bot
// - "fake: unsure" and "fake: blocked" are replies that go wrong

interface MockConversation {
  chat: ChatConversation;
  // Newest first, like the API
  messages: (ChatMessage & { clientKey?: string })[];
}

export interface MockChat {
  channel: ChatChannel | null;
  conversations: MockConversation[];
}

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function customerMessage(part: Pick<ChatMessage, 'kind' | 'text' | 'at'>): ChatMessage {
  return {
    ...part,
    id: crypto.randomUUID(),
    direction: 'in',
    author: 'customer',
    authorName: null,
    photo: null,
    status: 'received',
    error: null,
  };
}

function conversation(
  contactName: string,
  contactUsername: string | null,
  // Oldest first, as a person reads it
  said: Pick<ChatMessage, 'kind' | 'text' | 'at'>[],
): MockConversation {
  const messages = said.map(customerMessage).reverse();
  const [last] = messages;
  if (last === undefined) throw new Error('a conversation starts with a message');
  return {
    messages,
    chat: {
      id: crypto.randomUUID(),
      provider: 'telegram',
      contactName,
      contactUsername,
      status: 'open',
      needsReply: true,
      waitingSince: said[0]?.at ?? last.at,
      assignedTo: null,
      blocked: false,
      canReply: true,
      lastMessageAt: last.at,
      lastMessage: { direction: 'in', kind: last.kind, text: last.text },
    },
  };
}

function firstCustomers(): MockConversation[] {
  return [
    conversation('Farhana Akter', 'farhana_a', [
      { kind: 'started', text: null, at: minutesAgo(26) },
      { kind: 'text', text: 'Do you have the navy polo in XL?', at: minutesAgo(25) },
      { kind: 'text', text: 'And how much is delivery to Sylhet?', at: minutesAgo(24) },
    ]),
    conversation('Rakib Hasan', null, [{ kind: 'voice', text: null, at: minutesAgo(12) }]),
    conversation('সুমাইয়া ইসলাম', 'sumaiya_i', [
      { kind: 'text', text: 'ক্যাশ অন ডেলিভারি আছে?', at: minutesAgo(3) },
    ]),
  ];
}

// ---------------------------------------------------------------------------------------------
// The card

export function chatCardOf(data: WorkspaceData): ChatChannelCard {
  return { channel: data.storefront.chat.channel };
}

function botOf(data: WorkspaceData): ChatChannel {
  const { channel } = data.storefront.chat;
  if (channel === null) throw new MockProblem(404, 'not_found');
  return channel;
}

function setBot(data: WorkspaceData, change: Partial<ChatChannel>): ChatChannel {
  const before = botOf(data);
  const next = { ...before, ...change, version: before.version + 1 };
  data.storefront.chat.channel = next;
  for (const { chat } of data.storefront.chat.conversations) {
    chat.canReply = next.connected && !chat.blocked;
  }
  return next;
}

export function connectBot(data: WorkspaceData, input: ConnectTelegramInput): ChatChannel {
  if (data.storefront.shop === null) throw notSetUp();
  const state = data.storefront.chat;
  if (state.channel?.connected === true) throw new MockProblem(409, 'chat_channel_exists');
  if (input.token.startsWith('40100000')) {
    throw new MockProblem(422, 'chat_token_rejected', { token: ['chat_token_rejected'] });
  }
  if (input.token.startsWith('777000')) {
    throw new MockProblem(409, 'chat_bot_taken', { token: ['chat_bot_taken'] });
  }
  const first = state.channel === null;
  state.channel ??= {
    id: crypto.randomUUID(),
    provider: 'telegram',
    name: 'Rahman Fashion',
    username: 'rahman_fashion_bot',
    greeting: null,
    connected: false,
    connectedAt: now(),
    lastUpdateAt: null,
    lastCheckedAt: null,
    problem: null,
    version: 0,
  };
  if (first) state.conversations = firstCustomers();
  const channel = setBot(data, {
    greeting: input.greeting,
    connected: true,
    connectedAt: now(),
    lastUpdateAt: minutesAgo(3),
    problem: null,
  });
  record(data, 'chat_channel.connected', 'chat_channel', channel.id, {
    username: { from: null, to: channel.username },
  });
  return channel;
}

export function updateBot(data: WorkspaceData, input: UpdateChatChannelInput): ChatChannel {
  const before = botOf(data);
  checkVersion(before.version, input.version);
  record(data, 'chat_channel.updated', 'chat_channel', before.id, {
    greeting: { from: before.greeting, to: input.greeting },
  });
  return setBot(data, { greeting: input.greeting });
}

export function checkBot(data: WorkspaceData): ChatChannel {
  return setBot(data, { lastCheckedAt: now(), problem: null });
}

export function disconnectBot(data: WorkspaceData, version: number): ChatChannel {
  const before = botOf(data);
  checkVersion(before.version, version);
  record(data, 'chat_channel.disconnected', 'chat_channel', before.id, {
    username: { from: before.username, to: null },
  });
  return setBot(data, { connected: false });
}

// ---------------------------------------------------------------------------------------------
// The Inbox

export function waitingChats(data: WorkspaceData): ChatConversation[] {
  return data.storefront.chat.conversations
    .map(({ chat }) => chat)
    .filter((chat) => chat.needsReply)
    .sort((a, b) => (a.waitingSince ?? '').localeCompare(b.waitingSince ?? ''));
}

export function chatPage(data: WorkspaceData, query: ChatListQuery): ChatConversationPage {
  const newest = data.storefront.chat.conversations
    .map(({ chat }) => chat)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const views = {
    waiting: () => waitingChats(data),
    mine: () => newest.filter((chat) => chat.status === 'open' && chat.assignedTo?.id === OWNER.id),
    open: () => newest.filter((chat) => chat.status === 'open'),
    closed: () => newest.filter((chat) => chat.status === 'closed'),
  };
  const word = (query.search ?? '').replace(/^@/, '').toLowerCase();
  const found = views[query.view]().filter((chat) =>
    `${chat.contactName} ${chat.contactUsername ?? ''}`.toLowerCase().includes(word),
  );
  return pageOf(found, query);
}

function find(data: WorkspaceData, id: string): MockConversation {
  const found = data.storefront.chat.conversations.find(({ chat }) => chat.id === id);
  if (found === undefined) throw new MockProblem(404, 'not_found');
  return found;
}

export function chatOf(data: WorkspaceData, id: string): ChatConversation {
  return find(data, id).chat;
}

export function chatMessagesOf(
  data: WorkspaceData,
  id: string,
  query: { cursor?: string | undefined; limit: number },
): ChatMessagePage {
  const { messages } = find(data, id);
  const page = pageOf(structuredClone(messages), query);
  // The worker's part: what this answer calls queued is sent by the next one
  for (const message of messages) if (message.status === 'queued') message.status = 'sent';
  return page;
}

function answered(found: MockConversation, text: string): void {
  Object.assign(found.chat, {
    status: 'open',
    needsReply: false,
    waitingSince: null,
    assignedTo: found.chat.assignedTo ?? { id: OWNER.id, name: OWNER.fullName },
    lastMessageAt: now(),
    lastMessage: { direction: 'out', kind: 'text', text },
  } satisfies Partial<ChatConversation>);
}

export function sendChat(
  data: WorkspaceData,
  id: string,
  input: SendChatMessageInput,
): ChatMessage {
  const found = find(data, id);
  const { chat, messages } = found;
  const before = messages.find((message) => message.clientKey === input.clientKey);
  if (before !== undefined) return before;
  if (chat.blocked) throw new MockProblem(409, 'chat_blocked');
  if (!chat.canReply) throw new MockProblem(409, 'chat_channel_off');
  const message: MockConversation['messages'][number] = {
    id: crypto.randomUUID(),
    direction: 'out',
    author: 'member',
    authorName: OWNER.fullName,
    kind: 'text',
    text: input.text,
    photo: null,
    status: 'queued',
    error: null,
    at: now(),
    clientKey: input.clientKey,
  };
  messages.unshift(message);
  answered(found, input.text);
  if (input.text === 'fake: unsure') {
    Object.assign(message, { status: 'failed', error: 'chat_send_unsure' });
    Object.assign(chat, { needsReply: true, waitingSince: now() });
  }
  if (input.text === 'fake: blocked') {
    Object.assign(message, { status: 'failed', error: 'chat_blocked' });
    Object.assign(chat, { blocked: true, canReply: false });
  }
  return message;
}

export function resendChat(data: WorkspaceData, id: string, messageId: string): ChatMessage {
  const found = find(data, id);
  const message = found.messages.find((candidate) => candidate.id === messageId);
  if (message === undefined) throw new MockProblem(404, 'not_found');
  if (message.status !== 'failed') throw new MockProblem(409, 'chat_not_failed');
  Object.assign(message, { status: 'queued', error: null });
  answered(found, message.text ?? '');
  return message;
}

export function assignChat(data: WorkspaceData, id: string, to: 'me' | 'nobody'): ChatConversation {
  const { chat } = find(data, id);
  chat.assignedTo = to === 'me' ? { id: OWNER.id, name: OWNER.fullName } : null;
  return chat;
}

export function setChatStatus(
  data: WorkspaceData,
  id: string,
  status: ChatConversation['status'],
): ChatConversation {
  const { chat } = find(data, id);
  chat.status = status;
  if (status === 'closed') Object.assign(chat, { needsReply: false, waitingSince: null });
  return chat;
}
```

**A workspace starts with no bot.** If the mock started with waiting chats, the menu would have a new count in every
existing browser test, and some of them read the menu.

## 10. Tests (44a.6)

`apps/api/src/chat/telegram-update.spec.ts` (new):

```ts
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
```

`apps/api/src/chat/telegram-adapter.spec.ts` (new). It replaces `fetch`, so no test calls Telegram:

```ts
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
```

`apps/api/src/config.spec.ts`:

```diff
@@ line 222 @@
 });
 
+// Step 44a: the chat inbox
+describe('chat config', () => {
+  const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
+
+  it('uses the fake chat outside production and Telegram in production', () => {
+    expect(loadConfig(env({})).chat.mode).toBe('fake');
+    expect(loadConfig(env(production)).chat.mode).toBe('live');
+    expect(loadConfig(env({ CHAT_MODE: 'live' })).chat.mode).toBe('live');
+  });
+
+  it('refuses the fake chat in production', () => {
+    expect(() => loadConfig(env({ ...production, CHAT_MODE: 'fake' }))).toThrow(/CHAT_MODE=fake/);
+  });
+});
+
 // Step 23b: the Admin console is off until its address is set, and its address is an origin
 describe('admin config', () => {
```

`apps/api/src/testing/app.ts`:

```diff
@@ line 116 @@
     // second, not after the 15 minutes of production's five tries
     courierRetry: { attempts: 2, backoffMs: 50 },
+    // Step 44a: more tries than the others, because jobs of one chat wait for each other too
+    chatRetry: { attempts: 5, backoffMs: 50 },
   };
 }
```

`apps/api/src/storefront/chat/chat.int.spec.ts` (new), on real Postgres, Redis and MinIO, with the API and the worker:

```ts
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

// Last: it takes the bot away from every test above
describe('disconnecting', () => {
  it('forgets the token, keeps the chats, and connects the same row again', async () => {
    const { id } = await find(3001);
    const res = await send('POST', `/storefront/chat-channel/${channel.id}/disconnect`, {
      version: channel.version,
    });
    expect(chatChannelSchema.parse(res.json()).connected).toBe(false);
    expect((await update({})).statusCode).toBe(401);
    expect((await find(3001)).canReply).toBe(false);
    expect((await reply(id, 'Hi')).json<{ code: string }>().code).toBe('chat_channel_off');
    const again = chatChannelSchema.parse((await connect(BOT)).json());
    expect(again).toMatchObject({ id: channel.id, connected: true });
    expect((await find(3001)).canReply).toBe(true);
  });
});
```

- **"though five jobs run at once"** makes the first messages the slowest ones on purpose. With equal times the test
  would pass without the claim, by luck.
- **Each test has its own customer number**, so one test's messages never change another's.
- **The disconnect test is last**, because it takes the bot away from all the others.

`apps/api/src/storefront/chat/chat.tenant-leak.int.spec.ts` (new):

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { chatConversationPageSchema } from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, testConfig } from '../../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../../testing/http.js';
import { tenantIdOf } from '../../testing/storefront.js';

// Step 44a: a chat holds what a customer wrote in private, so no other workspace and no shop page
// may ever read one
const DENIED = '42501'; // insufficient_privilege (no grant, or a row RLS refuses)
const TABLES = ['chat_channels', 'chat_conversations', 'chat_messages'] as const;

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let superuser: postgres.Sql;
let appRole: postgres.Sql;
let acme: SignedIn;
let sunan: SignedIn;
let acmeId: string;
let sunanId: string;
let acmeChat: string;
let acmeChannel: string;

async function as<T>(
  role: 'omnivo_app' | 'omnivo_public' | 'omnivo_shop',
  tenant: string | null,
  run: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T | { failed: string }> {
  try {
    // begin() types its answer as the rows of a query; `run` answers rows already
    return (await appRole.begin(async (tx) => {
      if (tenant !== null) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
      if (role !== 'omnivo_app') await tx.unsafe(`SET LOCAL ROLE ${role}`);
      return run(tx);
    })) as T;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return { failed: error.code };
    throw error;
  }
}

async function chatRows(tenantId: string, bot: string) {
  const [channel] = await superuser<{ id: string }[]>`
    INSERT INTO chat_channels (id, tenant_id, provider, external_id, name, username,
      token_sealed, key_version, webhook_secret_hash, connected_at)
    VALUES (gen_random_uuid(), ${tenantId}, 'telegram', ${bot}, 'Bot', ${`bot_${bot}`},
      decode(repeat('ab', 40), 'hex'), 1, ${bot.padEnd(64, '0')}, now())
    RETURNING id::text`;
  if (channel === undefined) throw new Error('no channel');
  const [chat] = await superuser<{ id: string }[]>`
    INSERT INTO chat_conversations (id, tenant_id, channel_id, external_chat_id, contact_name,
      last_message_at, last_message_direction, last_message_kind, last_message_text)
    VALUES (gen_random_uuid(), ${tenantId}, ${channel.id}, '1', ${`Customer of ${bot}`}, now(),
      'in', 'text', 'Hello')
    RETURNING id::text`;
  if (chat === undefined) throw new Error('no chat');
  await superuser`
    INSERT INTO chat_messages (id, tenant_id, conversation_id, direction, author, kind, text,
      status, external_id, provider_at)
    VALUES (gen_random_uuid(), ${tenantId}, ${chat.id}, 'in', 'customer', 'text', 'Hello',
      'received', '1', now())`;
  return { channel: channel.id, chat: chat.id };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  superuser = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  appRole = postgres(pg.appUrl, { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  const make = (workspaceSlug: string, fullName: string) =>
    signUp(app, {
      companyName: workspaceSlug,
      workspaceSlug,
      fullName,
      email: `owner@${workspaceSlug}.test`,
      password: `${workspaceSlug}-secret-2026`,
    });
  acme = await make('acme', 'Abdul Karim');
  sunan = await make('sunan', 'Sadia Sunan');
  acmeId = await tenantIdOf(superuser, 'acme');
  sunanId = await tenantIdOf(superuser, 'sunan');
  ({ chat: acmeChat, channel: acmeChannel } = await chatRows(acmeId, '111'));
  await chatRows(sunanId, '222');
}, 180_000);

afterAll(async () => {
  await Promise.all([superuser.end(), appRole.end()]);
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the tables', () => {
  it.each(TABLES)('%s shows a workspace its own rows, and none without one', async (table) => {
    const seen = (tx: postgres.TransactionSql) =>
      tx<{ tenant: string }[]>`SELECT tenant_id::text AS tenant FROM ${tx(table)}`;
    expect(await as('omnivo_app', acmeId, seen)).toEqual([{ tenant: acmeId }]);
    expect(await as('omnivo_app', null, seen)).toEqual([]);
  });

  it.each(TABLES)('%s is closed to the shop’s two roles', async (table) => {
    const seen = (tx: postgres.TransactionSql) => tx`SELECT 1 FROM ${tx(table)}`;
    expect(await as('omnivo_public', acmeId, seen)).toEqual({ failed: DENIED });
    expect(await as('omnivo_shop', acmeId, seen)).toEqual({ failed: DENIED });
  });

  it("refuses a row in another workspace's name", async () => {
    const stolen = await as(
      'omnivo_app',
      sunanId,
      (tx) => tx`
        INSERT INTO chat_messages (id, tenant_id, conversation_id, direction, author, kind, text,
          status, external_id, provider_at)
        VALUES (gen_random_uuid(), ${acmeId}, ${acmeChat}, 'in', 'customer', 'text', 'x',
          'received', '9', now())`,
    );
    expect(stolen).toEqual({ failed: DENIED });
  });

  it('answers the webhook’s question for one known id only, and only to the API', async () => {
    const ask = (id: string) => (tx: postgres.TransactionSql) =>
      tx<{ tenant: string }[]>`
        SELECT tenant_id::text AS tenant FROM chat_channel_for_webhook(${id}, 'telegram')`;
    expect(await as('omnivo_app', null, ask(acmeChannel))).toEqual([{ tenant: acmeId }]);
    expect(await as('omnivo_app', null, ask(acmeChat))).toEqual([]);
    expect(await as('omnivo_public', null, ask(acmeChannel))).toEqual({ failed: DENIED });
    expect(await as('omnivo_shop', null, ask(acmeChannel))).toEqual({ failed: DENIED });
  });
});

describe('the routes', () => {
  const get = (url: string, who: SignedIn) =>
    app.inject({ method: 'GET', url, headers: bearer(who.accessToken) });

  it('lists only the workspace’s own chats', async () => {
    const list = await get('/storefront/chats?view=open', acme);
    expect(chatConversationPageSchema.parse(list.json()).items.map(({ id }) => id)).toEqual([
      acmeChat,
    ]);
  });

  it('answers 404 for another workspace’s chat, on every route', async () => {
    const post = (path: string, payload: object) =>
      app.inject({
        method: 'POST',
        url: `/storefront/chats/${acmeChat}${path}`,
        headers: bearer(sunan.accessToken),
        payload,
      });
    const answers = await Promise.all([
      get(`/storefront/chats/${acmeChat}`, sunan),
      get(`/storefront/chats/${acmeChat}/messages`, sunan),
      post('/messages', { clientKey: '7f1b9a52-6f0e-4c52-9f8e-1f2f8f6b7c11', text: 'Hi' }),
      post('/assign', { to: 'me' }),
      post('/status', { status: 'closed' }),
    ]);
    expect(answers.map((res) => res.statusCode)).toEqual([404, 404, 404, 404, 404]);
  });
});
```

`apps/app/e2e/storefront-inbox.e2e.ts` (new):

```ts
import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
} from './helpers.js';

// Step 44a: the Telegram card on Shop settings and the Inbox. Connecting a bot in the mock brings
// three waiting customers (mocks/storefront-chat-data.ts)

const TOKEN = '123456789:AAEhBOweik6ad9r_QXMENQjcrGbqCr4K-bc';

function card(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Telegram', exact: true }) });
}

async function connect(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop settings');
  await card(page).getByLabel('Bot token').fill(TOKEN);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await toastShown(page, '@rahman_fashion_bot is connected');
}

test('a bad token says what is wrong, and a good one connects the bot', async ({ page }) => {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop settings');
  await expect(card(page).getByText('Not connected')).toBeVisible();
  const token = card(page).getByLabel('Bot token');
  await token.fill('123456789');
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText(/does not look like a bot token/)).toBeVisible();
  await token.fill(`40100000${TOKEN.slice(9)}`);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText(/Telegram does not know this token/)).toBeVisible();
  await token.fill(TOKEN);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText('Connected', { exact: true })).toBeVisible();
  // The token never comes back
  await expect(card(page).getByLabel('Bot token')).toHaveCount(0);
  await expect(card(page).getByRole('link', { name: 't.me/rahman_fashion_bot' })).toBeVisible();
});

test('a member reads a chat, answers it, and it leaves Waiting', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  const waiting = page.getByRole('list', { name: 'Waiting' });
  await expect(waiting.getByRole('listitem')).toHaveCount(3);
  // The longest wait first
  await expect(waiting.getByRole('listitem').first()).toContainText('Farhana Akter');
  await waiting.getByRole('link', { name: /Farhana Akter/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with Farhana Akter' });
  await expect(chat.getByText('And how much is delivery to Sylhet?')).toBeVisible();
  const box = chat.getByRole('textbox', { name: 'Your answer' });
  await box.fill('Yes, XL is in stock.');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText('Yes, XL is in stock.')).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(chat.getByText('Sent', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(chat.getByText('Answered')).toBeVisible();
  await expectNoSideScroll(page);
});

test('a reply that may have arrived is sent again only by hand', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  await page.getByRole('link', { name: /Rakib Hasan/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with Rakib Hasan' });
  await expect(chat.getByText('Voice message')).toBeVisible();
  await chat.getByRole('textbox', { name: 'Your answer' }).fill('fake: unsure');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText(/the customer may have it already/)).toBeVisible();
  await chat.getByRole('button', { name: 'Send again' }).click();
  await expect(chat.getByText('Sent', { exact: true })).toBeVisible({ timeout: 10_000 });
});

test('a closed chat moves to Closed, and a blocked one has no box', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  await page.getByRole('link', { name: /সুমাইয়া ইসলাম/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with সুমাইয়া ইসলাম' });
  await chat.getByRole('textbox', { name: 'Your answer' }).fill('fake: blocked');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText(/You can answer again once they write/)).toBeVisible();
  await expect(chat.getByRole('textbox')).toHaveCount(0);
  await chat.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(chat.getByRole('button', { name: 'Open again' })).toBeVisible();
  // The menu's link, not page.goto: a reload starts the mock again, with no bot
  await openFromNav(page, 'Inbox');
  await page.getByRole('radio', { name: 'Closed' }).check({ force: true });
  await expect(page.getByRole('list', { name: 'Closed' }).getByRole('listitem')).toHaveCount(1);
});
```


The browser tests go to the Inbox **by the menu**, never with `page.goto`: a reload starts the mock again, and the bot
connected a moment ago is gone.

## 11. Checks

### Run here, after building

```sh
pnpm typecheck
pnpm test
pnpm format
pnpm boundaries
pnpm test:openapi
pnpm test:bundle-size
pnpm --filter @omnivo/api exec vitest run storefront/chat rls-coverage console-people-delete
pnpm --filter @omnivo/app exec playwright test --config e2e/playwright.config.ts storefront-inbox notification nav
pnpm db:migrate
```

If the type check of `api` or `app` runs out of memory, set `NODE_OPTIONS=--max-old-space-size=6000` for it.

### Break it on purpose

Change one thing, run the test, see it fail, put it back.

| Break | Test that must fail | Tried |
|---|---|---|
| Remove the `busy` line in `claim()` (`send.handler.ts`) | "sends in the order it was written…" and "fails what it was sending as unsure…" | Yes, both failed |
| Remove the `workspace_purge` policy from `0131` | "gives every RLS table with tenant_id the workspace_purge policy" (`rls-coverage`) | Yes, failed |
| Compare the secret but ignore the result (`chat-webhooks.ts`) | "refuses a missing, a wrong and an unknown secret…" | Yes, failed |
| In `fail()`, don't set `needsReply` back | "never sends an unsure message again by itself, and puts the chat back in Waiting" | Yes, failed |
| Name the address parameter `view` in `router.tsx` | the type check of `apps/app` | Yes, it failed while building |

### Left to CI

Lint, the full integration suite, the full tenant leak suite, all browser suites (app, PWA, shop, admin, website) and
the build.

### What ran, and what did not (2026-12-27)

The code was first written and tested in a throwaway copy of the repo. The breaks above were tried there.

- **Ran in the repo and passed:** all type checks, all unit tests, OpenAPI, boundaries, Prettier on the changed files,
  bundle size with the new budgets, `drizzle-kit generate` (nothing left to change), the chat's integration and tenant
  leak specs with `rls-coverage` and `console-people-delete` (46 tests), and `pnpm db:migrate` on the dev database.
- **The browser tests** of the Inbox, the domain card, the bell and the menu: 21 of 22 passed in one run. The other one ("the
  rail leaves out a module the role cannot use") ran out of time on the PIN dialog; its file then passed 18 of 18.
- **Left to CI, not run:** lint of the whole repo, the full integration, tenant leak and browser suites.
- **Not run:** anything against the real Telegram.

## 12. Deploy, and the first real bot

1. **No new `.env` name is needed.** `CREDENTIALS_KEY` is there on both stacks. `CHAT_MODE` left out is `live`
   wherever `NODE_ENV` is `production`. Both stacks run like that, so **the demo calls the real Telegram too**.
2. **Use two bots:** one for the demo, one for production. The last `setWebhook` wins, so one bot on both would jump
   between them.
3. **Telegram must reach us.** Its POST goes to `https://<the API's host>/public/v1/chat/telegram/<id>`, through
   Cloudflare and Caddy, like Steadfast's webhook. If Cloudflare shows a challenge to it, the card's "Check
   connection" says that Telegram can't deliver. Then add a Cloudflare rule that skips the bot checks for
   `/public/v1/chat/telegram/`.
4. **On your own machine the real Telegram can't work** without a tunnel: `localhost` is not HTTPS on a public
   address. Use the fake and the `curl` in § 7.4.
5. **During the deploy** the old worker may run for a moment beside the new API, and it does not know the `chat.*`
   events. That is harmless: they start only after somebody connects a bot. Connect the first one when the deploy is
   done.
6. **Existing workspaces:** the owner has every permission. For the others, tick "Read the shop's Inbox" and "Answer…"
   on their role.

On the demo, with two phones, before production:

- Press Start: the greeting comes, and the chat is in Open, not in Waiting.
- Write three messages fast: they stand in the right order, and the bell rang once.
- Answer from the Inbox, in Bangla and with an emoji.
- Send a photo, a voice message and a sticker.
- Block the bot, answer: "blocked". Unblock it and write: the box is back.
- Revoke the token in @BotFather, then "Check connection": the card says the token does not work.
- Disconnect and write from the phone: nothing arrives while the bot is disconnected. Connect the same bot again: the
  old chats are there, and Telegram now delivers what was written in between (it keeps messages for up to 24 hours).
  Only what was waiting at the moment of the disconnect is dropped.

### What the first real bot showed (2026-12-27, on the demo)

All of the list above works with the real Telegram, except the greeting, which was not tested: it goes only to a new
customer, and the only account there had already written. Three things were fixed after it. The code in § 5 and § 9 is
the first version, before these fixes:

- **Disconnect did nothing on a second device.** The greeting had changed on another device, so the open page held an
  old version. Its request was refused each time, or the dialog closed by itself when the page read the card again. Now
  the dialog belongs to the card, and it reads the version when the button is pressed.
- **A token in the greeting is refused** (`chat_greeting_token`). It was pasted there by mistake. Every new customer
  would have got it, and the audit log keeps it. A token that was saved like this must be revoked in @BotFather.
- **The audit log's words:** the bot's row said "How it books: telegram", a courier's label.

## 13. After this step

The rules and the screens are in `CLAUDE.md` ("Chat inbox" and the App UI design system).

### What 44b builds on

- `CHAT_AUTHORS` gets `assistant`. An AI's answer goes through the same `chat.message_queued`, so it gets the order,
  the tries and the `unsure` rule for free.
- "A member has the chat" (`assigned_to`) is what tells the AI to be quiet.
- The AI never writes a price, a stock number or an order. It calls our code for them.

### Moved after this step (2026-12-30)

The Telegram card is not on Shop settings any more. It has its own page, **Shop → Chat channels**
(`/storefront/channels`, `apps/app/src/routes/storefront-channels.tsx`). More channels come later (WhatsApp in 44c), and
Shop settings is long already. The Inbox stays one page for all channels. The code in § 9 above shows the old place.

For 44c:

- `GET /storefront/chat-channel` answers one channel. It must answer a list.
- The AI's notes are on the channel (`chat_channels.assistant_notes`). With two channels the owner would type them twice.
  Move the notes to the shop, and keep the on/off switch on each channel.
- The Inbox needs the channel's icon on each chat, and a filter by channel.
