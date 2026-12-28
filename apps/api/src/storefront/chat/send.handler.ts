import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ChatProvider, ChatSendError } from '@omnivo/contracts';
import { chatChannels, chatConversations, chatMessages } from '@omnivo/db';
import { and, asc, eq, inArray } from 'drizzle-orm';

import type { ChatAdapters, SendAnswer } from '../../chat/chat.js';
import { emit, type EventHandler, type OutboxEvent } from '../../common/outbox/outbox.js';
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
            .set({
              blockedAt: new Date(),
              needsReply: false,
              waitingSince: null,
              // Step 44b: nor for the AI
              ...ASSISTANT_OUT,
              handover: null,
            })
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

// Step 44b: the chat does not wait for the AI any more, and a run that works on it loses its claim
export const ASSISTANT_OUT = {
  assistantDueAt: null,
  assistantRunId: null,
  assistantClaimedAt: null,
};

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

// An answer that did not arrive, a member's or (step 44b) the AI's, leaves the customer waiting, so
// the chat goes back to Waiting. A greeting that did not arrive changes nothing: nobody promised it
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
  const assistant = failed.some(({ author }) => author === 'assistant');
  if (error === 'chat_blocked') return;
  if (!assistant && !failed.some(({ author }) => author === 'member')) return;
  const waiting = await tx
    .update(chatConversations)
    .set({
      status: 'open',
      needsReply: true,
      waitingSince: new Date(),
      ...ASSISTANT_OUT,
      ...(assistant ? { handover: 'failed' as const } : {}),
    })
    .where(and(chatIs(conversationId), eq(chatConversations.needsReply, false)))
    .returning({ id: chatConversations.id });
  // The member sees their own failed answer. Nobody watches the AI's, so the bell rings
  if (assistant && waiting.length > 0) await emit(tx, 'chat.waiting', { conversationId });
}
