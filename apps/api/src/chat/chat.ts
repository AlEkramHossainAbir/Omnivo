import type { ChatChannelProblem, ChatMessageKind, ChatProvider } from '@omnivo/contracts';

// Step 44a: what a chat provider can do for us, in our own words. Telegram is the first; WhatsApp
// (44c) is another class with the same methods. Nothing outside this folder knows a provider's API.

export interface ChatBot {
  externalId: string;
  username: string;
  name: string;
}

export type BotAnswer =
  { kind: 'bot'; bot: ChatBot } | { kind: 'problem'; problem: ChatChannelProblem };

// How one send ended:
// - sent: the provider's id of the message
// - blocked: the customer blocked the bot. Nothing we send arrives until they come back
// - refused: the provider will never take this message
// - rejected: the token does not work any more
// - later: nothing was sent, and a later try may work (too many messages, no connection)
// - unsure: the request went out and no answer came. It may have been sent, so nobody tries again
//   by themselves
export type SendAnswer =
  | { kind: 'sent'; externalId: string }
  | { kind: 'blocked' | 'refused' | 'rejected' | 'later' | 'unsure' };

export type FileAnswer =
  | { kind: 'file'; body: Uint8Array }
  // gone: no such file, or it is too big. later: try again
  | { kind: 'gone' }
  | { kind: 'later' };

// One update from the provider, read
export type ChatNews =
  | {
      kind: 'message';
      externalChatId: string;
      externalId: string;
      contactName: string;
      contactUsername: string | null;
      at: Date;
      message: { kind: ChatMessageKind; text: string | null; fileId: string | null };
    }
  | { kind: 'blocked'; externalChatId: string; blocked: boolean }
  // A group, an edit, a shape we do not know: answered 200 and left alone
  | { kind: 'ignored' };

export interface ChatAdapter {
  // Whose token this is
  bot(token: string): Promise<BotAnswer>;
  // Send the bot's news to our address, with the secret in every request
  setWebhook(token: string, url: string, secret: string): Promise<ChatChannelProblem | null>;
  removeWebhook(token: string): Promise<void>;
  // Does the news still come to our address?
  health(token: string, url: string): Promise<ChatChannelProblem | null>;
  send(token: string, externalChatId: string, text: string): Promise<SendAnswer>;
  file(token: string, fileId: string, maxBytes: number): Promise<FileAnswer>;
  readNews(body: unknown): ChatNews;
}

export type ChatAdapters = Record<ChatProvider, ChatAdapter>;
