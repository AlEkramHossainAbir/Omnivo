import {
  Alert02Icon,
  ArrowLeft01Icon,
  Attachment01Icon,
  BubbleChatDoneIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Contact01Icon,
  File01Icon,
  Image01Icon,
  Location01Icon,
  Mic01Icon,
  SentIcon,
  SmileIcon,
  UnavailableIcon,
  Undo02Icon,
  Video01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  CHAT_TEXT_MAX,
  type ChatConversation,
  type ChatMessage,
  type ChatMessageKind,
  routes,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, cn, EmptyState, FormAlert, TextAreaField, toast } from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ChatStatePill } from '../components/storefront-chat-parts';
import { ApiRequestError, call } from '../lib/api';
import { chatMessagesQuery, chatQuery, chatsKey } from '../lib/chat';
import { useCan } from '../lib/permissions';
import { useSession } from '../lib/session-store';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a: one open chat, beside the Inbox's list (storefront-inbox.tsx draws it in its Outlet)

const KIND_ICONS = {
  text: SentIcon,
  photo: Image01Icon,
  voice: Mic01Icon,
  audio: Mic01Icon,
  video: Video01Icon,
  document: File01Icon,
  sticker: SmileIcon,
  location: Location01Icon,
  contact: Contact01Icon,
  started: SmileIcon,
  other: Attachment01Icon,
} as const satisfies Record<ChatMessageKind, IconSvgElement>;

// Who wrote a message of ours when no member's name is on it. A member who left has none either
const OUR_NAMES = {
  system: 'storefront.chat.greeting',
  assistant: 'storefront.chat.assistant',
  member: 'storefront.chat.member',
  customer: 'storefront.chat.member',
} as const satisfies Record<ChatMessage['author'], string>;

function codeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

function useChatsRefresh() {
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: chatsKey(tenantId) });
}

function Photo({ message, name }: { message: ChatMessage; name: string }) {
  const { t } = useLocale();
  if (message.photo?.status === 'ready' && message.photo.url !== null) {
    return (
      <a href={message.photo.url} target="_blank" rel="noopener noreferrer" className="w-fit">
        <img
          src={message.photo.url}
          alt={t('storefront.chat.photoFrom', { name })}
          className="max-h-72 max-w-full rounded-lg border border-line"
        />
      </a>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-body-sm">
      <HugeiconsIcon icon={Image01Icon} size={16} strokeWidth={1.5} />
      {message.photo?.status === 'processing'
        ? t('storefront.chat.photoComing')
        : t('storefront.chat.photoFailed')}
    </span>
  );
}

// Under a message of ours: how the sending goes. Failed says why, and only a person sends it again
function SendState({
  message,
  onResend,
  resending,
}: {
  message: ChatMessage;
  onResend: (() => void) | null;
  resending: boolean;
}) {
  const { t, errorText } = useLocale();
  if (message.status === 'failed') {
    return (
      <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-caption text-crit">
        <span className="flex items-start gap-1">
          <HugeiconsIcon
            icon={Alert02Icon}
            size={13}
            strokeWidth={1.5}
            className="mt-0.5 shrink-0"
          />
          {errorText(message.error ?? 'unknown_error')}
        </span>
        {onResend !== null && (
          <button
            type="button"
            disabled={resending}
            onClick={onResend}
            className="font-medium text-brand underline-offset-3 hover:underline"
          >
            {t('storefront.chat.sendAgain')}
          </button>
        )}
      </span>
    );
  }
  const sent = message.status === 'sent';
  return (
    <span className="flex items-center justify-end gap-1 text-caption text-ink-3">
      <HugeiconsIcon
        icon={sent ? CheckmarkCircle02Icon : Clock01Icon}
        size={13}
        strokeWidth={1.5}
      />
      {sent ? t('storefront.chat.sent') : t('storefront.chat.sending')}
    </span>
  );
}

function Bubble({
  message,
  name,
  resend,
}: {
  message: ChatMessage;
  name: string;
  resend: { run: (id: string) => void; pending: boolean } | null;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const ours = message.direction === 'out';
  const who = ours ? (message.authorName ?? t(OUR_NAMES[message.author])) : name;
  return (
    <li className={cn('grid gap-1', ours ? 'justify-items-end' : 'justify-items-start')}>
      <span className="text-caption text-ink-3 tabular-nums">
        {who} · {format.dateTime(new Date(message.at), timeZone)}
      </span>
      <div
        className={cn(
          'grid max-w-[85%] gap-2 rounded-control border px-3 py-2',
          ours ? 'border-brand-line bg-brand-soft' : 'border-line bg-surface',
        )}
      >
        {message.photo !== null && <Photo message={message} name={name} />}
        {message.photo === null && message.kind !== 'text' && (
          <span className="flex items-center gap-1.5 text-body-sm text-ink-2">
            <HugeiconsIcon icon={KIND_ICONS[message.kind]} size={16} strokeWidth={1.5} />
            {t(`storefront.chat.kinds.${message.kind}`)}
          </span>
        )}
        {/* React writes it as text, so a customer's "<b>" stays "<b>" */}
        {message.text !== null && (
          <p className="text-body-sm wrap-anywhere whitespace-pre-wrap text-ink">{message.text}</p>
        )}
      </div>
      {ours && (
        <SendState
          message={message}
          resending={resend?.pending ?? false}
          onResend={
            resend === null
              ? null
              : () => {
                  resend.run(message.id);
                }
          }
        />
      )}
    </li>
  );
}

// Enter sends only with a real keyboard: on a phone it is the only way to start a new line
function hasKeyboard(): boolean {
  return window.matchMedia('(pointer: fine)').matches;
}

// The page draws a chat with its id as the key, so a text typed for one customer never moves to another
function ReplyBox({ chat }: { chat: ChatConversation }) {
  const { t } = useLocale();
  const refresh = useChatsRefresh();
  // One key per text. A lost answer and a second press send the same key, so the API makes one
  // message; a changed text is another message
  const [draft, setDraft] = useState(() => ({ key: crypto.randomUUID(), text: '' }));
  const send = useMutation({
    mutationFn: () =>
      call(routes.chat.send, {
        params: { id: chat.id },
        body: { clientKey: draft.key, text: draft.text },
      }),
    onSuccess: async () => {
      setDraft({ key: crypto.randomUUID(), text: '' });
      await refresh();
    },
  });
  const ready = draft.text.trim() !== '' && !send.isPending;
  const submit = () => {
    if (ready) send.mutate();
  };
  return (
    <form
      aria-label={t('storefront.chat.reply')}
      className="grid gap-3 border-t border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {send.error && <FormAlert message={codeOf(send.error)} />}
      <TextAreaField
        name="reply"
        label={t('storefront.chat.reply')}
        rows={2}
        maxLength={CHAT_TEXT_MAX}
        hint={
          [
            chat.withAssistant && t('storefront.chat.takesOver'),
            hasKeyboard() && t('storefront.chat.replyHint'),
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        value={draft.text}
        readOnly={send.isPending}
        onChange={(event) => {
          setDraft({ key: crypto.randomUUID(), text: event.target.value });
        }}
        onKeyDown={(event) => {
          // isComposing: the Enter that finishes a Bangla word must not send it
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          if (!hasKeyboard()) return;
          event.preventDefault();
          submit();
        }}
      />
      <Button type="submit" className="justify-self-end" disabled={!ready}>
        <HugeiconsIcon icon={SentIcon} size={17} strokeWidth={1.5} />
        {send.isPending ? t('storefront.chat.sending') : t('storefront.chat.send')}
      </Button>
    </form>
  );
}

function ChatHeader({ chat, canAnswer }: { chat: ChatConversation; canAnswer: boolean }) {
  const { t, errorText } = useLocale();
  const refresh = useChatsRefresh();
  const { chats } = useSearch({ strict: false });
  const myId = useSession((state) => state.me?.user.id);
  const canReadOrders = useCan()('storefront.order.read');
  const mine = chat.assignedTo !== null && chat.assignedTo.id === myId;
  const refused = (error: unknown) => {
    toast(errorText(codeOf(error)));
  };
  const assign = useMutation({
    mutationFn: (to: 'me' | 'nobody') =>
      call(routes.chat.assign, { params: { id: chat.id }, body: { to } }),
    onSuccess: refresh,
    onError: refused,
  });
  const setStatus = useMutation({
    mutationFn: (status: ChatConversation['status']) =>
      call(routes.chat.setStatus, { params: { id: chat.id }, body: { status } }),
    onSuccess: refresh,
    onError: refused,
  });
  const closed = chat.status === 'closed';
  return (
    <header className="grid gap-3 border-b border-line p-4">
      <Link
        to="/storefront/inbox"
        search={chats === undefined ? {} : { chats }}
        className="flex w-fit items-center gap-1 text-body-sm font-medium text-brand underline-offset-3 hover:underline lg:hidden"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
        {t('storefront.chat.title')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 className="truncate text-h3">{chat.contactName}</h2>
          <span className="flex flex-wrap items-center gap-2 text-label text-ink-3">
            <ChatStatePill chat={chat} />
            {chat.contactUsername !== null && <span>@{chat.contactUsername}</span>}
            {/* With the AI the pill has said it */}
            {!chat.withAssistant && (
              <span>
                {chat.assignedTo === null
                  ? t('storefront.chat.nobodyHasIt')
                  : t('storefront.chat.hasIt', { name: chat.assignedTo.name })}
              </span>
            )}
            {chat.lastOrder !== null &&
              (canReadOrders ? (
                <Link
                  to="/storefront/orders/$orderId"
                  params={{ orderId: chat.lastOrder.id }}
                  className="font-medium text-brand underline-offset-3 hover:underline"
                >
                  {t('storefront.chat.order', { number: chat.lastOrder.orderNo })}
                </Link>
              ) : (
                <span>{t('storefront.chat.order', { number: chat.lastOrder.orderNo })}</span>
              ))}
          </span>
        </div>
        {canAnswer && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={assign.isPending}
              onClick={() => {
                assign.mutate(mine ? 'nobody' : 'me');
              }}
            >
              {mine ? t('storefront.chat.giveBack') : t('storefront.chat.take')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={setStatus.isPending}
              onClick={() => {
                setStatus.mutate(closed ? 'open' : 'closed');
              }}
            >
              <HugeiconsIcon
                icon={closed ? Undo02Icon : BubbleChatDoneIcon}
                size={16}
                strokeWidth={1.5}
              />
              {closed ? t('storefront.chat.reopen') : t('storefront.chat.close')}
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}

function OpenChat({ id }: { id: string }) {
  const { t, errorText } = useLocale();
  const tenantId = useTenantId();
  const refresh = useChatsRefresh();
  const can = useCan();
  const canAnswer = can('storefront.chat.reply');
  const chat = useQuery(chatQuery(tenantId, id));
  const messages = useInfiniteQuery(chatMessagesQuery(tenantId, id));
  const resend = useMutation({
    mutationFn: (messageId: string) => call(routes.chat.resend, { params: { id, messageId } }),
    onSuccess: refresh,
    onError: (error) => {
      toast(errorText(codeOf(error)));
    },
  });

  // Data first: one poll that fails must not take an open chat away
  if (chat.data === undefined) {
    if (!chat.isError) return null;
    return (
      <div className="rounded-card border border-line bg-surface shadow-sm">
        <EmptyState
          icon={UnavailableIcon}
          tone="crit"
          title={t('storefront.chat.notFoundTitle')}
          description={errorText(codeOf(chat.error))}
          action={
            <Button variant="secondary" size="sm" onClick={() => void chat.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }
  const conversation = chat.data;
  const rows = messages.data?.pages.flatMap((page) => page.items).reverse() ?? [];
  return (
    <section
      aria-label={t('storefront.chat.with', { name: conversation.contactName })}
      className="flex h-[calc(100dvh-12rem)] min-h-105 flex-col rounded-card border border-line bg-surface shadow-sm"
    >
      <ChatHeader chat={conversation} canAnswer={canAnswer} />
      {conversation.handover !== null && (
        <div className="border-b border-line p-4">
          <DocumentNotice tone="neutral">
            {t(`storefront.chat.handovers.${conversation.handover}`)}
          </DocumentNotice>
        </div>
      )}
      {/* column-reverse around one list: the browser itself keeps the newest message in sight, and
          the list stays oldest first for a screen reader */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto bg-bg p-4">
        <div className="grid gap-4">
          {messages.hasNextPage && (
            <Button
              variant="secondary"
              size="sm"
              className="justify-self-center"
              disabled={messages.isFetchingNextPage}
              onClick={() => {
                void messages.fetchNextPage();
              }}
            >
              {t('storefront.chat.older')}
            </Button>
          )}
          <ol role="log" aria-label={t('storefront.chat.messages')} className="grid gap-4">
            {rows.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                name={conversation.contactName}
                resend={
                  canAnswer && conversation.canReply
                    ? { run: resend.mutate, pending: resend.isPending }
                    : null
                }
              />
            ))}
          </ol>
        </div>
      </div>
      {canAnswer &&
        (conversation.canReply ? (
          <ReplyBox chat={conversation} />
        ) : (
          <div className="border-t border-line p-4">
            <DocumentNotice
              tone="neutral"
              action={
                !conversation.blocked &&
                can('storefront.manage') && (
                  <Link
                    to="/storefront/channels"
                    className="font-medium text-brand underline-offset-3 hover:underline"
                  >
                    {t('storefront.chat.connectChannel')}
                  </Link>
                )
              }
            >
              {conversation.blocked
                ? t('storefront.chat.blockedNotice')
                : t('storefront.chat.offNotice')}
            </DocumentNotice>
          </div>
        ))}
    </section>
  );
}

export function StorefrontChatPage() {
  const { conversationId = '' } = useParams({ strict: false });
  return <OpenChat key={conversationId} id={conversationId} />;
}
