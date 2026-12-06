import { CalendarAdd01Icon } from '@hugeicons/core-free-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONSOLE_EXTEND_MAX_DAYS,
  CONSOLE_REASON_MAX,
  type ConsoleWorkspace,
  consoleWorkspaceRoutes,
  contractErrorMap,
  extendDaysInputSchema,
  type ExtendDaysFormValues,
  extendGrace,
  extendTrial,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DialogClose,
  DialogContent,
  FormAlert,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type Path, useForm, useWatch } from 'react-hook-form';

import { call } from '../lib/api';
import { WORKSPACES_KEY, workspaceQuery } from '../lib/console';
import { applyApiError } from '../lib/form-errors';

// Step 24d.5 (D5): More trial days, More grace days. One form for both: how many days (1–30) and
// why. The reason goes into the platform's audit log, so the next person who opens the workspace
// knows why its trial is longer than 14 days. The page owns the <Dialog> and its open state.

export type ExtendKind = 'trial' | 'grace';

// `raw: true`: the API's body is what the boxes hold ("7", not 7), and the API runs the same
// schema again
const formResolver = zodResolver(extendDaysInputSchema, { error: contractErrorMap }, { raw: true });

// The boxes a refusal may name (console_extend_days under the days). version_conflict and the
// period refusals (console_not_in_trial, console_period_waiting) name none: they go to the top
const FIELD_NAMES = ['days', 'reason'] as const satisfies readonly Path<ExtendDaysFormValues>[];

// The days as the box holds them, or null while the box is not a whole number from 1 to 30.
// Only for the line that says the new end: the schema checks the box when it is sent
function daysOf(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= 1 && days <= CONSOLE_EXTEND_MAX_DAYS ? days : null;
}

export function ExtendDaysDialog({
  kind,
  workspace,
  onDone,
}: {
  kind: ExtendKind;
  workspace: ConsoleWorkspace;
  onDone: () => void;
}) {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const { subscription } = workspace;
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: formResolver,
    // The version the page read: two people giving days at once would both add theirs to the
    // same old end, so the second is refused (version_conflict) and sees the first one's end
    defaultValues: { days: '7', reason: '', version: subscription.version },
  });
  const daysText = useWatch({ control, name: 'days' });

  // What the change would make of the dates, by the same rules the API runs (contracts). The
  // server's clock decides; the browser's is close enough for a line that only explains
  const days = daysOf(daysText);
  const dates = {
    periodKind: subscription.periodKind,
    accessEndsAt: subscription.accessEndsAt === null ? null : new Date(subscription.accessEndsAt),
    graceEndsAt: subscription.graceEndsAt === null ? null : new Date(subscription.graceEndsAt),
    hasNextPeriod: subscription.nextPeriod !== null,
  };
  const result =
    days === null ? null : (kind === 'trial' ? extendTrial : extendGrace)(dates, days, new Date());
  const after = result?.ok === true ? result : null;

  const onSubmit = handleSubmit(async (values) => {
    try {
      const route =
        kind === 'trial' ? consoleWorkspaceRoutes.extendTrial : consoleWorkspaceRoutes.extendGrace;
      const saved = await call(route, { params: { tenantId: workspace.id }, body: values });
      // The answer is the workspace: its page shows it at once, and its row in the list and its
      // history are asked again
      queryClient.setQueryData(workspaceQuery(saved.id).queryKey, saved);
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY });
      const end =
        kind === 'trial' ? saved.subscription.accessEndsAt : saved.subscription.graceEndsAt;
      toast(
        t(`admin.extend.${kind}.done`, {
          name: saved.name,
          date: end === null ? '' : format.date(new Date(end)),
        }),
      );
      onDone();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  return (
    <DialogContent
      title={t(`admin.extend.${kind}.title`, { name: workspace.name })}
      description={t(`admin.extend.${kind}.description`)}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="extend-form" disabled={isSubmitting}>
            {isSubmitting ? t('common.saving') : t(`admin.extend.${kind}.submit`)}
          </Button>
        </>
      }
    >
      <form
        id="extend-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('admin.extend.days')}
          icon={CalendarAdd01Icon}
          hint={t('admin.extend.daysHint', { max: CONSOLE_EXTEND_MAX_DAYS })}
          inputMode="numeric"
          autoComplete="off"
          align="end"
          suffix={t('admin.extend.daysSuffix')}
          {...register('days')}
          error={errors.days?.message}
        />
        {/* The new end, said before it is sent: a trial that ended a week ago gets its days from
            today, not from its old end, and the person should not be surprised by it */}
        {after !== null && (
          <p
            role="status"
            className="rounded-control bg-subtle px-3 py-2.5 text-body-sm text-ink-2 tabular-nums"
          >
            {kind === 'trial'
              ? t('admin.extend.trial.after', {
                  date: format.date(after.accessEndsAt),
                  readOnly: format.date(after.graceEndsAt),
                })
              : t('admin.extend.grace.after', { date: format.date(after.graceEndsAt) })}
          </p>
        )}
        <TextAreaField
          label={t('admin.extend.reason')}
          hint={t('admin.extend.reasonHint')}
          placeholder={t(`admin.extend.${kind}.reasonPlaceholder`)}
          maxLength={CONSOLE_REASON_MAX}
          {...register('reason')}
          error={errors.reason?.message}
        />
      </form>
    </DialogContent>
  );
}
