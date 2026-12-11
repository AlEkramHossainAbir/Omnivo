import { Alert02Icon } from '@hugeicons/core-free-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONSOLE_REASON_MAX,
  type ConsolePerson,
  consolePeopleRoutes,
  consolePersonActionInputSchema,
  type ConsolePersonActionFormValues,
  contractErrorMap,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DialogClose, DialogContent, FormAlert, TextAreaField, toast } from '@omnivo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { type Path, useForm } from 'react-hook-form';

import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/form-errors';
import { PEOPLE_KEY, personQuery } from '../lib/people';
import { Notice } from './notice';

// Step 31a (P8): Mark as confirmed, Turn off account, Turn on account. One form for the three:
// why, which goes into the platform's audit log. The page owns the <Dialog> and its open state.

export type PersonAction = 'confirm' | 'disable' | 'enable';

// satisfies: a fourth action is a type error until it has a route
const ROUTES = {
  confirm: consolePeopleRoutes.confirmEmail,
  disable: consolePeopleRoutes.disable,
  enable: consolePeopleRoutes.enable,
} as const satisfies Record<PersonAction, unknown>;

// `raw: true`: the API's body is what the box holds, and the API runs the same schema again
const formResolver = zodResolver(
  consolePersonActionInputSchema,
  { error: contractErrorMap },
  { raw: true },
);

// The box a refusal may name (console_reason_short). Everything else goes to the top
const FIELD_NAMES = ['reason'] as const satisfies readonly Path<ConsolePersonActionFormValues>[];

export function PersonActionDialog({
  action,
  person,
  onDone,
}: {
  action: PersonAction;
  person: ConsolePerson;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: formResolver,
    // The version the page read (P15): two super admins on one person, and the second is refused
    // (version_conflict) and sees what the first did
    defaultValues: { reason: '', version: person.version },
  });

  // P13: a turn-off leaves each of these workspaces with no owner who can sign in. Typed from the
  // contract, so no list is kept twice
  const onlyOwnerOf =
    action === 'disable' ? person.workspaces.filter((workspace) => workspace.onlyOwner) : [];

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await call(ROUTES[action], { params: { userId: person.id }, body: values });
      // The answer is the person: the page shows it at once; the list's pills and the history
      // are asked again
      queryClient.setQueryData(personQuery(saved.id).queryKey, saved);
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      toast(t(`admin.person.${action}.done`, { name: saved.fullName }));
      onDone();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
      // Someone changed the account a moment ago: the page reads it again, so it shows what
      // changed while the message says why
      if (error instanceof ApiRequestError && error.code === 'version_conflict') {
        void queryClient.invalidateQueries({ queryKey: personQuery(person.id).queryKey });
      }
    }
  });

  return (
    <DialogContent
      title={t(`admin.person.${action}.title`, { name: person.fullName })}
      description={t(`admin.person.${action}.description`)}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="person-action-form" disabled={isSubmitting}>
            {isSubmitting ? t('common.saving') : t(`admin.person.${action}.submit`)}
          </Button>
        </>
      }
    >
      <form
        id="person-action-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        {onlyOwnerOf.map((workspace) => (
          <Notice key={workspace.id} tone="warn" icon={Alert02Icon}>
            {t('admin.person.onlyOwnerNotice', { workspace: workspace.name })}
          </Notice>
        ))}
        <TextAreaField
          label={t('admin.person.reason')}
          hint={t('admin.person.reasonHint')}
          placeholder={t(`admin.person.${action}.reasonPlaceholder`)}
          maxLength={CONSOLE_REASON_MAX}
          {...register('reason')}
          error={errors.reason?.message}
        />
      </form>
    </DialogContent>
  );
}
