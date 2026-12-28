import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CHAT_RUNS_PER_CHAT,
  CHAT_RUNS_PER_SHOP,
  type ChatHandover,
  type ChatRunOutcome,
  hasFeature,
  todayIn,
} from '@omnivo/contracts';
import {
  chatAssistantRuns,
  chatChannels,
  chatConversations,
  chatMessages,
  chatOrderDrafts,
} from '@omnivo/db';
import { and, desc, eq, gt } from 'drizzle-orm';

import {
  type Assistant,
  type AssistantResult,
  type AssistantTurn,
  type AssistantUsage,
  NO_USAGE,
} from '../../../assistant/assistant.js';
import { EntitlementService } from '../../../billing/entitlement.service.js';
import { statusOf } from '../../../billing/workspace-plan.js';
import { emit, type EventHandler, type OutboxEvent } from '../../../common/outbox/outbox.js';
import { getTenantId } from '../../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../../../config.js';
import { ASSISTANT, CONFIG, WITH_TENANT } from '../../../infra/tokens.js';
import { PublicStorefrontService } from '../../public-storefront.service.js';
import { previewOf } from '../chat-webhooks.js';
import { unknownFacts } from './amounts.js';
import { correction, HISTORY_MESSAGES, readChat, systemPrompt } from './assistant-prompt.js';
import { type AssistantShop, assistantShop } from './assistant-shop.js';
import { ASSISTANT_TOOLS, AssistantTools, factsText, type RunEnd } from './assistant-tools.js';
import { handOverText, introText } from './assistant-words.js';
import { ChatOrderDrafts, draftIs, newestIncoming } from './order-drafts.js';

// How often the model is asked in one run. An answer takes two or three
const STEPS_MAX = 8;
const RUN_MS = 90_000;
const CALL_MS = 40_000;
// Longer than a run can take, so a claim this old belongs to a worker that died. And shorter than
// all the queue's tries together (chatRetry), so one of them finds it stale
const STALE_MS = 120_000;
// Somebody who never stops typing gets an answer anyway
const QUIET_MAX_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Claimed {
  kind: 'run';
  conversationId: string;
  runId: string;
  // The newest message this run answers
  newest: string;
  turns: AssistantTurn[];
  notes: string | null;
  // The AI has said nothing in this chat yet, so it must say what it is
  first: boolean;
  shop: AssistantShop;
}

interface RunResult {
  end: RunEnd | { kind: 'later' };
  steps: number;
  usage: AssistantUsage;
}

// Step 44b: answers one chat. claim → think → finish, like send.handler.ts: the chat is locked only
// while it is claimed and while the answer is saved, never while the model thinks. A member who
// answers meanwhile takes the claim away, and this run's answer is then thrown away
@Injectable()
export class ChatAssistantHandler implements EventHandler<'chat.assistant_due'> {
  private readonly logger = new Logger(ChatAssistantHandler.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    @Inject(ASSISTANT) private readonly assistant: Assistant | null,
    private readonly entitlements: EntitlementService,
    private readonly storefront: PublicStorefrontService,
    private readonly tools: AssistantTools,
    private readonly drafts: ChatOrderDrafts,
  ) {}

  async handle({ payload }: OutboxEvent<'chat.assistant_due'>): Promise<void> {
    const { conversationId } = payload;
    // What an earlier round of this job has answered
    let after: string | null = null;
    for (;;) {
      const plan = await this.entitlements.forTenant(getTenantId());
      const allowed =
        this.assistant !== null &&
        statusOf(plan) !== 'read_only' &&
        hasFeature(plan.entitlements, 'feature.storefront');
      const next = await this.claim(conversationId, allowed, after);
      if (next === 'nothing') return;
      if (next === 'busy') throw new Error(`chat ${conversationId}: another run is on it`);
      if (typeof next === 'number') {
        await new Promise((done) => setTimeout(done, next));
        continue;
      }
      const result = await this.think(next).catch((error: unknown) => {
        this.logger.error(`chat ${conversationId}: ${nameOf(error)}`);
        return { end: { kind: 'later' }, steps: 0, usage: NO_USAGE } satisfies RunResult;
      });
      const more = await this.finish(next, result);
      if (result.end.kind === 'later') throw new Error(`chat ${conversationId}: try again later`);
      if (!more) return;
      if (result.end.kind === 'ordered') after = next.newest;
    }
  }

  // The queue's last try failed too: a person takes over
  async onGiveUp({ payload }: OutboxEvent<'chat.assistant_due'>): Promise<void> {
    await this.withTenant(async (tx) => {
      const chat = await lockChat(tx, payload.conversationId);
      if (chat?.assistantDueAt == null) return;
      const shop = await assistantShop(tx, this.config.storefront.baseDomain);
      await handOver(tx, chat, shop, 'failed');
    });
  }

  // A number: the customer is still typing; look again after so many milliseconds
  private claim(
    conversationId: string,
    allowed: boolean,
    after: string | null,
  ): Promise<Claimed | 'nothing' | 'busy' | number> {
    return this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const chat = await lockChat(tx, conversationId);
      // A member answered, took or closed the chat before this job ran
      if (chat?.assistantDueAt == null) return 'nothing';
      const claimed = chat.assistantClaimedAt?.getTime() ?? 0;
      if (Date.now() - claimed < STALE_MS) return 'busy';
      const shop = await assistantShop(tx, this.config.storefront.baseDomain);
      const pass = async (reason: ChatHandover): Promise<'nothing'> => {
        await handOver(tx, chat, shop, reason);
        return 'nothing';
      };
      const [channel] = await tx
        .select()
        .from(chatChannels)
        .where(and(eq(chatChannels.tenantId, tenantId), eq(chatChannels.id, chat.channelId)));
      if (!allowed || shop === null || channel?.assistantOn !== true) return pass('off');
      const messages = await tx
        .select()
        .from(chatMessages)
        .where(
          and(eq(chatMessages.tenantId, tenantId), eq(chatMessages.conversationId, conversationId)),
        )
        .orderBy(desc(chatMessages.id))
        .limit(HISTORY_MESSAGES);
      const read = readChat(messages.reverse(), after);
      if (read === 'not_text') return pass('not_text');
      // It waits, and we can't see for what: a person must look
      if (read === 'nothing') return pass('unsure');

      const now = Date.now();
      const written = messages.findLast(({ id }) => id === read.newest)?.createdAt.getTime() ?? 0;
      const quiet = this.config.assistantQuietMs - (now - written);
      if (quiet > 0 && now - chat.assistantDueAt.getTime() < QUIET_MAX_MS) return quiet;

      const today = and(
        eq(chatAssistantRuns.tenantId, tenantId),
        gt(chatAssistantRuns.createdAt, new Date(now - DAY_MS)),
      );
      const here = eq(chatAssistantRuns.conversationId, conversationId);
      if (
        (await tx.$count(chatAssistantRuns, and(today, here))) >= CHAT_RUNS_PER_CHAT ||
        (await tx.$count(chatAssistantRuns, today)) >= CHAT_RUNS_PER_SHOP
      ) {
        return pass('limit');
      }
      const runId = randomUUID();
      await tx
        .update(chatConversations)
        .set({ assistantRunId: runId, assistantClaimedAt: new Date() })
        .where(chatIs(conversationId));
      const spoke = await tx.$count(
        chatMessages,
        and(
          eq(chatMessages.tenantId, tenantId),
          eq(chatMessages.conversationId, conversationId),
          eq(chatMessages.author, 'assistant'),
        ),
      );
      return {
        kind: 'run',
        conversationId,
        runId,
        newest: read.newest,
        turns: read.turns,
        notes: channel.assistantNotes,
        first: spoke === 0,
        shop,
      };
    });
  }

  private async think(run: Claimed): Promise<RunResult> {
    const { shop, conversationId } = run;
    let steps = 0;
    let usage = NO_USAGE;
    const ended = (end: RunResult['end']): RunResult => ({ end, steps, usage });
    if (this.assistant === null) return ended({ kind: 'hand_over', reason: 'off' });

    const forgotten = await this.drafts.forgotten(shop, conversationId);
    if (forgotten !== null) return ended({ kind: 'ordered', ...forgotten });

    const until = Date.now() + RUN_MS;
    const { paymentMethods } = await this.storefront.checkoutSettings(shop.visit);
    const canOrder = paymentMethods.includes('cod');
    const { facts, draft } = await this.drafts.view(shop, conversationId);
    const state = factsText({
      today: todayIn(shop.timeZone),
      order: facts,
      summaryShown: draft?.shownMessageId != null,
    });
    const chat = { shop, conversationId, runId: run.runId, newest: run.newest, canOrder };
    const model = this.assistant.start({
      system: systemPrompt(shop, { notes: run.notes, canOrder }),
      tools: ASSISTANT_TOOLS,
      turns: run.turns,
      state,
    });
    // Everything the answer may take an amount or a link from
    const sources = [state, run.notes ?? ''];
    let corrected = false;
    while (steps < STEPS_MAX && Date.now() < until) {
      steps += 1;
      const answer = await model.ask(Math.min(CALL_MS, until - Date.now()));
      usage = add(usage, answer.usage);
      if (answer.kind === 'later') return ended({ kind: 'later' });
      if (answer.kind === 'refused' || answer.kind === 'broken') {
        return ended({ kind: 'hand_over', reason: 'failed' });
      }
      if (answer.kind === 'answer') {
        const unknown = unknownFacts(answer.text, sources);
        if (unknown.length === 0) return ended({ kind: 'answer', text: answer.text });
        if (corrected) return ended({ kind: 'hand_over', reason: 'unsure' });
        corrected = true;
        model.correct(correction(unknown));
        continue;
      }
      const results: AssistantResult[] = [];
      // One after the other: update_order and show_order may come together
      for (const call of answer.calls) {
        const done = await this.tools.run(call, chat);
        if (done.kind === 'end') return ended(done.end);
        if (!done.failed) sources.push(done.text);
        results.push({ callId: call.id, text: done.text, failed: done.failed });
      }
      model.give(results);
    }
    return ended({ kind: 'hand_over', reason: 'failed' });
  }

  // true: the customer wrote more, so there is another round
  private finish(run: Claimed, { end, steps, usage }: RunResult): Promise<boolean> {
    const { conversationId, shop } = run;
    return this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const chat = await lockChat(tx, conversationId);
      if (chat === undefined) return false;
      const mine = chat.assistantRunId === run.runId;
      const more = mine && (await newestIncoming(tx, conversationId)) !== run.newest;
      const free = { assistantRunId: null, assistantClaimedAt: null };
      const outcome = await (async (): Promise<ChatRunOutcome> => {
        if (end.kind === 'ordered') {
          // Said in every case, also when a member took the chat meanwhile: the order exists
          await say(tx, chat, end.text);
          await tx
            .update(chatOrderDrafts)
            .set({ placedAt: new Date() })
            .where(draftIs(end.draftId));
          if (mine) await setChat(tx, chat.id, { ...free, ...(more ? {} : ANSWERED) });
          return 'ordered';
        }
        if (!mine) return 'dropped';
        if (end.kind === 'later') {
          await setChat(tx, chat.id, free);
          return 'failed';
        }
        // An answer to half of the question is worse than one a few seconds later
        if (more || end.kind === 'lost') {
          await setChat(tx, chat.id, free);
          return 'dropped';
        }
        if (end.kind === 'hand_over') {
          await handOver(tx, chat, shop, end.reason, run.first);
          return 'handed_over';
        }
        const intro = run.first ? `${introText(shop.language, shop.name)}\n\n` : '';
        const messageId = await say(tx, chat, intro + end.text);
        await setChat(tx, chat.id, { ...free, ...ANSWERED });
        if (end.kind === 'answer') return 'answered';
        await tx
          .update(chatOrderDrafts)
          .set({ shownTotal: end.total, shownMessageId: messageId })
          .where(draftIs(end.draftId));
        return 'summary';
      })();
      // 0: the model was not asked, so nothing was spent and nothing counts
      if (steps > 0) {
        await tx.insert(chatAssistantRuns).values({
          tenantId,
          conversationId,
          model: this.assistant?.model ?? '',
          outcome,
          steps,
          inputTokens: usage.input,
          cacheReadTokens: usage.cacheRead,
          cacheWriteTokens: usage.cacheWrite,
          outputTokens: usage.output,
        });
      }
      return more;
    });
  }
}

type Chat = typeof chatConversations.$inferSelect;

const ANSWERED = { assistantDueAt: null, handover: null };

// A database error's own message has the values of its query in it: here a name and a phone. Its cause
// only names the rule that failed
function nameOf(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  return error.cause instanceof Error ? `${error.name}: ${error.cause.message}` : error.name;
}

function add(a: AssistantUsage, b: AssistantUsage): AssistantUsage {
  return {
    input: a.input + b.input,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    output: a.output + b.output,
  };
}

function chatIs(id: string) {
  return and(eq(chatConversations.tenantId, getTenantId()), eq(chatConversations.id, id));
}

async function lockChat(tx: Transaction, id: string): Promise<Chat | undefined> {
  const [chat] = await tx.select().from(chatConversations).where(chatIs(id)).for('update');
  return chat;
}

async function setChat(
  tx: Transaction,
  id: string,
  values: Partial<typeof chatConversations.$inferInsert>,
): Promise<void> {
  await tx.update(chatConversations).set(values).where(chatIs(id));
}

// One message in the AI's name. 44a's worker sends it, like a member's reply
async function say(tx: Transaction, chat: Chat, text: string): Promise<string> {
  const [message] = await tx
    .insert(chatMessages)
    .values({
      tenantId: getTenantId(),
      conversationId: chat.id,
      direction: 'out',
      author: 'assistant',
      kind: 'text',
      // The provider's own limit; an answer is far shorter
      text: Array.from(text).slice(0, 4096).join(''),
      status: 'queued',
    })
    .returning({ id: chatMessages.id });
  if (message === undefined) throw new Error('The AI’s message was not saved');
  await setChat(tx, chat.id, {
    lastMessageAt: new Date(),
    lastMessageDirection: 'out',
    lastMessageKind: 'text',
    lastMessageText: previewOf(text),
  });
  await emit(tx, 'chat.message_queued', { conversationId: chat.id, messageId: message.id });
  return message.id;
}

// The chat goes to Waiting, the bell rings, and the customer is told. It waited since its first
// open question, not since now, so it stands at the right place in the list
async function handOver(
  tx: Transaction,
  chat: Chat,
  shop: AssistantShop | null,
  reason: ChatHandover,
  first = false,
): Promise<void> {
  if (shop !== null) {
    const intro = first ? `${introText(shop.language, shop.name)}\n\n` : '';
    await say(tx, chat, intro + handOverText(shop.language));
  }
  await setChat(tx, chat.id, {
    needsReply: true,
    waitingSince: chat.assistantDueAt ?? new Date(),
    handover: reason,
    assistantDueAt: null,
    assistantRunId: null,
    assistantClaimedAt: null,
  });
  await emit(tx, 'chat.waiting', { conversationId: chat.id });
}
