import { z } from 'zod';

import {
  type Assistant,
  type AssistantAnswer,
  type AssistantRequest,
  type AssistantResult,
  type AssistantRun,
} from './assistant.js';

// Step 44b: the AI of development, CI and the tests. It calls nobody and thinks nothing: the
// customer's last words say what it does, so a test decides every step.
//
//   fake: search neem      looks for "neem", then says what it found
//   fake: order {…}        saves the order (update_order's input as JSON), then shows it
//   yes                    places the order
//   fake: person           passes the chat to a person
//   fake: lie              names a price no tool gave it, however often it is corrected
//   fake: refuse           the model will not answer
//   fake: down             no answer from the model
//   anything else          "You said: …"
const COST = { input: 100, cacheRead: 0, cacheWrite: 0, output: 10 };

const foundSchema = z.object({
  products: z.array(z.object({ name: z.string(), price: z.string() })),
});

export class FakeAssistant implements Assistant {
  readonly model = 'fake';

  start({ turns }: AssistantRequest): AssistantRun {
    return new FakeRun(turns.at(-1)?.text ?? '');
  }
}

class FakeRun implements AssistantRun {
  private results: readonly AssistantResult[] = [];

  constructor(private readonly said: string) {}

  ask(): Promise<AssistantAnswer> {
    return Promise.resolve({ ...this.next(), usage: COST });
  }

  give(results: readonly AssistantResult[]): void {
    this.results = results;
  }

  correct(): void {
    // It learns nothing: fake: lie says the same again
  }

  private next(): AnswerPart {
    const [result] = this.results;
    if (result?.failed === true) return { kind: 'answer', text: `It failed: ${result.text}` };
    const [, word = '', rest = ''] = /^fake: (\w+) ?(.*)$/s.exec(this.said) ?? [];
    if (this.said.toLowerCase() === 'yes') return call('place_order', {});
    switch (word) {
      case 'search': {
        if (result === undefined) {
          return call('search_products', { words: rest, category: null, maxPrice: null });
        }
        const { products } = foundSchema.parse(JSON.parse(result.text));
        const names = products.map(({ name, price }) => `${name}: ৳${price}`).join('\n');
        return { kind: 'answer', text: names === '' ? 'Nothing found' : names };
      }
      case 'order':
        return result === undefined
          ? call('update_order', JSON.parse(rest))
          : call('show_order', {});
      case 'person':
        return call('hand_over', { reason: 'asked' });
      case 'lie':
        return { kind: 'answer', text: 'For you only ৳1!' };
      case 'refuse':
        return { kind: 'refused' };
      case 'down':
        return { kind: 'later' };
      default:
        return { kind: 'answer', text: `You said: ${this.said}` };
    }
  }
}

type AnswerPart = AssistantAnswer extends infer A
  ? A extends unknown
    ? Omit<A, 'usage'>
    : never
  : never;

function call(name: string, input: unknown): AnswerPart {
  return { kind: 'calls', calls: [{ id: `fake_${name}`, name, input }] };
}
