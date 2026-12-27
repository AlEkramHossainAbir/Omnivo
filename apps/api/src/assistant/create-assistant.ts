import type { AssistantConfig } from '../config.js';
import type { Assistant } from './assistant.js';
import { ClaudeAssistant } from './claude-assistant.js';
import { FakeAssistant } from './fake-assistant.js';

// Step 44b: the worker's AI, by ASSISTANT_MODE. null: this server has none, and every chat goes to
// the team as in 44a
export function createAssistant(config: AssistantConfig): Assistant | null {
  if (config.mode === 'fake') return new FakeAssistant();
  return config.apiKey === null ? null : new ClaudeAssistant(config.apiKey, config.model);
}
