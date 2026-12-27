import type { ChatConfig } from '../config.js';
import type { ChatAdapters } from './chat.js';
import { FakeChat } from './fake-chat.js';
import { TelegramAdapter } from './telegram-adapter.js';

// Step 44a: this process's chat adapters, by CHAT_MODE. The API and the worker both provide it as
// CHATS, like COURIERS
export function createChats(config: ChatConfig): ChatAdapters {
  return { telegram: config.mode === 'fake' ? new FakeChat() : new TelegramAdapter() };
}
