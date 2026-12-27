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
