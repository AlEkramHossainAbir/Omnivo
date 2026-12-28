import Anthropic from '@anthropic-ai/sdk';
import { Logger } from '@nestjs/common';

import type { AssistantModel } from '../config.js';
import {
  type Assistant,
  type AssistantAnswer,
  type AssistantRequest,
  type AssistantResult,
  type AssistantRun,
  type AssistantUsage,
  NO_USAGE,
} from './assistant.js';

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type Message = Anthropic.Beta.Messages.BetaMessage;

// The thinking counts too, so this is far more than an answer needs
const MAX_TOKENS = 16_000;

// Step 44b: Claude, through Anthropic's own SDK. One object per process
export class ClaudeAssistant implements Assistant {
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: AssistantModel,
    // For the test, which has no network
    fetcher: typeof fetch = fetch,
  ) {
    // No retries inside the SDK: a run has 90 seconds in all, and the queue tries again by itself
    this.client = new Anthropic({ apiKey, maxRetries: 0, fetch: fetcher });
  }

  start(request: AssistantRequest): AssistantRun {
    return new ClaudeRun(this.client, this.model, request);
  }
}

class ClaudeRun implements AssistantRun {
  private readonly logger = new Logger(ClaudeAssistant.name);
  private readonly base: Omit<Params, 'messages'>;
  // Only ever added to. The model's thinking blocks are tied to the messages before them, and a
  // changed history is refused with a 400
  private readonly messages: Params['messages'];

  constructor(
    private readonly client: Anthropic,
    model: AssistantModel,
    { system, tools, turns, state }: AssistantRequest,
  ) {
    this.base = {
      model,
      max_tokens: MAX_TOKENS,
      // A chat answer, not a research task. Raise it only when real chats show it is needed
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: tools.map(({ name, description, inputSchema }) => ({
        name,
        description,
        input_schema: { ...inputSchema, type: 'object' },
        strict: true,
      })),
      // The second question of a run starts with all of the first one: read it from the cache
      cache_control: { type: 'ephemeral' },
      // When the model's safety check stops a harmless question, another model of Anthropic answers
      // inside the same request. Haiku has no such fallback
      ...(model === 'claude-haiku-5-5'
        ? {}
        : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
    };
    this.messages = [
      ...turns.map(({ role, text }) => ({
        role: role === 'customer' ? ('user' as const) : ('assistant' as const),
        content: text,
      })),
      // A system message: the customer can't write one, so they can't fake our state
      { role: 'system', content: state },
    ];
  }

  async ask(timeoutMs: number): Promise<AssistantAnswer> {
    let message: Message;
    try {
      message = await this.client.beta.messages.create(
        { ...this.base, messages: this.messages },
        { timeout: timeoutMs },
      );
    } catch (error) {
      return { kind: this.kindOf(error), usage: NO_USAGE };
    }
    const usage = usageOf(message);
    // The whole content, thinking blocks too, exactly as it came
    this.messages.push({ role: 'assistant', content: message.content });
    switch (message.stop_reason) {
      case 'tool_use':
        return {
          kind: 'calls',
          usage,
          calls: message.content.flatMap((block) =>
            block.type === 'tool_use'
              ? [{ id: block.id, name: block.name, input: block.input }]
              : [],
          ),
        };
      case 'end_turn': {
        const text = message.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('')
          .trim();
        return text === '' ? { kind: 'broken', usage } : { kind: 'answer', text, usage };
      }
      case 'refusal':
        return { kind: 'refused', usage };
      // The calls did not match their schema. None may run, and asking again can work
      case 'schema_enforcement_failed':
        return { kind: 'later', usage };
      default:
        this.logger.warn(`Claude stopped with ${String(message.stop_reason)}`);
        return { kind: 'broken', usage };
    }
  }

  give(results: readonly AssistantResult[]): void {
    // All results in one message: the model asked for them together
    this.messages.push({
      role: 'user',
      content: results.map(({ callId, text, failed }) => ({
        type: 'tool_result' as const,
        tool_use_id: callId,
        content: text,
        is_error: failed,
      })),
    });
  }

  correct(text: string): void {
    this.messages.push({ role: 'user', content: text });
  }

  // Never the request in the log: it holds what the customer wrote
  private kindOf(error: unknown): 'later' | 'broken' {
    if (!(error instanceof Anthropic.APIError)) throw error;
    const status: unknown = error.status;
    // No status: no connection, or no answer in time
    const later =
      typeof status !== 'number' ||
      status === 408 ||
      status === 409 ||
      status === 429 ||
      status >= 500;
    this.logger[later ? 'warn' : 'error'](
      `Claude: ${error.name}, status ${String(status)}, request ${String(error.requestID)}`,
    );
    return later ? 'later' : 'broken';
  }
}

function usageOf({ usage }: Message): AssistantUsage {
  return {
    input: usage.input_tokens,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    output: usage.output_tokens,
  };
}
