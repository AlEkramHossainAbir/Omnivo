import {
  CHAT_ASSISTANT_NOTES_MAX,
  CHAT_AUTHORS,
  CHAT_CHANNEL_PROBLEMS,
  CHAT_CONVERSATION_STATUSES,
  CHAT_DIRECTIONS,
  CHAT_GREETING_MAX,
  CHAT_HANDOVERS,
  CHAT_MESSAGE_KINDS,
  CHAT_MESSAGE_STATUSES,
  CHAT_PHOTO_STATUSES,
  CHAT_PROVIDERS,
  CHAT_RUN_OUTCOMES,
  CHAT_SEND_ERRORS,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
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
    // Step 44b: off until the owner ticks it
    assistantOn: boolean('assistant_on').notNull().default(false),
    assistantNotes: text('assistant_notes'),
    // Step 45: the shop's pages link to this bot. Off until the owner ticks it (T1)
    shopButton: boolean('shop_button').notNull().default(false),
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
        AND (${table.assistantNotes} IS NULL OR char_length(${table.assistantNotes}) BETWEEN 1 AND ${sql.raw(String(CHAT_ASSISTANT_NOTES_MAX))})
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
    // Step 44b: since when the customer waits for the AI. Never together with needs_reply: a chat
    // waits for the AI or for a person, not for both
    assistantDueAt: timestamp('assistant_due_at', { withTimezone: true }),
    // The run that works on it now, and since when. A run writes only while this is its own id
    assistantRunId: uuid('assistant_run_id'),
    assistantClaimedAt: timestamp('assistant_claimed_at', { withTimezone: true }),
    handover: text('handover', { enum: CHAT_HANDOVERS }),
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
        AND ${table.lastMessageKind} IN (${sqlList(CHAT_MESSAGE_KINDS)})
        AND (${table.handover} IS NULL OR ${table.handover} IN (${sqlList(CHAT_HANDOVERS)}))`,
    ),
    // Step 44b: one waiter at a time, and a run's two columns go together
    check(
      'chat_conversations_assistant_check',
      sql`(${table.assistantDueAt} IS NULL OR (${table.status} = 'open' AND NOT ${table.needsReply}))
        AND num_nonnulls(${table.assistantRunId}, ${table.assistantClaimedAt}) IN (0, 2)`,
    ),
    // Waiting and its start go together, and a closed chat never waits
    check(
      'chat_conversations_waiting_check',
      sql`${table.needsReply} = (${table.waitingSince} IS NOT NULL)
        AND (NOT ${table.needsReply} OR ${table.status} = 'open')`,
    ),
  ],
);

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

// Step 44b: the order the AI fills in with the customer. Every value was checked by our code. One
// open draft per chat; a placed one stays, so the chat's next order starts empty
export const chatOrderDrafts = pgTable(
  'chat_order_drafts',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    conversationId: uuid('conversation_id').notNull(),
    lines: jsonb('lines').$type<{ listingId: string; quantity: number }[]>().notNull(),
    name: text('name'),
    phone: text('phone'),
    address: text('address'),
    zoneId: text('zone_id'),
    slotDate: date('slot_date', { mode: 'string' }),
    slotId: text('slot_id'),
    couponCode: text('coupon_code'),
    // The summary the customer got: its total and its message. A change of the draft empties both
    shownTotal: numeric('shown_total', { precision: 19, scale: 4 }),
    shownMessageId: uuid('shown_message_id'),
    placedAt: timestamp('placed_at', { withTimezone: true }),
  },
  (table) => [
    unique('chat_order_drafts_tenant_id_key').on(table.tenantId, table.id),
    foreignKey({
      name: 'chat_order_drafts_conversation_fk',
      columns: [table.tenantId, table.conversationId],
      foreignColumns: [chatConversations.tenantId, chatConversations.id],
    }),
    // A chat's orders, for the Inbox's link
    index('chat_order_drafts_chat_idx').on(table.tenantId, table.conversationId, table.id),
    uniqueIndex('chat_order_drafts_open_idx')
      .on(table.tenantId, table.conversationId)
      .where(sql`${table.placedAt} IS NULL`),
    check(
      'chat_order_drafts_shown_check',
      sql`num_nonnulls(${table.shownTotal}, ${table.shownMessageId}) IN (0, 2)
        AND num_nonnulls(${table.slotDate}, ${table.slotId}) IN (0, 2)
        AND (${table.placedAt} IS NULL OR ${table.shownTotal} IS NOT NULL)`,
    ),
  ],
);

// Step 44b: one row per run of the AI, for the limits and the cost. Tokens only, never a text
export const chatAssistantRuns = pgTable(
  'chat_assistant_runs',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    createdAt: baseColumns().createdAt,
    conversationId: uuid('conversation_id').notNull(),
    model: text('model').notNull(),
    outcome: text('outcome', { enum: CHAT_RUN_OUTCOMES }).notNull(),
    // How many times the model was asked
    steps: integer('steps').notNull(),
    inputTokens: integer('input_tokens').notNull(),
    cacheReadTokens: integer('cache_read_tokens').notNull(),
    cacheWriteTokens: integer('cache_write_tokens').notNull(),
    outputTokens: integer('output_tokens').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'chat_assistant_runs_conversation_fk',
      columns: [table.tenantId, table.conversationId],
      foreignColumns: [chatConversations.tenantId, chatConversations.id],
    }),
    index('chat_assistant_runs_day_idx').on(table.tenantId, table.createdAt),
    check(
      'chat_assistant_runs_outcome_check',
      sql`${table.outcome} IN (${sqlList(CHAT_RUN_OUTCOMES)})`,
    ),
  ],
);
