import {
  Key01Icon,
  LockPasswordIcon,
  Mail01Icon,
  SmartPhone01Icon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type StaffSignInResult,
  staffSignInInputSchema,
  staffTwoStepInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, FormAlert, TextField } from '@omnivo/ui';
import { useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { BackLink } from '../components/back-link';
import { Notice } from '../components/notice';
import { SignInFrame } from '../components/sign-in-frame';
import { applyApiError, codeRefusal } from '../lib/form-errors';
import { checkPassword, finishSignIn } from '../lib/session';
import { useSession } from '../lib/session-store';

// The setup and the recovery codes, with the QR code's library: only a first sign-in (or one after
// a reset) needs them, so every other sign-in never downloads them
const TwoStepSetup = lazy(async () => ({
  default: (await import('../components/two-step-setup')).TwoStepSetup,
}));

const PASSWORD_FIELDS = staffSignInInputSchema.keyof().options;
// The union's two shapes as two forms, like the invitation page: one useForm over the union would
// type every box as "this or that". The contract's order: [0] = the app's code, [1] = recovery
const [appCodeSchema, recoveryCodeInputSchema] = staffTwoStepInputSchema.options;
const CODE_FIELDS = appCodeSchema.keyof().options;
const RECOVERY_FIELDS = recoveryCodeInputSchema.keyof().options;

// Where the sign-in is. The challenge (decision 2) is in memory only: a reload starts again at the
// password, which is what a challenge of 5 minutes and 5 tries is for
type Step =
  | { kind: 'password'; email: string; alert: string | null }
  | { kind: 'code'; email: string; challenge: string; recovery: boolean }
  | {
      kind: 'setup';
      email: string;
      result: Extract<StaffSignInResult, { step: 'setup' }>;
    };

export function SignInPage() {
  const { t } = useLocale();
  const [step, setStep] = useState<Step>({ kind: 'password', email: '', alert: null });

  // A challenge that ended (5 minutes, or the 5th wrong code) can't be tried again: back to the
  // password, with the reason above the form. The email stays, so only the password is typed again
  const ended = (email: string) => {
    setStep({ kind: 'password', email, alert: t('errors.staff_challenge_ended') });
  };
  const back = (email: string) => {
    setStep({ kind: 'password', email, alert: null });
  };

  if (step.kind === 'setup') {
    return (
      <SignInFrame wide>
        <Suspense fallback={null}>
          <TwoStepSetup
            email={step.email}
            result={step.result}
            onEnded={() => {
              ended(step.email);
            }}
            onBack={() => {
              back(step.email);
            }}
          />
        </Suspense>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame>
      {step.kind === 'password' ? (
        <PasswordStep
          email={step.email}
          alert={step.alert}
          onNext={(result, email) => {
            setStep(
              result.step === 'setup'
                ? { kind: 'setup', email, result }
                : { kind: 'code', email, challenge: result.challenge, recovery: false },
            );
          }}
        />
      ) : step.recovery ? (
        <RecoveryStep
          challenge={step.challenge}
          onEnded={() => {
            ended(step.email);
          }}
          onSwitch={() => {
            setStep({ ...step, recovery: false });
          }}
          onBack={() => {
            back(step.email);
          }}
        />
      ) : (
        <CodeStep
          challenge={step.challenge}
          onEnded={() => {
            ended(step.email);
          }}
          onSwitch={() => {
            setStep({ ...step, recovery: true });
          }}
          onBack={() => {
            back(step.email);
          }}
        />
      )}
    </SignInFrame>
  );
}

function PasswordStep({
  email,
  alert,
  onNext,
}: {
  email: string;
  alert: string | null;
  onNext: (result: StaffSignInResult, email: string) => void;
}) {
  const { t } = useLocale();
  const [showPassword, setShowPassword] = useState(false);
  // Why the sign-in page shows: the sign-in ended after its 12 hours (api.ts). It stays until the
  // next sign-in, which clears it (session-store.ts)
  const notice = useSession((state) => state.notice);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({
    // The API's own schema: the same rules and the same codes as the server's
    resolver: zodResolver(staffSignInInputSchema, { error: contractErrorMap }),
    defaultValues: { email, password: '' },
  });

  // Back from a code step with the email already there: the password box takes the focus
  useEffect(() => {
    setFocus(email === '' ? 'email' : 'password');
  }, [email, setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      onNext(await checkPassword(values), values.email);
    } catch (error) {
      // invalid_credentials (a wrong password, or someone not on the team: one answer, decision
      // 2), staff_sign_in_too_many with its minutes, admin_console_off, staff_origin_refused
      applyApiError(error, PASSWORD_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.signIn.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.signIn.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {notice === 'session_ended' && <Notice>{t('admin.signIn.sessionEnded')}</Notice>}
        {/* The ended challenge's words come from the step before; the server's come from this
            form's own submit. The second one wins: it is newer */}
        {errors.root?.server?.message ? (
          <FormAlert message={errors.root.server.message} />
        ) : (
          alert && <FormAlert message={alert} />
        )}
        <TextField
          label={t('admin.signIn.email')}
          icon={Mail01Icon}
          type="email"
          autoComplete="username"
          placeholder="name@omnivosoft.com"
          {...register('email')}
          error={errors.email?.message}
        />
        <TextField
          label={t('admin.signIn.password')}
          icon={LockPasswordIcon}
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder={t('admin.signIn.passwordPlaceholder')}
          {...register('password')}
          error={errors.password?.message}
          trailing={
            <button
              type="button"
              aria-label={
                showPassword ? t('admin.signIn.hidePassword') : t('admin.signIn.showPassword')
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
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.signIn.submitting') : t('admin.signIn.submit')}
        </Button>
      </form>
    </>
  );
}

// The code steps. A wrong code says how many tries are left; the 5th one, or a challenge older than
// 5 minutes, goes back to the password (codeRefusal in form-errors.ts)
interface CodeStepProps {
  challenge: string;
  onEnded: () => void;
  onSwitch: () => void;
  onBack: () => void;
}

function CodeStep({ challenge, onEnded, onSwitch, onBack }: CodeStepProps) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(appCodeSchema, { error: contractErrorMap }),
    defaultValues: { method: 'code' as const, challenge, code: '' },
  });

  useEffect(() => {
    setFocus('code');
  }, [setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await finishSignIn(values);
      await navigate({ to: '/' });
    } catch (error) {
      const refusal = codeRefusal(error);
      if (refusal?.kind === 'ended') {
        onEnded();
        return;
      }
      // Under the box, with the tries left; the box is emptied for the next code
      if (refusal?.kind === 'wrong') {
        resetField('code');
        setError('code', { message: refusal.text }, { shouldFocus: true });
        return;
      }
      applyApiError(error, CODE_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.code.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.code.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('admin.code.label')}
          icon={SmartPhone01Icon}
          // numeric: a phone shows the digit pad. one-time-code: a password manager that keeps the
          // authenticator (1Password) offers the code itself
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123 456"
          {...register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.code.submitting') : t('admin.code.submit')}
        </Button>
      </form>
      <StepLinks switchLabel={t('admin.code.useRecovery')} onSwitch={onSwitch} onBack={onBack} />
    </>
  );
}

function RecoveryStep({ challenge, onEnded, onSwitch, onBack }: CodeStepProps) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(recoveryCodeInputSchema, { error: contractErrorMap }),
    defaultValues: { method: 'recovery' as const, challenge, code: '' },
  });

  useEffect(() => {
    setFocus('code');
  }, [setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await finishSignIn(values);
      await navigate({ to: '/' });
    } catch (error) {
      const refusal = codeRefusal(error);
      if (refusal?.kind === 'ended') {
        onEnded();
        return;
      }
      if (refusal?.kind === 'wrong') {
        resetField('code');
        setError('code', { message: refusal.text }, { shouldFocus: true });
        return;
      }
      applyApiError(error, RECOVERY_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.code.recoveryTitle')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.code.recoverySubtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('admin.code.recoveryLabel')}
          icon={Key01Icon}
          // Off: a recovery code must never be saved or offered again by the browser. The schema
          // takes small letters and dashes too (recoveryCodeSchema), so it is typed as printed
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="7KQ2-M9XD-4PRT"
          {...register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.code.submitting') : t('admin.code.submit')}
        </Button>
      </form>
      <StepLinks switchLabel={t('admin.code.useApp')} onSwitch={onSwitch} onBack={onBack} />
    </>
  );
}

// The two ways out of a code step, as text links under the form
function StepLinks({
  switchLabel,
  onSwitch,
  onBack,
}: {
  switchLabel: string;
  onSwitch: () => void;
  onBack: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-7 grid justify-items-center gap-3 text-body-sm">
      <button
        type="button"
        onClick={onSwitch}
        className="font-medium text-brand underline-offset-[3px] hover:underline"
      >
        {switchLabel}
      </button>
      <BackLink onBack={onBack} label={t('admin.code.back')} />
    </div>
  );
}
