import {
  CONSOLE_PERSON_FILTERS,
  CONSOLE_PERSON_SEARCH_MAX,
  type ConsolePersonFilter,
  consolePeopleRoutes,
} from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import { call } from './api';
import { PAGE } from './console';

// Step 31a: the People pages' address and queries, like console.ts's workspace ones

// /people?search=karim&filter=unconfirmed
export interface PeopleSearch {
  search?: string | undefined;
  filter?: ConsolePersonFilter | undefined;
}

// find() with === narrows unknown to the filter's type without a cast. The slice matches the
// schema's max, so a long address typed in the address bar never becomes a 400
export function peopleSearch(search: Record<string, unknown>): PeopleSearch {
  const text =
    typeof search.search === 'string'
      ? search.search.trim().slice(0, CONSOLE_PERSON_SEARCH_MAX)
      : '';
  const filter = CONSOLE_PERSON_FILTERS.find((value) => value === search.filter);
  return { search: text === '' ? undefined : text, filter };
}

// One key for every People query: an action invalidates it, and the list's pills, the page and its
// history ask again
export const PEOPLE_KEY = ['people'] as const;

export function peopleQuery(search: PeopleSearch) {
  return infiniteQueryOptions({
    queryKey: [...PEOPLE_KEY, 'list', search.search ?? '', search.filter ?? 'all'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consolePeopleRoutes.list, {
        query: {
          limit: PAGE,
          ...(search.search !== undefined && { search: search.search }),
          ...(search.filter !== undefined && { filter: search.filter }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // A new filter keeps the old rows on screen until its own answer: no empty flash
    placeholderData: keepPreviousData,
  });
}

export function personQuery(userId: string) {
  return queryOptions({
    queryKey: [...PEOPLE_KEY, 'one', userId],
    queryFn: () => call(consolePeopleRoutes.get, { params: { userId } }),
  });
}

export function personHistoryKey(userId: string) {
  return [...PEOPLE_KEY, 'history', userId] as const;
}

// 20 at a time, like the workspace page's card
export function personHistoryQuery(userId: string) {
  return infiniteQueryOptions({
    queryKey: personHistoryKey(userId),
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consolePeopleRoutes.history, {
        params: { userId },
        query: { limit: 20, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

// Step 31b: the delete dialog's preview. Always fresh: the dialog decides from it, and a blocker
// may have gone a minute ago. Under PEOPLE_KEY, so every action that invalidates the People
// queries also refreshes an open preview
export function personDeletionQuery(userId: string) {
  return queryOptions({
    queryKey: [...PEOPLE_KEY, 'deletion', userId],
    queryFn: () => call(consolePeopleRoutes.deletion, { params: { userId } }),
    staleTime: 0,
  });
}
