import { Mail01Icon, WifiDisconnected02Icon } from '@hugeicons/core-free-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { contractErrorMap, type ErrorCode, forgotPasswordInputSchema } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, EmptyState, FormAlert, TextField, toast } from '@omnivo/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthLayout } from '../components/auth-layout';
import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { forgotPassword } from '../lib/session';
import { useOnline } from '../lib/use-online';

// The API sends at most one link a minute to an address (auth/password-reset-limits.ts, decision
// H6), and answers 204 either way. The button waits as long, so a click never asks for a link the
// server would quietly not send
const RESEND_WAIT_SECONDS = 60;

function BackToSignIn() {
  const { t } = useLocale();
  return (
    <p className="mt-7 text-center text-body-sm text-ink-2">
      <Link to="/login" className="font-medium text-brand underline-offset-[3px] hover:underline">
        {t('auth.forgotPassword.backToSignIn')}
      </Link>
    </p>
  );
}

// After the request: the sign-up's "Check your email", with words that never say whether the
// address has an account (the API's answer does not know either way). The address is the one typed,
// after the schema's trim and lower case
function CheckEmail({ email }: { email: string }) {
  const { t } = useLocale();
  // The first email just went, so the first resend waits too
  const [wait, setWait] = useState(RESEND_WAIT_SECONDS);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  // One tick a second while there is a wait; a new timer per tick, as on the sign-up page, so the
  // countdown stops by itself at 0 and nothing keeps running after the page goes
  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => {
      setWait((seconds) => seconds - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);

  const resend = async () => {
    setSending(true);
    setError(null);
    try {
      await forgotPassword(email);
      toast(t('auth.forgotPassword.resent'));
      setWait(RESEND_WAIT_SECONDS);
    } catch (caught) {
      // Only a failure to reach the server lands here: the API answers 204 to everything else
      setError(caught instanceof ApiRequestError ? caught.code : 'unknown_error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-4">
      {error && <FormAlert message={error} />}
      <EmptyState
        icon={Mail01Icon}
        title={t('auth.forgotPassword.checkTitle')}
        description={t('auth.forgotPassword.checkBody', { email })}
        action={
          <div className="grid justify-items-center gap-3">
            <Button
              variant="secondary"
              disabled={wait > 0 || sending}
              onClick={() => void resend()}
            >
              {wait > 0
                ? t('auth.forgotPassword.resendIn', { seconds: wait })
                : t('auth.forgotPassword.resend')}
            </Button>
            <p className="text-label text-ink-3">{t('auth.forgotPassword.checkHint')}</p>
          </div>
        }
      />
    </div>
  );
}

export function ForgotPasswordPage() {
  const { t } = useLocale();
  const online = useOnline();
  // What the sign-in page's email box held (router.tsx, HistoryState); undefined when the page was
  // opened any other way, or after a reload in a new tab
  const carried = useLocation({ select: (location) => location.state.forgotEmail });
  // The address the link went to; null = the form
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordInputSchema, { error: contractErrorMap }),
    defaultValues: { email: carried ?? '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await forgotPassword(values.email);
      setSentTo(values.email);
    } catch (error) {
      applyApiError(error, forgotPasswordInputSchema.keyof().options, setError);
    }
  });

  if (sentTo !== null) {
    return (
      <AuthLayout>
        <CheckEmail email={sentTo} />
        <BackToSignIn />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="text-[28px] leading-[1.2]">{t('auth.forgotPassword.title')}</h1>
      <p className="mt-2 text-ink-2">{t('auth.forgotPassword.subtitle')}</p>

      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {/* Like the sign-in page's: the request needs the server, so say it before the click */}
        {!online && (
          <DocumentNotice tone="neutral" icon={WifiDisconnected02Icon}>
            {t('auth.forgotPassword.offlineNotice')}
          </DocumentNotice>
        )}
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('auth.email')}
          icon={Mail01Icon}
          type="email"
          autoComplete="email"
          placeholder="name@company.com"
          {...register('email')}
          error={errors.email?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('auth.forgotPassword.submitting') : t('auth.forgotPassword.submit')}
        </Button>
      </form>

      <BackToSignIn />
    </AuthLayout>
  );
}
