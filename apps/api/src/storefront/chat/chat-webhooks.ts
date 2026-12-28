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
  // Step 44b: the AI, or a person as in 44a
  const forAssistant = asks && (await assistantTakes(tx, conversation));
  await tx
    .update(chatConversations)
    .set({
      ...last,
      contactName: news.contactName,
      contactUsername: news.contactUsername,
      // Somebody who writes has not blocked us
      blockedAt: null,
      status: 'open',
      ...(asks && !forAssistant
        ? { needsReply: true, waitingSince: conversation.waitingSince ?? now }
        : {}),
      ...(forAssistant
        ? // null: a closed chat that opens again starts with the AI, not with who had it last week
          { assistantDueAt: conversation.assistantDueAt ?? now, assignedTo: null }
        : {}),
    })
    .where(
      and(eq(chatConversations.tenantId, tenantId), eq(chatConversations.id, conversation.id)),
    );
  // Once per wait, not once per message: five short lines ring the bell once
  if (forAssistant) {
    if (conversation.assistantDueAt === null) {
      await emit(tx, 'chat.assistant_due', { conversationId: conversation.id });
    }
  } else if (asks && !conversation.needsReply) {
    await emit(tx, 'chat.waiting', { conversationId: conversation.id });
  }
  if (kind === 'photo') await emit(tx, 'chat.photo_received', { messageId: message.id });
  if (made !== undefined) await greet(tx, tenantId, channelId, conversation.id);
}

// Step 44b: the AI answers while its owner has it on, nobody of the team has the chat, and the chat
// does not wait for one of them
async function assistantTakes(
  tx: Transaction,
  { tenantId, channelId, status, needsReply, assignedTo }: typeof chatConversations.$inferSelect,
): Promise<boolean> {
  if (needsReply || (assignedTo !== null && status === 'open')) return false;
  const [channel] = await tx
    .select({ on: chatChannels.assistantOn })
    .from(chatChannels)
    .where(and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, channelId)));
  return channel?.on === true;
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
