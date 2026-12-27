// Step 44b: what we need from an AI model, in our own words, like chat/chat.ts for a chat provider.
// Nothing outside this folder knows whose model it is. It holds no rule of the shop: it only turns
// a conversation into an answer or into calls of our tools. The loop and every tool are ours
// (storefront/chat/assistant/).

export interface AssistantTool {
  name: string;
  description: string;
  // JSON Schema of the input, made from the tool's Zod schema
  inputSchema: Record<string, unknown>;
}

export interface AssistantTurn {
  role: 'customer' | 'shop';
  text: string;
}

export interface AssistantRequest {
  // The same for every chat of a shop, so the provider can cache it
  system: string;
  tools: readonly AssistantTool[];
  // Oldest first. The first and the last one are the customer's
  turns: readonly AssistantTurn[];
  // What changes from run to run (the date, the draft), in the shop's voice, never the customer's
  state: string;
}

export interface AssistantCall {
  id: string;
  name: string;
  // Not checked yet: the model wrote it
  input: unknown;
}

export interface AssistantUsage {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

// How one question to the model ended:
// - answer: a text for the customer
// - calls: tools to run; the results go into the next question
// - refused: the model will not answer this
// - later: no answer now, and a later try may work (too many requests, no connection)
// - broken: a later try will fail in the same way (a wrong key, a request it does not take)
export type AssistantAnswer = { usage: AssistantUsage } & (
  | { kind: 'answer'; text: string }
  | { kind: 'calls'; calls: AssistantCall[] }
  | { kind: 'refused' }
  | { kind: 'later' }
  | { kind: 'broken' }
);

export interface AssistantResult {
  callId: string;
  text: string;
  failed: boolean;
}

// One run: the questions of one answer, in order. It keeps what the model said between them
export interface AssistantRun {
  ask(timeoutMs: number): Promise<AssistantAnswer>;
  give(results: readonly AssistantResult[]): void;
  // Our own check did not like the answer: say why, then ask again
  correct(text: string): void;
}

export interface Assistant {
  readonly model: string;
  start(request: AssistantRequest): AssistantRun;
}

export const NO_USAGE: AssistantUsage = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
