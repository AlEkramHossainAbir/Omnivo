import {
  adminPlanRoutes,
  PLAN_FEATURE_KEYS,
  PLAN_FEATURE_KIND,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanFeatureKey,
  type PlanInterval,
  type PlanProduct,
  type PlanProductFormValues,
  type PLAN_PRODUCT_VIEWS,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { queryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { call } from './api';

// Step 23b.6: what the plans list and a product's page share: the queries, the form's values and
// the words of a price.

export type PlanView = (typeof PLAN_PRODUCT_VIEWS)[number];

// ---------------------------------------------------------------------------------------------
// The queries

// Every key starts with 'plans', so one invalidateQueries({ queryKey: ['plans'] }) after a change
// refreshes the lists, the product and its price history together. There are at most 100
// products (MAX_PLAN_PRODUCTS), so asking again for all of it is cheap, and it is never wrong
export const PLANS_KEY = ['plans'] as const;

export function planListQuery(view: PlanView) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'list', view],
    queryFn: () => call(adminPlanRoutes.listProducts, { query: { view } }),
  });
}

export function planQuery(id: string) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'product', id],
    queryFn: () => call(adminPlanRoutes.getProduct, { params: { id } }),
  });
}

export function planPricesQuery(id: string) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'prices', id],
    queryFn: () => call(adminPlanRoutes.priceHistory, { params: { id } }),
  });
}

// ---------------------------------------------------------------------------------------------
// Amounts

// The API sends an amount as Postgres keeps it, "1500.0000". The form's price box takes at most two
// decimals (planPriceBoxSchema), so an amount goes into the box as a person would type it
// ("1500", "1499.5"): else a product could not be saved again without retyping every price
export function plainAmount(value: string): string {
  if (!value.includes('.')) return value;
  return value.replace(/0+$/, '').replace(/\.$/, '');
}

// A price as the website shows it: whole taka, and the paisa only when there are some (৳1,500,
// ৳1,499.50). "৳1,500.00" on every row would hide the one price that has paisa
export function useMoney(): (value: string) => string {
  const { format } = useLocale();
  return useCallback(
    (value: string) => {
      const paisa = /\.(\d+)$/.exec(value)?.[1] ?? '';
      return format.money(value, { decimals: /[1-9]/.test(paisa) ? 2 : 0 });
    },
    [format],
  );
}

// What the price's words need. A product in a release's snapshot (23b.7) has these two too, so
// the release's page writes its prices with the same words as the list
export type PricedProduct = Pick<PlanProduct, 'contactSales' | 'prices'>;

// The draft's amount for one interval, or null when it is not sold for it
export function priceFor(product: PricedProduct, interval: PlanInterval): string | null {
  return product.prices.find((price) => price.interval === interval)?.amount ?? null;
}

// The price's words for the list: "৳1,500 a month", "৳15,000 a year", one line each, or "Talk to
// us". An empty list = no price yet, which the API refuses to save, so it is a dash
export function usePriceLines(): (product: PricedProduct) => string[] {
  const { t } = useLocale();
  const money = useMoney();
  return useCallback(
    (product: PricedProduct) => {
      if (product.contactSales) return [t('admin.plans.talkToUs')];
      return PLAN_INTERVALS.flatMap((interval) => {
        const amount = priceFor(product, interval);
        if (amount === null) return [];
        const words = interval === 'month' ? 'admin.product.perMonth' : 'admin.product.perYear';
        return [t(words, { amount: money(amount) })];
      });
    },
    [t, money],
  );
}

// ---------------------------------------------------------------------------------------------
// What a product gives

// Each key's name under admin.featureNames (a key's dots would be levels to i18next). satisfies: a
// new key in PLAN_FEATURE_KEYS does not compile until it has a name here
export const FEATURE_NAMES = {
  'feature.purchase': 'purchase',
  'feature.pos': 'pos',
  'feature.approvals': 'approvals',
  'feature.storefront': 'storefront',
  'feature.scheduled_reports': 'scheduledReports',
  'limit.users': 'users',
  'limit.branches': 'branches',
  'limit.pos_registers': 'posRegisters',
  'limit.invoices_per_month': 'invoicesPerMonth',
} as const satisfies Record<PlanFeatureKey, keyof AdminMessages['featureNames']>;

// The list with one key turned on (with its limit) or off. Always in PLAN_FEATURE_KEYS order, the
// order the API answers in: a product saved and read back then has the same list, and the form
// is not "changed" by the order alone
export function withEntitlement(
  list: readonly PlanEntitlement[],
  key: PlanFeatureKey,
  next: { limit: number | null } | null,
): PlanEntitlement[] {
  const byKey = new Map(list.map((entitlement) => [entitlement.key, entitlement]));
  if (next === null) byKey.delete(key);
  else byKey.set(key, { key, limit: next.limit });
  return PLAN_FEATURE_KEYS.flatMap((candidate) => {
    const entitlement = byKey.get(candidate);
    return entitlement === undefined ? [] : [entitlement];
  });
}

// What a product gives, one line per key, for a page that only reads it (a release's products):
// "Point of sale", "Users: 5", "Branches: no limit". The keys come in PLAN_FEATURE_KEYS order
// already (the API's order)
export function useEntitlementLines(): (list: readonly PlanEntitlement[]) => string[] {
  const { t, format } = useLocale();
  return useCallback(
    (list: readonly PlanEntitlement[]) =>
      list.map((entitlement) => {
        const name = t(`admin.featureNames.${FEATURE_NAMES[entitlement.key]}`);
        if (PLAN_FEATURE_KIND[entitlement.key] === 'flag') return name;
        const limit =
          entitlement.limit === null
            ? t('admin.product.noLimit')
            : format.number(entitlement.limit);
        return t('admin.product.limit', { name, limit });
      }),
    [t, format],
  );
}

// A limit box's text as the number it means. Digits only; '' = no limit (null). The box drops any
// other key before it gets here (entitlements card), so this never sees "12a"
export function parseLimit(text: string): number | null {
  return text === '' ? null : Number(text);
}

// ---------------------------------------------------------------------------------------------
// The form

// What the boxes hold for a product, or for a new one. A Bangla box the API left null starts as
// '' (the schema turns '' back into null), so typing into it and clearing it again leaves the
// form unchanged. The prices are boxes too: '' = not sold for that interval
export function planFormValues(product: PlanProduct | null): PlanProductFormValues {
  if (product === null) {
    return {
      // A plan first: the console's first products are the plans the website sells
      type: 'plan',
      code: '',
      name: { en: '', bn: '' },
      audience: { en: '', bn: '' },
      bullets: [],
      badge: null,
      highlight: false,
      showOnWebsite: true,
      contactSales: false,
      prices: { month: '', year: '' },
      entitlements: [],
    };
  }
  const text = ({ en, bn }: { en: string; bn: string | null }) => ({ en, bn: bn ?? '' });
  const box = (interval: PlanInterval) => {
    const amount = priceFor(product, interval);
    return amount === null ? '' : plainAmount(amount);
  };
  return {
    type: product.type,
    code: product.code,
    name: text(product.name),
    audience: text(product.audience),
    bullets: product.bullets.map(text),
    badge: product.badge === null ? null : text(product.badge),
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: { month: box('month'), year: box('year') },
    entitlements: product.entitlements,
  };
}
