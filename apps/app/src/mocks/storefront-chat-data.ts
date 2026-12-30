import type {
  ChatAssistantInput,
  ChatChannel,
  ChatChannelCard,
  ChatConversation,
  ChatConversationPage,
  ChatListQuery,
  ChatMessage,
  ChatMessagePage,
  ConnectTelegramInput,
  SendChatMessageInput,
  UpdateChatChannelInput,
} from '@omnivo/contracts';

import { OWNER } from './fixtures';
import { MockProblem } from './mock';
import { pageOf } from './sales-document-data';
import { notSetUp, now } from './storefront-data';
import { checkVersion, record, type WorkspaceData } from './workspace-data';

// Step 44a: the Telegram card and the Inbox, with the API's rules (apps/api/src/storefront/chat/).
// A workspace starts with no bot, so the other tests see the menu they always saw. Connecting one
// brings three customers at once. The mock has no worker: a reply is "Sending…" once, then sent.
// The API's fake (chat/fake-chat.ts) lends its bad days:
// - a token that starts with 40100000 is one Telegram does not know
// - a token that starts with 777000 belongs to another shop's bot
// - a shop that is not open yet can't turn the AI on (step 44b)
// - "fake: unsure" and "fake: blocked" are replies that go wrong

interface MockConversation {
  chat: ChatConversation;
  // Newest first, like the API
  messages: (ChatMessage & { clientKey?: string })[];
}

export interface MockChat {
  channel: ChatChannel | null;
  conversations: MockConversation[];
}

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function customerMessage(part: Pick<ChatMessage, 'kind' | 'text' | 'at'>): ChatMessage {
  return {
    ...part,
    id: crypto.randomUUID(),
    direction: 'in',
    author: 'customer',
    authorName: null,
    photo: null,
    status: 'received',
    error: null,
  };
}

function conversation(
  contactName: string,
  contactUsername: string | null,
  // Oldest first, as a person reads it
  said: Pick<ChatMessage, 'kind' | 'text' | 'at'>[],
): MockConversation {
  const messages = said.map(customerMessage).reverse();
  const [last] = messages;
  if (last === undefined) throw new Error('a conversation starts with a message');
  return {
    messages,
    chat: {
      id: crypto.randomUUID(),
      provider: 'telegram',
      contactName,
      contactUsername,
      status: 'open',
      needsReply: true,
      waitingSince: said[0]?.at ?? last.at,
      assignedTo: null,
      blocked: false,
      canReply: true,
      withAssistant: false,
      handover: null,
      lastOrder: null,
      lastMessageAt: last.at,
      lastMessage: { direction: 'in', kind: last.kind, text: last.text },
    },
  };
}

function firstCustomers(): MockConversation[] {
  return [
    conversation('Farhana Akter', 'farhana_a', [
      { kind: 'started', text: null, at: minutesAgo(26) },
      { kind: 'text', text: 'Do you have the navy polo in XL?', at: minutesAgo(25) },
      { kind: 'text', text: 'And how much is delivery to Sylhet?', at: minutesAgo(24) },
    ]),
    conversation('Rakib Hasan', null, [{ kind: 'voice', text: null, at: minutesAgo(12) }]),
    conversation('সুমাইয়া ইসলাম', 'sumaiya_i', [
      { kind: 'text', text: 'ক্যাশ অন ডেলিভারি আছে?', at: minutesAgo(3) },
    ]),
  ];
}

// ---------------------------------------------------------------------------------------------
// The card

export function chatCardOf(data: WorkspaceData): ChatChannelCard {
  return { channel: data.storefront.chat.channel, assistantAvailable: true };
}

function botOf(data: WorkspaceData): ChatChannel {
  const { channel } = data.storefront.chat;
  if (channel === null) throw new MockProblem(404, 'not_found');
  return channel;
}

function setBot(data: WorkspaceData, change: Partial<ChatChannel>): ChatChannel {
  const before = botOf(data);
  const next = { ...before, ...change, version: before.version + 1 };
  data.storefront.chat.channel = next;
  for (const { chat } of data.storefront.chat.conversations) {
    chat.canReply = next.connected && !chat.blocked;
  }
  return next;
}

export function connectBot(data: WorkspaceData, input: ConnectTelegramInput): ChatChannel {
  if (data.storefront.shop === null) throw notSetUp();
  const state = data.storefront.chat;
  if (state.channel?.connected === true) throw new MockProblem(409, 'chat_channel_exists');
  if (input.token.startsWith('40100000')) {
    throw new MockProblem(422, 'chat_token_rejected', { token: ['chat_token_rejected'] });
  }
  if (input.token.startsWith('777000')) {
    throw new MockProblem(409, 'chat_bot_taken', { token: ['chat_bot_taken'] });
  }
  const first = state.channel === null;
  state.channel ??= {
    id: crypto.randomUUID(),
    provider: 'telegram',
    name: 'Rahman Fashion',
    username: 'rahman_fashion_bot',
    greeting: null,
    connected: false,
    connectedAt: now(),
    lastUpdateAt: null,
    lastCheckedAt: null,
    problem: null,
    assistant: { on: false, notes: null },
    shopButton: false,
    version: 0,
  };
  if (first) state.conversations = firstCustomers();
  const channel = setBot(data, {
    greeting: input.greeting,
    connected: true,
    connectedAt: now(),
    lastUpdateAt: minutesAgo(3),
    problem: null,
  });
  record(data, 'chat_channel.connected', 'chat_channel', channel.id, {
    provider: { from: null, to: 'telegram' },
    bot: { from: null, to: `@${channel.username}` },
  });
  return channel;
}

const onOff = (on: boolean) => (on ? 'on' : 'off');

export function updateBot(data: WorkspaceData, input: UpdateChatChannelInput): ChatChannel {
  const before = botOf(data);
  checkVersion(before.version, input.version);
  // Left out keeps what is saved, as in the API
  const shopButton = input.shopButton ?? before.shopButton;
  record(data, 'chat_channel.updated', 'chat_channel', before.id, {
    ...(input.greeting === before.greeting
      ? {}
      : { greeting: { from: before.greeting, to: input.greeting } }),
    ...(shopButton === before.shopButton
      ? {}
      : { shopButton: { from: onOff(before.shopButton), to: onOff(shopButton) } }),
  });
  return setBot(data, { greeting: input.greeting, shopButton });
}

// Step 44b. The mock has no AI: turning it on the first time brings one chat it answers, with an
// order, and one it passed on
function assistantCustomers(data: WorkspaceData): MockConversation[] {
  const answered = conversation('Nusrat Jahan', 'nusrat_j', [
    { kind: 'text', text: 'Do you have the neem face wash?', at: minutesAgo(9) },
  ]);
  const text = 'Yes, it is in stock at ৳229. Would you like to order it?';
  answered.messages.unshift({
    id: crypto.randomUUID(),
    direction: 'out',
    author: 'assistant',
    authorName: null,
    kind: 'text',
    text,
    photo: null,
    status: 'sent',
    error: null,
    at: minutesAgo(8),
  });
  const [order] = data.storefront.orders;
  Object.assign(answered.chat, {
    needsReply: false,
    waitingSince: null,
    withAssistant: true,
    lastOrder: order === undefined ? null : { id: order.id, orderNo: order.orderNo },
    lastMessageAt: minutesAgo(8),
    lastMessage: { direction: 'out', kind: 'text', text },
  } satisfies Partial<ChatConversation>);
  const passedOn = conversation('Imran Kabir', null, [
    { kind: 'text', text: 'I want to talk to a person', at: minutesAgo(6) },
  ]);
  passedOn.chat.handover = 'asked';
  return [answered, passedOn];
}

export function updateAssistantOf(data: WorkspaceData, input: ChatAssistantInput): ChatChannel {
  const before = botOf(data);
  checkVersion(before.version, input.version);
  if (input.on && !before.assistant.on) {
    if (data.storefront.shop?.launchedAt == null) {
      throw new MockProblem(422, 'chat_assistant_shop_closed');
    }
    const { conversations } = data.storefront.chat;
    if (!conversations.some(({ chat }) => chat.contactName === 'Nusrat Jahan')) {
      conversations.push(...assistantCustomers(data));
    }
  }
  record(data, 'chat_channel.updated', 'chat_channel', before.id, {
    assistant: { from: before.assistant.on ? 'on' : 'off', to: input.on ? 'on' : 'off' },
  });
  return setBot(data, { assistant: { on: input.on, notes: input.notes } });
}

export function checkBot(data: WorkspaceData): ChatChannel {
  return setBot(data, { lastCheckedAt: now(), problem: null });
}

export function disconnectBot(data: WorkspaceData, version: number): ChatChannel {
  const before = botOf(data);
  checkVersion(before.version, version);
  record(data, 'chat_channel.disconnected', 'chat_channel', before.id, {
    status: { from: 'connected', to: 'disconnected' },
  });
  return setBot(data, { connected: false });
}

// ---------------------------------------------------------------------------------------------
// The Inbox

export function waitingChats(data: WorkspaceData): ChatConversation[] {
  return data.storefront.chat.conversations
    .map(({ chat }) => chat)
    .filter((chat) => chat.needsReply)
    .sort((a, b) => (a.waitingSince ?? '').localeCompare(b.waitingSince ?? ''));
}

export function chatPage(data: WorkspaceData, query: ChatListQuery): ChatConversationPage {
  const newest = data.storefront.chat.conversations
    .map(({ chat }) => chat)
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const views = {
    waiting: () => waitingChats(data),
    mine: () => newest.filter((chat) => chat.status === 'open' && chat.assignedTo?.id === OWNER.id),
    open: () => newest.filter((chat) => chat.status === 'open'),
    closed: () => newest.filter((chat) => chat.status === 'closed'),
  };
  const word = (query.search ?? '').replace(/^@/, '').toLowerCase();
  const found = views[query.view]().filter((chat) =>
    `${chat.contactName} ${chat.contactUsername ?? ''}`.toLowerCase().includes(word),
  );
  return pageOf(found, query);
}

function find(data: WorkspaceData, id: string): MockConversation {
  const found = data.storefront.chat.conversations.find(({ chat }) => chat.id === id);
  if (found === undefined) throw new MockProblem(404, 'not_found');
  return found;
}

export function chatOf(data: WorkspaceData, id: string): ChatConversation {
  return find(data, id).chat;
}

export function chatMessagesOf(
  data: WorkspaceData,
  id: string,
  query: { cursor?: string | undefined; limit: number },
): ChatMessagePage {
  const { messages } = find(data, id);
  const page = pageOf(structuredClone(messages), query);
  // The worker's part: what this answer calls queued is sent by the next one
  for (const message of messages) if (message.status === 'queued') message.status = 'sent';
  return page;
}

function answered(found: MockConversation, text: string): void {
  Object.assign(found.chat, {
    status: 'open',
    needsReply: false,
    waitingSince: null,
    withAssistant: false,
    handover: null,
    assignedTo: found.chat.assignedTo ?? { id: OWNER.id, name: OWNER.fullName },
    lastMessageAt: now(),
    lastMessage: { direction: 'out', kind: 'text', text },
  } satisfies Partial<ChatConversation>);
}

export function sendChat(
  data: WorkspaceData,
  id: string,
  input: SendChatMessageInput,
): ChatMessage {
  const found = find(data, id);
  const { chat, messages } = found;
  const before = messages.find((message) => message.clientKey === input.clientKey);
  if (before !== undefined) return before;
  if (chat.blocked) throw new MockProblem(409, 'chat_blocked');
  if (!chat.canReply) throw new MockProblem(409, 'chat_channel_off');
  const message: MockConversation['messages'][number] = {
    id: crypto.randomUUID(),
    direction: 'out',
    author: 'member',
    authorName: OWNER.fullName,
    kind: 'text',
    text: input.text,
    photo: null,
    status: 'queued',
    error: null,
    at: now(),
    clientKey: input.clientKey,
  };
  messages.unshift(message);
  answered(found, input.text);
  if (input.text === 'fake: unsure') {
    Object.assign(message, { status: 'failed', error: 'chat_send_unsure' });
    Object.assign(chat, { needsReply: true, waitingSince: now() });
  }
  if (input.text === 'fake: blocked') {
    Object.assign(message, { status: 'failed', error: 'chat_blocked' });
    Object.assign(chat, { blocked: true, canReply: false });
  }
  return message;
}

export function resendChat(data: WorkspaceData, id: string, messageId: string): ChatMessage {
  const found = find(data, id);
  const message = found.messages.find((candidate) => candidate.id === messageId);
  if (message === undefined) throw new MockProblem(404, 'not_found');
  if (message.status !== 'failed') throw new MockProblem(409, 'chat_not_failed');
  Object.assign(message, { status: 'queued', error: null });
  answered(found, message.text ?? '');
  return message;
}

export function assignChat(data: WorkspaceData, id: string, to: 'me' | 'nobody'): ChatConversation {
  const { chat } = find(data, id);
  chat.assignedTo = to === 'me' ? { id: OWNER.id, name: OWNER.fullName } : null;
  chat.withAssistant =
    to === 'nobody' && !chat.needsReply && data.storefront.chat.channel?.assistant.on === true;
  return chat;
}

export function setChatStatus(
  data: WorkspaceData,
  id: string,
  status: ChatConversation['status'],
): ChatConversation {
  const { chat } = find(data, id);
  chat.status = status;
  if (status === 'closed') {
    Object.assign(chat, {
      needsReply: false,
      waitingSince: null,
      withAssistant: false,
      handover: null,
    });
  }
  return chat;
}
