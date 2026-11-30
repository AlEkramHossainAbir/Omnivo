import {
  Archive02Icon,
  ArchiveRestoreIcon,
  ArrowLeft01Icon,
  Layers01Icon,
  LockKeyholeIcon,
  MoreHorizontalIcon,
  WorkHistoryIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  adminPlanRoutes,
  contractErrorMap,
  createPlanProductInputSchema,
  PLAN_AUDIENCE_MAX,
  PLAN_NAME_MAX,
  PLAN_PRODUCT_TYPES,
  type PlanProduct,
  type PlanProductFormValues,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  FormAlert,
  FormField,
  IconButton,
  MoneyInput,
  PageHeader,
  SelectableCardGroup,
  TextField,
  toast,
} from '@omnivo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { Controller, type Path, useForm, useWatch } from 'react-hook-form';

import { Notice } from '../components/notice';
import { ArchiveDialog, useRestorePlan } from '../components/plan-archive';
import {
  BadgeBoxes,
  BulletList,
  EntitlementsCard,
  PriceHistoryCard,
} from '../components/plan-fields';
import { PlanStatusPill, PlanTypePill, TYPE_ICONS } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError, problemText } from '../lib/form-errors';
import { PLANS_KEY, planFormValues, planQuery } from '../lib/plans';
import { DRAFT_KEY } from '../lib/releases';
import { useCan } from '../lib/staff';

// Step 23b.6: a product's page (decision 8): /plans/new and /plans/$planId. One form for both,
// in cards: what it is, its pricing card, its price, and what it gives; a saved product also shows
// its price history. Saving changes the draft only: the website shows it after a publish (23b.7).

const FORM_ID = 'plan-form';

// One schema for both pages: the create schema, which has every box (the type too). The update
// schema is the same rules without the type and with the version, so a form the create schema
// passes, the update route takes too. `raw: true`: the API's body is what the boxes hold (z.input,
// '' for an empty box), and the API runs the same schema again, so the form sends its own values
// once the schema has checked them, not the schema's output
const formResolver = zodResolver(
  createPlanProductInputSchema,
  { error: contractErrorMap },
  { raw: true },
);

// The boxes the API may name in a refusal: plan_code_taken and plan_code_locked land under the
// code. Anything else goes to the top of the form with its words
const FIELD_NAMES = [
  'code',
  'name.en',
  'name.bn',
  'prices.month',
  'prices.year',
] as const satisfies readonly Path<PlanProductFormValues>[];

// The bar under a long form while it has changes, as in the ERP's storefront pages: the buttons
// stay in reach wherever the person scrolled. Sticky, so it sits at the end of the form when that
// is on screen
function SaveBar({ saving, onDiscard }: { saving: boolean; onDiscard: () => void }) {
  const { t } = useLocale();
  return (
    <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-card border border-line bg-surface px-5 py-3 shadow-md">
      <p className="mr-auto text-body-sm text-ink-2">{t('admin.plan.unsaved')}</p>
      <Button variant="secondary" disabled={saving} onClick={onDiscard}>
        {t('admin.plan.discard')}
      </Button>
      <Button type="submit" form={FORM_ID} disabled={saving}>
        {saving ? t('common.saving') : t('common.save')}
      </Button>
    </div>
  );
}

function PlanEditor({ product }: { product: PlanProduct | null }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.plans.manage');
  const canAudit = useCan('platform.audit.read');
  const archived = product !== null && product.archivedAt !== null;
  // Without platform.plans.manage the page is the same, read-only; an archived product is too,
  // because the API refuses a change to it (plan_archived) until it is restored
  const readOnly = !canManage || archived;

  // The version the form was opened with, not the query's: the product is asked again in the
  // background (a focus, another tab's change), and sending that newer version with the boxes as
  // they were would quietly write over the other person's change. With the opened version the API
  // refuses it (version_conflict). It moves only when this page saves, archives or restores
  const [version, setVersion] = useState(product?.version ?? 1);
  const [archiving, setArchiving] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: formResolver, defaultValues: planFormValues(product) });
  const type = useWatch({ control, name: 'type' });
  const contactSales = useWatch({ control, name: 'contactSales' });

  // The saved product, everywhere: its page shows it at once, and the lists and its price history
  // are asked again (a new price is a new row there)
  const settle = async (saved: PlanProduct) => {
    queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
    setVersion(saved.version);
    reset(planFormValues(saved));
    await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
  };
  const restore = useRestorePlan((saved) => {
    setVersion(saved.version);
    reset(planFormValues(saved));
  });

  const onSubmit = handleSubmit(async ({ type: chosen, ...fields }) => {
    try {
      if (product === null) {
        const saved = await call(adminPlanRoutes.createProduct, {
          body: { type: chosen, ...fields },
        });
        queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
        await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'list'] });
        // Step 23b.7: a new product is a change for the next release
        await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
        toast(t('admin.plan.created', { name: saved.name.en }));
        // replace: Back from the saved product goes to the list, not to an empty new form
        await navigate({ to: '/plans/$planId', params: { planId: saved.id }, replace: true });
        return;
      }
      // The type is not sent: it never changes (the update schema has none)
      const saved = await call(adminPlanRoutes.updateProduct, {
        params: { id: product.id },
        body: { ...fields, version },
      });
      await settle(saved);
      toast(t('admin.plan.saved', { name: saved.name.en }));
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  const title = product?.name.en ?? t('admin.plan.newTitle');
  const menu = product !== null && (canManage || canAudit) && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          icon={MoreHorizontalIcon}
          label={t('admin.plan.moreActions')}
          className="size-[42px] rounded-control border border-line-strong bg-surface shadow-sm"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* Step 23b.7: this product's rows in the audit log, for the roles that may read it */}
        {canAudit && (
          <DropdownMenuItem
            icon={WorkHistoryIcon}
            onSelect={() => {
              void navigate({
                to: '/audit',
                search: { entityType: 'plan', entityId: product.id },
              });
            }}
          >
            {t('admin.plan.auditLink')}
          </DropdownMenuItem>
        )}
        {!canManage ? null : archived ? (
          <DropdownMenuItem
            icon={ArchiveRestoreIcon}
            disabled={restore.isPending}
            onSelect={() => {
              restore.mutate(product);
            }}
          >
            {t('admin.plans.restore')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            icon={Archive02Icon}
            // Archive takes the saved product: unsaved boxes would be lost behind the dialog
            disabled={isDirty}
            onSelect={() => {
              setArchiving(true);
            }}
          >
            {t('admin.plans.archive')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <Link
          to="/plans"
          className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
          {t('admin.plan.back')}
        </Link>
        <PageHeader
          title={title}
          description={
            product === null ? (
              t('admin.plan.newDescription')
            ) : (
              <span className="mt-1 flex flex-wrap gap-1.5">
                <PlanTypePill type={product.type} />
                <PlanStatusPill product={product} />
              </span>
            )
          }
          actions={menu}
        />
      </div>

      {!canManage && <Notice>{t('admin.plan.readOnly')}</Notice>}
      {canManage && archived && (
        <Notice
          action={
            <button
              type="button"
              disabled={restore.isPending}
              onClick={() => {
                restore.mutate(product);
              }}
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('admin.plan.restore')}
            </button>
          }
        >
          {t('admin.plan.archivedNotice')}
        </Notice>
      )}

      <form
        id={FORM_ID}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid min-w-0 gap-5"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        {/* A disabled fieldset disables every box, button and checkbox inside it at once: the
            read-only page cannot be typed into, and nothing in it is a form of its own */}
        <fieldset disabled={readOnly} className="grid min-w-0 gap-5">
          <Card>
            <CardHeader title={t('admin.plan.basics')} subtitle={t('admin.plan.basicsHint')} />
            <div className="grid gap-5 p-5">
              {product === null ? (
                <Controller
                  control={control}
                  name="type"
                  render={({ field }) => (
                    // Not a Field: a Field's label points at one box, and here the cards are the
                    // boxes. The group's own legend names it for a screen reader, so the words
                    // on screen are hidden from it
                    <div className="grid gap-1.5">
                      <p aria-hidden="true" className="text-label font-medium text-ink">
                        {t('admin.plan.type')}
                      </p>
                      <SelectableCardGroup
                        legend={t('admin.plan.type')}
                        value={field.value}
                        onChange={field.onChange}
                        options={PLAN_PRODUCT_TYPES.map((value) => ({
                          value,
                          icon: TYPE_ICONS[value],
                          title: t(`admin.product.types.${value}`),
                          description: t(`admin.product.typeHints.${value}`),
                        }))}
                      />
                    </div>
                  )}
                />
              ) : (
                // The type is chosen once (createPlanProductInputSchema's comment): shown, not
                // offered
                <Field id="plan-type" label={t('admin.plan.type')} hint={t('admin.plan.typeFixed')}>
                  <p
                    id="plan-type"
                    aria-describedby="plan-type-hint"
                    className="flex min-h-[42px] items-center gap-2.5 rounded-control border border-line bg-subtle px-3 text-body text-ink"
                  >
                    <HugeiconsIcon
                      icon={TYPE_ICONS[product.type]}
                      size={17}
                      strokeWidth={1.5}
                      className="shrink-0 text-ink-3"
                    />
                    {t(`admin.product.types.${product.type}`)}
                  </p>
                </Field>
              )}

              {product?.released ? (
                // A release has had it: links name it, and from step 24 subscriptions do. The form
                // still sends it (the default value); the API refuses only a change
                <Field
                  id="plan-code"
                  label={t('admin.plan.code')}
                  hint={t('admin.plan.codeLocked')}
                >
                  <p
                    id="plan-code"
                    aria-describedby="plan-code-hint"
                    className="flex min-h-[42px] items-center gap-2.5 rounded-control border border-line bg-subtle px-3 font-mono text-body text-ink"
                  >
                    <HugeiconsIcon
                      icon={LockKeyholeIcon}
                      size={17}
                      strokeWidth={1.5}
                      className="shrink-0 text-ink-3"
                    />
                    {product.code}
                  </p>
                </Field>
              ) : (
                <TextField
                  label={t('admin.plan.code')}
                  hint={t('admin.plan.codeHint')}
                  placeholder="growth"
                  // A code is a word to copy, not a sentence: no capital, no spelling marks
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  {...register('code')}
                  error={errors.code?.message}
                />
              )}

              <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                <TextField
                  label={t('admin.plan.nameEn')}
                  placeholder="Growth"
                  maxLength={PLAN_NAME_MAX}
                  {...register('name.en')}
                  error={errors.name?.en?.message}
                />
                <TextField
                  label={t('admin.plan.nameBn')}
                  optional
                  hint={t('admin.plan.bnHint')}
                  maxLength={PLAN_NAME_MAX}
                  lang="bn"
                  {...register('name.bn')}
                  error={errors.name?.bn?.message}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('admin.plan.card')} subtitle={t('admin.plan.cardHint')} />
            <div className="grid gap-5 p-5">
              <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                <TextField
                  label={t('admin.plan.audienceEn')}
                  placeholder={t('admin.plan.audiencePlaceholder')}
                  maxLength={PLAN_AUDIENCE_MAX}
                  {...register('audience.en')}
                  error={errors.audience?.en?.message}
                />
                <TextField
                  label={t('admin.plan.audienceBn')}
                  optional
                  hint={t('admin.plan.bnHint')}
                  maxLength={PLAN_AUDIENCE_MAX}
                  lang="bn"
                  {...register('audience.bn')}
                  error={errors.audience?.bn?.message}
                />
              </div>
              <BadgeBoxes control={control} errors={errors} />
              <BulletList control={control} register={register} errors={errors} />
              <div className="grid gap-3">
                <Controller
                  control={control}
                  name="highlight"
                  render={({ field }) => (
                    <Checkbox
                      id="plan-highlight"
                      label={t('admin.plan.highlight')}
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        field.onChange(checked === true);
                      }}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="showOnWebsite"
                  render={({ field }) => (
                    <div className="grid gap-1">
                      <Checkbox
                        id="plan-show"
                        label={t('admin.plan.showOnWebsite')}
                        aria-describedby="plan-show-hint"
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked === true);
                        }}
                      />
                      {/* Lined up with the label, past the 17px box and its 10px gap */}
                      <p id="plan-show-hint" className="pl-[27px] text-label text-ink-3">
                        {t('admin.plan.showOnWebsiteHint')}
                      </p>
                    </div>
                  )}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('admin.plan.price')} subtitle={t('admin.plan.priceHint')} />
            <div className="grid gap-5 p-5">
              <Controller
                control={control}
                name="contactSales"
                render={({ field }) => (
                  <div className="grid gap-1">
                    <Checkbox
                      id="plan-contact"
                      label={t('admin.plan.contactSales')}
                      aria-describedby="plan-contact-hint"
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        const on = checked === true;
                        field.onChange(on);
                        // "Talk to us" and a price say two things (plan_price_not_allowed): the
                        // boxes empty themselves rather than wait for the save to refuse them
                        if (on) {
                          setValue('prices.month', '', { shouldDirty: true });
                          setValue('prices.year', '', { shouldDirty: true });
                        }
                      }}
                    />
                    <p id="plan-contact-hint" className="pl-[27px] text-label text-ink-3">
                      {t('admin.plan.contactSalesHint')}
                    </p>
                  </div>
                )}
              />
              {!contactSales && (
                <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                  <FormField
                    control={control}
                    name="prices.month"
                    label={t('admin.plan.month')}
                    optional
                  >
                    {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
                  </FormField>
                  <FormField
                    control={control}
                    name="prices.year"
                    label={t('admin.plan.year')}
                    optional
                  >
                    {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
                  </FormField>
                </div>
              )}
              <p className="text-label text-ink-3">{t('admin.plan.priceRule')}</p>
            </div>
          </Card>

          <EntitlementsCard
            control={control}
            getValues={getValues}
            errors={errors}
            extra={type !== 'plan'}
          />
        </fieldset>

        {product === null ? (
          <div className="flex justify-end gap-2.5">
            <Button
              variant="secondary"
              onClick={() => {
                void navigate({ to: '/plans' });
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('admin.plan.creating') : t('admin.plan.create')}
            </Button>
          </div>
        ) : (
          isDirty &&
          !readOnly && (
            <SaveBar
              saving={isSubmitting}
              onDiscard={() => {
                reset();
              }}
            />
          )
        )}
      </form>

      {product !== null && <PriceHistoryCard productId={product.id} />}

      {product !== null && (
        <Dialog open={archiving} onOpenChange={setArchiving}>
          {archiving && (
            <ArchiveDialog
              product={{ ...product, version }}
              onDone={(saved) => {
                setArchiving(false);
                setVersion(saved.version);
                reset(planFormValues(saved));
              }}
            />
          )}
        </Dialog>
      )}
    </div>
  );
}

// The page: a new product, or the saved one once it has loaded. The editor is keyed by the product,
// so moving from one product to another starts a fresh form, never the last one's boxes
export function PlanPage() {
  const { t } = useLocale();
  // No id on /plans/new
  const { planId } = useParams({ strict: false });
  const product = useQuery({ ...planQuery(planId ?? ''), enabled: planId !== undefined });

  if (planId === undefined) return <PlanEditor key="new" product={null} />;
  if (product.isError) {
    const missing = product.error instanceof ApiRequestError && product.error.status === 404;
    return (
      <EmptyState
        tone="crit"
        icon={Layers01Icon}
        title={t(missing ? 'admin.plan.notFound' : 'admin.plan.loadFailed')}
        description={
          !missing && product.error instanceof ApiRequestError ? problemText(product.error) : ''
        }
        action={
          missing ? (
            <Link to="/plans" className="font-medium text-brand underline-offset-3 hover:underline">
              {t('admin.plan.back')}
            </Link>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                void product.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          )
        }
      />
    );
  }
  if (!product.data) return null;
  return <PlanEditor key={product.data.id} product={product.data} />;
}
