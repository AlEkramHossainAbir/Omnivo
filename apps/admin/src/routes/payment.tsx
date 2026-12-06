import {
  ArrowLeft01Icon,
  ArrowReloadHorizontalIcon,
  CreditCardIcon,
  Pdf01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  addPaymentNoteInputSchema,
  type ConsolePayment,
  consolePaymentRoutes,
  contractErrorMap,
  isZeroMoney,
  PAYMENT_NOTE_MAX,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  FormAlert,
  PageHeader,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';

import { PaymentStatusPill } from '../components/console-pills';
import { ApiRequestError, call } from '../lib/api';
import { dayDate, PAYMENTS_KEY, paymentQuery, WORKSPACES_KEY } from '../lib/console';
import { applyApiError, problemText } from '../lib/form-errors';
import { useMoney } from '../lib/plans';
import { localTimeZone, useCan } from '../lib/staff';

// Step 24d.5 (D7, D8): one payment, platform.payments.read. What it was for and what it cost (the
// lines, the coupon, the unused days), how it was paid (the gateway's facts, or the bank transfer
// Finance typed), its receipt, and the team's notes. "Check with SSLCommerz" asks the gateway again
// about a payment still started. Nothing here changes what was paid: a mistake is put right at the
// bank and written down as a note (no refunds in Omnivo, 24b's B9).

const linkClass = 'font-medium text-brand underline-offset-3 hover:underline';

function BackToList() {
  const { t } = useLocale();
  return (
    <Link
      to="/payments"
      className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
      {t('admin.payment.back')}
    </Link>
  );
}

// One fact: a caption label over its value, as the ERP's document pages draw them
// wrap-anywhere, not break-words: a gateway's ID is one long word, and only `anywhere` lets the
// grid's column shrink below it (break-words breaks the word but still sizes the column to it,
// 9px too wide on a 390px phone)
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-caption text-ink-3">{label}</dt>
      <dd className="text-body-sm wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}

function PaymentView({ payment }: { payment: ConsolePayment }) {
  const { t, format } = useLocale();
  const money = useMoney();
  const queryClient = useQueryClient();
  const canNote = useCan('platform.payments.record');
  const canSeeWorkspace = useCan('platform.workspaces.read');
  const dateTime = (iso: string) => format.dateTime(new Date(iso), localTimeZone());

  // The settle of 24b again: the answer is the payment, as it is now
  const check = useMutation({
    mutationFn: () => call(consolePaymentRoutes.check, { params: { paymentId: payment.id } }),
    onSuccess: async (fresh) => {
      queryClient.setQueryData(paymentQuery(fresh.id).queryKey, fresh);
      // Paid now: the lists, the totals and the workspace's plan moved with it
      await queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY });
      toast(
        fresh.status === 'started'
          ? t('admin.payment.stillStarted')
          : t('admin.payment.checked', { status: t(`admin.paymentStatuses.${fresh.status}`) }),
      );
    },
    // 503 billing_payments_off (no store on this server), or no answer from SSLCommerz
    onError: (error) => {
      toast(error instanceof ApiRequestError ? problemText(error) : t('admin.payment.checkFailed'));
    },
  });

  const title = payment.receipt?.number ?? t('admin.payment.untitled');
  const download = payment.receipt?.download ?? null;
  const actions = (
    <>
      {/* Only while started, and only through the gateway: a bank transfer and a payment of ৳0
          are paid when they are made */}
      {payment.status === 'started' && payment.method === 'sslcommerz' && (
        <Button
          variant="secondary"
          disabled={check.isPending}
          onClick={() => {
            check.mutate();
          }}
        >
          <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={17} strokeWidth={1.5} />
          {check.isPending ? t('admin.payment.checking') : t('admin.payment.check')}
        </Button>
      )}
      {/* A real link that looks like the secondary button. The receipt's address is signed and
          ends after a while; the payment is asked again when the tab comes back into focus
          (React Query's own refetch, the answer being 30 seconds old by then), with a fresh one */}
      {download && (
        <a
          href={download.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-body font-medium whitespace-nowrap text-ink shadow-sm transition-colors duration-150 hover:bg-subtle"
        >
          <HugeiconsIcon icon={Pdf01Icon} size={17} strokeWidth={1.5} />
          {t('admin.payment.download')}
        </a>
      )}
    </>
  );

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <BackToList />
        <PageHeader
          title={title}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <PaymentStatusPill status={payment.status} />
              {canSeeWorkspace ? (
                <Link
                  to="/workspaces/$tenantId"
                  params={{ tenantId: payment.workspace.id }}
                  className={linkClass}
                >
                  {payment.workspace.name}
                </Link>
              ) : (
                <span>{payment.workspace.name}</span>
              )}
            </span>
          }
          actions={actions}
        />
      </div>

      {payment.status === 'paid' && payment.receipt?.download === null && (
        <p role="status" className="text-body-sm text-ink-3">
          {t('admin.payment.preparing')}
        </p>
      )}

      <Card>
        <CardHeader title={t('admin.payment.facts')} />
        <dl className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 pt-3 pb-5 sm:grid-cols-3">
          <Fact label={t('admin.payment.plan')}>
            {t('admin.payments.planInterval', {
              plan: payment.plan.name.en,
              interval: t(`admin.workspaces.intervals.${payment.interval}`),
            })}
          </Fact>
          <Fact label={t('admin.payment.kind')}>{t(`admin.payments.kinds.${payment.kind}`)}</Fact>
          <Fact label={t('admin.payment.method')}>
            {t(`admin.payments.methods.${payment.method}`)}
          </Fact>
          <Fact label={t('admin.payment.release')}>
            {t('admin.payment.releaseNumber', { number: payment.release })}
          </Fact>
          <Fact label={t('admin.payment.days')}>
            <span className="tabular-nums">
              {t('admin.payment.daysValue', {
                from: format.date(new Date(payment.startsAt)),
                to: format.date(new Date(payment.endsAt)),
              })}
            </span>
          </Fact>
          <Fact label={t('admin.payment.started')}>
            <span className="tabular-nums">{dateTime(payment.createdAt)}</span>
            {payment.createdBy !== null && (
              <span className="block text-caption text-ink-3">
                {t('admin.payment.by', { name: payment.createdBy.name })}
              </span>
            )}
          </Fact>
          <Fact label={t('admin.payment.paidAt')}>
            {payment.paidAt === null ? (
              '—'
            ) : (
              <span className="tabular-nums">{dateTime(payment.paidAt)}</span>
            )}
          </Fact>
          {/* A paid payment whose days wait for the ones before them (a renewal, a smaller plan) */}
          {payment.status === 'paid' && (
            <Fact label={t('admin.payment.applied')}>
              {payment.appliedAt === null
                ? t('admin.payment.waits', { date: format.date(new Date(payment.startsAt)) })
                : dateTime(payment.appliedAt)}
            </Fact>
          )}
        </dl>
      </Card>

      <Card>
        <CardHeader title={t('admin.payment.lines')} />
        <div className="grid gap-2 px-5 pt-3 pb-5 text-body-sm">
          <ul className="grid gap-1.5">
            {payment.lines.map((line) => (
              <li key={line.code} className="flex justify-between gap-3">
                <span className="grid min-w-0">
                  <span>
                    {line.quantity > 1
                      ? t('admin.bankTransfer.line', {
                          name: line.name.en,
                          quantity: format.number(line.quantity),
                        })
                      : line.name.en}
                  </span>
                  {line.prorated && (
                    <span className="text-caption text-ink-3">
                      {t('admin.bankTransfer.prorated')}
                    </span>
                  )}
                </span>
                <span className="tabular-nums">{money(line.amount)}</span>
              </li>
            ))}
          </ul>
          {payment.couponCode !== null && (
            <p className="flex justify-between gap-3 text-ink-2">
              <span>{t('admin.bankTransfer.couponLine', { code: payment.couponCode })}</span>
              <span className="tabular-nums">−{money(payment.discount)}</span>
            </p>
          )}
          {!isZeroMoney(payment.credit) && (
            <p className="flex justify-between gap-3 text-ink-2">
              <span>{t('admin.bankTransfer.credit')}</span>
              <span className="tabular-nums">−{money(payment.credit)}</span>
            </p>
          )}
          <p className="flex justify-between gap-3 border-t border-line pt-2 font-medium text-ink">
            <span>{t('admin.bankTransfer.total')}</span>
            <span className="tabular-nums">{money(payment.total)}</span>
          </p>
        </div>
      </Card>

      {payment.gateway !== null && (
        <Card>
          <CardHeader
            title={t('admin.payment.gateway')}
            subtitle={t('admin.payment.gatewayHint')}
          />
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 pt-3 pb-5 sm:grid-cols-3">
            <Fact label={t('admin.payment.tranId')}>
              <span className="font-mono">{payment.gateway.tranId}</span>
            </Fact>
            <Fact label={t('admin.payment.valId')}>
              <span className="font-mono">{payment.gateway.valId ?? '—'}</span>
            </Fact>
            <Fact label={t('admin.payment.bankTranId')}>
              <span className="font-mono">{payment.gateway.bankTranId ?? '—'}</span>
            </Fact>
            <Fact label={t('admin.payment.paidWith')}>{payment.paidWith ?? '—'}</Fact>
            <Fact label={t('admin.payment.fee')}>
              {payment.gateway.fee === null ? '—' : money(payment.gateway.fee)}
            </Fact>
            <Fact label={t('admin.payment.storeAmount')}>
              {payment.gateway.storeAmount === null ? '—' : money(payment.gateway.storeAmount)}
            </Fact>
          </dl>
        </Card>
      )}

      {payment.bankTransfer !== null && (
        <Card>
          <CardHeader title={t('admin.payment.bankTransfer')} />
          <dl className="grid grid-cols-2 gap-x-5 gap-y-4 px-5 pt-3 pb-5 sm:grid-cols-3">
            <Fact label={t('admin.payment.receivedOn')}>
              {format.date(dayDate(payment.bankTransfer.receivedOn))}
            </Fact>
            <Fact label={t('admin.payment.reference')}>
              <span className="font-mono">{payment.bankTransfer.reference}</span>
            </Fact>
            <Fact label={t('admin.payment.recordedBy')}>
              {payment.bankTransfer.recordedBy?.fullName ?? t('admin.payment.nobody')}
            </Fact>
          </dl>
        </Card>
      )}

      <NotesCard payment={payment} canNote={canNote} />
    </div>
  );
}

// The team's notes, oldest first. Never shown to the workspace. A note is never changed or deleted:
// a wrong one is put right by the next
function NotesCard({ payment, canNote }: { payment: ConsolePayment; canNote: boolean }) {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addPaymentNoteInputSchema, { error: contractErrorMap }, { raw: true }),
    defaultValues: { text: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = await call(consolePaymentRoutes.addNote, {
        params: { paymentId: payment.id },
        body: values,
      });
      queryClient.setQueryData(paymentQuery(saved.id).queryKey, saved);
      // The workspace's history lists the note too
      await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY });
      reset();
      toast(t('admin.payment.noteAdded'));
    } catch (error) {
      applyApiError(error, ['text'], setError);
    }
  });

  return (
    <Card>
      <CardHeader title={t('admin.payment.notes')} subtitle={t('admin.payment.notesHint')} />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        {payment.notes.length === 0 ? (
          <p className="text-body-sm text-ink-3">{t('admin.payment.noNotes')}</p>
        ) : (
          <ul className="grid divide-y divide-line">
            {payment.notes.map((note) => (
              <li key={note.id} className="grid gap-1 py-3 first:pt-0 last:pb-0">
                <p className="text-body-sm whitespace-pre-line text-ink">{note.text}</p>
                <p className="text-caption text-ink-3 tabular-nums">
                  {t('admin.workspace.historyBy', {
                    name: note.by?.fullName ?? t('admin.payment.nobody'),
                    date: format.dateTime(new Date(note.createdAt), localTimeZone()),
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
        {canNote && (
          <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-3">
            {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
            <TextAreaField
              label={t('admin.payment.addNote')}
              hint={t('admin.payment.addNoteHint')}
              placeholder={t('admin.payment.notePlaceholder')}
              maxLength={PAYMENT_NOTE_MAX}
              {...register('text')}
              error={errors.text?.message}
            />
            <Button
              type="submit"
              variant="secondary"
              className="justify-self-start"
              disabled={isSubmitting}
            >
              {isSubmitting ? t('common.saving') : t('admin.payment.saveNote')}
            </Button>
          </form>
        )}
      </div>
    </Card>
  );
}

export function PaymentPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { paymentId } = useParams({ from: '/console/payments/$paymentId' });
  const payment = useQuery(paymentQuery(paymentId));

  if (payment.isError) {
    const missing = payment.error instanceof ApiRequestError && payment.error.status === 404;
    return (
      <div className="grid gap-5">
        <BackToList />
        <EmptyState
          tone="crit"
          icon={CreditCardIcon}
          title={t(missing ? 'admin.payment.notFound' : 'admin.payment.loadFailed')}
          description={
            !missing && payment.error instanceof ApiRequestError ? problemText(payment.error) : ''
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (missing) void navigate({ to: '/payments' });
                else void payment.refetch();
              }}
            >
              {missing ? t('admin.payment.back') : t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }
  if (!payment.data) return null;
  return <PaymentView key={payment.data.id} payment={payment.data} />;
}
