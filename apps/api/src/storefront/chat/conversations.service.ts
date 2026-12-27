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
import {
  attachments,
  chatChannels,
  chatConversations,
  chatMessages,
  chatOrderDrafts,
  storefrontOrders,
  users,
} from '@omnivo/db';
import { and, asc, desc, eq, getTableColumns, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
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
import { ASSISTANT_OUT } from './send.handler.js';

// The time in ISO and the id. Every time compared here was written from a JavaScript Date, so it has
// whole milliseconds and the ISO text loses nothing. A now() from Postgres has microseconds, and a
// cursor made from it would show a row twice
const listCursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
const messageCursorSchema = z.tuple([z.uuid()]);

const conversationColumns = {
  ...getTableColumns(chatConversations),
  provider: chatChannels.provider,
  disconnectedAt: chatChannels.disconnectedAt,
  assistantOn: chatChannels.assistantOn,
  assignedName: users.fullName,
  // Step 44b: the newest order the AI placed in this chat, as one value: a join would show a chat
  // with two orders twice
  lastOrder: sql<{ id: string; orderNo: string } | null>`(
    SELECT json_build_object('id', ${storefrontOrders.id}, 'orderNo', ${storefrontOrders.orderNo})
    FROM ${chatOrderDrafts}
    JOIN ${storefrontOrders}
      ON ${storefrontOrders.tenantId} = ${chatOrderDrafts.tenantId}
      AND ${storefrontOrders.chatDraftId} = ${chatOrderDrafts.id}
    WHERE ${chatOrderDrafts.tenantId} = ${chatConversations.tenantId}
      AND ${chatOrderDrafts.conversationId} = ${chatConversations.id}
    ORDER BY ${chatOrderDrafts.id} DESC
    LIMIT 1)`,
};
type ConversationRow = typeof chatConversations.$inferSelect &
  Pick<typeof chatChannels.$inferSelect, 'provider' | 'disconnectedAt' | 'assistantOn'> & {
    assignedName: string | null;
    lastOrder: { id: string; orderNo: string } | null;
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
          // Step 44b: from here on the AI is quiet, and an answer it is thinking of is dropped
          ...ASSISTANT_OUT,
          handover: null,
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
    if (to === 'nobody') return this.change(id, { assignedTo: null });
    // Step 44b: whoever takes a chat the AI was about to answer has to answer it. In SQL, so it is
    // one statement and a message that comes in now is not lost between a read and a write
    return this.change(id, {
      assignedTo: currentPrincipal().userId,
      needsReply: sql`${chatConversations.needsReply} OR ${chatConversations.assistantDueAt} IS NOT NULL`,
      waitingSince: sql`coalesce(${chatConversations.waitingSince}, ${chatConversations.assistantDueAt})`,
      ...ASSISTANT_OUT,
    });
  }

  // Closing answers it: "thanks" needs no reply. The customer's next message opens it again
  setStatus(id: string, status: ChatConversationStatus): Promise<ChatConversation> {
    return this.change(
      id,
      status === 'closed'
        ? { status, needsReply: false, waitingSince: null, ...ASSISTANT_OUT, handover: null }
        : { status },
    );
  }

  private change(
    id: string,
    values: PgUpdateSetSource<typeof chatConversations>,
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
    withAssistant:
      row.assistantOn &&
      row.disconnectedAt === null &&
      !row.needsReply &&
      (row.assignedTo === null || row.status === 'closed'),
    handover: row.handover,
    lastOrder: row.lastOrder,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessage: {
      direction: row.lastMessageDirection,
      kind: row.lastMessageKind,
      text: row.lastMessageText,
    },
  };
}
