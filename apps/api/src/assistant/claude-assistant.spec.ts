import { Logger } from '@nestjs/common';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import type { AssistantAnswer, AssistantRequest } from './assistant.js';
import { ClaudeAssistant } from './claude-assistant.js';

const REQUEST: AssistantRequest = {
  system: 'You answer customers.',
  tools: [{ name: 'find', description: 'Find', inputSchema: { type: 'object', properties: {} } }],
  turns: [
    { role: 'customer', text: 'Hi' },
    { role: 'shop', text: 'Hello' },
    { role: 'customer', text: 'Soap?' },
  ],
  state: '{"today":"2026-12-28"}',
};

const bodySchema = z.looseObject({
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
});

// Answers each request with the next of these, and keeps what was sent
function claude(answers: (object | number)[], model: 'claude-opus-5-6' | 'claude-haiku-5-5') {
  const sent: z.output<typeof bodySchema>[] = [];
  const fetcher = vi.fn<typeof fetch>((_url, init) => {
    sent.push(bodySchema.parse(JSON.parse(z.string().parse(init?.body))));
    const answer = answers.shift() ?? 500;
    return Promise.resolve(
      typeof answer === 'number'
        ? Response.json({ type: 'error', error: { type: 'x', message: 'x' } }, { status: answer })
        : Response.json({
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model,
            usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 3 },
            ...answer,
          }),
    );
  });
  return { sent, assistant: new ClaudeAssistant('sk-ant-test-key-of-no-use', model, fetcher) };
}

beforeAll(() => {
  Logger.overrideLogger(false);
});

describe('ClaudeAssistant', () => {
  it('runs a tool, and sends back everything the model said before', async () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 'abc' },
      { type: 'tool_use', id: 'toolu_1', name: 'find', input: { words: 'soap' } },
    ];
    const { sent, assistant } = claude(
      [
        { stop_reason: 'tool_use', content },
        { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Yes, ৳229.' }] },
      ],
      'claude-opus-5-6',
    );
    const run = assistant.start(REQUEST);
    expect(await run.ask(1000)).toEqual({
      kind: 'calls',
      calls: [{ id: 'toolu_1', name: 'find', input: { words: 'soap' } }],
      usage: { input: 10, cacheRead: 5, cacheWrite: 0, output: 3 },
    });
    run.give([{ callId: 'toolu_1', text: '[]', failed: false }]);
    expect(await run.ask(1000)).toMatchObject({ kind: 'answer', text: 'Yes, ৳229.' });

    const [first, second] = sent;
    expect(first).toMatchObject({
      model: 'claude-opus-5-6',
      fallbacks: 'default',
      output_config: { effort: 'low' },
      tools: [{ name: 'find', strict: true }],
    });
    // Refused by this model
    expect(first).not.toHaveProperty('temperature');
    expect(first).not.toHaveProperty('tool_choice');
    expect(first?.messages.map(({ role }) => role)).toEqual([
      'user',
      'assistant',
      'user',
      'system',
    ]);
    expect(second?.messages.slice(0, 4)).toEqual(first?.messages);
    expect(second?.messages[4]).toEqual({ role: 'assistant', content });
    expect(second?.messages[5]?.role).toBe('user');
  });

  it('asks Haiku for no fallback, because it has none', async () => {
    const { sent, assistant } = claude([500], 'claude-haiku-5-5');
    await assistant.start(REQUEST).ask(1000);
    expect(sent[0]).not.toHaveProperty('fallbacks');
  });

  it.each([
    [{ stop_reason: 'refusal', content: [] }, 'refused'],
    [{ stop_reason: 'schema_enforcement_failed', content: [] }, 'later'],
    [{ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Half an' }] }, 'broken'],
    [{ stop_reason: 'end_turn', content: [] }, 'broken'],
    [429, 'later'],
    [529, 'later'],
    [400, 'broken'],
    [401, 'broken'],
  ] satisfies [object | number, AssistantAnswer['kind']][])(
    'reads %o as %s',
    async (answer, kind) => {
      const { assistant } = claude([answer], 'claude-opus-5-6');
      expect(await assistant.start(REQUEST).ask(1000)).toMatchObject({ kind });
    },
  );
});
