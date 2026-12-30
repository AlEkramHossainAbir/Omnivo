import {
  BubbleChatAddIcon,
  InboxIcon,
  Search01Icon,
  UserCheck01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { CHAT_VIEWS, type ChatConversation, type ChatView } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, cn, EmptyState, Input, PageHeader, Pill, SegmentedControl } from '@omnivo/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, Outlet, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { ChatStatePill } from '../components/storefront-chat-parts';
import { LINK_BUTTON, StorefrontOffline } from '../components/storefront-parts';
import { chatChannelQuery, chatListQuery } from '../lib/chat';
import { useCan } from '../lib/permissions';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a (C9–C11): the shop's Inbox. The list stays while a chat is open beside it, so this page
// is the parent route and the open chat (storefront-chat.tsx) is drawn by the Outlet. On a phone one
// of the two shows at a time.

function Row({ chat, view }: { chat: ChatConversation; view: ChatView }) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const { conversationId } = useParams({ strict: false });
  const open = conversationId === chat.id;
  const { direction, kind, text } = chat.lastMessage;
  const words = text ?? t(`storefront.chat.kinds.${kind}`);
  return (
    <li className="border-t border-line first:border-t-0">
      <Link
        to="/storefront/inbox/$conversationId"
        params={{ conversationId: chat.id }}
        search={view === 'waiting' ? {} : { chats: view }}
        aria-current={open ? 'true' : undefined}
        className={cn(
          'grid gap-1 px-4 py-3 transition-colors duration-150',
          open ? 'bg-brand-soft' : 'hover:bg-subtle',
        )}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-body-sm font-medium text-ink">{chat.contactName}</span>
          <span className="shrink-0 text-caption text-ink-3 tabular-nums">
            {format.dateTime(new Date(chat.waitingSince ?? chat.lastMessageAt), timeZone)}
          </span>
        </span>
        <span className="truncate text-body-sm text-ink-2">
          {direction === 'out' ? t('storefront.chat.youSaid', { text: words }) : words}
        </span>
        <span className="flex flex-wrap gap-1.5">
          <ChatStatePill chat={chat} />
          {chat.assignedTo !== null && (
            <Pill tone="neutral" icon={UserCheck01Icon}>
              {chat.assignedTo.name}
            </Pill>
          )}
        </span>
      </Link>
    </li>
  );
}

export function StorefrontInboxPage() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const online = useOnline();
  const navigate = useNavigate();
  const { chats: view = 'waiting' } = useSearch({ strict: false });
  const { conversationId } = useParams({ strict: false });
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 300);
  const list = useInfiniteQuery({
    ...chatListQuery(tenantId, { view, search: settled }),
    enabled: online,
  });
  const chats = list.data?.pages.flatMap((page) => page.items);
  // An empty Inbox with no bot says how to get one, but only to someone who may connect it: the
  // read needs storefront.manage, and a member who only answers would get a 403
  const canConnect = useCan()('storefront.manage');
  const channel = useQuery({ ...chatChannelQuery(tenantId), enabled: online && canConnect });
  const noChannel =
    canConnect && channel.data !== undefined && channel.data.channel?.connected !== true;
  const chatOpen = conversationId !== undefined;

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-5">
      {/* On a phone the open chat takes the whole page, so the title goes too */}
      <div className={cn(chatOpen && 'hidden lg:block')}>
        <PageHeader
          title={t('storefront.chat.title')}
          description={t('storefront.chat.description')}
        />
      </div>
      {!online && <StorefrontOffline />}
      {online && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className={cn('grid grid-cols-1 gap-3', chatOpen && 'hidden lg:grid')}>
            <Input
              type="search"
              icon={Search01Icon}
              aria-label={t('storefront.chat.searchLabel')}
              placeholder={t('storefront.chat.searchLabel')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <SegmentedControl
              label={t('storefront.chat.view')}
              value={view}
              options={CHAT_VIEWS.map((value) => ({
                value,
                label: t(`storefront.chat.views.${value}`),
              }))}
              onChange={(next) => {
                // The default view has no ?chats=, so the menu's link and this tab are one address
                void navigate({
                  to: '/storefront/inbox',
                  search: next === 'waiting' ? {} : { chats: next },
                  replace: true,
                });
              }}
            />
            {list.isError && (
              <p role="alert" className="text-body-sm text-crit">
                {t('storefront.chat.loadFailed')}
              </p>
            )}
            {chats !== undefined && (
              <div className="overflow-hidden rounded-card border border-line bg-surface shadow-sm">
                {chats.length === 0 && settled === '' && noChannel ? (
                  <EmptyState
                    icon={BubbleChatAddIcon}
                    title={t('storefront.chat.noChannelTitle')}
                    description={t('storefront.chat.noChannelBody')}
                    action={
                      <Link to="/storefront/channels" className={LINK_BUTTON}>
                        {t('storefront.chat.connectChannel')}
                      </Link>
                    }
                  />
                ) : chats.length === 0 ? (
                  <EmptyState
                    icon={settled === '' ? InboxIcon : Search01Icon}
                    title={
                      settled === ''
                        ? t(`storefront.chat.empty.${view}`)
                        : t('storefront.chat.noMatchTitle')
                    }
                    description={
                      settled === ''
                        ? t('storefront.chat.emptyBody')
                        : t('storefront.chat.noMatchBody')
                    }
                  />
                ) : (
                  <ul aria-label={t(`storefront.chat.views.${view}`)}>
                    {chats.map((chat) => (
                      <Row key={chat.id} chat={chat} view={view} />
                    ))}
                  </ul>
                )}
              </div>
            )}
            {list.hasNextPage && (
              <Button
                variant="secondary"
                size="sm"
                disabled={list.isFetchingNextPage}
                onClick={() => {
                  void list.fetchNextPage();
                }}
              >
                {t('storefront.chat.showMore')}
              </Button>
            )}
          </div>
          {chatOpen ? (
            <Outlet />
          ) : (
            <div className="hidden rounded-card border border-line bg-surface py-16 text-center shadow-sm lg:block">
              <HugeiconsIcon
                icon={InboxIcon}
                size={18}
                strokeWidth={1.5}
                className="mx-auto text-ink-3"
              />
              <p className="mt-2 text-body-sm text-ink-2">{t('storefront.chat.pickOne')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
