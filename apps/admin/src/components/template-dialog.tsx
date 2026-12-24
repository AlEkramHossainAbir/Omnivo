import { Alert02Icon, DashboardSquare01Icon, WebDesign01Icon } from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AssignDesignFormValues,
  assignDesignInputSchema,
  CONSOLE_REASON_MAX,
  consoleDesignRoutes,
  contractErrorMap,
  SHOP_DESIGN_IDS,
  type ShopDesignId,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DialogClose,
  DialogContent,
  FormAlert,
  SelectableCardGroup,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Controller, type Path, useForm, useWatch } from 'react-hook-form';

import { call } from '../lib/api';
import { WORKSPACES_KEY, workspaceQuery } from '../lib/console';
import { applyApiError } from '../lib/form-errors';
import { Notice } from './notice';

// Step 42: "Change template", from the Templates page and from a workspace's page. Only a super
// admin opens it (platform.designs.manage). The page owns the <Dialog> and its open state.

// satisfies: a design added to SHOP_DESIGN_IDS does not compile until it has an icon here
const ICONS = {
  classic: WebDesign01Icon,
  bento: DashboardSquare01Icon,
} satisfies Record<ShopDesignId, IconSvgElement>;

const formResolver = zodResolver(
  assignDesignInputSchema,
  { error: contractErrorMap },
  { raw: true },
);

const FIELD_NAMES = ['reason'] as const satisfies readonly Path<AssignDesignFormValues>[];

export function TemplateDialog({
  workspace,
  current,
  onDone,
}: {
  workspace: { id: string; name: string };
  current: ShopDesignId;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: formResolver, defaultValues: { design: current, reason: '' } });
  const design = useWatch({ control, name: 'design' });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await call(consoleDesignRoutes.assignDesign, {
        params: { tenantId: workspace.id },
        body: values,
      });
      // The answer is the workspace, so its page shows it at once; the lists and its history are
      // asked again
      queryClient.setQueryData(workspaceQuery(saved.id).queryKey, saved);
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY });
      toast(
        t('admin.templates.changed', {
          name: saved.name,
          design: t(`admin.templates.names.${values.design}`),
        }),
      );
      onDone();
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  return (
    <DialogContent
      title={t('admin.templates.dialogTitle', { name: workspace.name })}
      description={t('admin.templates.dialogDescription')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            type="submit"
            form="template-form"
            // The template it has already is no change
            disabled={isSubmitting || design === current}
          >
            {isSubmitting ? t('common.saving') : t('admin.templates.change')}
          </Button>
        </>
      }
    >
      <form
        id="template-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <Controller
          control={control}
          name="design"
          render={({ field }) => (
            <SelectableCardGroup
              legend={t('admin.templates.legend')}
              options={SHOP_DESIGN_IDS.map((id) => ({
                value: id,
                icon: ICONS[id],
                title: t(`admin.templates.names.${id}`),
                description:
                  id === current
                    ? t('admin.templates.currentOne')
                    : t(`admin.templates.lines.${id}`),
              }))}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        {design !== current && (
          <Notice tone="warn" icon={Alert02Icon}>
            {t('admin.templates.warning', {
              design: t(`admin.templates.names.${design}`),
              current: t(`admin.templates.names.${current}`),
            })}
          </Notice>
        )}
        <TextAreaField
          label={t('admin.templates.reason')}
          hint={t('admin.templates.reasonHint')}
          placeholder={t('admin.templates.reasonPlaceholder')}
          maxLength={CONSOLE_REASON_MAX}
          {...register('reason')}
          error={errors.reason?.message}
        />
      </form>
    </DialogContent>
  );
}
