import {
  Alert02Icon,
  ArrowLeft01Icon,
  CallIcon,
  CheckmarkCircle02Icon,
  CouponPercentIcon,
  CreditCardIcon,
  Delete02Icon,
  InformationCircleIcon,
  PlusSignIcon,
  StarIcon,
  WifiDisconnected02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  BILLING_ADDON_MAX_QUANTITY,
  type BillingChoice,
  type BillingQuote,
  isZeroMoney,
  type PlanInterval,
  planCouponCodeSchema,
  type PublicPlan,
  routes,
} from '@omnivo/contracts';
import { type Language, useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  cn,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Pill,
  SegmentedControl,
  TextField,
  toast,
} from '@omnivo/ui';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useMemo, useState } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError, call } from '../lib/api';
import {
  addonsOf,
  billingPaymentQuery,
  billingPaymentsQuery,
  buyable,
  firstPlanCode,
  initialChoice,
  isFreePlan,
  localizedIn,
  plansOf,
  priceOf,
  publicPlansQuery,
  startsWordsOf,
} from '../lib/billing';
import { usePlanView } from '../lib/plan';
import { moneyDecimals, planDay } from '../lib/plan-rules';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 24c (decisions C3, C4): choosing a plan and paying for it. The cards are the website's
// (GET /public/v1/plans, the newest release), so the owner sees the same prices the website shows.
// Every change asks POST /billing/quote 300 ms after the last one, and the price card on the right
// says what will be paid and when the days start. Pay starts a checkout with the total that was
// shown; if anything changed since, the API refuses (409 billing_quote_changed) instead of charging
// another amount.

type Choice = BillingChoice;

const QUOTE_DELAY_MS = 300;

export function BillingPlansPage() {
  const { t, language } = useLocale();
  const online = useOnline();
  const tenantId = useTenantId();
  const { from } = useSearch({ strict: false });
  const view = usePlanView();
  const workspace = view?.plan;
  const catalog = useQuery({ ...publicPlansQuery(), enabled: online });
  // "Try again" (C5): the payment that did not go through, to start on its choice
  const retry = useQuery({
    ...billingPaymentQuery(tenantId, from ?? ''),
    enabled: online && from !== undefined,
  });
  // Without "Try again", the add-ons start as the workspace has them: the newest paid payment's.
  // The choice is the whole list to have from now on (24b B5), so starting from none would drop
  // the add-ons a renewal should keep
  const payments = useInfiniteQuery({ ...billingPaymentsQuery(tenantId), enabled: online });
  const lastPaid = payments.data?.pages[0]?.items.find((payment) => payment.status === 'paid');

  // What the person picked; null until their first click. Until then the page shows the first
  // choice, worked out from what is loaded (initialChoice). Once they pick, a refetch never moves it
  const [picked, setChoice] = useState<Choice | null>(null);
  const products = catalog.data?.products;
  const ready =
    products !== undefined &&
    workspace !== undefined &&
    (from === undefined || !retry.isPending) &&
    !payments.isPending;
  const first = useMemo(
    () => (ready ? initialChoice({ products, workspace, tried: retry.data, lastPaid }) : null),
    [ready, products, workspace, retry.data, lastPaid],
  );
  const choice = picked ?? first;

  const header = (
    <>
      <Link
        to="/billing"
        className="inline-flex items-center gap-1.5 text-body-sm font-medium text-brand underline-offset-3 hover:underline"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
        {t('billing.plans.back')}
      </Link>
      <PageHeader title={t('billing.plans.title')} description={t('billing.plans.description')} />
    </>
  );

  if (!online) {
    return (
      <div className="grid gap-5">
        {header}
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
  if (catalog.isError) {
    return (
      <div className="grid gap-5">
        {header}
        <Card>
          <EmptyState
            tone="crit"
            icon={Alert02Icon}
            title={t('billing.plans.loadFailed')}
            description={t('billing.plans.emptyBody')}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  void catalog.refetch();
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }
  // Nothing published yet, or no plan that can be bought: there is nothing to choose
  if (products !== undefined && ready && choice === null) {
    return (
      <div className="grid gap-5">
        {header}
        <Card>
          <EmptyState
            icon={CreditCardIcon}
            title={t('billing.plans.emptyTitle')}
            description={t('billing.plans.emptyBody')}
          />
        </Card>
      </div>
    );
  }
  if (choice === null || products === undefined) {
    return (
      <div className="grid gap-5">
        {header}
        <p role="status" className="text-body-sm text-ink-3">
          {t('billing.plans.loading')}
        </p>
      </div>
    );
  }

  const plans = plansOf(products);
  const addons = addonsOf(products).filter((addon) => priceOf(addon, choice.interval) !== null);
  return (
    <div className="grid gap-5">
      {header}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 gap-5">
          <SegmentedControl<PlanInterval>
            label={t('billing.plans.intervalLabel')}
            value={choice.interval}
            options={[
              { value: 'month', label: t('billing.intervals.month') },
              { value: 'year', label: t('billing.intervals.year') },
            ]}
            onChange={(interval) => {
              // A plan with no price for the new interval can't stay chosen: the first one that
              // has one takes its place, so the quote never asks for a price that does not exist
              const keep = plans.some(
                (plan) => plan.code === choice.planCode && buyable(plan, interval),
              );
              const planCode = keep
                ? choice.planCode
                : firstPlanCode(plans, [workspace?.plan?.code], interval);
              if (planCode === null) return;
              setChoice({
                ...choice,
                interval,
                planCode,
                // An add-on with no price for this interval is dropped from the choice too
                addons: choice.addons.filter((picked) =>
                  products.some(
                    (product) =>
                      product.code === picked.code && priceOf(product, interval) !== null,
                  ),
                ),
              });
            }}
          />
          <PlanCards
            plans={plans}
            interval={choice.interval}
            chosen={choice.planCode}
            current={workspace?.plan?.code ?? null}
            onChoose={(planCode) => {
              setChoice({ ...choice, planCode });
            }}
          />
          {addons.length > 0 && (
            <AddonsCard
              addons={addons}
              interval={choice.interval}
              picked={choice.addons}
              onChange={(next) => {
                setChoice({ ...choice, addons: next });
              }}
            />
          )}
          <CouponBox
            applied={choice.couponCode}
            onApply={(couponCode) => {
              setChoice({ ...choice, couponCode });
            }}
          />
        </div>
        <div className="lg:sticky lg:top-8">
          <QuoteCard choice={choice} language={language} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan cards (C3)

function PlanCards({
  plans,
  interval,
  chosen,
  current,
  onChoose,
}: {
  plans: readonly PublicPlan[];
  interval: PlanInterval;
  chosen: string;
  current: string | null;
  onChoose: (code: string) => void;
}) {
  const { t, format, language } = useLocale();
  const name = useId();
  return (
    // Real radio inputs inside the cards that can be bought, like SelectableCardGroup: arrow keys,
    // "2 of 3" and form semantics come from the browser. "Talk to us" and the Free plan are cards
    // with no radio: they can't be chosen here, and a disabled radio would only say "dimmed"
    <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <legend className="sr-only">{t('billing.plans.title')}</legend>
      {plans.map((plan) => {
        const price = priceOf(plan, interval);
        const canBuy = buyable(plan, interval);
        const selected = canBuy && plan.code === chosen;
        const body = (
          <>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-h3 font-semibold text-ink">
                {localizedIn(plan.name, language)}
              </span>
              {plan.badge !== null && (
                <Pill tone="brand" icon={StarIcon}>
                  {localizedIn(plan.badge, language)}
                </Pill>
              )}
              {plan.code === current && (
                <Pill tone="neutral" icon={CheckmarkCircle02Icon}>
                  {t('billing.plans.currentPlan')}
                </Pill>
              )}
            </span>
            <span className="text-label text-ink-3">{localizedIn(plan.audience, language)}</span>
            {plan.contactSales ? (
              <span className="grid gap-1">
                <span className="flex items-center gap-1.5 text-body font-medium text-ink">
                  <HugeiconsIcon icon={CallIcon} size={17} strokeWidth={1.5} />
                  {t('billing.plans.talkToUs')}
                </span>
                <span className="text-label text-ink-3">{t('billing.plans.talkToUsHint')}</span>
              </span>
            ) : isFreePlan(plan) ? (
              <span className="text-label text-ink-3">{t('billing.plans.freeHint')}</span>
            ) : price === null ? (
              <span className="text-label text-ink-3">
                {interval === 'year'
                  ? t('billing.plans.noYearPrice')
                  : t('billing.plans.noMonthPrice')}
              </span>
            ) : (
              <span className="grid gap-0.5">
                <span className="text-kpi font-semibold tracking-[-0.03em] tabular-nums">
                  {format.money(price, { decimals: moneyDecimals(price) })}
                </span>
                <span className="text-label text-ink-3">
                  {interval === 'year'
                    ? t('billing.plans.yearAsMonth', {
                        amount: format.money(monthOfYear(price)),
                      })
                    : t('billing.plans.perMonth', { amount: format.money(price) })}
                </span>
              </span>
            )}
            {plan.bullets.length > 0 && (
              <ul className="grid gap-1.5">
                {plan.bullets.map((bullet) => (
                  <li key={bullet.en} className="flex items-start gap-2 text-body-sm text-ink-2">
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      size={16}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-brand"
                    />
                    {localizedIn(bullet, language)}
                  </li>
                ))}
              </ul>
            )}
          </>
        );
        const box =
          'relative grid content-start gap-3 rounded-card border p-5 shadow-sm transition-colors duration-150';
        return canBuy ? (
          <label
            key={plan.code}
            className={cn(
              box,
              // cursor-pointer: a label without htmlFor is not covered by the global pointer rule
              'cursor-pointer has-[:focus-visible]:shadow-ring',
              selected
                ? 'border-brand bg-brand-soft'
                : 'border-line-strong bg-surface hover:bg-subtle',
              // The highlighted plan stands out a little while another is chosen
              !selected && plan.highlight && 'border-brand-line',
            )}
          >
            <input
              type="radio"
              name={name}
              value={plan.code}
              checked={selected}
              onChange={() => {
                onChoose(plan.code);
              }}
              aria-label={t('billing.plans.choose', { name: localizedIn(plan.name, language) })}
              className="sr-only"
            />
            {body}
          </label>
        ) : (
          <div key={plan.code} className={cn(box, 'border-line bg-surface')}>
            {body}
          </div>
        );
      })}
    </fieldset>
  );
}

// The yearly price as a month, whole taka, to compare with the monthly one. Rounded down: "about
// ৳1,250 a month" must never be more than the year really costs
function monthOfYear(yearly: string): string {
  const [taka = '0'] = yearly.split('.');
  return String(Math.floor(Number(taka) / 12));
}

// ---------------------------------------------------------------------------------------------
// The add-ons

function AddonsCard({
  addons,
  interval,
  picked,
  onChange,
}: {
  addons: readonly PublicPlan[];
  interval: PlanInterval;
  picked: Choice['addons'];
  onChange: (next: Choice['addons']) => void;
}) {
  const { t, format, language } = useLocale();
  const set = (code: string, quantity: number) => {
    const others = picked.filter((addon) => addon.code !== code);
    onChange(quantity > 0 ? [...others, { code, quantity }] : others);
  };
  return (
    <Card>
      <CardHeader
        title={t('billing.plans.addons.title')}
        subtitle={t('billing.plans.addons.subtitle')}
      />
      <ul className="grid px-5 pt-2 pb-3">
        {addons.map((addon) => {
          const name = localizedIn(addon.name, language);
          const price = priceOf(addon, interval) ?? '0';
          const quantity = picked.find((item) => item.code === addon.code)?.quantity ?? 0;
          return (
            <li
              key={addon.code}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 last:border-b-0"
            >
              <span className="grid min-w-0">
                <span className="text-body-sm font-medium">{name}</span>
                <span className="text-caption text-ink-3 tabular-nums">
                  {t(
                    interval === 'year'
                      ? 'billing.plans.addons.priceYear'
                      : 'billing.plans.addons.price',
                    {
                      amount: format.money(price, { decimals: moneyDecimals(price) }),
                    },
                  )}
                </span>
              </span>
              {quantity === 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    set(addon.code, 1);
                  }}
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
                  {t('billing.plans.addons.add')}
                </Button>
              ) : (
                <span className="flex items-center gap-1">
                  {/* Input has no className (its box is fixed); the wrapper sets the width */}
                  <span className="w-24">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={BILLING_ADDON_MAX_QUANTITY}
                      value={quantity}
                      aria-label={t('billing.plans.addons.quantity', { name })}
                      align="end"
                      onChange={(event) => {
                        // Whole numbers from 1 to 100 (24b's limit): empty or 0 is kept at 1, so
                        // taking an add-on off is the remove button, never a box left empty
                        const typed = Math.trunc(Number(event.target.value));
                        set(
                          addon.code,
                          Number.isFinite(typed)
                            ? Math.min(BILLING_ADDON_MAX_QUANTITY, Math.max(1, typed))
                            : 1,
                        );
                      }}
                    />
                  </span>
                  <IconButton
                    icon={Delete02Icon}
                    label={t('billing.plans.addons.remove', { name })}
                    onClick={() => {
                      set(addon.code, 0);
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The coupon

function CouponBox({
  applied,
  onApply,
}: {
  applied: string | null;
  onApply: (code: string | null) => void;
}) {
  const { t } = useLocale();
  const [typed, setTyped] = useState(applied ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  // Checked here first with the API's own rule, so a typo says what is wrong at once. Whether the
  // coupon exists, is still on and fits this plan is the quote's answer (couponProblem)
  const apply = () => {
    const parsed = planCouponCodeSchema.safeParse(typed);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'billing_coupon_format');
      return;
    }
    setTyped(parsed.data);
    onApply(parsed.data);
  };
  return (
    <Card className="grid gap-3 p-5">
      {/* A form of its own, so Enter in the box applies the code; noValidate: the rule above says
          what is wrong, in the page's language */}
      <form
        noValidate
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={t('billing.plans.coupon.label')}
            optional
            icon={CouponPercentIcon}
            placeholder={t('billing.plans.coupon.placeholder')}
            value={typed}
            autoCapitalize="characters"
            error={error}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(undefined);
            }}
          />
        </div>
        <Button type="submit" variant="secondary">
          {t('billing.plans.coupon.apply')}
        </Button>
      </form>
      {applied !== null && (
        <button
          type="button"
          className="justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
          onClick={() => {
            setTyped('');
            onApply(null);
          }}
        >
          {t('billing.plans.coupon.remove')}
        </button>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The price card (C4)

function QuoteCard({ choice, language }: { choice: Choice; language: Language }) {
  const { t, format, errorText } = useLocale();
  const tenantId = useTenantId();
  const timeZone = useTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const workspace = usePlanView()?.plan;
  // The choice as a key, and the same key 300 ms after the last change: the quote is asked once
  // the person stops clicking, not on every step of a quantity
  const key = JSON.stringify(choice);
  const settled = useDebounced(key, QUOTE_DELAY_MS);
  const quote = useQuery({
    queryKey: ['billing', tenantId, 'quote', key],
    queryFn: () => call(routes.billingPayments.quote, { body: choice }),
    enabled: settled === key,
    // The last price stays on the card while the next one is worked out, greyed
    placeholderData: keepPreviousData,
    // A refusal (the plan is gone, a period already waits) is an answer: asking again changes nothing
    retry: false,
    // A quote ages with the clock (the credit, the trial's end): never older than a minute
    staleTime: 60 * 1000,
  });
  // 409 billing_quote_changed: the price moved between the quote and Pay
  const [changed, setChanged] = useState<string | null>(null);
  const checkout = useMutation({
    mutationFn: (shown: BillingQuote) =>
      call(routes.billingPayments.checkout, { body: { ...choice, total: shown.total } }),
    onSuccess: async ({ payment, url }) => {
      // The gateway's page. location.assign, not the router: it is another site, and Back should
      // come back here
      if (url !== null) {
        window.location.assign(url);
        return;
      }
      // Nothing to pay (a coupon or the credit covered it): the payment is paid already
      await queryClient.invalidateQueries({ queryKey: ['billing', tenantId] });
      if (payment.status === 'paid') {
        toast(
          t('billing.plans.quote.donePaid', {
            plan: localizedIn(payment.plan.name, language),
            date: format.date(planDay(payment.startsAt, timeZone)),
          }),
        );
      }
      await navigate({ to: '/billing', search: { payment: payment.id } });
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'billing_quote_changed') {
        setChanged(errorText(error.code));
        void quote.refetch();
      }
    },
  });

  const error = quote.error instanceof ApiRequestError ? quote.error : null;
  const paymentsOff =
    error?.code === 'billing_payments_off' ||
    (checkout.error instanceof ApiRequestError && checkout.error.code === 'billing_payments_off');
  const shown = quote.data;
  const working = quote.isFetching || settled !== key;
  const money = (amount: string) => format.money(amount, { decimals: moneyDecimals(amount) });
  const day = (iso: string) => format.date(planDay(iso, timeZone));
  const starts = shown ? startsWordsOf(shown, workspace) : null;

  return (
    <Card>
      <CardHeader title={t('billing.plans.quote.title')} />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        {paymentsOff && (
          <DocumentNotice tone="neutral" icon={InformationCircleIcon}>
            <span className="font-medium">{t('billing.plans.quote.paymentsOffTitle')}</span>{' '}
            {errorText('billing_payments_off')}
          </DocumentNotice>
        )}
        {changed !== null && (
          <DocumentNotice tone="warn" icon={Alert02Icon}>
            <span className="font-medium">{t('billing.plans.quote.changedTitle')}</span> {changed}
          </DocumentNotice>
        )}
        {error !== null && !paymentsOff ? (
          // A refusal of the choice itself (billing_period_ahead, a plan no longer on sale): the
          // words say what to change
          <p className="flex items-start gap-1.5 text-body-sm text-crit">
            <HugeiconsIcon
              icon={Alert02Icon}
              size={16}
              strokeWidth={1.5}
              className="mt-0.5 shrink-0"
            />
            {errorText(error.code)}
          </p>
        ) : quote.isError && error === null ? (
          <p className="text-body-sm text-crit">{t('billing.plans.quote.failed')}</p>
        ) : !shown ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('billing.plans.quote.working')}
          </p>
        ) : (
          <div
            className={cn('grid gap-3 transition-opacity duration-150', working && 'opacity-60')}
          >
            {/* aria-live: a screen reader hears the new total after each change */}
            <p className="sr-only" aria-live="polite">
              {working ? t('billing.plans.quote.working') : money(shown.total)}
            </p>
            <ul className="grid gap-2 text-body-sm">
              {shown.lines.map((line) => (
                <li key={line.code} className="flex justify-between gap-3">
                  <span className="grid min-w-0">
                    <span>
                      {line.quantity > 1
                        ? t('billing.plans.quote.line', {
                            name: localizedIn(line.name, language),
                            quantity: format.number(line.quantity),
                          })
                        : localizedIn(line.name, language)}
                    </span>
                    {line.prorated && (
                      <span className="text-caption text-ink-3">
                        {t('billing.plans.quote.prorated')}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums">{money(line.amount)}</span>
                </li>
              ))}
            </ul>
            <dl className="grid gap-2 rounded-control bg-subtle px-3 py-3 text-body-sm">
              <Row label={t('billing.plans.quote.subtotal')} value={money(shown.subtotal)} />
              {shown.coupon !== null && (
                <Row
                  label={t('billing.plans.quote.coupon', { code: shown.coupon.code })}
                  value={`−${money(shown.coupon.discount)}`}
                />
              )}
              {!isZeroMoney(shown.credit) && (
                <Row label={t('billing.plans.quote.credit')} value={`−${money(shown.credit)}`} />
              )}
              <Row label={t('billing.plans.quote.total')} value={money(shown.total)} strong />
            </dl>
            {shown.couponProblem !== null && (
              <p className="flex items-start gap-1.5 text-body-sm text-crit">
                <HugeiconsIcon
                  icon={Alert02Icon}
                  size={16}
                  strokeWidth={1.5}
                  className="mt-0.5 shrink-0"
                />
                {errorText(shown.couponProblem)}
              </p>
            )}
            {shown.minimumCharge && (
              <p className="text-label text-ink-3">
                {t('billing.plans.quote.minimumCharge', { amount: money(shown.total) })}
              </p>
            )}
            {starts !== null && (
              <p className="text-label text-ink-2">
                {'date' in starts
                  ? t(`billing.plans.quote.starts.${starts.key}`, { date: day(starts.date) })
                  : t(`billing.plans.quote.starts.${starts.key}`)}{' '}
                <span className="text-ink-3 tabular-nums">
                  {t('billing.plans.quote.period', {
                    start: day(shown.startsAt),
                    end: day(shown.endsAt),
                  })}
                </span>
              </p>
            )}
          </div>
        )}
        {!paymentsOff && (
          <>
            <Button
              className="w-full"
              // A coupon the quote did not take is refused at checkout: take it off or fix it first
              disabled={
                !shown ||
                working ||
                error !== null ||
                shown.couponProblem !== null ||
                checkout.isPending
              }
              onClick={() => {
                if (!shown) return;
                setChanged(null);
                checkout.mutate(shown);
              }}
            >
              {checkout.isPending
                ? t('billing.plans.quote.paying')
                : shown && isZeroMoney(shown.total)
                  ? t('billing.plans.quote.payNothing')
                  : t('billing.plans.quote.pay', { amount: shown ? money(shown.total) : '' })}
            </Button>
            {checkout.error instanceof ApiRequestError &&
              checkout.error.code !== 'billing_quote_changed' && (
                <p role="alert" className="text-body-sm text-crit">
                  {errorText(checkout.error.code)}
                </p>
              )}
            <p className="text-caption text-ink-3">{t('billing.plans.quote.gatewayHint')}</p>
          </>
        )}
      </div>
    </Card>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-3', strong && 'font-medium text-ink')}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
