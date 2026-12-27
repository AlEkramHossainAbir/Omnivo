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
