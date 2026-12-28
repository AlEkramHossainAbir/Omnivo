import { zodResolver } from '@hookform/resolvers/zod';
import {
  CHAT_ASSISTANT_NOTES_MAX,
  chatAssistantInputSchema,
  type ChatChannel,
  contractErrorMap,
  routes,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Checkbox, FormAlert, TextAreaField, toast } from '@omnivo/ui';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { DocumentNotice } from './document-notice';
import { call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';

// The version is not a box: the form takes it from the card at the moment of the save, so saving the
// greeting above never makes this form old
const formSchema = chatAssistantInputSchema.omit({ version: true });

// Step 44b: the AI's part of the Telegram card, a form of its own under the bot's
export function AssistantForm({
  channel,
  available,
  onSaved,
}: {
  channel: ChatChannel;
  available: boolean;
  onSaved: (channel: ChatChannel) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(formSchema, { error: contractErrorMap }),
    defaultValues: { on: channel.assistant.on, notes: channel.assistant.notes ?? '' },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      const next = await call(routes.chat.updateAssistant, {
        params: { id: channel.id },
        body: { ...values, version: channel.version },
      });
      reset({ on: next.assistant.on, notes: next.assistant.notes ?? '' });
      toast(
        next.assistant.on === channel.assistant.on
          ? t('storefront.assistant.saved')
          : t(
              next.assistant.on
                ? 'storefront.assistant.turnedOn'
                : 'storefront.assistant.turnedOff',
            ),
      );
      onSaved(next);
    } catch (error) {
      applyApiError(error, ['notes'], setError);
    }
  });
  const serverError = errors.root?.server?.message;
  // No AI on this server: one line. A shop whose AI was on keeps the form, to turn it off
  if (!available && !channel.assistant.on) {
    return (
      <div className="border-t border-line p-5">
        <p className="text-label text-ink-3">{t('storefront.assistant.notHere')}</p>
      </div>
    );
  }
  return (
    <form
      noValidate
      aria-label={t('storefront.assistant.title')}
      className="border-t border-line"
      onSubmit={(event) => void onSubmit(event)}
    >
      <div className="grid gap-5 p-5">
        {serverError !== undefined && <FormAlert message={serverError} />}
        {!available && (
          <DocumentNotice tone="warn">{t('storefront.assistant.stopped')}</DocumentNotice>
        )}
        <div className="grid gap-1.5">
          <Controller
            control={control}
            name="on"
            render={({ field }) => (
              <Checkbox
                id={id}
                ref={field.ref}
                checked={field.value}
                onBlur={field.onBlur}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                }}
                aria-describedby={`${id}-hint`}
                label={t('storefront.assistant.on')}
              />
            )}
          />
          {/* 27px: the checkbox (17) and its gap (10), so the hint starts under the words */}
          <p id={`${id}-hint`} className="pl-[27px] text-label text-ink-3">
            {t('storefront.assistant.onHint')}
          </p>
        </div>
        <TextAreaField
          label={t('storefront.assistant.notes')}
          optional
          rows={5}
          maxLength={CHAT_ASSISTANT_NOTES_MAX}
          placeholder={t('storefront.assistant.notesPlaceholder')}
          hint={t('storefront.assistant.notesHint')}
          {...register('notes')}
          error={errors.notes?.message}
        />
      </div>
      {isDirty && (
        <footer className="flex justify-end border-t border-line px-5 py-4">
          <Button type="submit" variant="secondary" disabled={isSubmitting}>
            {t('storefront.assistant.save')}
          </Button>
        </footer>
      )}
    </form>
  );
}
