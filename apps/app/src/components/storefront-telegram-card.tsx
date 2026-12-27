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
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  Pill,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { DocumentNotice } from './document-notice';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 44a (C1, C2): the shop's Telegram bot, on Shop settings. A lazy chunk of its own like the
// "Your own domain" card. The token only goes in: no answer ever brings it back
function chatChannelQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'chat-channel'],
    queryFn: () => call(routes.chat.getChannel),
  });
}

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
}: {
  channel: ChatChannel;
  onSaved: (channel: ChatChannel) => void;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const [asking, setAsking] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(updateChatChannelInputSchema, { error: contractErrorMap }),
    defaultValues: { greeting: channel.greeting ?? '', version: channel.version },
  });
  const onSubmit = handleSubmit(async (values) => {
    try {
      onSaved(await call(routes.chat.updateChannel, { params: { id: channel.id }, body: values }));
      toast(t('storefront.telegram.saved'));
    } catch (error) {
      applyApiError(error, ['greeting'], setError);
    }
  });
  const check = useMutation({
    mutationFn: () => call(routes.chat.checkChannel, { params: { id: channel.id } }),
    onSuccess: (next) => {
      if (next.problem === null) toast(t('storefront.telegram.works'));
      onSaved(next);
    },
  });
  const disconnect = useMutation({
    mutationFn: () =>
      call(routes.chat.disconnectChannel, {
        params: { id: channel.id },
        body: { version: channel.version },
      }),
    onSuccess: (next) => {
      setAsking(false);
      toast(t('storefront.telegram.disconnected'));
      onSaved(next);
    },
  });
  const serverError = errors.root?.server?.message;
  return (
    <>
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
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
          <Button
            variant="secondary"
            onClick={() => {
              disconnect.reset();
              setAsking(true);
            }}
          >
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
      <Dialog open={asking} onOpenChange={setAsking}>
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
    </>
  );
}

export function TelegramCard() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const query = useQuery(chatChannelQuery(tenantId));
  const channel = query.data?.channel ?? null;
  const saved = (next: ChatChannel) => {
    queryClient.setQueryData(chatChannelQuery(tenantId).queryKey, { channel: next });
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
          // key: a saved greeting or a check starts the form again from the new version
          <ConnectedView
            key={`${channel.id}-${String(channel.version)}`}
            channel={channel}
            onSaved={saved}
          />
        ) : (
          <ConnectForm before={channel} onSaved={saved} />
        ))}
    </Card>
  );
}
