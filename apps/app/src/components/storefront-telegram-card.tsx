import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  Key01Icon,
  LinkSquare02Icon,
  MinusSignCircleIcon,
  Plug01Icon,
  Unlink01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CHAT_GREETING_MAX,
  type ChatChannel,
  connectTelegramInputSchema,
  contractErrorMap,
  routes,
  updateChatChannelInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  Pill,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { DocumentNotice } from './document-notice';
import { AssistantForm } from './storefront-assistant-form';
import { ApiRequestError, call } from '../lib/api';
import { chatChannelQuery } from '../lib/chat';
import { applyApiError } from '../lib/field-errors';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a (C1, C2): the shop's Telegram bot, on Chat channels. The token only goes in: no answer
// ever brings it back

function errorCodeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

function StatusPill({ channel }: { channel: ChatChannel | null }) {
  const { t } = useLocale();
  if (channel?.connected !== true) {
    return (
      <Pill tone="neutral" icon={MinusSignCircleIcon}>
        {t('storefront.telegram.statuses.none')}
      </Pill>
    );
  }
  return channel.problem === null ? (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('storefront.telegram.statuses.connected')}
    </Pill>
  ) : (
    <Pill tone="warn" icon={Alert02Icon}>
      {t('storefront.telegram.statuses.problem')}
    </Pill>
  );
}

// No bot, or one that was disconnected: the same form. The same bot's token brings its chats back
function ConnectForm({
  before,
  onSaved,
}: {
  before: ChatChannel | null;
  onSaved: (channel: ChatChannel) => void;
}) {
  const { t } = useLocale();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(connectTelegramInputSchema, { error: contractErrorMap }),
    defaultValues: { token: '', greeting: before?.greeting ?? '' },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      const channel = await call(routes.chat.createTelegram, { body: values });
      toast(t('storefront.telegram.connected', { username: channel.username }));
      onSaved(channel);
    } catch (error) {
      applyApiError(error, ['token', 'greeting'], setError);
    }
  });
  const serverError = errors.root?.server?.message;
  return (
    <form
      noValidate
      aria-label={t('storefront.telegram.title')}
      onSubmit={(event) => void onSubmit(event)}
    >
      <div className="grid gap-5 p-5">
        {serverError !== undefined && <FormAlert message={serverError} />}
        {before !== null && (
          <DocumentNotice tone="neutral">
            {t('storefront.telegram.wasConnected', { username: before.username })}
          </DocumentNotice>
        )}
        <ol className="grid list-decimal gap-1 pl-5 text-body-sm text-ink-2">
          <li>{t('storefront.telegram.steps.open')}</li>
          <li>{t('storefront.telegram.steps.make')}</li>
          <li>{t('storefront.telegram.steps.copy')}</li>
        </ol>
        {/* type=password: a token on a shared screen is the whole bot. new-password stops the
            browser from filling in the person's own Omnivo password */}
        <TextField
          label={t('storefront.telegram.token')}
          icon={Key01Icon}
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          hint={t('storefront.telegram.tokenHint')}
          {...register('token')}
          error={errors.token?.message}
        />
        <TextAreaField
          label={t('storefront.telegram.greeting')}
          optional
          maxLength={CHAT_GREETING_MAX}
          placeholder={t('storefront.telegram.greetingPlaceholder')}
          hint={t('storefront.telegram.greetingHint')}
          {...register('greeting')}
          error={errors.greeting?.message}
        />
      </div>
      <footer className="flex justify-end border-t border-line px-5 py-4">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('storefront.telegram.connecting') : t('storefront.telegram.connect')}
        </Button>
      </footer>
    </form>
  );
}

function ConnectedView({
  channel,
  onSaved,
  onDisconnect,
}: {
  channel: ChatChannel;
  onSaved: (channel: ChatChannel) => void;
  onDisconnect: () => void;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const id = useId();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(updateChatChannelInputSchema, { error: contractErrorMap }),
    defaultValues: {
      greeting: channel.greeting ?? '',
      shopButton: channel.shopButton,
      version: channel.version,
    },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      onSaved(await call(routes.chat.updateChannel, { params: { id: channel.id }, body: values }));
      toast(t('storefront.telegram.saved'));
    } catch (error) {
      applyApiError(error, ['greeting', 'shopButton'], setError);
    }
  });
  const check = useMutation({
    mutationFn: () => call(routes.chat.checkChannel, { params: { id: channel.id } }),
    onSuccess: (next) => {
      if (next.problem === null) toast(t('storefront.telegram.works'));
      onSaved(next);
    },
  });
  const serverError = errors.root?.server?.message;
  return (
    <form
      noValidate
      aria-label={t('storefront.telegram.title')}
      onSubmit={(event) => void onSubmit(event)}
    >
      <div className="grid gap-5 p-5">
        {channel.problem !== null && (
          <DocumentNotice tone="warn" icon={Alert02Icon}>
            {t(`storefront.telegram.problems.${channel.problem}`)}
          </DocumentNotice>
        )}
        {serverError !== undefined && <FormAlert message={serverError} />}
        {check.error && <FormAlert message={errorCodeOf(check.error)} />}
        <div className="grid gap-1">
          <p className="text-body font-medium text-ink">{channel.name}</p>
          <a
            href={`https://t.me/${channel.username}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-fit items-center gap-1.5 text-body-sm font-medium text-brand underline-offset-3 hover:underline"
          >
            {`t.me/${channel.username}`}
            <HugeiconsIcon icon={LinkSquare02Icon} size={16} strokeWidth={1.5} />
          </a>
          <p className="text-label text-ink-3">
            {channel.lastUpdateAt === null
              ? t('storefront.telegram.noMessageYet')
              : t('storefront.telegram.lastMessage', {
                  date: format.dateTime(new Date(channel.lastUpdateAt), timeZone),
                })}
          </p>
        </div>
        <TextAreaField
          label={t('storefront.telegram.greeting')}
          optional
          maxLength={CHAT_GREETING_MAX}
          placeholder={t('storefront.telegram.greetingPlaceholder')}
          hint={t('storefront.telegram.greetingHint')}
          {...register('greeting')}
          error={errors.greeting?.message}
        />
        {/* Step 45 */}
        <div className="grid gap-1.5">
          <Controller
            control={control}
            name="shopButton"
            render={({ field }) => (
              <Checkbox
                id={id}
                ref={field.ref}
                checked={field.value ?? false}
                onBlur={field.onBlur}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                }}
                aria-describedby={`${id}-hint`}
                label={t('storefront.telegram.shopButton')}
              />
            )}
          />
          {/* 27px: the checkbox (17) and its gap (10), so the hint starts under the words */}
          <p id={`${id}-hint`} className="pl-[27px] text-label text-ink-3">
            {t('storefront.telegram.shopButtonHint')}
          </p>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
        <Button variant="secondary" onClick={onDisconnect}>
          <HugeiconsIcon icon={Unlink01Icon} size={17} strokeWidth={1.5} />
          {t('storefront.telegram.disconnect')}
        </Button>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            disabled={check.isPending}
            onClick={() => {
              check.mutate();
            }}
          >
            <HugeiconsIcon icon={Plug01Icon} size={17} strokeWidth={1.5} />
            {check.isPending ? t('storefront.telegram.checking') : t('storefront.telegram.check')}
          </Button>
          {isDirty && (
            <Button type="submit" disabled={isSubmitting}>
              {t('storefront.telegram.save')}
            </Button>
          )}
        </div>
      </footer>
    </form>
  );
}

// The card's own, not ConnectedView's: that one starts again whenever the card is read again with a
// change made elsewhere (a greeting saved on another device), and the dialog closed with it
function DisconnectDialog({
  channel,
  onDone,
  onClose,
}: {
  channel: ChatChannel;
  onDone: (channel: ChatChannel | null) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const disconnect = useMutation({
    // The version is read now, not when the page opened. A greeting changed elsewhere is no reason
    // to keep the bot, and with the page's old version every press would be refused again
    mutationFn: async () => {
      const { channel: now } = await call(routes.chat.getChannel);
      // Disconnected elsewhere already, or another bot since: the card shows what is there
      if (now?.connected !== true || now.id !== channel.id) return now;
      return call(routes.chat.disconnectChannel, {
        params: { id: now.id },
        body: { version: now.version },
      });
    },
    onSuccess: (next) => {
      if (next?.connected !== true) toast(t('storefront.telegram.disconnected'));
      onDone(next);
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        title={t('storefront.telegram.disconnectTitle', { username: channel.username })}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">{t('storefront.telegram.keep')}</Button>
            </DialogClose>
            <Button
              disabled={disconnect.isPending}
              onClick={() => {
                disconnect.mutate();
              }}
            >
              {t('storefront.telegram.disconnect')}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <p className="text-body-sm text-ink-2">{t('storefront.telegram.disconnectBody')}</p>
          {disconnect.error && <FormAlert message={errorCodeOf(disconnect.error)} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TelegramCard() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const query = useQuery(chatChannelQuery(tenantId));
  const channel = query.data?.channel ?? null;
  // The bot the person asked to disconnect, kept while the dialog is open
  const [leaving, setLeaving] = useState<ChatChannel | null>(null);
  const saved = (next: ChatChannel | null) => {
    queryClient.setQueryData(
      chatChannelQuery(tenantId).queryKey,
      (card) => card && { ...card, channel: next },
    );
  };
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader
          title={t('storefront.telegram.title')}
          subtitle={t('storefront.telegram.description')}
        />
        {query.data !== undefined && (
          <span className="shrink-0 pt-[18px] pr-5">
            <StatusPill channel={channel} />
          </span>
        )}
      </div>
      {query.isError && (
        <p className="px-5 pt-3 pb-5 text-body-sm text-crit">
          {t('storefront.telegram.loadFailed')}
        </p>
      )}
      {query.data !== undefined &&
        (channel?.connected === true ? (
          <>
            {/* key: a saved greeting or a check starts the form again from the new version */}
            <ConnectedView
              key={`${channel.id}-${String(channel.version)}`}
              channel={channel}
              onSaved={saved}
              onDisconnect={() => {
                setLeaving(channel);
              }}
            />
            {/* key: only what this form shows. Saving the greeting must not empty half-typed notes */}
            <AssistantForm
              key={JSON.stringify([channel.id, channel.assistant])}
              channel={channel}
              available={query.data.assistantAvailable}
              onSaved={saved}
            />
          </>
        ) : (
          <ConnectForm before={channel} onSaved={saved} />
        ))}
      {leaving !== null && (
        <DisconnectDialog
          channel={leaving}
          onClose={() => {
            setLeaving(null);
          }}
          onDone={(next) => {
            setLeaving(null);
            saved(next);
          }}
        />
      )}
    </Card>
  );
}
