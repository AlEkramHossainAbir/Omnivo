import { type ChatView, routes } from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';

// Step 44a: the Inbox's reads. Every key starts with ['storefront', tenantId, 'chats'], so one
// invalidate after a reply refreshes the list, the open chat and the menu's count
// (storefrontChatCountQuery in lib/queries.ts, which is in the first chunk).

// Polled while the tab is visible: React Query stops asking in a hidden tab by itself
const LIST_REFETCH_MS = 10_000;
const CHAT_REFETCH_MS = 3_000;

export function chatsKey(tenantId: string) {
  return ['storefront', tenantId, 'chats'] as const;
}

// The shop's bot, for its card on Chat channels and the Inbox's "Connect a channel".
// storefront.manage: ask it only for someone who has that
export function chatChannelQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'chat-channel'],
    queryFn: () => call(routes.chat.getChannel),
  });
}

export interface ChatFilter {
  view: ChatView;
  search: string;
}

export function chatListQuery(tenantId: string, filter: ChatFilter) {
  return infiniteQueryOptions({
    queryKey: [...chatsKey(tenantId), 'list', filter],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.chat.list, {
        query: {
          limit: 30,
          view: filter.view,
          ...(filter.search !== '' && { search: filter.search }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // Another view keeps the old rows until its first page comes: no flash of an empty list
    placeholderData: keepPreviousData,
    refetchInterval: LIST_REFETCH_MS,
    staleTime: 0,
  });
}

export function chatQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: [...chatsKey(tenantId), 'one', id],
    queryFn: () => call(routes.chat.get, { params: { id } }),
    refetchInterval: LIST_REFETCH_MS,
    staleTime: 0,
  });
}

// Newest first. Asking again asks every loaded page again, so an old chat scrolled far back is
// asked less often
export function chatMessagesQuery(tenantId: string, id: string) {
  return infiniteQueryOptions({
    queryKey: [...chatsKey(tenantId), 'messages', id],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.chat.messages, {
        params: { id },
        query: { limit: 50, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: (query) =>
      (query.state.data?.pages.length ?? 1) > 1 ? LIST_REFETCH_MS : CHAT_REFETCH_MS,
    staleTime: 0,
  });
}
