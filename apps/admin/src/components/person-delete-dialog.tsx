import { Alert02Icon, Mail01Icon } from '@hugeicons/core-free-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONSOLE_REASON_MAX,
  consolePeopleRoutes,
  type ConsolePersonDeleteFormValues,
  consolePersonDeleteInputSchema,
  type ConsolePersonDeletion,
  contractErrorMap,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type Path, useForm } from 'react-hook-form';

import { ApiRequestError, call } from '../lib/api';
import { WORKSPACES_KEY, workspaceQuery } from '../lib/console';
import { applyApiError, problemText } from '../lib/form-errors';
import { PEOPLE_KEY, personDeletionQuery, personQuery } from '../lib/people';
import { Notice } from './notice';

// Step 31b (R7): delete a person who never confirmed their email, with the workspace they made.
// The dialog first asks the API what goes and what stops it; with a blocker there is no form. The
// page owns the <Dialog> and its open state, as with the other person actions.

// `raw: true`: the API's body is what the boxes hold, and the API runs the same schema again
const formResolver = zodResolver(
  consolePersonDeleteInputSchema,
  { error: contractErrorMap },
  { raw: true },
);

// The two boxes a refusal may name (console_delete_email_mismatch, console_reason_short)
const FIELD_NAMES = [
  'reason',
  'email',
] as const satisfies readonly Path<ConsolePersonDeleteFormValues>[];

export function PersonDeleteDialog({
  userId,
  onDeleted,
}: {
  userId: string;
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const preview = useQuery(personDeletionQuery(userId));

  if (preview.data) {
    return preview.data.blockers.length > 0 ? (
      <Blocked deletion={preview.data} />
    ) : (
      // Keyed by the version: a refreshed preview with a new version starts a fresh form
      <DeleteForm key={preview.data.person.version} deletion={preview.data} onDeleted={onDeleted} />
    );
  }
  return (
    <DialogContent
      title={t('admin.person.deleteAccount')}
      footer={
        <DialogClose asChild>
          <Button variant="secondary">{t('common.close')}</Button>
        </DialogClose>
      }
    >
      {preview.isError ? (
        <EmptyState
          tone="crit"
          icon={Alert02Icon}
          title={t('admin.personDelete.loadFailed')}
          description={preview.error instanceof ApiRequestError ? problemText(preview.error) : ''}
          action={
            <Button variant="secondary" onClick={() => void preview.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        <p role="status" className="text-body-sm text-ink-3">
          {t('admin.personDelete.checking')}
        </p>
      )}
    </DialogContent>
  );
}

function description(t: ReturnType<typeof useLocale>['t'], deletion: ConsolePersonDeletion) {
  return deletion.workspace === null
    ? t('admin.personDelete.descriptionNoWorkspace')
    : t('admin.personDelete.description', {
        workspace: deletion.workspace.name,
        subdomain: deletion.workspace.subdomain,
      });
}

// What stops it, each with what to do instead, and only Close
function Blocked({ deletion }: { deletion: ConsolePersonDeletion }) {
  const { t } = useLocale();
  return (
    <DialogContent
      title={t('admin.personDelete.title', { name: deletion.person.fullName })}
      description={description(t, deletion)}
      footer={
        <DialogClose asChild>
          <Button variant="secondary">{t('common.close')}</Button>
        </DialogClose>
      }
    >
      <div className="grid gap-3">
        {deletion.blockers.map((code) => (
          <Notice key={code} tone="warn" icon={Alert02Icon}>
            {t(`admin.personDelete.blockers.${code}`)}
          </Notice>
        ))}
      </div>
    </DialogContent>
  );
}

function DeleteForm({
  deletion,
  onDeleted,
}: {
  deletion: ConsolePersonDeletion;
  onDeleted: () => void;
}) {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: formResolver,
    // The preview's version (P15): a change by someone else since is refused (version_conflict)
    defaultValues: { reason: '', email: '', version: deletion.person.version },
  });

  // Only a convenience: the API compares again, this just saves a round trip
  const typed = watch('email');
  const matches = typed.trim().toLowerCase() === deletion.person.email.toLowerCase();
  const rows = deletion.tables.reduce((sum, table) => sum + table.rows, 0);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await call(consolePeopleRoutes.remove, {
        params: { userId: deletion.person.id },
        body: values,
      });
      // The person and the workspace are gone: drop what the console kept of them (asking again
      // would only get a 404 for a page that is about to close)
      queryClient.removeQueries({ queryKey: personQuery(deletion.person.id).queryKey });
      if (deletion.workspace !== null) {
        queryClient.removeQueries({ queryKey: workspaceQuery(deletion.workspace.id).queryKey });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PEOPLE_KEY }),
        queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY }),
      ]);
      toast(
        deletion.workspace === null
          ? t('admin.personDelete.done', { name: deletion.person.fullName })
          : t('admin.personDelete.doneWithWorkspace', {
              name: deletion.person.fullName,
              workspace: deletion.workspace.name,
            }),
      );
      onDeleted();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
      // Refused now (a blocker came) or stale: read the preview again, so the dialog shows the
      // blocker or starts over with the new version
      if (
        error instanceof ApiRequestError &&
        (error.code === 'console_person_not_deletable' || error.code === 'version_conflict')
      ) {
        void queryClient.invalidateQueries({
          queryKey: personDeletionQuery(deletion.person.id).queryKey,
        });
      }
    }
  });

  return (
    <DialogContent
      title={t('admin.personDelete.title', { name: deletion.person.fullName })}
      description={description(t, deletion)}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="person-delete-form" disabled={!matches || isSubmitting}>
            {isSubmitting ? t('admin.personDelete.deleting') : t('admin.personDelete.submit')}
          </Button>
        </>
      }
    >
      <form
        id="person-delete-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <section className="grid gap-2">
          <h3 className="text-label text-ink">{t('admin.personDelete.whatGoes')}</h3>
          <div className="divide-y divide-line rounded-control border border-line">
            <div className="grid gap-0.5 px-3 py-2.5">
              <span className="text-body-sm font-medium text-ink">{deletion.person.fullName}</span>
              <span className="text-caption break-all text-ink-3">{deletion.person.email}</span>
            </div>
            {deletion.workspace !== null && (
              <div className="grid gap-0.5 px-3 py-2.5">
                <span className="text-body-sm font-medium text-ink">{deletion.workspace.name}</span>
                <span className="font-mono text-caption break-all text-ink-3">
                  {deletion.workspace.subdomain}
                </span>
              </div>
            )}
            <div className="grid gap-2 px-3 py-2.5">
              <span className="text-body-sm text-ink-2 tabular-nums">
                {t('admin.personDelete.rows', {
                  count: rows,
                  tables: format.number(deletion.tables.length),
                  files: format.number(deletion.files),
                })}
              </span>
              {deletion.tables.length > 0 && (
                <details>
                  <summary className="text-body-sm font-medium text-brand underline-offset-3 hover:underline">
                    {t('admin.personDelete.showTables')}
                  </summary>
                  <ul className="mt-2 grid gap-1">
                    {deletion.tables.map((table) => (
                      <li
                        key={table.name}
                        className="flex justify-between gap-3 font-mono text-caption text-ink-3"
                      >
                        <span className="break-all">{table.name}</span>
                        <span className="tabular-nums">{format.number(table.rows)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>
        </section>
        <TextField
          label={t('admin.personDelete.email')}
          icon={Mail01Icon}
          autoComplete="off"
          spellCheck={false}
          hint={t('admin.personDelete.emailHint', { email: deletion.person.email })}
          {...register('email')}
          error={errors.email?.message}
        />
        <TextAreaField
          label={t('admin.person.reason')}
          hint={t('admin.person.reasonHint')}
          placeholder={t('admin.personDelete.reasonPlaceholder')}
          maxLength={CONSOLE_REASON_MAX}
          {...register('reason')}
          error={errors.reason?.message}
        />
      </form>
    </DialogContent>
  );
}
