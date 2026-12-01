import { Copy01Icon, Download04Icon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthSession,
  contractErrorMap,
  type StaffSignInResult,
  staffTwoStepSetupInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Checkbox, FormAlert, TextField, toast } from '@omnivo/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { ApiRequestError } from '../lib/api';
import { applyApiError, codeRefusal, problemText } from '../lib/form-errors';
import { setUpTwoStep, startSession } from '../lib/session';
import { BackLink } from './back-link';
import { QrCode } from './qr-code';

const SETUP_FIELDS = staffTwoStepSetupInputSchema.keyof().options;

type SetupResult = Extract<StaffSignInResult, { step: 'setup' }>;

// The first sign-in, or the first after a super admin's reset (decision 3): set up the app, then
// save the recovery codes. Its own chunk with the QR code's library (sign-in.tsx loads it)
export function TwoStepSetup({
  email,
  result,
  onEnded,
  onBack,
}: {
  email: string;
  result: SetupResult;
  onEnded: () => void;
  onBack: () => void;
}) {
  // The setup's answer: the session (not started yet) and the ten codes, shown once
  const [done, setDone] = useState<{ session: AuthSession; codes: string[] } | null>(null);
  if (done) return <RecoveryCodes email={email} session={done.session} codes={done.codes} />;
  return (
    <SetupForm
      result={result}
      onEnded={onEnded}
      onBack={onBack}
      onDone={(session, codes) => {
        setDone({ session, codes });
      }}
    />
  );
}

// "AB3D EF5G …": the key in groups of four, the way authenticator apps print it, so typing it by
// hand is easier to check. The spaces are only shown; every app takes the key with or without them
function groupKey(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

async function copy(text: string, done: string, failed: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    // The clipboard needs the page's focus and a secure address; it can still refuse
    toast(failed);
  }
}

function SetupForm({
  result,
  onEnded,
  onBack,
  onDone,
}: {
  result: SetupResult;
  onEnded: () => void;
  onBack: () => void;
  onDone: (session: AuthSession, codes: string[]) => void;
}) {
  const { t } = useLocale();
  const {
    register,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(staffTwoStepSetupInputSchema, { error: contractErrorMap }),
    defaultValues: { challenge: result.challenge, code: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const answer = await setUpTwoStep(values);
      onDone(answer.session, answer.recoveryCodes);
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
      applyApiError(error, SETUP_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.setup.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.setup.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-6">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <ol className="grid gap-6">
          <SetupStepItem number={1} text={t('admin.setup.scan')}>
            <div className="mt-4 grid justify-items-center gap-4 sm:justify-items-start">
              <QrCode value={result.otpauthUri} label={t('admin.setup.qrLabel')} />
              <div className="grid w-full gap-2">
                <p className="text-label text-ink-3">{t('admin.setup.cantScan')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {/* select-all: one click takes the whole key, for a copy by hand. It wraps only at
                      the spaces between groups, never inside one */}
                  <code
                    aria-label={t('admin.setup.keyLabel')}
                    className="min-w-0 flex-1 rounded-lg bg-subtle px-3 py-2 font-mono text-body-sm text-ink select-all"
                  >
                    {groupKey(result.secret)}
                  </code>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void copy(
                        result.secret,
                        t('admin.setup.keyCopied'),
                        t('admin.setup.copyFailed'),
                      )
                    }
                  >
                    <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
                    {t('admin.setup.copyKey')}
                  </Button>
                </div>
              </div>
            </div>
          </SetupStepItem>
          <SetupStepItem number={2} text={t('admin.setup.type')}>
            <div className="mt-4">
              <TextField
                label={t('admin.code.label')}
                icon={SmartPhone01Icon}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123 456"
                {...register('code')}
                error={errors.code?.message}
              />
            </div>
          </SetupStepItem>
        </ol>
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.setup.submitting') : t('admin.setup.submit')}
        </Button>
      </form>
      <div className="mt-7 grid justify-items-center text-body-sm">
        <BackLink label={t('admin.code.back')} onBack={onBack} />
      </div>
    </>
  );
}

// A numbered step: a real sequence, so numbers are right here (CLAUDE.md → Stepper). The circle is
// the stepper's 26px one, in brand-soft: neither step is done yet
function SetupStepItem({
  number,
  text,
  children,
}: {
  number: number;
  text: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-3">
      <span
        aria-hidden="true"
        className="grid size-[26px] place-items-center rounded-full bg-brand-soft text-caption font-medium text-brand tabular-nums"
      >
        {number}
      </span>
      <div className="min-w-0">
        <p className="pt-0.5 text-body-sm text-ink">{text}</p>
        {children}
      </div>
    </li>
  );
}

// The ten codes, once, as the API prints them (7KQ2-M9XD-4PRT: staff-auth.service.ts formats them,
// so formatting them here again would double the dashes). The console opens only after the box is ticked, and leaving the page before
// that asks first (beforeunload): a reload would still sign in (the cookie is set), but the codes
// would be gone, and the next lost phone would need a super admin
function RecoveryCodes({
  email,
  session,
  codes,
}: {
  email: string;
  session: AuthSession;
  codes: string[];
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    // preventDefault is what asks; the browser writes its own words (a page can't set them)
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  // A text file, made in the browser: the codes never go to a server to come back as a download
  const download = () => {
    const text = [
      t('admin.codes.fileTitle', { email }),
      t('admin.codes.fileNote'),
      '',
      ...codes,
      '',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'omnivo-admin-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const open = async () => {
    setOpening(true);
    setFailure(null);
    try {
      await startSession(session);
      await navigate({ to: '/' });
    } catch (error) {
      setFailure(error instanceof ApiRequestError ? problemText(error) : 'unknown_error');
      setOpening(false);
    }
  };

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.codes.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.codes.subtitle')}</p>
      <div className="mt-8 grid gap-[18px]">
        {failure && <FormAlert message={failure} />}
        <ul
          aria-label={t('admin.codes.listLabel')}
          className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-control border border-line p-4 font-mono text-body-sm text-ink tabular-nums"
        >
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void copy(codes.join('\n'), t('admin.codes.copied'), t('admin.setup.copyFailed'))
            }
          >
            <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
            {t('admin.codes.copy')}
          </Button>
          <Button variant="secondary" size="sm" onClick={download}>
            <HugeiconsIcon icon={Download04Icon} size={17} strokeWidth={1.5} />
            {t('admin.codes.download')}
          </Button>
        </div>
        <Checkbox
          id="codes-saved"
          label={t('admin.codes.saved')}
          checked={saved}
          // Radix gives true | false | 'indeterminate'; only a real tick counts
          onCheckedChange={(checked) => {
            setSaved(checked === true);
          }}
        />
        <Button className="w-full" disabled={!saved || opening} onClick={() => void open()}>
          {t('admin.codes.continue')}
        </Button>
      </div>
    </>
  );
}
