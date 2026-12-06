import { CouponPercentIcon, LockKeyholeIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  consoleCouponRoutes,
  contractErrorMap,
  PLAN_COUPON_DURATIONS,
  PLAN_COUPON_KINDS,
  PLAN_COUPON_MAX_MONTHS,
  type PlanCoupon,
  type PlanCouponDuration,
  type PlanCouponKind,
  updatePlanCouponInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  CheckboxGroup,
  DatePicker,
  DialogClose,
  DialogContent,
  Field,
  FormAlert,
  FormField,
  MoneyInput,
  SegmentedControl,
  TextField,
  toast,
} from '@omnivo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, type Path, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

import { Notice } from './notice';
import { call } from '../lib/api';
import { COUPONS_KEY } from '../lib/console';
import { applyApiError } from '../lib/form-errors';
import { plainAmount, planListQuery } from '../lib/plans';

// Step 24d.5 (D9): a platform coupon's dialog, for a new one and a change. The checkout takes its
// code (24b): a percent or taka off, on the first payment or the first months, for some plans or
// all, between two days, a number of times.
//
// Once a payment has named it (`locked`), what it takes off can't change: that payment and its
// receipt say it (D25). Its days, its uses and its plans still change, because they only decide who
// may take it from now on.

// One form for both, the update schema: the create schema plus the version. A new coupon sends
// everything but the version. `raw: true`: the body is what the boxes hold (strings), and the API
// runs the same schema again
const formSchema = updatePlanCouponInputSchema;
type FormValues = z.input<typeof formSchema>;

// The boxes a refusal may name: plan_coupon_code_taken under the code, plan_coupon_plan_unknown
// under the plans
const FIELD_NAMES = [
  'code',
  'value',
  'months',
  'planCodes',
  'startsOn',
  'lastDay',
  'maxUses',
] as const satisfies readonly Path<FormValues>[];

// What the boxes hold for a coupon, or a new one. Every box is a string; '' = none. The API sends
// taka as Postgres keeps it ("500.0000" or "500.00") and the box takes 2 decimals at most, so it
// goes in as a person would type it
function formValues(coupon: PlanCoupon | null): FormValues {
  if (coupon === null) {
    return {
      code: '',
      // A percent on the first payment: what a launch offer usually is
      kind: 'percent',
      value: '',
      duration: 'first_payment',
      months: '',
      planCodes: [],
      startsOn: '',
      lastDay: '',
      maxUses: '',
      version: 1,
    };
  }
  return {
    code: coupon.code,
    kind: coupon.kind,
    value: plainAmount(coupon.value),
    duration: coupon.duration,
    months: coupon.months === null ? '' : String(coupon.months),
    planCodes: coupon.planCodes,
    startsOn: coupon.startsOn ?? '',
    lastDay: coupon.lastDay ?? '',
    maxUses: coupon.maxUses === null ? '' : String(coupon.maxUses),
    version: coupon.version,
  };
}

export function CouponDialog({
  coupon,
  onDone,
}: {
  coupon: PlanCoupon | null;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  // The plans a coupon can name: the draft's current plans. A coupon for an archived plan stays
  // possible (its renewals), and keeps that plan's box below
  const plans = useQuery(planListQuery('current'));
  const locked = coupon?.locked === true;
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(formSchema, { error: contractErrorMap }, { raw: true }),
    defaultValues: formValues(coupon),
  });
  const kind = useWatch({ control, name: 'kind' });
  const duration = useWatch({ control, name: 'duration' });

  const planOptions = (() => {
    const current = (plans.data?.items ?? []).filter((product) => product.type === 'plan');
    const options = current.map((product) => ({ value: product.code, label: product.name.en }));
    // A saved plan no longer in the draft keeps its box, with its code as its name
    for (const code of coupon?.planCodes ?? []) {
      if (!options.some((option) => option.value === code))
        options.push({ value: code, label: code });
    }
    return options;
  })();

  const onSubmit = handleSubmit(async ({ version, ...fields }) => {
    try {
      const saved = coupon
        ? await call(consoleCouponRoutes.update, {
            params: { id: coupon.id },
            body: { ...fields, version },
          })
        : await call(consoleCouponRoutes.create, { body: fields });
      await queryClient.invalidateQueries({ queryKey: COUPONS_KEY });
      toast(t(coupon ? 'admin.coupon.saved' : 'admin.coupon.created', { code: saved.code }));
      onDone();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  return (
    <DialogContent
      title={
        coupon ? t('admin.coupon.editTitle', { code: coupon.code }) : t('admin.coupon.newTitle')
      }
      description={t('admin.coupon.description')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="coupon-form" disabled={isSubmitting}>
            {isSubmitting
              ? t('common.saving')
              : coupon
                ? t('admin.coupon.submitEdit')
                : t('admin.coupon.submitNew')}
          </Button>
        </>
      }
    >
      <form
        id="coupon-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        {locked && <Notice>{t('admin.coupon.lockedNotice')}</Notice>}

        {coupon?.locked === true ? (
          // Shown, not offered. The form still sends it (the default value): the API compares
          // it with the saved one and refuses only a change
          <Field id="coupon-code" label={t('admin.coupon.code')}>
            <p
              id="coupon-code"
              className="flex min-h-[42px] items-center gap-2.5 rounded-control border border-line bg-subtle px-3 font-mono text-body text-ink"
            >
              <HugeiconsIcon
                icon={LockKeyholeIcon}
                size={17}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
              {coupon.code}
            </p>
          </Field>
        ) : (
          <TextField
            label={t('admin.coupon.code')}
            icon={CouponPercentIcon}
            placeholder={t('admin.coupon.codePlaceholder')}
            hint={t('admin.coupon.codeHint')}
            // A code is a word to copy, not a sentence: no capital first letter, no spelling marks
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            {...register('code')}
            error={errors.code?.message}
          />
        )}

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <Field id="coupon-kind" label={t('admin.coupon.kind')}>
                {locked ? (
                  <p className="text-body-sm text-ink-2">
                    {t(`admin.coupons.kinds.${field.value}`)}
                  </p>
                ) : (
                  <SegmentedControl
                    label={t('admin.coupon.kind')}
                    value={field.value}
                    options={PLAN_COUPON_KINDS.map((value) => ({
                      value,
                      label: t(`admin.coupons.kinds.${value}`),
                    }))}
                    onChange={(next: PlanCouponKind) => {
                      field.onChange(next);
                    }}
                  />
                )}
              </Field>
            )}
          />
          {kind === 'percent' ? (
            <TextField
              label={t('admin.coupon.percent')}
              inputMode="numeric"
              autoComplete="off"
              align="end"
              suffix="%"
              readOnly={locked}
              {...register('value')}
              error={errors.value?.message}
            />
          ) : (
            <FormField control={control} name="value" label={t('admin.coupon.amount')}>
              {(field) => <MoneyInput {...field} readOnly={locked} />}
            </FormField>
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
          <Controller
            control={control}
            name="duration"
            render={({ field }) => (
              <Field id="coupon-duration" label={t('admin.coupon.duration')}>
                {locked ? (
                  <p className="text-body-sm text-ink-2">
                    {t(`admin.coupons.durations.${field.value}`)}
                  </p>
                ) : (
                  <SegmentedControl
                    label={t('admin.coupon.duration')}
                    value={field.value}
                    options={PLAN_COUPON_DURATIONS.map((value) => ({
                      value,
                      label: t(`admin.coupons.durations.${value}`),
                    }))}
                    onChange={(next: PlanCouponDuration) => {
                      field.onChange(next);
                      // The months go with first_months only; the box goes, and so does what it held
                      if (next === 'first_payment') setValue('months', '');
                    }}
                  />
                )}
              </Field>
            )}
          />
          {duration === 'first_months' && (
            <TextField
              label={t('admin.coupon.months')}
              hint={t('admin.coupon.monthsHint', { max: PLAN_COUPON_MAX_MONTHS })}
              inputMode="numeric"
              autoComplete="off"
              align="end"
              readOnly={locked}
              {...register('months')}
              error={errors.months?.message}
            />
          )}
        </div>

        <Controller
          control={control}
          name="planCodes"
          render={({ field }) => (
            <CheckboxGroup
              legend={t('admin.coupon.plans')}
              hint={t('admin.coupon.plansHint')}
              options={planOptions}
              value={field.value}
              onChange={field.onChange}
              error={errors.planCodes?.message}
            />
          )}
        />

        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField control={control} name="startsOn" label={t('admin.coupon.startsOn')} optional>
            {(field) => <DatePicker {...field} value={field.value ?? ''} />}
          </FormField>
          <FormField control={control} name="lastDay" label={t('admin.coupon.lastDay')} optional>
            {(field) => <DatePicker {...field} value={field.value ?? ''} />}
          </FormField>
          <p className="-mt-2 text-label text-ink-3 sm:col-span-2">{t('admin.coupon.daysHint')}</p>
        </div>

        <TextField
          label={t('admin.coupon.maxUses')}
          optional
          hint={t('admin.coupon.maxUsesHint')}
          inputMode="numeric"
          autoComplete="off"
          align="end"
          {...register('maxUses')}
          error={errors.maxUses?.message}
        />
      </form>
    </DialogContent>
  );
}
