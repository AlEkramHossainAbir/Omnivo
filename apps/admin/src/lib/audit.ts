import {
  type AuditValue,
  PLAN_COUPON_DURATIONS,
  PLAN_COUPON_KINDS,
  PLAN_INTERVALS,
  PLATFORM_AUDIT_ACTIONS,
  PLATFORM_AUDIT_ENTITY_TYPES,
  type PlatformAuditAction,
  type PlatformAuditEntityType,
  platformAuditRoutes,
  SHOP_DESIGN_IDS,
  STAFF_ROLES,
} from '@omnivo/contracts';
import { i18n, useLocale } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { infiniteQueryOptions, keepPreviousData } from '@tanstack/react-query';
import { useMemo } from 'react';
import { z } from 'zod';

import { call } from './api';
import { dayDate } from './console';
import { useMoney } from './plans';
import { localTimeZone } from './staff';

// Step 23b.7: the platform's audit log (/audit): its filter in the address, the query and the
// words of an entry.

// ---------------------------------------------------------------------------------------------
// The filter, in the address

// /audit?entityType=plan&entityId=…: one product's history, linked from its page. Only what the
// API takes: a typed-in address with a wrong value shows everything, never an error page.
// Both keys are always there, `undefined` when not valid: the router lays the validator's answer
// over the address's own values ({ ...raw, ...validated }), so a key left out would keep the raw
// value (found in the smoke run: ?entityType=workspace reached the API, which refused it)
// Optional, so a link to /audit needs no search; `| undefined`, so the validator can name a key
// with no value (exactOptionalPropertyTypes tells the two apart)
export interface AuditSearch {
  entityType?: PlatformAuditEntityType | undefined;
  entityId?: string | undefined;
}

const entityTypeSchema = z.enum(PLATFORM_AUDIT_ENTITY_TYPES);
const entityIdSchema = z.uuid();

export function auditSearch(search: Record<string, unknown>): AuditSearch {
  const entityType = entityTypeSchema.safeParse(search.entityType);
  if (!entityType.success) return { entityType: undefined, entityId: undefined };
  const entityId = entityIdSchema.safeParse(search.entityId);
  // An id means nothing without its type, so it is read only after a type
  return { entityType: entityType.data, entityId: entityId.success ? entityId.data : undefined };
}

// ---------------------------------------------------------------------------------------------
// The query

export function auditQuery(search: AuditSearch) {
  return infiniteQueryOptions({
    queryKey: ['audit', search.entityType ?? 'all', search.entityId ?? null],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(platformAuditRoutes.list, {
        query: {
          limit: 50,
          ...(search.entityType !== undefined && { entityType: search.entityType }),
          ...(search.entityId !== undefined && { entityId: search.entityId }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // A new filter keeps the old rows on screen until its own answer: no empty flash
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------------------------
// The words of an entry

// Each action's name under admin.audit.actions (an action has dots, which i18next reads as
// levels). satisfies: a new action in PLATFORM_AUDIT_ACTIONS does not compile until it has words
export const ACTION_NAMES = {
  'plan.created': 'planCreated',
  'plan.updated': 'planUpdated',
  'plan.moved': 'planMoved',
  'plan.archived': 'planArchived',
  'plan.restored': 'planRestored',
  'plan_release.published': 'releasePublished',
  'plan_release.restored': 'releaseRestored',
  'plan_preview.created': 'previewCreated',
  'staff.signed_in': 'signedIn',
  'staff.two_step_enabled': 'twoStepEnabled',
  'staff.two_step_reset': 'twoStepReset',
  'staff.recovery_code_used': 'recoveryCodeUsed',
  'staff.added': 'staffAdded',
  'staff.role_changed': 'roleChanged',
  'staff.removed': 'staffRemoved',
  'workspace.trial_extended': 'trialExtended',
  'workspace.grace_extended': 'graceExtended',
  'subscription_payment.recorded': 'paymentRecorded',
  'subscription_payment.noted': 'paymentNoted',
  'plan_coupon.created': 'couponCreated',
  'plan_coupon.updated': 'couponUpdated',
  'plan_coupon.archived': 'couponArchived',
  'plan_coupon.restored': 'couponRestored',
  'workspace.design_assigned': 'designAssigned',
  'workspace.design_granted': 'designGranted',
  'workspace.design_revoked': 'designRevoked',
  // Step 31a: the People page
  'user.link_sent': 'linkSent',
  'user.email_confirmed': 'emailConfirmed',
  'user.disabled': 'accountDisabled',
  'user.enabled': 'accountEnabled',
  'user.deleted': 'accountDeleted',
  'workspace.deleted': 'workspaceDeleted',
  // Step 41: the cleanup job
  'workspace.deletion_warned': 'deletionWarned',
  'workspace.deletion_kept': 'deletionKept',
} as const satisfies Record<PlatformAuditAction, keyof AdminMessages['audit']['actions']>;

// The entry's action is a plain string (contracts: a newer API's action must not break an older
// console). One it does not know shows as it is
export function isPlatformAuditAction(action: string): action is PlatformAuditAction {
  return PLATFORM_AUDIT_ACTIONS.some((known) => known === action);
}

type AuditField = keyof AdminMessages['audit']['fields'];

// Whether a changed field has a name in the words, asked of i18next itself, as the ERP's audit log
// does. A field a newer API writes shows its own name
export function isAuditField(field: string): field is AuditField {
  return i18n.exists(`admin.audit.fields.${field}`);
}

function isRole(value: AuditValue): value is (typeof STAFF_ROLES)[number] {
  return STAFF_ROLES.some((role) => role === value);
}

// The fields that hold an amount. The API writes them as it has them: "15000" from a new product's
// input, "1500.0000" from the database after a change. Both are shown as the website shows a price.
// Step 24d.5: a bank transfer's total too. Not a coupon's value: it is a percent or taka by its kind
const MONEY_FIELDS: ReadonlySet<string> = new Set(['monthPrice', 'yearPrice', 'total']);
const MONEY = /^\d+(?:\.\d+)?$/;

// Step 24d.5: an instant (a trial's new end) and a day (the day a transfer arrived, a coupon's
// first and last day) are written as the console writes them everywhere else
// Step 31a: when an account was turned off, too
const INSTANT_FIELDS: ReadonlySet<string> = new Set([
  'expiresAt',
  'accessEndsAt',
  'graceEndsAt',
  'disabledAt',
]);
const DAY_FIELDS: ReadonlySet<string> = new Set(['receivedOn', 'startsOn', 'lastDay']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// How the page writes a time, a day and an amount (useAuditFormats below)
export interface AuditFormats {
  dateTime: (iso: string) => string;
  date: (day: string) => string;
  money: (amount: string) => string;
}

// A value one of `list` holds, for the words of a fixed list (an interval, a coupon's kind)
function oneOf<T extends string>(list: readonly T[], value: AuditValue): T | undefined {
  return list.find((item) => item === value);
}

// A changed value as words. null and '' are a dash (nothing there), true and false say Yes and No,
// a role says its name, a price is in taka. Everything else is what the API wrote: the lines of a
// card are one text, what a product gives is its keys (the API's audit snapshot)
export function auditValueText(field: string, value: AuditValue, formats: AuditFormats): string {
  if (value === null || value === '') return '—';
  if (typeof value === 'boolean') return i18n.t(value ? 'admin.audit.yes' : 'admin.audit.no');
  if (field === 'role' && isRole(value)) return i18n.t(`admin.roles.${value}`);
  if (typeof value === 'string') {
    if (INSTANT_FIELDS.has(field)) return formats.dateTime(value);
    if (DAY_FIELDS.has(field) && DAY.test(value)) return formats.date(value);
    // A price the console can't read as an amount (a newer API's text) stays as it is
    if (MONEY_FIELDS.has(field) && MONEY.test(value)) return formats.money(value);
    // Step 24d.5: the words of a bank transfer's interval and a coupon's kind and duration. A
    // value the console does not know (a newer API's) stays as it is
    const interval = field === 'interval' ? oneOf(PLAN_INTERVALS, value) : undefined;
    if (interval !== undefined) return i18n.t(`admin.workspaces.intervals.${interval}`);
    const kind = field === 'kind' ? oneOf(PLAN_COUPON_KINDS, value) : undefined;
    if (kind !== undefined) return i18n.t(`admin.coupons.kinds.${kind}`);
    const duration = field === 'duration' ? oneOf(PLAN_COUPON_DURATIONS, value) : undefined;
    if (duration !== undefined) return i18n.t(`admin.coupons.durations.${duration}`);
    // Step 29e: a design given or taken back, by its name ("bento" → "Bento")
    const design = field === 'design' ? oneOf(SHOP_DESIGN_IDS, value) : undefined;
    if (design !== undefined) return i18n.t(`admin.templates.names.${design}`);
  }
  return String(value);
}

// The console's way of writing an entry's values: times in the person's own time zone, days as
// days, prices as the website shows them. Shared by the audit log and a workspace's history
export function useAuditFormats(): AuditFormats {
  const { format } = useLocale();
  const money = useMoney();
  return useMemo(
    () => ({
      dateTime: (iso: string) => format.dateTime(new Date(iso), localTimeZone()),
      date: (day: string) => format.date(dayDate(day)),
      money,
    }),
    [format, money],
  );
}
