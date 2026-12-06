import {
  Alert02Icon,
  CouponPercentIcon,
  Layers01Icon,
  Note01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BANK_REFERENCE_MAX,
  BILLING_ADDON_MAX_QUANTITY,
  bankTransferChoiceSchema,
  type BillingQuote,
  type ConsolePayment,
  type ConsoleWorkspace,
  consoleWorkspaceRoutes,
  contractErrorMap,
  isZeroMoney,
  PAYMENT_NOTE_MAX,
  type PlanInterval,
  type PlanRelease,
  type PlanSnapshotProduct,
  platformDayOf,
  recordBankTransferInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  cn,
  DatePicker,
  DialogClose,
  DialogContent,
  Field,
  FormAlert,
  FormField,
  MoneyInput,
  SegmentedControl,
  SelectField,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, type Path, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

import { Notice } from './notice';
import { ApiRequestError, call } from '../lib/api';
import {
  liveReleaseQuery,
  PAYMENTS_KEY,
  transferAddons,
  transferIntervals,
  transferPlans,
  WORKSPACES_KEY,
} from '../lib/console';
import { applyApiError, problemText } from '../lib/form-errors';
import { priceFor, useMoney } from '../lib/plans';
import { useDebounced } from '../lib/use-debounced';

// Step 24d.5 (D6): Record bank transfer, on a workspace's page, platform.payments.record (super
// admins and Finance). The owner paid into Omnivo's bank account; Finance picks what it was for,
// the console asks the API what that must cost by the checkout's own rules (the unused days, the
// coupon, the ৳10 least charge), and Finance records it once the statement shows that amount.
//
// The choice is quoted 300 ms after the last change, like the app's plans page (24c). The total
// sent is the one on screen: if anything changed since (a release, a coupon's last use), the API
// refuses (409 billing_quote_changed), and the dialog shows the new total instead of recording
// a sum nobody saw.

// The form's boxes: the record route's body without the total, which comes from the quote
const formSchema = recordBankTransferInputSchema.omit({ total: true });
type FormValues = z.input<typeof formSchema>;

// `raw: true`: the body is what the boxes hold ('' for no price, a code as typed), and the API
// runs the same schema again
const formResolver = zodResolver(formSchema, { error: contractErrorMap }, { raw: true });

// The boxes a refusal may name. console_received_on_range lands under the day, the custom price's
// refusals under the price; billing_quote_changed and the plan refusals go to the top
const FIELD_NAMES = [
  'customPrice',
  'couponCode',
  'receivedOn',
  'bankReference',
  'note',
] as const satisfies readonly Path<FormValues>[];

const QUOTE_DELAY_MS = 300;
// The quote's place in the cache: under the workspaces' key, so a change to the workspace (more
// trial days) makes an open quote stale and the next one is asked again
const QUOTE_KEY = 'bank-transfer-quote';

// The plan the dialog starts on: the one the owner picked at sign-up (the website's button), else
// the workspace's own, else the highlighted one, else the first. A code no longer sold is skipped
function firstPlan(
  plans: readonly PlanSnapshotProduct[],
  workspace: ConsoleWorkspace,
): PlanSnapshotProduct | undefined {
  const { chosenPlanCode, plan } = workspace.subscription;
  for (const code of [chosenPlanCode, plan?.code]) {
    const found = plans.find((candidate) => candidate.code === code);
    if (found) return found;
  }
  return plans.find((candidate) => candidate.highlight) ?? plans[0];
}

export function BankTransferDialog({
  workspace,
  onDone,
}: {
  workspace: ConsoleWorkspace;
  onDone: (payment: ConsolePayment) => void;
}) {
  const { t } = useLocale();
  const release = useQuery(liveReleaseQuery());
  const plans = release.data ? transferPlans(release.data.snapshot.products) : [];

  // Until the release is known, a dialog with its title and one line: the form needs the plans
  // to start on one
  if (!release.data || plans.length === 0) {
    let line = (
      <p role="status" className="text-body-sm text-ink-3">
        {t('admin.bankTransfer.loading')}
      </p>
    );
    if (release.isError) {
      line = (
        <FormAlert
          message={
            release.error instanceof ApiRequestError
              ? problemText(release.error)
              : t('admin.bankTransfer.loadFailed')
          }
        />
      );
    } else if (release.data !== undefined) {
      // Nothing published, or a release with no plan that costs anything
      line = <Notice>{t('admin.bankTransfer.noPlans')}</Notice>;
    }
    return (
      <DialogContent
        title={t('admin.bankTransfer.title', { name: workspace.name })}
        footer={
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
        }
      >
        {line}
      </DialogContent>
    );
  }
  return (
    <TransferForm workspace={workspace} release={release.data} plans={plans} onDone={onDone} />
  );
}

function TransferForm({
  workspace,
  release,
  plans,
  onDone,
}: {
  workspace: ConsoleWorkspace;
  release: PlanRelease;
  plans: PlanSnapshotProduct[];
  onDone: (payment: ConsolePayment) => void;
}) {
  const { t } = useLocale();
  const money = useMoney();
  const queryClient = useQueryClient();
  const addons = transferAddons(release.snapshot.products);
  const start = firstPlan(plans, workspace);
  const startInterval: PlanInterval =
    start && transferIntervals(start).includes(workspace.subscription.interval ?? 'month')
      ? (workspace.subscription.interval ?? 'month')
      : ((start ? transferIntervals(start)[0] : undefined) ?? 'month');

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: formResolver,
    defaultValues: {
      planCode: start?.code ?? '',
      interval: startInterval,
      addons: [],
      couponCode: null,
      customPrice: '',
      // Omnivo's own today: the statement is Omnivo's, in Dhaka
      receivedOn: platformDayOf(new Date()),
      bankReference: '',
      note: '',
    },
  });

  const [planCode, interval, chosenAddons, couponCode, customPrice] = useWatch({
    control,
    name: ['planCode', 'interval', 'addons', 'couponCode', 'customPrice'],
  });
  const plan = plans.find((candidate) => candidate.code === planCode);

  // The choice, checked by the quote route's own schema. A coupon still being typed ("WE") does
  // not pass: the last quote stays on screen, greyed, and nothing can be recorded until it does
  const choice = { planCode, interval, addons: chosenAddons, couponCode, customPrice };
  const parsed = bankTransferChoiceSchema.safeParse(choice);
  const key = parsed.success ? JSON.stringify(choice) : '';
  const settled = useDebounced(key, QUOTE_DELAY_MS);
  const quote = useQuery({
    queryKey: [...WORKSPACES_KEY, QUOTE_KEY, workspace.id, settled],
    queryFn: () =>
      call(consoleWorkspaceRoutes.bankTransferQuote, {
        params: { tenantId: workspace.id },
        body: choice,
      }),
    enabled: settled !== '' && settled === key,
    // The last price stays while the next one is worked out, greyed
    placeholderData: keepPreviousData,
    // A refusal (a period already waits, no price typed) is an answer: asking again changes
    // nothing
    retry: false,
    // A quote ages with the clock (the unused days): never older than a minute
    staleTime: 60 * 1000,
  });
  const working = quote.isFetching || settled !== key || !parsed.success;
  const shown = quote.data;
  const refusal = quote.error instanceof ApiRequestError ? quote.error : null;

  // 409 billing_quote_changed after Record: the total moved. The notice stays until the next try
  const [changed, setChanged] = useState(false);

  const canRecord =
    shown !== undefined &&
    !working &&
    refusal === null &&
    shown.couponProblem === null &&
    !isZeroMoney(shown.total);

  const onSubmit = handleSubmit(async (values) => {
    // The button is disabled then; Enter in a box still submits the form. canRecord also tells
    // TypeScript that the quote is there (an aliased condition narrows `shown`)
    if (!canRecord) return;
    setChanged(false);
    try {
      const saved = await call(consoleWorkspaceRoutes.recordBankTransfer, {
        params: { tenantId: workspace.id },
        body: { ...values, total: shown.total },
      });
      // The workspace's plan, its row, its history and every payments list changed
      await queryClient.invalidateQueries({
        queryKey: WORKSPACES_KEY,
        predicate: (query) => query.queryKey[1] !== QUOTE_KEY,
      });
      await queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      // The quote is only marked stale, not asked again: the dialog is still open, and a new
      // quote would price the plan that now runs (or say a paid period waits) under the saved
      // transfer. The next time the dialog opens, it asks
      await queryClient.invalidateQueries({
        queryKey: [...WORKSPACES_KEY, QUOTE_KEY],
        refetchType: 'none',
      });
      toast(
        t('admin.bankTransfer.done', {
          amount: money(saved.total),
          receipt: saved.receipt?.number ?? '',
        }),
      );
      onDone(saved);
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'billing_quote_changed') {
        setChanged(true);
        void quote.refetch();
        return;
      }
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  const intervals = plan ? transferIntervals(plan) : [];

  return (
    <DialogContent
      title={t('admin.bankTransfer.title', { name: workspace.name })}
      description={t('admin.bankTransfer.description', { number: release.number })}
      // Two columns of boxes and the quote do not fit 520px: 600px, still inside a laptop
      className="max-w-[600px]"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="bank-transfer-form" disabled={isSubmitting || !canRecord}>
            {isSubmitting
              ? t('common.saving')
              : shown && canRecord
                ? t('admin.bankTransfer.submit', { amount: money(shown.total) })
                : t('admin.bankTransfer.submitPlain')}
          </Button>
        </>
      }
    >
      <form
        id="bank-transfer-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
          <SelectField
            label={t('admin.bankTransfer.plan')}
            icon={Layers01Icon}
            options={plans.map((candidate) => ({
              value: candidate.code,
              label: candidate.contactSales
                ? t('admin.bankTransfer.planTalkToUs', { name: candidate.name.en })
                : candidate.name.en,
            }))}
            {...register('planCode', {
              onChange: (event: { target: { value: string } }) => {
                const next = plans.find((candidate) => candidate.code === event.target.value);
                if (!next) return;
                // An interval the new plan is not sold by moves to one it is
                const allowed = transferIntervals(next);
                if (!allowed.includes(interval)) setValue('interval', allowed[0] ?? 'month');
                // Only a "Talk to us" plan takes a typed price (the API refuses one on another)
                if (!next.contactSales) setValue('customPrice', '');
              },
            })}
          />
          <Controller
            control={control}
            name="interval"
            render={({ field }) => (
              <Field id="bank-transfer-interval" label={t('admin.bankTransfer.interval')}>
                <SegmentedControl
                  label={t('admin.bankTransfer.interval')}
                  value={field.value}
                  options={intervals.map((value) => ({
                    value,
                    label: t(`admin.workspaces.intervals.${value}`),
                  }))}
                  onChange={field.onChange}
                />
              </Field>
            )}
          />
        </div>

        {/* The price agreed for one period, before a coupon: a "Talk to us" plan has none in the
            release (D6, D26) */}
        {plan?.contactSales === true && (
          <FormField
            control={control}
            name="customPrice"
            label={t('admin.bankTransfer.customPrice', {
              interval: t(`admin.workspaces.intervals.${interval}`),
            })}
            hint={t('admin.bankTransfer.customPriceHint')}
          >
            {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
          </FormField>
        )}

        {addons.length > 0 && (
          <Controller
            control={control}
            name="addons"
            render={({ field }) => (
              <fieldset className="grid gap-2">
                <legend className="mb-1.5 text-label font-medium text-ink">
                  {t('admin.bankTransfer.addons')}
                </legend>
                <ul className="grid divide-y divide-line rounded-control border border-line">
                  {addons.map((addon) => {
                    const chosen = (field.value ?? []).find((item) => item.code === addon.code);
                    const price = priceFor(addon, interval);
                    return (
                      <AddonRow
                        key={addon.code}
                        product={addon}
                        price={price === null ? null : money(price)}
                        interval={interval}
                        quantity={chosen?.quantity ?? 0}
                        onChange={(quantity) => {
                          const rest = (field.value ?? []).filter(
                            (item) => item.code !== addon.code,
                          );
                          field.onChange(
                            quantity === 0 ? rest : [...rest, { code: addon.code, quantity }],
                          );
                        }}
                      />
                    );
                  })}
                </ul>
                <p className="text-label text-ink-3">{t('admin.bankTransfer.addonsHint')}</p>
              </fieldset>
            )}
          />
        )}

        <TextField
          label={t('admin.bankTransfer.coupon')}
          optional
          icon={CouponPercentIcon}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          {...register('couponCode', {
            // '' = no coupon (null): the schema refuses an empty code
            setValueAs: (value: string | null) =>
              value === null || value.trim() === '' ? null : value.trim().toUpperCase(),
          })}
          error={
            errors.couponCode?.message ??
            (shown?.couponProblem && couponCode !== null ? shown.couponProblem : undefined)
          }
        />

        <QuotePanel
          quote={shown}
          working={working}
          refusal={refusal}
          failed={quote.isError && refusal === null}
          changed={changed}
          customPrice={customPrice ?? ''}
        />

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
          <FormField
            control={control}
            name="receivedOn"
            label={t('admin.bankTransfer.receivedOn')}
            hint={t('admin.bankTransfer.receivedOnHint')}
          >
            {(field) => <DatePicker {...field} />}
          </FormField>
          <TextField
            label={t('admin.bankTransfer.reference')}
            icon={Tag01Icon}
            hint={t('admin.bankTransfer.referenceHint')}
            autoComplete="off"
            spellCheck={false}
            maxLength={BANK_REFERENCE_MAX}
            {...register('bankReference')}
            error={errors.bankReference?.message}
          />
        </div>
        <TextAreaField
          label={t('admin.bankTransfer.note')}
          optional
          hint={t('admin.bankTransfer.noteHint')}
          maxLength={PAYMENT_NOTE_MAX}
          {...register('note')}
          error={errors.note?.message}
        />
        <p className="flex items-start gap-1.5 text-label text-ink-3">
          <HugeiconsIcon icon={Note01Icon} size={16} strokeWidth={1.5} className="mt-px shrink-0" />
          {t('admin.bankTransfer.rule')}
        </p>
      </form>
    </DialogContent>
  );
}

// One add-on: its name and price, and how many. The box keeps what is typed; the form hears a
// whole number from 0 to 100 (0 = not taken). Anything else stays in the box with its error
function AddonRow({
  product,
  price,
  interval,
  quantity,
  onChange,
}: {
  product: PlanSnapshotProduct;
  price: string | null;
  interval: PlanInterval;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  const { t } = useLocale();
  const [text, setText] = useState(quantity === 0 ? '' : String(quantity));
  const valid = /^\d{0,3}$/.test(text.trim()) && Number(text) <= BILLING_ADDON_MAX_QUANTITY;
  const id = `addon-${product.code}`;
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2.5">
      <label htmlFor={id} className="grid min-w-0">
        <span className="truncate text-body-sm font-medium text-ink">{product.name.en}</span>
        <span className="text-caption text-ink-3 tabular-nums">
          {price === null
            ? t('admin.bankTransfer.addonNoPrice')
            : t(`admin.bankTransfer.addonPrice.${interval}`, { amount: price })}
        </span>
      </label>
      <div className="w-24 shrink-0">
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          aria-invalid={!valid}
          disabled={price === null}
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const trimmed = next.trim();
            if (/^\d{0,3}$/.test(trimmed) && Number(trimmed) <= BILLING_ADDON_MAX_QUANTITY) {
              onChange(trimmed === '' ? 0 : Number(trimmed));
            }
          }}
          className={cn(
            'h-9 w-full rounded-control border bg-surface px-3 text-right text-body tabular-nums shadow-sm transition-colors duration-150 outline-none focus:border-brand focus:shadow-ring disabled:bg-subtle',
            valid ? 'border-line-strong hover:border-ink-3' : 'border-crit shadow-ring-crit',
          )}
        />
      </div>
    </li>
  );
}

// What the workspace pays, as the API worked it out: one line per thing, the coupon, the unused
// days of the plan it replaces, the total, and when its days run
function QuotePanel({
  quote,
  working,
  refusal,
  failed,
  changed,
  customPrice,
}: {
  quote: BillingQuote | undefined;
  working: boolean;
  refusal: ApiRequestError | null;
  failed: boolean;
  changed: boolean;
  customPrice: string;
}) {
  const { t, format } = useLocale();
  const money = useMoney();

  // A "Talk to us" plan with no price typed yet: say what to do, not the API's refusal
  if (refusal?.code === 'console_custom_price_required' && customPrice.trim() === '') {
    return (
      <div className="rounded-control bg-subtle px-4 py-3 text-body-sm text-ink-2">
        {t('admin.bankTransfer.typePrice')}
      </div>
    );
  }

  return (
    <div className="grid gap-3 rounded-control bg-subtle px-4 py-3">
      <p className="text-label font-medium text-ink">{t('admin.bankTransfer.quote')}</p>
      {changed && (
        <p className="flex items-start gap-1.5 text-body-sm text-warn">
          <HugeiconsIcon
            icon={Alert02Icon}
            size={16}
            strokeWidth={1.5}
            className="mt-0.5 shrink-0"
          />
          {t('admin.bankTransfer.changed')}
        </p>
      )}
      {refusal !== null ? (
        // A refusal of the choice (billing_period_ahead, a plan no longer on sale): the words say
        // what to change
        <p className="flex items-start gap-1.5 text-body-sm text-crit">
          <HugeiconsIcon
            icon={Alert02Icon}
            size={16}
            strokeWidth={1.5}
            className="mt-0.5 shrink-0"
          />
          {problemText(refusal)}
        </p>
      ) : failed ? (
        <p className="text-body-sm text-crit">{t('admin.bankTransfer.quoteFailed')}</p>
      ) : quote === undefined ? (
        <p role="status" className="text-body-sm text-ink-3">
          {t('admin.bankTransfer.working')}
        </p>
      ) : (
        <div
          className={cn(
            'grid gap-2 text-body-sm transition-opacity duration-150',
            working && 'opacity-60',
          )}
        >
          {/* A screen reader hears the new total after each change */}
          <p className="sr-only" aria-live="polite">
            {working ? t('admin.bankTransfer.working') : money(quote.total)}
          </p>
          <ul className="grid gap-1.5">
            {quote.lines.map((line) => (
              <li key={line.code} className="flex justify-between gap-3">
                <span className="grid min-w-0">
                  <span>
                    {line.quantity > 1
                      ? t('admin.bankTransfer.line', {
                          name: line.name.en,
                          quantity: format.number(line.quantity),
                        })
                      : line.name.en}
                  </span>
                  {line.prorated && (
                    <span className="text-caption text-ink-3">
                      {t('admin.bankTransfer.prorated')}
                    </span>
                  )}
                </span>
                <span className="tabular-nums">{money(line.amount)}</span>
              </li>
            ))}
          </ul>
          {quote.coupon !== null && (
            <p className="flex justify-between gap-3 text-ink-2">
              <span>{t('admin.bankTransfer.couponLine', { code: quote.coupon.code })}</span>
              <span className="tabular-nums">−{money(quote.coupon.discount)}</span>
            </p>
          )}
          {!isZeroMoney(quote.credit) && (
            <p className="flex justify-between gap-3 text-ink-2">
              <span>{t('admin.bankTransfer.credit')}</span>
              <span className="tabular-nums">−{money(quote.credit)}</span>
            </p>
          )}
          <p className="flex justify-between gap-3 border-t border-line pt-2 font-medium text-ink">
            <span>{t('admin.bankTransfer.total')}</span>
            <span className="tabular-nums">{money(quote.total)}</span>
          </p>
          <p className="text-caption text-ink-3 tabular-nums">
            {t(`admin.bankTransfer.kinds.${quote.kind}`, {
              from: format.date(new Date(quote.startsAt)),
              to: format.date(new Date(quote.endsAt)),
            })}
          </p>
          {quote.minimumCharge && (
            <p className="text-caption text-ink-3">{t('admin.bankTransfer.minimum')}</p>
          )}
          {isZeroMoney(quote.total) && (
            <p className="text-caption text-ink-2">{t('admin.bankTransfer.zero')}</p>
          )}
        </div>
      )}
    </div>
  );
}
