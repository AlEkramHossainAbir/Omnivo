import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  FileEditIcon,
  PlusSignIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  MAX_PLAN_BULLETS,
  MAX_PLAN_LIMIT,
  PLAN_BADGE_MAX,
  PLAN_BULLET_MAX,
  PLAN_FEATURE_KEYS,
  PLAN_FEATURE_KIND,
  type PlanEntitlement,
  type PlanFeatureKey,
  type PlanFeatureKind,
  type PlanProductFormValues,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  IconButton,
  Input,
  normalizeMoneyInput,
  Pill,
  TextField,
} from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import {
  type Control,
  Controller,
  type FieldErrors,
  useFieldArray,
  type UseFormGetValues,
  type UseFormRegister,
} from 'react-hook-form';

import {
  FEATURE_NAMES,
  parseLimit,
  planPricesQuery,
  useMoney,
  withEntitlement,
} from '../lib/plans';

// Step 23b.6: the parts of a product's form that are more than one box: the badge, the card's
// lines, what the product gives, and (on a saved product) its price history. One form type, the
// product's (PlanProductFormValues), so the parts take its control and its errors as they are.

type FormControl = Control<PlanProductFormValues>;
type FormErrors = FieldErrors<PlanProductFormValues>;

// ---------------------------------------------------------------------------------------------
// The badge: null, or both languages

// The form value is null when there is no badge, the API's own "none". Two plain boxes would send
// { en: '', bn: '' }, which the schema refuses (the English is required once there is a badge).
// So the two boxes are one value: both empty = null, and a Bangla word alone keeps the English box
// as '' and gets "Type it in English" under it
export function BadgeBoxes({ control, errors }: { control: FormControl; errors: FormErrors }) {
  const { t } = useLocale();
  return (
    <Controller
      control={control}
      name="badge"
      render={({ field }) => {
        const en = field.value?.en ?? '';
        const bn = field.value?.bn ?? '';
        const change = (next: { en: string; bn: string }) => {
          field.onChange(next.en === '' && next.bn === '' ? null : next);
        };
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('admin.plan.badgeEn')}
              optional
              placeholder={t('admin.plan.badgePlaceholder')}
              hint={t('admin.plan.badgeHint')}
              maxLength={PLAN_BADGE_MAX}
              value={en}
              onChange={(event) => {
                change({ en: event.target.value, bn });
              }}
              onBlur={field.onBlur}
              error={errors.badge?.en?.message}
            />
            <TextField
              label={t('admin.plan.badgeBn')}
              optional
              hint={t('admin.plan.bnHint')}
              maxLength={PLAN_BADGE_MAX}
              lang="bn"
              value={bn}
              onChange={(event) => {
                change({ en, bn: event.target.value });
              }}
              onBlur={field.onBlur}
              error={errors.badge?.bn?.message}
            />
          </div>
        );
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// The card's lines

// A line's box name. react-hook-form types it `bullets.${number}.en`. The lint rule
// restrict-template-expressions wants String(index) inside a template, but that gives
// `${string}`, which react-hook-form does not accept. The one cast only says "this text was made
// from a number", and String(index) makes sure of it: the journal form's linePath, kept in this
// one place (CLAUDE.md rule 3)
function bulletPath<L extends 'en' | 'bn'>(index: number, lang: L): `bullets.${number}.${L}` {
  return `bullets.${String(index)}.${lang}` as `bullets.${number}.${L}`;
}

export function BulletList({
  control,
  register,
  errors,
}: {
  control: FormControl;
  register: UseFormRegister<PlanProductFormValues>;
  errors: FormErrors;
}) {
  const { t, format } = useLocale();
  // useFieldArray, not a Controller: each line is two boxes registered on their own, so typing in
  // one line does not draw every other line again. field.id is the array's own key, stable while
  // lines move; the index is not
  const { fields, append, remove, move } = useFieldArray({ control, name: 'bullets' });
  const full = fields.length >= MAX_PLAN_BULLETS;

  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-label font-medium text-ink">{t('admin.plan.bullets')}</p>
        <span className="text-caption font-normal text-ink-3 tabular-nums">
          {t('admin.plan.bulletsCount', {
            count: format.number(fields.length),
            max: format.number(MAX_PLAN_BULLETS),
          })}
        </span>
      </div>
      {fields.length === 0 ? (
        <p className="text-body-sm text-ink-3">{t('admin.plan.noBullets')}</p>
      ) : (
        <ol className="grid gap-3">
          {fields.map((line, index) => {
            const number = format.number(index + 1);
            return (
              <li
                key={line.id}
                // A group named "Line 2", so a screen reader knows which line its two boxes are in
                role="group"
                aria-label={t('admin.plan.bullet', { number })}
                className="grid gap-3 rounded-control border border-line p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-label font-medium text-ink-2">
                    {t('admin.plan.bullet', { number })}
                  </span>
                  <span className="flex gap-0.5">
                    <IconButton
                      icon={ArrowUp01Icon}
                      label={t('admin.plan.bulletUp', { number })}
                      disabled={index === 0}
                      onClick={() => {
                        move(index, index - 1);
                      }}
                    />
                    <IconButton
                      icon={ArrowDown01Icon}
                      label={t('admin.plan.bulletDown', { number })}
                      disabled={index === fields.length - 1}
                      onClick={() => {
                        move(index, index + 1);
                      }}
                    />
                    <IconButton
                      icon={Delete02Icon}
                      label={t('admin.plan.bulletRemove', { number })}
                      onClick={() => {
                        remove(index);
                      }}
                    />
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label={t('admin.plan.bulletEn')}
                    placeholder={t('admin.plan.bulletPlaceholder')}
                    maxLength={PLAN_BULLET_MAX}
                    {...register(bulletPath(index, 'en'))}
                    error={errors.bullets?.[index]?.en?.message}
                  />
                  <TextField
                    label={t('admin.plan.bulletBn')}
                    optional
                    maxLength={PLAN_BULLET_MAX}
                    lang="bn"
                    {...register(bulletPath(index, 'bn'))}
                    error={errors.bullets?.[index]?.bn?.message}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={full}
          onClick={() => {
            append({ en: '', bn: '' });
          }}
        >
          <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
          {t('admin.plan.addBullet')}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// What it gives

// The longest number a limit box takes: MAX_PLAN_LIMIT is a million, seven digits. maxLength stops
// an eighth key; the schema refuses 1,000,001 under the box
const LIMIT_DIGITS = String(MAX_PLAN_LIMIT).length;

// Only digits stay in a limit box. normalizeMoneyInput turns Bangla digits into ASCII ones first
// (a Bangla keyboard types ১০), as every number box in the app does
function limitDigits(text: string): string {
  return normalizeMoneyInput(text).replace(/\D/g, '');
}

function FeatureRow({
  featureKey,
  value,
  onChange,
  error,
}: {
  featureKey: PlanFeatureKey;
  value: PlanEntitlement | undefined;
  onChange: (next: { limit: number | null } | null) => void;
  error: string | undefined;
}) {
  const { t } = useLocale();
  const id = `feature-${featureKey}`;
  const name = t(`admin.featureNames.${FEATURE_NAMES[featureKey]}`);
  const kind = PLAN_FEATURE_KIND[featureKey];
  const on = value !== undefined;
  return (
    <li className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_200px] sm:items-center sm:gap-4">
      <Checkbox
        id={id}
        label={name}
        checked={on}
        // A ticked limit starts with no number: "users, no limit" until a number is typed
        onCheckedChange={(checked) => {
          onChange(checked === true ? { limit: null } : null);
        }}
      />
      {kind === 'limit' && on && (
        <div className="grid gap-1.5">
          <Input
            aria-label={t('admin.plan.limitOf', { name })}
            aria-invalid={error !== undefined}
            aria-describedby={error === undefined ? undefined : `${id}-error`}
            invalid={error !== undefined}
            inputMode="numeric"
            align="end"
            maxLength={LIMIT_DIGITS}
            placeholder={t('admin.plan.noLimit')}
            value={value.limit === null ? '' : String(value.limit)}
            onChange={(event) => {
              onChange({ limit: parseLimit(limitDigits(event.target.value)) });
            }}
          />
          {error !== undefined && (
            <p id={`${id}-error`} className="text-label text-crit">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const KIND_GROUPS = [
  { kind: 'flag', label: 'features' },
  { kind: 'limit', label: 'limits' },
] as const satisfies readonly { kind: PlanFeatureKind; label: 'features' | 'limits' }[];

// One row per key of PLAN_FEATURE_KEYS, never a free list: the keys are fixed in code (23a's
// decision 5), so the person ticks what the product gives instead of picking keys from a select.
// That also keeps out the two refusals a free list could make (a key twice, a number on a flag).
// The value is still the API's list, so the schema and the API see what they always see
export function EntitlementsCard({
  control,
  getValues,
  errors,
  extra,
}: {
  control: FormControl;
  getValues: UseFormGetValues<PlanProductFormValues>;
  errors: FormErrors;
  // A module or an add-on: its numbers add to the plan's, so the words say so
  extra: boolean;
}) {
  const { t, errorText } = useLocale();
  return (
    <Card>
      <CardHeader
        title={t('admin.plan.gives')}
        subtitle={t(extra ? 'admin.plan.givesExtra' : 'admin.plan.givesPlan')}
      />
      <Controller
        control={control}
        name="entitlements"
        render={({ field }) => (
          <div className="grid gap-4 p-5">
            {KIND_GROUPS.map((group) => (
              <section key={group.kind} className="grid gap-2">
                <h3 className="text-caption font-medium text-ink-3">
                  {t(`admin.plan.${group.label}`)}
                </h3>
                <ul className="divide-y divide-line rounded-control border border-line">
                  {PLAN_FEATURE_KEYS.filter((key) => PLAN_FEATURE_KIND[key] === group.kind).map(
                    (key) => {
                      // The schema's errors name the list's index, not the key: find the row's
                      // place in the list to show its error under its own box
                      const index = field.value.findIndex((entitlement) => entitlement.key === key);
                      const code =
                        index === -1 ? undefined : errors.entitlements?.[index]?.limit?.message;
                      return (
                        <FeatureRow
                          key={key}
                          featureKey={key}
                          value={field.value[index]}
                          error={code === undefined ? undefined : errorText(code)}
                          // The list as it is now, not as this render saw it: two changes before
                          // the next render (two boxes ticked in one go, found by 23b.6's smoke
                          // run) would each start from the old list, and the second would undo
                          // the first
                          onChange={(next) => {
                            field.onChange(withEntitlement(getValues('entitlements'), key, next));
                          }}
                        />
                      );
                    },
                  )}
                </ul>
              </section>
            ))}
            <p className="text-label text-ink-3">{t('admin.plan.givesRule')}</p>
          </div>
        )}
      />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The price history

// Every price row the product ever had, newest first (decision 4 of 23a: a row never changes, a new
// price is a new row). Its own query, read only on a saved product: a new one has no rows
export function PriceHistoryCard({ productId }: { productId: string }) {
  const { t, format } = useLocale();
  const money = useMoney();
  const history = useQuery(planPricesQuery(productId));
  const rows = history.data?.items ?? [];
  return (
    <Card>
      <CardHeader title={t('admin.plan.history')} subtitle={t('admin.plan.historyHint')} />
      <div className="p-5">
        {history.isSuccess && rows.length === 0 ? (
          <p className="text-body-sm text-ink-3">{t('admin.plan.historyEmpty')}</p>
        ) : (
          <ul className="divide-y divide-line rounded-control border border-line">
            {rows.map((row) => {
              const date = format.date(new Date(row.createdAt));
              const amount = money(row.amount);
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3"
                >
                  <span className="grid min-w-0 flex-1 basis-48">
                    <span className="text-body-sm font-medium text-ink tabular-nums">
                      {t(
                        row.interval === 'month'
                          ? 'admin.product.perMonth'
                          : 'admin.product.perYear',
                        {
                          amount,
                        },
                      )}
                    </span>
                    <span className="text-caption font-normal text-ink-3 tabular-nums">
                      {row.createdBy === null
                        ? t('admin.plan.historyByNobody', { date })
                        : t('admin.plan.historyBy', { date, name: row.createdBy.name })}
                    </span>
                  </span>
                  {/* A row can be both: the draft has not changed that interval's price since the
                      last publish */}
                  <span className="flex flex-wrap gap-1.5">
                    {row.live && (
                      <Pill tone="good" icon={CheckmarkCircle02Icon}>
                        {t('admin.plan.live')}
                      </Pill>
                    )}
                    {row.draft && (
                      <Pill tone="neutral" icon={FileEditIcon}>
                        {t('admin.plan.inDraft')}
                      </Pill>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
