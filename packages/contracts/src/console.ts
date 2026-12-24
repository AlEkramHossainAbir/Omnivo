import { z } from 'zod';

import { billingUsageSchema, workspaceEntitlementsSchema } from './billing.js';
import {
  billingChoiceSchema,
  billingQuoteSchema,
  PLAN_COUPON_DURATIONS,
  PLAN_COUPON_KINDS,
  PLAN_COUPON_MAX_MONTHS,
  planCouponCodeSchema,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PAYMENT_STATUSES,
  subscriptionPaymentSchema,
  type PlanCouponDuration,
  type PlanCouponKind,
} from './billing-payments.js';
import {
  GRACE_DAYS,
  SUBSCRIPTION_PERIOD_KINDS,
  SUBSCRIPTION_STATUSES,
  subscriptionStatus,
  type SubscriptionPeriodKind,
} from './billing-status.js';
import { errorCode } from './errors.js';
import { versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { compareMoney } from './money.js';
import { todayIn } from './numbering.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { planCodeSchema } from './plan-code.js';
import { localizedTextSchema, PLAN_INTERVALS } from './plans.js';
import { platformAuditPageSchema } from './staff.js';
import { optionalDateSchema } from './stock.js';
import { SHOP_DESIGN_DEFAULT, SHOP_DESIGN_IDS } from './storefront-designs.js';

// Step 24d: the Admin console's Workspaces, Payments and Coupons pages. The Omnivo team looks at
// every workspace's plan from here, gives a workspace more trial or grace days, types in a bank
// transfer that arrived, and makes the coupons that 24b's checkout takes.
//
// Its own file, not billing-payments.ts: only the console and the API read it, never the ERP app
// (a contracts file's top-level zod calls are never tree-shaken, 24a.5's lesson).
//
// What the console shows of a workspace is its name, its owners, its plan and how much of each
// limit it uses (decision D4). Never what is inside it: its books, customers and stock belong to
// the workspace, and the team has no reason to read them.

// ---------------------------------------------------------------------------------------------
// The numbers

// Omnivo's own day: a coupon's first and last day, a bank transfer's day, the payments' date
// filter. The receipts' fiscal year already counts in it (billing-settle.ts). Bangladesh has had
// no summer time since 2009, so a day starts at 00:00 +06:00 (platformDayStart below)
export const PLATFORM_TIME_ZONE = 'Asia/Dhaka';

// More trial or grace days, in one go (D5). A month is enough to close any sale; more is a plan
// given away, which the console does not do (D13)
export const CONSOLE_EXTEND_MAX_DAYS = 30;
// The reason is written into the platform's audit log: "asked for more time" alone says nothing
// to the next person who reads it
export const CONSOLE_REASON_MIN = 10;
export const CONSOLE_REASON_MAX = 500;

// A bank transfer is typed in when it shows on the bank statement. Older than this is a mistake,
// or a transfer that belongs to a payment already typed (D6)
export const BANK_TRANSFER_MAX_AGE_DAYS = 90;
export const BANK_REFERENCE_MAX = 64;
export const PAYMENT_NOTE_MAX = 500;

// How many uses a coupon may be allowed: a big number, but a number (the column is an integer)
export const PLAN_COUPON_MAX_USES = 1_000_000;

// The reminder emails (D10). Each series counts the days before one end: `before_end` the end of
// the trial or the paid days (access_ends_at), `grace` the end of the grace (grace_ends_at). With
// the usual 7 grace days, 7, 4 and 1 days before its end are its 1st, 4th and 7th day. Counted
// from the end, the last one still says "read only tomorrow" after Support gave more grace days,
// which move only that end (D16). The database keeps one row per email sent (0098)
export const SUBSCRIPTION_REMINDER_KINDS = ['before_end', 'grace'] as const;
export type SubscriptionReminderKind = (typeof SUBSCRIPTION_REMINDER_KINDS)[number];
export const SUBSCRIPTION_REMINDER_DAYS = {
  before_end: [7, 3, 1],
  grace: [7, 4, 1],
} as const satisfies Record<SubscriptionReminderKind, readonly number[]>;

// ---------------------------------------------------------------------------------------------
// Omnivo's days

// The first moment of a day in Omnivo's time zone, "2026-12-03" → 2026-12-02T18:00:00Z
export function platformDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+06:00`);
}

// The day an instant falls on in Omnivo's time zone
export function platformDayOf(at: Date): string {
  return todayIn(PLATFORM_TIME_ZONE, at);
}

// The day after `day`, as an ISO date. Noon UTC, so adding a day never meets a day's edge
function nextDay(day: string): string {
  const at = new Date(`${day}T12:00:00Z`);
  at.setUTCDate(at.getUTCDate() + 1);
  return at.toISOString().slice(0, 10);
}

// A coupon's days as the form shows them: both days included, in Omnivo's time zone. The table
// keeps instants, and ends_at is the first moment the coupon is not taken, so the last day is
// the day of the moment before it
export function couponDaysOf(range: { startsAt: Date | null; endsAt: Date | null }): {
  startsOn: string | null;
  lastDay: string | null;
} {
  return {
    startsOn: range.startsAt === null ? null : platformDayOf(range.startsAt),
    lastDay: range.endsAt === null ? null : platformDayOf(new Date(range.endsAt.getTime() - 1)),
  };
}

// And back: the instants to store for the form's days
export function couponRangeOf(days: { startsOn: string | null; lastDay: string | null }): {
  startsAt: Date | null;
  endsAt: Date | null;
} {
  return {
    startsAt: days.startsOn === null ? null : platformDayStart(days.startsOn),
    endsAt: days.lastDay === null ? null : platformDayStart(nextDay(days.lastDay)),
  };
}

// ---------------------------------------------------------------------------------------------
// A workspace's state, as the list's filter and pill say it (D3)
//
// subscriptionStatus() says what the workspace may do; the console also wants to tell the Free
// plan apart from paid days, because a support call about the Free plan is a sales call. A free
// plan never ends, so its status is always active.
export const CONSOLE_WORKSPACE_STATES = [
  'trialing',
  'active',
  'past_due',
  'read_only',
  'free',
] as const;
export type ConsoleWorkspaceState = (typeof CONSOLE_WORKSPACE_STATES)[number];

interface PeriodDates {
  periodKind: SubscriptionPeriodKind;
  accessEndsAt: Date | null;
  graceEndsAt: Date | null;
}

export function consoleWorkspaceState(dates: PeriodDates, now: Date): ConsoleWorkspaceState {
  if (dates.periodKind === 'free') return 'free';
  return subscriptionStatus(dates, now);
}

// ---------------------------------------------------------------------------------------------
// More trial or grace days (D5). Pure: the API reads the row under its lock, asks these, and
// writes the answer; the console asks the same to show or hide its buttons

const DAY_MS = 24 * 60 * 60 * 1000;

export type ExtendProblem =
  'console_not_in_trial' | 'console_not_in_grace' | 'console_period_waiting';

export type ExtendResult =
  { ok: true; accessEndsAt: Date; graceEndsAt: Date } | { ok: false; problem: ExtendProblem };

interface ExtendableDates extends PeriodDates {
  // A paid period waits to start when these days end (24b's next_payment_id)
  hasNextPeriod: boolean;
}

// The trial, while it runs or after it ended (in its grace, or read only). The days are added to
// the later of its end and now: a trial that ended a week ago and gets 7 days has 7 days from
// today, not none. The grace moves with it (GRACE_DAYS after the new end).
//
// Never with a paid period waiting: that period was paid to start when the trial ends (24b's B1),
// and its start is fixed in its row, so the sweep would start it on the old day and the extra
// days would be lost without a word
export function extendTrial(dates: ExtendableDates, days: number, now: Date): ExtendResult {
  if (dates.periodKind !== 'trial' || dates.accessEndsAt === null) {
    return { ok: false, problem: 'console_not_in_trial' };
  }
  if (dates.hasNextPeriod) return { ok: false, problem: 'console_period_waiting' };
  const from = Math.max(dates.accessEndsAt.getTime(), now.getTime());
  const accessEndsAt = new Date(from + days * DAY_MS);
  return {
    ok: true,
    accessEndsAt,
    graceEndsAt: new Date(accessEndsAt.getTime() + GRACE_DAYS * DAY_MS),
  };
}

// The grace, once the days ended: past due, or read only. The end of the days stays (the banner
// keeps saying the plan ended on that day); only the grace moves, from the later of its end and
// now, so a read-only workspace is past due again at once
export function extendGrace(dates: ExtendableDates, days: number, now: Date): ExtendResult {
  const status = subscriptionStatus(dates, now);
  if (
    dates.accessEndsAt === null ||
    dates.graceEndsAt === null ||
    (status !== 'past_due' && status !== 'read_only')
  ) {
    return { ok: false, problem: 'console_not_in_grace' };
  }
  if (dates.hasNextPeriod) return { ok: false, problem: 'console_period_waiting' };
  const from = Math.max(dates.graceEndsAt.getTime(), now.getTime());
  return {
    ok: true,
    accessEndsAt: dates.accessEndsAt,
    graceEndsAt: new Date(from + days * DAY_MS),
  };
}

// The form's boxes as typed: the days are a text box like every number box in the console, so
// "7" and "07" both work, and "1e1" or "7.5" never become a number
export const extendDaysInputSchema = z.object({
  days: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= CONSOLE_EXTEND_MAX_DAYS,
      errorCode('console_extend_days'),
    )
    .transform(Number),
  reason: z
    .string()
    .trim()
    .min(CONSOLE_REASON_MIN, errorCode('console_reason_short'))
    .max(CONSOLE_REASON_MAX),
  // The subscription row's version, as the page read it: two people giving days at once would
  // otherwise both add theirs to the same old end
  version: versionSchema,
});
export type ExtendDaysInput = z.output<typeof extendDaysInputSchema>;
export type ExtendDaysFormValues = z.input<typeof extendDaysInputSchema>;

// ---------------------------------------------------------------------------------------------
// The workspaces (D3, D4)

const personRefSchema = z.object({ id: z.uuid(), fullName: z.string() });

export const consoleWorkspaceRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  // The workspace's address in the app (rahman.omnivo.app): what an owner says on the phone
  subdomain: z.string(),
});
export type ConsoleWorkspaceRef = z.infer<typeof consoleWorkspaceRefSchema>;

const planRefSchema = z.object({ code: z.string(), name: localizedTextSchema });

// Newest first, paged. The search finds a part of the name, the subdomain or an owner's email:
// what a person who calls support says first
export const consoleWorkspaceQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  state: z.enum(CONSOLE_WORKSPACE_STATES).optional(),
});
export type ConsoleWorkspaceQuery = z.input<typeof consoleWorkspaceQuerySchema>;

export const consoleWorkspaceRowSchema = consoleWorkspaceRefSchema.extend({
  createdAt: z.iso.datetime(),
  // The first owner (the one who signed up, unless that person left), and how many there are
  owner: z.object({ fullName: z.string(), email: z.string() }).nullable(),
  ownerCount: z.number().int().min(0),
  state: z.enum(CONSOLE_WORKSPACE_STATES),
  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
  plan: planRefSchema.nullable(),
  interval: z.enum(PLAN_INTERVALS).nullable(),
  accessEndsAt: z.iso.datetime().nullable(),
  graceEndsAt: z.iso.datetime().nullable(),
  // When the paid period that waits starts, or null. While one waits, accessEndsAt is already its
  // end (24b, decision 52), so the days running now end here
  nextPeriodStartsAt: z.iso.datetime().nullable(),
});
export type ConsoleWorkspaceRow = z.infer<typeof consoleWorkspaceRowSchema>;

export const consoleWorkspacePageSchema = pageOf(consoleWorkspaceRowSchema);
export type ConsoleWorkspacePage = z.infer<typeof consoleWorkspacePageSchema>;

// Step 29e (F1): the template given to the workspace, and the one its shop draws. The design
// is one column of storefront_settings, read through a SECURITY DEFINER function like the usage
// (29e.2), so the console still reads nothing else of the shop
const consoleDesignGrantSchema = z.object({
  // A grant row of a design this console does not know (written by a newer version) is left out
  // by the API; the enum stays strict, so the card never shows an id it has no words for
  design: z.enum(SHOP_DESIGN_IDS),
  grantedAt: z.iso.datetime(),
  // null = the person left the team, or a migration wrote the row
  grantedBy: personRefSchema.nullable(),
});

export const consoleWorkspaceDesignsSchema = z
  .object({
    // null = the workspace has not set its shop up yet, so it draws nothing. Unknown = Classic, as
    // the shop itself reads it (shopDesignIdOf). .catch inside .nullable: null is kept as null
    shop: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT).nullable(),
    // Who gave the template, and when. Empty = Classic, which needs no row. The last one counts:
    // a workspace from before step 42 may have more
    granted: z.array(consoleDesignGrantSchema),
  })
  // An API from before 29e answers without it: no shop known, nothing granted. The card then
  // offers to grant, and the API of the same deploy answers the grant
  .default({ shop: null, granted: [] });
export type ConsoleWorkspaceDesigns = z.output<typeof consoleWorkspaceDesignsSchema>;

export const consoleWorkspaceSchema = consoleWorkspaceRefSchema.extend({
  createdAt: z.iso.datetime(),
  // The workspace's own day: when the reminders go, and how its invoice limit counts a month
  timeZone: z.string(),
  // Every owner, oldest first. Users sign up with an email and have no phone of their own; the
  // company's phone is the workspace's data, which the console does not read
  owners: z.array(
    z.object({
      userId: z.uuid(),
      fullName: z.string(),
      email: z.string(),
      // Step 31b: the delete button shows only for a workspace whose one owner never confirmed the
      // email (R2). true when an older API leaves it out: then no button the API would refuse
      emailConfirmed: z.boolean().default(true),
    }),
  ),
  subscription: z.object({
    periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
    status: z.enum(SUBSCRIPTION_STATUSES),
    state: z.enum(CONSOLE_WORKSPACE_STATES),
    plan: planRefSchema.nullable(),
    // "on release 4": the prices it bought at. null in the trial
    release: z.number().int().min(1).nullable(),
    interval: z.enum(PLAN_INTERVALS).nullable(),
    periodStartedAt: z.iso.datetime(),
    accessEndsAt: z.iso.datetime().nullable(),
    graceEndsAt: z.iso.datetime().nullable(),
    chosenPlanCode: z.string().nullable(),
    addons: z.array(
      z.object({
        code: z.string(),
        type: z.enum(['addon', 'module']),
        name: localizedTextSchema,
        quantity: z.number().int().min(1),
      }),
    ),
    entitlements: workspaceEntitlementsSchema,
    nextPeriod: z
      .object({
        plan: planRefSchema,
        interval: z.enum(PLAN_INTERVALS),
        startsAt: z.iso.datetime(),
      })
      .nullable(),
    // The console's buttons, from extendTrial() and extendGrace() at the server's clock
    canExtendTrial: z.boolean(),
    canExtendGrace: z.boolean(),
    updatedAt: z.iso.datetime(),
    // The staff member who changed it last; null when the system did (a payment, a sweep)
    updatedBy: personRefSchema.nullable(),
    version: z.number().int(),
  }),
  usage: billingUsageSchema,
  // Step 29e (F1): the "Shop designs" card
  designs: consoleWorkspaceDesignsSchema,
  // Step 41 (41.5): the open warning of the unused-workspace cleanup, or null. A default, so an
  // older API's answer still parses
  deletionNotice: z
    .object({
      warnedAt: z.iso.datetime(),
      deletesAt: z.iso.datetime(),
      lastActiveAt: z.iso.datetime(),
    })
    .nullable()
    .default(null),
  serverTime: z.iso.datetime(),
});
export type ConsoleWorkspace = z.infer<typeof consoleWorkspaceSchema>;

const workspaceParamsSchema = z.object({ tenantId: z.uuid() });

// ---------------------------------------------------------------------------------------------
// A bank transfer typed in by Finance (D6)

// Taka to the paisa, above zero
const MONEY_INPUT = /^\d{1,13}(?:\.\d{1,2})?$/;

// A "Talk to us" plan has no price in the release, so Finance types the price agreed for one
// period (before a coupon). Every other plan takes its release price, and this stays empty: two
// prices for one plan would let a typo undercharge. '' = none
const customPriceSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || (MONEY_INPUT.test(value) && !/^0+(?:\.0+)?$/.test(value)),
    errorCode('console_custom_price_format'),
  )
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .default(null);

export const bankTransferChoiceSchema = billingChoiceSchema.extend({
  customPrice: customPriceSchema,
});
export type BankTransferChoice = z.output<typeof bankTransferChoiceSchema>;

export const recordBankTransferInputSchema = bankTransferChoiceSchema.extend({
  // The total Finance saw in the quote. As at checkout, a total that changed since is refused
  // (billing_quote_changed): a release or a coupon's last use could change it between the two
  total: z.string().regex(/^\d{1,15}(?:\.\d{1,4})?$/, errorCode('money_format')),
  // The day the money shows on Omnivo's bank statement. Not after today, and not more than
  // BANK_TRANSFER_MAX_AGE_DAYS before it (console_received_on_range, checked by the API: it knows
  // today)
  receivedOn: z.iso.date(),
  // The bank's own reference for the transfer, so the statement and the payment can be matched
  bankReference: z.string().trim().min(3).max(BANK_REFERENCE_MAX),
  // Only the team reads it: it is the payment's first note, never on the receipt
  note: z
    .string()
    .trim()
    .max(PAYMENT_NOTE_MAX)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null),
});
export type RecordBankTransferInput = z.output<typeof recordBankTransferInputSchema>;
export type BankTransferFormValues = z.input<typeof recordBankTransferInputSchema>;

// ---------------------------------------------------------------------------------------------
// The payments (D7, D8)

export const paymentNoteSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  createdAt: z.iso.datetime(),
  // null once that person's account is gone
  by: personRefSchema.nullable(),
});
export type PaymentNote = z.infer<typeof paymentNoteSchema>;

// A note is never changed or deleted: a wrong one is put right by the next note, like a payment
// is put right outside Omnivo (no refunds in Omnivo, 24b's B9)
export const addPaymentNoteInputSchema = z.object({
  text: z.string().trim().min(3).max(PAYMENT_NOTE_MAX),
});
export type AddPaymentNoteInput = z.output<typeof addPaymentNoteInputSchema>;

// The member's view of a payment (subscriptionPaymentSchema), with what only the team sees
export const consolePaymentSchema = subscriptionPaymentSchema.extend({
  workspace: consoleWorkspaceRefSchema,
  // The gateway's own facts, to find the payment on SSLCommerz's panel. null on a bank transfer
  // and on a payment of ৳0
  gateway: z
    .object({
      tranId: z.string(),
      valId: z.string().nullable(),
      bankTranId: z.string().nullable(),
      // What SSLCommerz pays out to Omnivo, and its fee (total − that), once paid
      storeAmount: z.string().nullable(),
      fee: z.string().nullable(),
    })
    .nullable(),
  // Only on a bank transfer
  bankTransfer: z
    .object({
      receivedOn: z.iso.date(),
      reference: z.string(),
      recordedBy: personRefSchema.nullable(),
    })
    .nullable(),
  // Oldest first. Never shown to the workspace
  notes: z.array(paymentNoteSchema),
});
export type ConsolePayment = z.infer<typeof consolePaymentSchema>;

export const consolePaymentRowSchema = z.object({
  id: z.uuid(),
  workspace: consoleWorkspaceRefSchema,
  status: z.enum(SUBSCRIPTION_PAYMENT_STATUSES),
  kind: subscriptionPaymentSchema.shape.kind,
  method: z.enum(SUBSCRIPTION_PAYMENT_METHODS),
  plan: planRefSchema,
  interval: z.enum(PLAN_INTERVALS),
  total: z.string(),
  receiptNo: z.string().nullable(),
  paidAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type ConsolePaymentRow = z.infer<typeof consolePaymentRowSchema>;

export const consolePaymentPageSchema = pageOf(consolePaymentRowSchema);
export type ConsolePaymentPage = z.infer<typeof consolePaymentPageSchema>;

// The filters the list and its totals share. The days are the day a payment was made, in Omnivo's
// time zone, both included: a payment is paid minutes after it is started, so the list and the
// totals never need two kinds of date
const paymentFiltersSchema = z.object({
  method: z.enum(SUBSCRIPTION_PAYMENT_METHODS).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  // A receipt number, a transaction id, or a part of a workspace's name or subdomain
  search: z.string().trim().max(64).optional(),
  // One workspace's payments (its page in the console)
  tenantId: z.uuid().optional(),
});

function datesInOrder(input: { from?: string | undefined; to?: string | undefined }): boolean {
  return input.from === undefined || input.to === undefined || input.from <= input.to;
}

export const consolePaymentQuerySchema = pageQuerySchema
  .extend(paymentFiltersSchema.shape)
  .extend({ status: z.enum(SUBSCRIPTION_PAYMENT_STATUSES).optional() })
  .refine(datesInOrder, { path: ['to'], message: errorCode('console_dates_order') });
export type ConsolePaymentQuery = z.input<typeof consolePaymentQuerySchema>;

// The KPI strip over the list (D8): the paid payments the filters keep. Its own route, because
// a page of the list never counts the whole list (pagination.ts)
export const consolePaymentSummaryQuerySchema = paymentFiltersSchema.refine(datesInOrder, {
  path: ['to'],
  message: errorCode('console_dates_order'),
});
export type ConsolePaymentSummaryQuery = z.input<typeof consolePaymentSummaryQuerySchema>;

export const consolePaymentSummarySchema = z.object({
  paidTotal: z.string(),
  paidCount: z.number().int().min(0),
  // Every method, in SUBSCRIPTION_PAYMENT_METHODS' order, with 0 when none was paid that way
  byMethod: z.array(
    z.object({
      method: z.enum(SUBSCRIPTION_PAYMENT_METHODS),
      total: z.string(),
      count: z.number().int().min(0),
    }),
  ),
});
export type ConsolePaymentSummary = z.infer<typeof consolePaymentSummarySchema>;

const paymentParamsSchema = z.object({ paymentId: z.uuid() });

// ---------------------------------------------------------------------------------------------
// The coupons (D9)

// What the list's pill says, worked out by the API from the dates, the uses and the archive:
// - scheduled: its first day is later (brand)
// - active: a checkout takes it now (good)
// - ended: its last day passed, or every use is taken (neutral)
// - archived: the team took it away (neutral)
export const PLAN_COUPON_STATUSES = ['active', 'scheduled', 'ended', 'archived'] as const;
export type PlanCouponStatus = (typeof PLAN_COUPON_STATUSES)[number];

export function planCouponStatus(
  coupon: {
    archivedAt: Date | null;
    startsAt: Date | null;
    endsAt: Date | null;
    maxUses: number | null;
    uses: number;
  },
  now: Date,
): PlanCouponStatus {
  if (coupon.archivedAt !== null) return 'archived';
  const at = now.getTime();
  if (coupon.endsAt !== null && at >= coupon.endsAt.getTime()) return 'ended';
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) return 'ended';
  if (coupon.startsAt !== null && at < coupon.startsAt.getTime()) return 'scheduled';
  return 'active';
}

export const PLAN_COUPON_VIEWS = ['current', 'archived'] as const;
export type PlanCouponView = (typeof PLAN_COUPON_VIEWS)[number];

export const planCouponQuerySchema = pageQuerySchema.extend({
  // Part of the code: "LAUN" finds LAUNCH50. Upper-cased like the code itself
  search: z.string().trim().toUpperCase().max(20).optional(),
  view: z.enum(PLAN_COUPON_VIEWS).default('current'),
});
export type PlanCouponQuery = z.input<typeof planCouponQuerySchema>;

export const planCouponSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  kind: z.enum(PLAN_COUPON_KINDS),
  // A whole percent ("20") or taka ("500.00")
  value: z.string(),
  duration: z.enum(PLAN_COUPON_DURATIONS),
  // first_months only
  months: z.number().int().min(1).nullable(),
  // Empty = every plan
  planCodes: z.array(z.string()),
  // Both days included, in Omnivo's time zone (couponDaysOf)
  startsOn: z.iso.date().nullable(),
  lastDay: z.iso.date().nullable(),
  maxUses: z.number().int().min(1).nullable(),
  // Paid payments that took it
  uses: z.number().int().min(0),
  // A payment has named it, even one that was never paid: its code, kind, value and duration can
  // no longer change, because that payment and its receipt say them (plan_coupon_locked)
  locked: z.boolean(),
  status: z.enum(PLAN_COUPON_STATUSES),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PlanCoupon = z.infer<typeof planCouponSchema>;

export const planCouponPageSchema = pageOf(planCouponSchema);
export type PlanCouponPage = z.infer<typeof planCouponPageSchema>;

// '' = as many uses as come (null). Digits only, so "1e3" or "12.5" never become a number
const maxUsesSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === '' ||
      (/^\d{1,7}$/.test(value) && Number(value) >= 1 && Number(value) <= PLAN_COUPON_MAX_USES),
    errorCode('plan_coupon_max_uses'),
  )
  .transform((value) => (value === '' ? null : Number(value)));

// The form's boxes as typed: the value and the months are text boxes, checked for the kind and
// the duration by the rules below
const planCouponFieldsSchema = z.object({
  code: planCouponCodeSchema,
  kind: z.enum(PLAN_COUPON_KINDS),
  value: z.string().trim(),
  duration: z.enum(PLAN_COUPON_DURATIONS),
  months: z.string().trim(),
  planCodes: z.array(planCodeSchema).max(20),
  startsOn: optionalDateSchema,
  lastDay: optionalDateSchema,
  maxUses: maxUsesSchema,
});
type PlanCouponFields = z.output<typeof planCouponFieldsSchema>;

function planCouponRules(input: PlanCouponFields, ctx: z.RefinementCtx<PlanCouponFields>) {
  // A whole percent from 1 to 100 (the table's check): 100 makes a period free, for a partner
  if (input.kind === 'percent' && !/^(?:[1-9]\d?|100)$/.test(input.value)) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: errorCode('plan_coupon_percent') });
  }
  if (
    input.kind === 'amount' &&
    (!MONEY_INPUT.test(input.value) || /^0+(?:\.0+)?$/.test(input.value))
  ) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: errorCode('plan_coupon_amount') });
  }
  // The months go with first_months only; for first_payment the box is hidden and ignored
  if (
    input.duration === 'first_months' &&
    !(
      /^\d{1,2}$/.test(input.months) &&
      Number(input.months) >= 1 &&
      Number(input.months) <= PLAN_COUPON_MAX_MONTHS
    )
  ) {
    ctx.addIssue({ code: 'custom', path: ['months'], message: errorCode('plan_coupon_months') });
  }
  if (new Set(input.planCodes).size !== input.planCodes.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['planCodes'],
      message: errorCode('plan_coupon_plan_twice'),
    });
  }
  // Both days are included, so the same date twice is a coupon for that one day
  if (input.startsOn !== null && input.lastDay !== null && input.lastDay < input.startsOn) {
    ctx.addIssue({ code: 'custom', path: ['lastDay'], message: errorCode('plan_coupon_dates') });
  }
}

// The checked boxes as the API saves them: the months a number, or null for first_payment
function asPlanCoupon<T extends PlanCouponFields>(input: T) {
  const { months, ...rest } = input;
  return { ...rest, months: input.duration === 'first_months' ? Number(months) : null };
}

export const createPlanCouponInputSchema = planCouponFieldsSchema
  .superRefine(planCouponRules)
  .transform(asPlanCoupon);
export type CreatePlanCouponInput = z.output<typeof createPlanCouponInputSchema>;

export const updatePlanCouponInputSchema = planCouponFieldsSchema
  .extend({ version: versionSchema })
  .superRefine(planCouponRules)
  .transform(asPlanCoupon);
export type UpdatePlanCouponInput = z.output<typeof updatePlanCouponInputSchema>;
export type PlanCouponFormValues = z.input<typeof createPlanCouponInputSchema>;

export const planCouponVersionInputSchema = z.object({ version: versionSchema });

// What a payment's receipt says about its coupon
interface PlanCouponTerms {
  code: string;
  kind: PlanCouponKind;
  // "20" and "20.0000" are the same value: the table keeps 4 decimals, the form none
  value: string;
  duration: PlanCouponDuration;
  months: number | null;
}

// Whether a change touches what a payment's receipt says, which stays as it is once a payment
// named the coupon (D9). The rest (days, uses, plans) only changes who may take it from now on
export function planCouponLockedChange(saved: PlanCouponTerms, input: PlanCouponTerms): boolean {
  return (
    saved.code !== input.code ||
    saved.kind !== input.kind ||
    compareMoney(saved.value, input.value) !== 0 ||
    saved.duration !== input.duration ||
    saved.months !== input.months
  );
}

const couponParamsSchema = z.object({ id: z.uuid() });

// Step 42: the one template of a workspace. Why goes into the platform's log, as with more days
export const assignDesignInputSchema = z.object({
  design: z.enum(SHOP_DESIGN_IDS),
  reason: z
    .string()
    .trim()
    .min(CONSOLE_REASON_MIN, errorCode('console_reason_short'))
    .max(CONSOLE_REASON_MAX),
});
export type AssignDesignInput = z.output<typeof assignDesignInputSchema>;
export type AssignDesignFormValues = z.input<typeof assignDesignInputSchema>;

// The Templates page: every workspace with its template, newest first
export const consoleDesignQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  design: z.enum(SHOP_DESIGN_IDS).optional(),
});

export const CONSOLE_SHOP_STATES = ['not_set_up', 'not_open', 'open'] as const;
export type ConsoleShopState = (typeof CONSOLE_SHOP_STATES)[number];

export const consoleDesignRowSchema = consoleWorkspaceRefSchema.extend({
  // What the shop draws, or what it starts with when it is set up. Unknown = Classic
  design: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT),
  shop: z.enum(CONSOLE_SHOP_STATES),
});
export type ConsoleDesignRow = z.infer<typeof consoleDesignRowSchema>;

export const consoleDesignPageSchema = pageOf(consoleDesignRowSchema).extend({
  // How many workspaces have each template, whatever the filters: the cards above the list
  counts: z.object({
    classic: z.number().int().min(0),
    bento: z.number().int().min(0),
  } satisfies Record<(typeof SHOP_DESIGN_IDS)[number], z.ZodType>),
});
export type ConsoleDesignPage = z.infer<typeof consoleDesignPageSchema>;

// ---------------------------------------------------------------------------------------------
// The routes. All staff routes: the StaffGuard checks the staffPermission of each

export const consoleWorkspaceRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/workspaces',
    summary: 'Every workspace with its owner and plan, newest first',
    auth: 'staff',
    staffPermission: 'platform.workspaces.read',
    status: 200,
    query: consoleWorkspaceQuerySchema,
    response: consoleWorkspacePageSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/admin/workspaces/:tenantId',
    summary: 'One workspace: its owners, its plan and how much of each limit it uses',
    auth: 'staff',
    staffPermission: 'platform.workspaces.read',
    status: 200,
    params: workspaceParamsSchema,
    response: consoleWorkspaceSchema,
  }),
  // The platform's audit log for one workspace, for everyone who reads the workspace: Support
  // has no platform.audit.read, and still needs to see who gave days last week
  history: defineRoute({
    method: 'GET',
    path: '/admin/workspaces/:tenantId/history',
    summary: 'What the Omnivo team did to one workspace, newest first',
    auth: 'staff',
    staffPermission: 'platform.workspaces.read',
    status: 200,
    params: workspaceParamsSchema,
    query: pageQuerySchema,
    response: platformAuditPageSchema,
  }),
  extendTrial: defineRoute({
    method: 'POST',
    path: '/admin/workspaces/:tenantId/extend-trial',
    summary: 'Give a workspace more trial days',
    auth: 'staff',
    staffPermission: 'platform.workspaces.extend',
    status: 200,
    params: workspaceParamsSchema,
    body: extendDaysInputSchema,
    response: consoleWorkspaceSchema,
  }),
  extendGrace: defineRoute({
    method: 'POST',
    path: '/admin/workspaces/:tenantId/extend-grace',
    summary: 'Give a workspace whose plan ended more grace days',
    auth: 'staff',
    staffPermission: 'platform.workspaces.extend',
    status: 200,
    params: workspaceParamsSchema,
    body: extendDaysInputSchema,
    response: consoleWorkspaceSchema,
  }),
  bankTransferQuote: defineRoute({
    method: 'POST',
    path: '/admin/workspaces/:tenantId/bank-transfers/quote',
    summary: 'What a bank transfer for a plan must be, by the same rules as the checkout',
    auth: 'staff',
    staffPermission: 'platform.payments.record',
    status: 200,
    params: workspaceParamsSchema,
    body: bankTransferChoiceSchema,
    response: billingQuoteSchema,
  }),
  recordBankTransfer: defineRoute({
    method: 'POST',
    path: '/admin/workspaces/:tenantId/bank-transfers',
    summary: 'Type in a bank transfer that arrived: the payment is paid and the plan moves',
    auth: 'staff',
    staffPermission: 'platform.payments.record',
    status: 201,
    params: workspaceParamsSchema,
    body: recordBankTransferInputSchema,
    response: consolePaymentSchema,
  }),
};

export const consolePaymentRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/payments',
    summary: "Every workspace's payments for its plan, newest first",
    auth: 'staff',
    staffPermission: 'platform.payments.read',
    status: 200,
    query: consolePaymentQuerySchema,
    response: consolePaymentPageSchema,
  }),
  // Not under /admin/payments/: its last part would read as a payment's id
  summary: defineRoute({
    method: 'GET',
    path: '/admin/payment-summary',
    summary: 'The paid payments the filters keep: their total and count, by method',
    auth: 'staff',
    staffPermission: 'platform.payments.read',
    status: 200,
    query: consolePaymentSummaryQuerySchema,
    response: consolePaymentSummarySchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/admin/payments/:paymentId',
    summary: 'One payment with the gateway’s facts, its bank transfer and its notes',
    auth: 'staff',
    staffPermission: 'platform.payments.read',
    status: 200,
    params: paymentParamsSchema,
    response: consolePaymentSchema,
  }),
  // The settle of 24b again, for a payment still started. It only asks the gateway what is true,
  // so whoever reads the payments may ask it (D8)
  check: defineRoute({
    method: 'POST',
    path: '/admin/payments/:paymentId/check',
    summary: 'Ask SSLCommerz again about a payment that is still started',
    auth: 'staff',
    staffPermission: 'platform.payments.read',
    status: 200,
    params: paymentParamsSchema,
    response: consolePaymentSchema,
  }),
  addNote: defineRoute({
    method: 'POST',
    path: '/admin/payments/:paymentId/notes',
    summary: 'Add a note to a payment, like a refund made from the bank',
    auth: 'staff',
    staffPermission: 'platform.payments.record',
    status: 201,
    params: paymentParamsSchema,
    body: addPaymentNoteInputSchema,
    response: consolePaymentSchema,
  }),
};

export const consoleCouponRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/coupons',
    summary: "The platform's coupons, newest first, with how many paid payments took each",
    auth: 'staff',
    staffPermission: 'platform.coupons.read',
    status: 200,
    query: planCouponQuerySchema,
    response: planCouponPageSchema,
  }),
  create: defineRoute({
    method: 'POST',
    path: '/admin/coupons',
    summary: 'Make a coupon the checkout takes from its first day',
    auth: 'staff',
    staffPermission: 'platform.coupons.manage',
    status: 201,
    body: createPlanCouponInputSchema,
    response: planCouponSchema,
  }),
  update: defineRoute({
    method: 'PUT',
    path: '/admin/coupons/:id',
    summary: 'Change a coupon; what it takes off only while no payment has named it',
    auth: 'staff',
    staffPermission: 'platform.coupons.manage',
    status: 200,
    params: couponParamsSchema,
    body: updatePlanCouponInputSchema,
    response: planCouponSchema,
  }),
  archive: defineRoute({
    method: 'POST',
    path: '/admin/coupons/:id/archive',
    summary: 'Take a coupon away: the checkout no longer knows its code',
    auth: 'staff',
    staffPermission: 'platform.coupons.manage',
    status: 200,
    params: couponParamsSchema,
    body: planCouponVersionInputSchema,
    response: planCouponSchema,
  }),
  restore: defineRoute({
    method: 'POST',
    path: '/admin/coupons/:id/restore',
    summary: 'Give an archived coupon back to the checkout',
    auth: 'staff',
    staffPermission: 'platform.coupons.manage',
    status: 200,
    params: couponParamsSchema,
    body: planCouponVersionInputSchema,
    response: planCouponSchema,
  }),
};

// Step 42: a shop's template is the super admin's to pick, and nobody else's. The change is live at
// once: the shop draws the new template within a minute and keeps all of its data and its colors.
// Giving the template the workspace has already changes nothing and writes no audit row
export const consoleDesignRoutes = {
  listDesigns: defineRoute({
    method: 'GET',
    path: '/admin/designs',
    summary: "Every workspace with its shop's template, newest first",
    auth: 'staff',
    staffPermission: 'platform.designs.manage',
    status: 200,
    query: consoleDesignQuerySchema,
    response: consoleDesignPageSchema,
  }),
  assignDesign: defineRoute({
    method: 'POST',
    path: '/admin/workspaces/:tenantId/design',
    summary: "Give a workspace's shop its template; its data and colors stay",
    auth: 'staff',
    staffPermission: 'platform.designs.manage',
    status: 200,
    params: workspaceParamsSchema,
    body: assignDesignInputSchema,
    response: consoleWorkspaceSchema,
  }),
};
