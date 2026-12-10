import {
  Alert02Icon,
  LinkBackwardIcon,
  LockPasswordIcon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type ErrorCode,
  errorCode,
  FORGOT_PASSWORD_PATH,
  RESET_PASSWORD_PATH,
  resetPasswordInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, EmptyState, FormAlert, TextField } from '@omnivo/ui';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { AuthLayout } from '../components/auth-layout';
import { ApiRequestError } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { checkPasswordReset, resetPassword } from '../lib/session';

// The form's boxes: the contract's password rule (newPasswordSchema, the sign-up's) plus "Type it
// again", which only this page checks. The token is not a box: it is added at submit
const resetFormSchema = resetPasswordInputSchema
  .omit({ token: true })
  .extend({ repeat: z.string() })
  .refine((values) => values.password === values.repeat, {
    error: errorCode('password_mismatch'),
    path: ['repeat'],
  });

// checking = the link is being asked about; form = it works; failed = it does not, or the server
// could not be reached (the code says which)
type State = { kind: 'checking' } | { kind: 'form' } | { kind: 'failed'; code: ErrorCode };

const LINK_CLASS = 'font-medium text-brand underline-offset-[3px] hover:underline';

// The email's link: /reset-password#<token>. The token sits after the #, so the browser never
// sends it to a server (contracts: resetPasswordLink)
export function ResetPasswordPage() {
  const { t, errorText } = useLocale();
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  // Kept from the first render: the address loses the token right after (below), and Retry and the
  // submit need it
  const [token] = useState(hash);
  const [state, setState] = useState<State>(
    token.length === 0
      ? { kind: 'failed', code: 'password_reset_link_invalid' }
      : { kind: 'checking' },
  );
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetFormSchema, { error: contractErrorMap }),
    defaultValues: { password: '', repeat: '' },
  });

  // Asked before the form shows, so nobody types a new password twice into a link that ended. The
  // check uses nothing up: the link still works once, for the submit
  const check = useCallback(async () => {
    setState({ kind: 'checking' });
    try {
      await checkPasswordReset(token);
      setState({ kind: 'form' });
    } catch (error) {
      setState({
        kind: 'failed',
        code: error instanceof ApiRequestError ? error.code : 'unknown_error',
      });
    }
  }, [token]);

  // Once per page, also under StrictMode's double effect (verify-email.tsx does the same). The
  // check changes nothing, so a second one would be harmless, but the address is cleaned only once
  const started = useRef(false);
  useEffect(() => {
    if (started.current || token.length === 0) return;
    started.current = true;
    // The token out of the address, so a copied address or the browser's history never holds it
    window.history.replaceState(window.history.state, '', RESET_PASSWORD_PATH);
    void check();
  }, [check, token]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await resetPassword({ token, password: values.password });
      // Decision H3: no sign-in here. The sign-in page shows the notice that resetPassword set.
      // replace: Back must not come to a link that worked once
      await navigate({ to: '/login', replace: true });
    } catch (error) {
      // Ended, used or replaced while the page was open (or another tab used it first)
      if (error instanceof ApiRequestError && error.code === 'password_reset_link_invalid') {
        setState({ kind: 'failed', code: error.code });
        return;
      }
      // A password the server refused lands under its box; anything else above the form
      applyApiError(error, ['password'] as const, setError);
    }
  });

  if (state.kind === 'checking') {
    return (
      <AuthLayout>
        <p role="status" className="py-8 text-center text-body-sm text-ink-3">
          {t('auth.resetPassword.checking')}
        </p>
      </AuthLayout>
    );
  }

  // A used, ended, replaced or unknown link: the only way on is a new one
  if (state.kind === 'failed' && state.code === 'password_reset_link_invalid') {
    return (
      <AuthLayout>
        <EmptyState
          icon={LinkBackwardIcon}
          tone="crit"
          title={t('auth.resetPassword.invalidTitle')}
          description={t('auth.resetPassword.invalidBody')}
          action={
            <Link to={FORGOT_PASSWORD_PATH} className={LINK_CLASS}>
              {t('auth.resetPassword.askAgain')}
            </Link>
          }
        />
      </AuthLayout>
    );
  }

  // Anything else (no connection, the server failing): the link may still be good, so Retry
  if (state.kind === 'failed') {
    return (
      <AuthLayout>
        <EmptyState
          icon={Alert02Icon}
          tone="crit"
          title={t('auth.resetPassword.failedTitle')}
          description={errorText(state.code)}
          action={
            <Button variant="secondary" onClick={() => void check()}>
              {t('auth.resetPassword.retry')}
            </Button>
          }
        />
      </AuthLayout>
    );
  }

  // One show/hide button for both boxes: the person compares what they typed
  const passwordType = showPassword ? 'text' : 'password';
  return (
    <AuthLayout>
      <h1 className="text-[28px] leading-[1.2]">{t('auth.resetPassword.title')}</h1>
      <p className="mt-2 text-ink-2">{t('auth.resetPassword.subtitle')}</p>

      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('auth.resetPassword.newPassword')}
          icon={LockPasswordIcon}
          type={passwordType}
          // new-password: a password manager offers to make one, and saves it after the submit
          autoComplete="new-password"
          placeholder={t('auth.resetPassword.placeholder')}
          {...register('password')}
          error={errors.password?.message}
          trailing={
            <button
              type="button"
              aria-label={
                showPassword ? t('auth.login.hidePassword') : t('auth.login.showPassword')
              }
              onClick={() => {
                setShowPassword(!showPassword);
              }}
              className="-mr-1.5 grid place-items-center rounded-md p-1.5 text-ink-3 transition-colors duration-150 hover:bg-subtle hover:text-ink"
            >
              <HugeiconsIcon
                icon={showPassword ? ViewOffIcon : ViewIcon}
                size={17}
                strokeWidth={1.5}
              />
            </button>
          }
        />
        <TextField
          label={t('auth.resetPassword.repeat')}
          icon={LockPasswordIcon}
          type={passwordType}
          autoComplete="new-password"
          {...register('repeat')}
          error={errors.repeat?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('auth.resetPassword.submitting') : t('auth.resetPassword.submit')}
        </Button>
      </form>

      <p className="mt-7 text-center text-body-sm text-ink-2">
        <Link to="/login" className={LINK_CLASS}>
          {t('auth.forgotPassword.backToSignIn')}
        </Link>
      </p>
    </AuthLayout>
  );
}
