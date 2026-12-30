import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type ChatAssistantInput,
  type ChatChannel,
  type ChatChannelCard,
  type ChatChannelProblem,
  type ConnectTelegramInput,
  routes,
  type UpdateChatChannelInput,
} from '@omnivo/contracts';
import { chatChannels, storefrontSettings } from '@omnivo/db';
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
    assistant: row.assistantOn ? 'on' : 'off',
    assistantNotes: row.assistantNotes,
    shopButton: row.shopButton ? 'on' : 'off',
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

// Step 44a: the Telegram card on Chat channels. storefront.manage on every route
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
      return {
        channel: row === undefined ? null : toChannel(row),
        assistantAvailable: this.config.assistantAvailable,
      };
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
      const after = await this.save(tx, id, {
        greeting: input.greeting,
        // Left out by an app from before step 45: what is saved stays
        shopButton: input.shopButton ?? before.shopButton,
      });
      await audit(tx, {
        action: 'chat_channel.updated',
        entityType: 'chat_channel',
        entityId: id,
        changes: diff(snapshot(before), snapshot(after)),
      });
      return toChannel(after);
    });
  }

  // Step 44b. Turning it off, and the notes, always work; only turning it on needs an AI and a shop
  updateAssistant(id: string, input: ChatAssistantInput): Promise<ChatChannel> {
    return this.withTenant(async (tx) => {
      const before = await this.lock(tx, id, input.version);
      if (input.on && !before.assistantOn) {
        if (!this.config.assistantAvailable) {
          throw new AppError(503, 'chat_assistant_off', 'This server has no AI.');
        }
        const [shop] = await tx
          .select({ launchedAt: storefrontSettings.launchedAt })
          .from(storefrontSettings)
          .where(eq(storefrontSettings.tenantId, getTenantId()));
        if (shop?.launchedAt == null) {
          throw new AppError(422, 'chat_assistant_shop_closed', 'Open the shop first.');
        }
      }
      const after = await this.save(tx, id, { assistantOn: input.on, assistantNotes: input.notes });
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
    // Step 45: a bot renamed in @BotFather has another t.me address, and the shop links to it
    let named: Pick<ChannelRow, 'name' | 'username'> | null = null;
    if (token !== null) {
      const bot = await this.chats[row.provider].bot(token);
      if (bot.kind === 'problem') {
        problem = bot.problem;
      } else {
        named = { name: bot.bot.name, username: bot.bot.username };
        problem = await this.chats[row.provider].health(token, this.webhookUrl(id));
      }
    }
    return this.withTenant(async (tx) => {
      const [after] = await tx
        .update(chatChannels)
        // No version bump: a check changes nothing the form holds
        .set({ lastCheckedAt: new Date(), problem, ...named })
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
    assistant: { on: row.assistantOn, notes: row.assistantNotes },
    shopButton: row.shopButton,
    version: row.version,
  };
}
