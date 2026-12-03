import {
  Alert02Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardIcon,
  CreditCardNotAcceptIcon,
  HourglassIcon,
  Loading03Icon,
  MinusSignCircleIcon,
  Pdf01Icon,
  Unlink04Icon,
  WifiDisconnected02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  routes,
  type SubscriptionPayment,
  type SubscriptionPaymentStatus,
  type SubscriptionStatus,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  Pill,
  type PillTone,
  SectionHeader,
} from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError, call } from '../lib/api';
import {
  billingPaymentQuery,
  billingPaymentsQuery,
  billingUsageQuery,
  localizedIn,
  RECEIPT_POLL_MS,
  RECEIPT_POLLS,
  receiptPending,
  RETURN_POLL_MS,
  RETURN_POLLS,
  returnNoticeOf,
  startsLater,
} from '../lib/billing';
import { useCan } from '../lib/permissions';
import { planQuery, usePlanView } from '../lib/plan';
import {
  FEATURE_WORDS,
  LIMIT_WORDS,
  moneyDecimals,
  planDay,
  type PlanView,
  statusIn,
} from '../lib/plan-rules';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 24c (decision C1): Plan and billing. The plan the workspace has, what it gives, how much of
// each limit is used, and every payment with its receipt. Back from the gateway the address is
// /billing?payment=<id>, and a notice at the top says how that payment went (C5). Only for
// core.billing.manage: the menu hides the link without it, and the API answers 403 to its routes.

// The status pill of the plan, from the dates (statusIn), never from a stored word
const STATUS_PILLS = {
  trialing: { tone: 'brand', icon: Clock01Icon },
  active: { tone: 'good', icon: CheckmarkCircle02Icon },
  past_due: { tone: 'warn', icon: HourglassIcon },
  read_only: { tone: 'crit', icon: Alert02Icon },
} as const satisfies Record<SubscriptionStatus, { tone: PillTone; icon: IconSvgElement }>;

// Decision C16: work in progress is brand; the ends that need nobody's action are neutral. A failed
// card is not crit: it is an ordinary day for a payment page, and nothing in Omnivo is broken
const PAYMENT_PILLS = {
  started: { tone: 'brand', icon: Clock01Icon },
  paid: { tone: 'good', icon: CheckmarkCircle02Icon },
  failed: { tone: 'neutral', icon: CreditCardNotAcceptIcon },
  cancelled: { tone: 'neutral', icon: CancelCircleIcon },
  expired: { tone: 'neutral', icon: HourglassIcon },
  not_opened: { tone: 'neutral', icon: Unlink04Icon },
} as const satisfies Record<SubscriptionPaymentStatus, { tone: PillTone; icon: IconSvgElement }>;

export function BillingPage() {
  const { t } = useLocale();
  const online = useOnline();
  const { payment } = useSearch({ strict: false });
  const plan = usePlanView();
  const status = statusIn(plan);

  // Everything here is on the server, and the plans page needs it too; offline the page says so
  // instead of showing a kept plan with no way to act on it (the banner still shows the kept one)
  if (!online) {
    return (
      <div className="grid gap-5">
        <PageHeader title={t('billing.title')} description={t('billing.description')} />
        <Card>
          <EmptyState
            icon={WifiDisconnected02Icon}
            title={t('sync.needsConnectionTitle')}
            description={t('billing.needsConnection')}
          />
        </Card>
      </div>
    );
  }

  // The trial and the Free plan choose one; a paid plan changes or pays ahead
  const choose = (plan?.plan.plan ?? null) === null || plan?.plan.periodKind === 'free';
  return (
    <div className="grid gap-5">
      <PageHeader
        title={t('billing.title')}
        description={t('billing.description')}
        actions={
          <Link
            to="/billing/plans"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control bg-brand px-4 text-body font-medium whitespace-nowrap text-brand-ink shadow-sm transition-colors duration-150 hover:bg-brand-hover"
          >
            <HugeiconsIcon icon={CreditCardIcon} size={17} strokeWidth={1.5} />
            {choose
              ? t('billing.current.choosePlan')
              : status === 'past_due' || status === 'read_only'
                ? t('billing.current.renew')
                : t('billing.current.changePlan')}
          </Link>
        }
      />
      {payment !== undefined && <PaymentReturn paymentId={payment} />}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <CurrentPlanCard plan={plan} />
        <UsageCard />
      </div>
      <Payments />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Back from the gateway (decision C5)

function PaymentReturn({ paymentId }: { paymentId: string }) {
  const { t, errorText } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const canPay = useCan()('core.billing.manage');
  const options = billingPaymentQuery(tenantId, paymentId);
  const query = useQuery({
    ...options,
    // While the gateway has not told us, read it again every 4 seconds, 15 times (a minute)
    refetchInterval: (current) =>
      current.state.data?.status === 'started' && current.state.dataUpdateCount < RETURN_POLLS
        ? RETURN_POLL_MS
        : false,
  });
  // Ask the gateway itself (24b's check). Its answer is the payment, so it replaces the cached one
  const check = useMutation({
    mutationFn: () => call(routes.billingPayments.check, { params: { paymentId } }),
    onSuccess: (fresh) => {
      queryClient.setQueryData(options.queryKey, fresh);
    },
  });
  const { mutate: checkNow } = check;

  // Once, the first time the payment is seen still started: a browser often comes back before the
  // gateway's notice, and the check usually settles it at once. A ref, not state: a second render
  // must not ask again, and asking must not render again
  const asked = useRef(false);
  const status = query.data?.status;
  useEffect(() => {
    if (status !== 'started' || asked.current) return;
    asked.current = true;
    checkNow();
  }, [status, checkNow]);

  // Paid: the plan, the usage and the payments changed (the banner too). One invalidate refreshes
  // them all (C12: the plan is asked again after a payment), and keepPlan keeps the new answer
  useEffect(() => {
    if (status === 'paid') void queryClient.invalidateQueries({ queryKey: ['billing', tenantId] });
  }, [status, queryClient, tenantId]);

  if (query.isError) {
    // 404: another workspace's payment, or an id typed by hand. Anything else says what went wrong
    const { error } = query;
    const code = error instanceof ApiRequestError ? error.code : 'unknown_error';
    return (
      <DocumentNotice tone="warn" icon={Alert02Icon}>
        {code === 'not_found' ? t('billing.returned.notFound') : errorText(code)}
      </DocumentNotice>
    );
  }
  if (!query.data) return null;

  const notice = returnNoticeOf(query.data);
  if (notice.kind === 'paid') {
    return (
      <DocumentNotice tone="neutral" icon={CheckmarkCircle02Icon}>
        {notice.receipt === null
          ? t('billing.returned.paidNoReceipt')
          : t('billing.returned.paid', { number: notice.receipt })}
      </DocumentNotice>
    );
  }
  if (notice.kind === 'waiting') {
    // How many answers came so far: the count the refetchInterval above stops at
    const answers = queryClient.getQueryState(options.queryKey)?.dataUpdateCount ?? 0;
    const polling = check.isPending || answers < RETURN_POLLS;
    return polling ? (
      <div role="status">
        <DocumentNotice tone="neutral" icon={Loading03Icon}>
          {t('billing.returned.checking')}
        </DocumentNotice>
      </div>
    ) : (
      <DocumentNotice
        tone="neutral"
        icon={Clock01Icon}
        action={
          <button
            type="button"
            className="font-medium text-brand underline-offset-3 hover:underline"
            onClick={() => {
              checkNow();
            }}
          >
            {t('billing.returned.checkAgain')}
          </button>
        }
      >
        {t('billing.returned.stillWaiting')}
      </DocumentNotice>
    );
  }
  return (
    <DocumentNotice
      tone="warn"
      icon={PAYMENT_PILLS[notice.status].icon}
      action={
        canPay && (
          <Link
            to="/billing/plans"
            search={{ from: paymentId }}
            className="font-medium underline-offset-3 hover:underline"
          >
            {t('billing.returned.tryAgain')}
          </Link>
        )
      }
    >
      {t(`billing.returned.${notice.status}`)}
    </DocumentNotice>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan

function CurrentPlanCard({ plan }: { plan: PlanView | null }) {
  const { t, format, language } = useLocale();
  const timeZone = useTimeZone();
  const tenantId = useTenantId();
  // Step 24c.6: the shell's own query (the same key, so no second request), read here only to
  // tell "still on its way" from "failed". Without it a failed answer on a device that keeps no
  // copy said "Reading your plan…" for ever
  const live = useQuery({ ...planQuery(tenantId), enabled: tenantId !== '' });
  const day = (iso: string) => format.date(planDay(iso, timeZone));
  if (plan === null) {
    return (
      <Card>
        <CardHeader title={t('billing.current.title')} />
        {live.isError ? (
          <p className="px-5 pt-3 pb-5 text-body-sm text-crit">{t('billing.current.loadFailed')}</p>
        ) : (
          <p role="status" className="px-5 pt-3 pb-5 text-body-sm text-ink-3">
            {t('billing.current.loading')}
          </p>
        )}
      </Card>
    );
  }
  const { plan: answer } = plan;
  const status = statusIn(plan) ?? answer.status;
  const pill = STATUS_PILLS[status];
  const name =
    answer.plan === null ? t('billing.current.trial') : localizedIn(answer.plan.name, language);
  const { accessEndsAt, graceEndsAt, nextPeriod } = answer;
  // Step 24c.5: when a paid period waits, the days running now end when it starts. accessEndsAt is
  // the end of the waiting period by then (24b decision 52), so a trial would say it ends a month
  // late, after the plan that follows it has begun
  const runningEndsAt = nextPeriod?.startsAt ?? accessEndsAt;

  // One sentence for the dates, by the status worked out now (the banner's own rule)
  let until: string;
  if (status === 'read_only') {
    until = t('billing.current.readOnly', {
      date: day(graceEndsAt ?? accessEndsAt ?? answer.serverTime),
    });
  } else if (status === 'past_due' && accessEndsAt !== null && graceEndsAt !== null) {
    until = t('billing.current.ended', { date: day(accessEndsAt), readOnlyDate: day(graceEndsAt) });
  } else if (runningEndsAt === null) {
    until = t('billing.current.free');
  } else if (answer.periodKind === 'trial') {
    until = t('billing.current.trialEnds', { date: day(runningEndsAt) });
  } else {
    until = t('billing.current.paidUntil', { date: day(runningEndsAt) });
  }

  return (
    <Card>
      <CardHeader
        title={t('billing.current.title')}
        actions={
          <Pill tone={pill.tone} icon={pill.icon}>
            {t(`billing.statuses.${status}`)}
          </Pill>
        }
      />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <div className="grid gap-1">
          <p className="text-kpi font-semibold tracking-[-0.03em]">{name}</p>
          {answer.interval !== null && (
            <p className="text-label text-ink-3">{t(`billing.intervals.${answer.interval}`)}</p>
          )}
          <p className="text-body-sm text-ink-2">
            {answer.periodKind === 'trial' && status === 'trialing'
              ? `${t('billing.current.trialBody')} ${until}`
              : until}
          </p>
          {/* Decision C8: a paid period waits to start, so nobody is asked to pay twice */}
          {nextPeriod !== null && (
            <p className="flex items-center gap-1.5 text-body-sm text-ink-2">
              <HugeiconsIcon
                icon={Calendar03Icon}
                size={16}
                strokeWidth={1.5}
                className="text-ink-3"
              />
              {t('billing.current.next', {
                plan: localizedIn(nextPeriod.plan.name, language),
                interval: t(`billing.intervals.${nextPeriod.interval}`),
                date: day(nextPeriod.startsAt),
              })}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <p className="text-label font-medium text-ink">{t('billing.current.gives')}</p>
          <ul className="grid gap-1.5">
            {PLAN_FLAG_KEYS.map((key) => {
              const on = answer.entitlements.features.includes(key);
              return (
                <li key={key} className="flex items-center gap-2 text-body-sm">
                  <HugeiconsIcon
                    icon={on ? CheckmarkCircle02Icon : MinusSignCircleIcon}
                    size={16}
                    strokeWidth={1.5}
                    className={on ? 'shrink-0 text-good' : 'shrink-0 text-ink-3'}
                  />
                  <span className={on ? 'text-ink-2' : 'text-ink-3'}>
                    {t(`billing.features.${FEATURE_WORDS[key]}`)}
                    {/* The icon alone is not the only sign (CLAUDE.md: never colour alone) */}
                    {!on && (
                      <span className="sr-only">{`, ${t('billing.current.notIncluded')}`}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The usage

// The usage answer's keys are plain strings (an older app must read a newer server's answer), so
// the page shows the ones it has words for, in the plan's own order
function isLimitKey(key: string): key is PlanLimitKey {
  return PLAN_LIMIT_KEYS.some((known) => known === key);
}

function UsageCard() {
  const { t, format } = useLocale();
  const tenantId = useTenantId();
  const usage = useQuery(billingUsageQuery(tenantId));
  const items = usage.data?.items.filter((item) => isLimitKey(item.key)) ?? [];
  const month = usage.data ? format.month(new Date(`${usage.data.invoiceMonth}-01T00:00:00`)) : '';
  return (
    <Card>
      <CardHeader title={t('billing.usage.title')} subtitle={t('billing.usage.subtitle')} />
      <div className="px-5 pt-3 pb-5">
        {usage.isError ? (
          <p className="text-body-sm text-crit">{t('billing.usage.loadFailed')}</p>
        ) : !usage.data ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('billing.usage.loading')}
          </p>
        ) : (
          <ul className="grid gap-4">
            {items.map((item) => {
              if (!isLimitKey(item.key)) return null;
              const { used, limit } = item;
              const full = limit !== null && used >= limit;
              const over = limit !== null && used > limit;
              const hint =
                item.key === 'limit.users'
                  ? t('billing.usage.usersHint')
                  : item.key === 'limit.invoices_per_month'
                    ? t('billing.usage.invoicesHint', { month })
                    : null;
              return (
                <li key={item.key} className="grid gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="grid">
                      <span className="text-body-sm font-medium">
                        {t(`billing.limits.${LIMIT_WORDS[item.key]}`)}
                      </span>
                      {hint !== null && <span className="text-caption text-ink-3">{hint}</span>}
                    </span>
                    <span className="flex items-center gap-2 text-body-sm tabular-nums">
                      {limit === null
                        ? t('billing.usage.noLimit', { used: format.number(used) })
                        : t('billing.usage.ofLimit', {
                            used: format.number(used),
                            limit: format.number(limit),
                          })}
                      {full && (
                        <Pill tone="warn" icon={Alert02Icon}>
                          {over ? t('billing.usage.over') : t('billing.usage.full')}
                        </Pill>
                      )}
                    </span>
                  </div>
                  {/* A magnitude bar: brand, never a status colour; the pill and the words say
                      when it is full */}
                  {limit !== null && limit > 0 && (
                    <span
                      className="h-1.5 overflow-hidden rounded-full bg-subtle"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{ width: `${String(Math.min(100, (used / limit) * 100))}%` }}
                      />
                    </span>
                  )}
                  {over && (
                    <span className="text-caption text-ink-3">{t('billing.usage.overHint')}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The payments (decision C16)

const column = dataTableColumns<SubscriptionPayment>();

function Payments() {
  const { t, format, language } = useLocale();
  const tenantId = useTenantId();
  const timeZone = useTimeZone();
  const list = useInfiniteQuery({
    ...billingPaymentsQuery(tenantId),
    // The receipt's PDF comes a few seconds after the payment: read again every 5 seconds, for a
    // minute, while a paid one has none yet
    refetchInterval: (query) => {
      const pages = query.state.data?.pages ?? [];
      const waiting = receiptPending(pages.flatMap((page) => page.items));
      return waiting && query.state.dataUpdateCount < RECEIPT_POLLS ? RECEIPT_POLL_MS : false;
    },
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const payments = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data]);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('createdAt', {
          enableSorting: false,
          header: t('billing.payments.columns.date'),
          meta: { card: 'subtitle' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap tabular-nums">
              {format.dateTime(new Date(getValue()), timeZone)}
            </span>
          ),
        }),
        column.accessor('plan', {
          enableSorting: false,
          header: t('billing.payments.columns.plan'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="font-medium text-ink">
              {t('billing.payments.planInterval', {
                plan: localizedIn(row.original.plan.name, language),
                interval: t(`billing.intervals.${row.original.interval}`),
              })}
            </span>
          ),
        }),
        column.accessor('kind', {
          enableSorting: false,
          header: t('billing.payments.columns.kind'),
          meta: { card: 'detail' },
          cell: ({ getValue }) => t(`billing.payments.kinds.${getValue()}`),
        }),
        column.accessor('total', {
          enableSorting: false,
          header: t('billing.payments.columns.total'),
          meta: { align: 'end', card: 'trailing' },
          cell: ({ getValue }) => {
            const total = getValue();
            return (
              <span className="tabular-nums">
                {format.money(total, { decimals: moneyDecimals(total) })}
              </span>
            );
          },
        }),
        column.accessor('status', {
          enableSorting: false,
          header: t('billing.payments.columns.status'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const payment = row.original;
            const pill = PAYMENT_PILLS[payment.status];
            return (
              <span className="flex flex-wrap gap-1.5">
                <Pill tone={pill.tone} icon={pill.icon}>
                  {t(`billing.payments.statuses.${payment.status}`)}
                </Pill>
                {/* Paid, with days that wait for the ones before them */}
                {startsLater(payment) && (
                  <Pill tone="brand" icon={Calendar03Icon}>
                    {t('billing.payments.startsOn', {
                      date: format.date(planDay(payment.startsAt, timeZone)),
                    })}
                  </Pill>
                )}
              </span>
            );
          },
        }),
        column.accessor('receipt', {
          enableSorting: false,
          header: t('billing.payments.columns.receipt'),
          meta: { card: 'detail' },
          cell: ({ row }) => <ReceiptCell payment={row.original} />,
        }),
      ]),
    [t, format, language, timeZone],
  );

  return (
    <section className="grid gap-3">
      <SectionHeader
        title={t('billing.payments.title')}
        subtitle={t('billing.payments.subtitle')}
      />
      {list.isError ? (
        <Card>
          <EmptyState
            tone="crit"
            icon={Alert02Icon}
            title={t('billing.payments.loadFailed')}
            description={t('billing.payments.emptyBody')}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  void list.refetch();
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        </Card>
      ) : (
        <DataTable
          label={t('billing.payments.title')}
          data={payments}
          columns={columns}
          getRowId={(payment) => payment.id}
          onEndReached={loadMore}
          empty={
            list.isPending ? undefined : (
              <EmptyState
                icon={CreditCardIcon}
                title={t('billing.payments.emptyTitle')}
                description={t('billing.payments.emptyBody')}
              />
            )
          }
        />
      )}
    </section>
  );
}

function ReceiptCell({ payment }: { payment: SubscriptionPayment }) {
  const { t } = useLocale();
  const { receipt } = payment;
  if (receipt === null) return <span className="text-ink-3">—</span>;
  if (receipt.download === null) {
    return (
      <span className="flex items-center gap-1.5 text-caption text-ink-3">
        <HugeiconsIcon
          icon={Loading03Icon}
          size={14}
          strokeWidth={1.5}
          className="motion-safe:animate-spin"
        />
        {t('billing.payments.preparing')}
      </span>
    );
  }
  return (
    <span className="grid justify-items-start">
      {/* A signed link straight to the file; it lasts a while, and the list reads a fresh one each
          time it is loaded */}
      <a
        href={receipt.download.url}
        className="inline-flex items-center gap-1.5 font-medium text-brand underline-offset-3 hover:underline"
      >
        <HugeiconsIcon icon={Pdf01Icon} size={16} strokeWidth={1.5} />
        {t('billing.payments.download', { number: receipt.number })}
      </a>
      {payment.method !== 'sslcommerz' && (
        <span className="text-caption text-ink-3">
          {t(`billing.payments.methods.${payment.method}`)}
        </span>
      )}
    </span>
  );
}
