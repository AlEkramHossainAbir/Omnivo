import { adminPlanReleaseRoutes, type PlanChange, type PlanChangeField } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { call } from './api';
import { PLANS_KEY, useMoney } from './plans';

// Step 23b.7: what Publish, the releases list and a release's page share.

// ---------------------------------------------------------------------------------------------
// The queries

// Under PLANS_KEY too: a product's change also changes the draft's change list, and a publish
// changes the products' status (Released). One invalidateQueries({ queryKey: PLANS_KEY }) after
// any change in the console then asks again for all of it
export const DRAFT_KEY = [...PLANS_KEY, 'draft'] as const;
export const RELEASES_KEY = [...PLANS_KEY, 'releases'] as const;

export function draftQuery() {
  return queryOptions({
    queryKey: DRAFT_KEY,
    queryFn: () => call(adminPlanReleaseRoutes.draft),
  });
}

// Newest first, 50 at a time (the API's default). pageParam null = the first page
export function releasesQuery() {
  return infiniteQueryOptions({
    queryKey: [...RELEASES_KEY, 'list'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(adminPlanReleaseRoutes.listReleases, {
        query: { limit: 50, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function releaseQuery(id: string) {
  return queryOptions({
    queryKey: [...RELEASES_KEY, 'one', id],
    queryFn: () => call(adminPlanReleaseRoutes.getRelease, { params: { id } }),
  });
}

// ---------------------------------------------------------------------------------------------
// The words of a change

// Each changed field's name under admin.change.fields. satisfies: a new field in
// PLAN_CHANGE_FIELDS does not compile until it has words
const FIELD_NAMES = {
  code: 'code',
  name: 'name',
  audience: 'audience',
  bullets: 'bullets',
  badge: 'badge',
  highlight: 'highlight',
  showOnWebsite: 'showOnWebsite',
  contactSales: 'contactSales',
  prices: 'prices',
  entitlements: 'entitlements',
  order: 'order',
} as const satisfies Record<PlanChangeField, keyof AdminMessages['change']['fields']>;

// "name, price and place on the page": the list's own words, joined as English joins them
export function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

// One change as lines: what happens to the product, then one line per price that changes
// ("A month: ৳1,500 → ৳1,800"). The API worked the change out (plan-changes.ts), so this page
// and the confirm dialog always say the same as the release will hold
export function useChangeLines(): (change: PlanChange) => string[] {
  const { t } = useLocale();
  const money = useMoney();
  return useCallback(
    (change: PlanChange) => {
      if (change.kind === 'added') return [t('admin.change.added')];
      if (change.kind === 'removed') return [t('admin.change.removed')];
      const fields = joinWords(
        change.fields.map((field) => t(`admin.change.fields.${FIELD_NAMES[field]}`)),
      );
      const prices = change.prices.map((price) =>
        t('admin.change.price', {
          interval: t(`admin.change.intervals.${price.interval}`),
          from: price.from === null ? t('admin.change.noPrice') : money(price.from),
          to: price.to === null ? t('admin.change.noPrice') : money(price.to),
        }),
      );
      return [t('admin.change.changedFields', { fields }), ...prices];
    },
    [t, money],
  );
}

// ---------------------------------------------------------------------------------------------
// The preview on the website (decision 9)

// The website's address, built into the console like the API's. Not set in step 23b: the website
// reads a preview only from 23c, so without it the Publish page has no preview button at all
export const WEBSITE_URL: string | null = import.meta.env.VITE_WEBSITE_URL ?? null;

// Where a preview opens. The token goes in the fragment (after #), which the browser never sends
// to a server: it can't land in the website's or a proxy's access log. 23c's page reads it there
// and hands it to the website's own server in a POST body, as the API's preview route asks
export function previewUrl(website: string, token: string): string {
  const url = new URL('/pricing/preview', website);
  url.hash = token;
  return url.toString();
}
