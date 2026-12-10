import {
  Alert02Icon,
  ArrowReloadHorizontalIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Copy01Icon,
  Delete02Icon,
  Globe02Icon,
  InformationCircleIcon,
  LinkSquare02Icon,
  MinusSignCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  addStorefrontDomainInputSchema,
  contractErrorMap,
  routes,
  STOREFRONT_DOMAIN_CHECK_MINUTES,
  STOREFRONT_DOMAIN_PENDING_DAYS,
  type StorefrontDomain,
  type StorefrontDomainCard,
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
  TextField,
  toast,
} from '@omnivo/ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { DocumentNotice } from './document-notice';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { useTenantId, useTimeZone } from '../lib/workspace';
import { useStorefrontRefresh } from './storefront-parts';

// Step 29f.6 (decisions G1, G3, G6): the "Your own domain" card on Shop settings. A lazy chunk of
// its own, like 29e's Design card: only this card imports storefront-domain.ts's zod calls, so
// Shop settings' first load stays as it was. It reads its own route, not the settings answer:
// the domain has its own version and its own life (the worker moves it while the page is open).

// Under ['storefront', tenantId] like the rest of the menu, so useStorefrontRefresh() reads it
// again with every other storefront answer
function storefrontDomainQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'domain'],
    queryFn: () => call(routes.storefrontDomain.getDomain),
  });
}

// While a domain waits, ask again every minute: the worker checks it every
// STOREFRONT_DOMAIN_CHECK_MINUTES, so a minute is soon enough to see "Active", and seldom enough
// for a tab left open all day. React Query stops asking while the tab is hidden
const PENDING_REFETCH_MS = 60_000;

type CardStatus = 'none' | StorefrontDomain['status'];

const STATUS_PILLS = {
  none: { tone: 'neutral', icon: MinusSignCircleIcon },
  // Work on its way is brand, not warn: nothing is wrong yet (the app's pill rule)
  pending: { tone: 'brand', icon: Clock01Icon },
  active: { tone: 'good', icon: CheckmarkCircle02Icon },
  // G6: the member must act, so warn. Not crit: the shop still works at its Omnivo address
  failed: { tone: 'warn', icon: Alert02Icon },
} as const satisfies Record<
  CardStatus,
  { tone: 'neutral' | 'brand' | 'good' | 'warn'; icon: IconSvgElement }
>;

function errorCodeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

// ---------------------------------------------------------------------------------------------
// The record to add (G3: one CNAME)

// The browser's clipboard can refuse (an old browser, a page not on HTTPS): then the person selects
// the value, which is plain text in the row, and copies it themselves (the share dialog's rule)
function CopyButton({ value }: { value: string }) {
  const { t } = useLocale();
  return (
    <Button
      variant="secondary"
      size="sm"
      className="shrink-0"
      aria-label={t('storefront.domain.copyLabel', { value })}
      onClick={() => {
        navigator.clipboard.writeText(value).then(
          () => {
            toast(t('storefront.domain.copied'));
          },
          () => {
            toast(t('documentOutput.copyFailed'));
          },
        );
      }}
    >
      <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
      {t('storefront.domain.copy')}
    </Button>
  );
}

function RecordBox({ hostname, target }: { hostname: string; target: string }) {
  const { t } = useLocale();
  // A description list, so a screen reader says "Name, www.sunanshop.com" for each row. Values
  // in Geist Mono and wrap-anywhere: a long name breaks inside the box, never past the page
  const rows = [
    { label: t('storefront.domain.recordType'), value: 'CNAME', copy: false },
    { label: t('storefront.domain.recordName'), value: hostname, copy: true },
    { label: t('storefront.domain.recordTarget'), value: target, copy: true },
  ];
  return (
    <div className="grid gap-2">
      <p className="text-label font-medium text-ink">{t('storefront.domain.record')}</p>
      <dl className="rounded-control border border-line">
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 border-t border-line px-3 py-2.5 first:border-t-0 sm:grid-cols-[120px_minmax(0,1fr)_auto]"
          >
            <dt className="text-caption text-ink-3">{row.label}</dt>
            <dd className="font-mono text-body-sm wrap-anywhere text-ink">{row.value}</dd>
            {/* On a phone the button takes its own line under the value, so the value keeps
                the width it needs */}
            <dd className="col-span-2 sm:col-span-1">
              {row.copy && <CopyButton value={row.value} />}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-label text-ink-3">{t('storefront.domain.recordHelp')}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// No domain yet: the form

function AddForm({ onAdded }: { onAdded: (card: StorefrontDomainCard) => void }) {
  const { t } = useLocale();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addStorefrontDomainInputSchema, { error: contractErrorMap }),
    defaultValues: { hostname: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const card = await call(routes.storefrontDomain.addDomain, { body: values });
      toast(t('storefront.domain.added', { hostname: card.domain?.hostname ?? values.hostname }));
      onAdded(card);
    } catch (error) {
      // storefront_domain_format, _ours and _taken name the box; _exists (another tab added one)
      // and storefront_domains_off do not, so they show above the box
      applyApiError(error, ['hostname'], setError);
    }
  });
  const serverError = errors.root?.server?.message;

  return (
    <form
      id="storefront-domain"
      noValidate
      onSubmit={(event) => void onSubmit(event)}
      aria-label={t('storefront.domain.title')}
    >
      <div className="grid gap-5 p-5">
        {serverError !== undefined && <FormAlert message={serverError} />}
        {/* No autocomplete and no spell check: a domain is not a word, and the browser's
            suggestions would be other sites' addresses */}
        <TextField
          label={t('storefront.domain.hostname')}
          icon={Globe02Icon}
          placeholder={t('storefront.domain.hostnamePlaceholder')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="url"
          hint={t('storefront.domain.hostnameHint')}
          {...register('hostname')}
          error={errors.hostname?.message}
        />
      </div>
      <footer className="flex justify-end border-t border-line px-5 py-4">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t('storefront.domain.adding') : t('storefront.domain.add')}
        </Button>
      </footer>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// A domain: what it is waiting for, or what went wrong, and the record

function DomainView({
  card,
  domain,
  onChanged,
}: {
  card: StorefrontDomainCard;
  domain: StorefrontDomain;
  onChanged: (card: StorefrontDomainCard) => void;
}) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const [removing, setRemoving] = useState(false);
  const hostname = domain.hostname;

  const check = useMutation({
    mutationFn: () =>
      call(routes.storefrontDomain.checkDomain, { body: { version: domain.version } }),
    onSuccess: (next) => {
      toast(t('storefront.domain.checkStarted', { hostname }));
      onChanged(next);
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      call(routes.storefrontDomain.removeDomain, { query: { version: domain.version } }),
    onSuccess: (next) => {
      setRemoving(false);
      toast(t('storefront.domain.removed', { hostname }));
      onChanged(next);
    },
  });

  const dateOf = (iso: string) => format.dateTime(new Date(iso), timeZone);
  // Check again needs Cloudflare (503 storefront_domains_off without it); an active domain is
  // already checked every day by the worker, so it has nothing to ask for
  const canCheck = card.available && domain.status !== 'active';

  return (
    <>
      <div className="grid gap-5 p-5">
        {domain.status === 'failed' && domain.failure !== null && (
          <DocumentNotice tone="warn" icon={Alert02Icon}>
            {t(`storefront.domain.failures.${domain.failure}`, {
              days: STOREFRONT_DOMAIN_PENDING_DAYS,
            })}
          </DocumentNotice>
        )}
        {check.error && <FormAlert message={errorCodeOf(check.error)} />}

        <div className="grid gap-1.5">
          {/* The name itself, and once active a real link to it: the owner's first check that it
              works is opening it */}
          {domain.status === 'active' ? (
            <a
              href={`https://${hostname}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-fit items-center gap-1.5 font-mono text-body font-medium wrap-anywhere text-brand underline-offset-3 hover:underline"
            >
              {hostname}
              <HugeiconsIcon icon={LinkSquare02Icon} size={16} strokeWidth={1.5} />
            </a>
          ) : (
            <p className="font-mono text-body font-medium wrap-anywhere text-ink">{hostname}</p>
          )}
          {domain.status === 'pending' && (
            <p className="text-body-sm text-ink-2">
              {t('storefront.domain.pending', {
                hostname,
                minutes: STOREFRONT_DOMAIN_CHECK_MINUTES,
                days: STOREFRONT_DOMAIN_PENDING_DAYS,
              })}
            </p>
          )}
          {domain.status === 'active' && (
            <p className="text-body-sm text-ink-2">
              {t('storefront.domain.active', { hostname })}
              {domain.activeAt !== null &&
                ` ${t('storefront.domain.activeSince', { date: dateOf(domain.activeAt) })}`}
            </p>
          )}
          {domain.detail !== null && domain.status === 'failed' && (
            <p className="text-label wrap-anywhere text-ink-3">
              {t('storefront.domain.detail', { detail: domain.detail })}
            </p>
          )}
        </div>

        {/* The record stays on an active domain too: whoever changes the DNS later must see what
            has to stay. Without Cloudflare (G8) there is no target to show */}
        {card.cnameTarget !== null && <RecordBox hostname={hostname} target={card.cnameTarget} />}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
        {/* Remove is pushed left (the dialog rule for a destructive action) and asks first */}
        <Button
          variant="secondary"
          onClick={() => {
            remove.reset();
            setRemoving(true);
          }}
        >
          <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.5} />
          {t('storefront.domain.remove')}
        </Button>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p className="text-label text-ink-3" role="status">
            {domain.checkedAt === null
              ? t('storefront.domain.notChecked')
              : t('storefront.domain.checked', { date: dateOf(domain.checkedAt) })}
          </p>
          {canCheck && (
            <Button
              variant="secondary"
              disabled={check.isPending}
              onClick={() => {
                check.mutate();
              }}
            >
              <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={17} strokeWidth={1.5} />
              {check.isPending ? t('storefront.domain.checking') : t('storefront.domain.check')}
            </Button>
          )}
        </div>
      </footer>

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent
          title={t('storefront.domain.removeTitle', { hostname })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">{t('storefront.domain.keep')}</Button>
              </DialogClose>
              <Button
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate();
                }}
              >
                {t('storefront.domain.remove')}
              </Button>
            </>
          }
        >
          <div className="grid gap-4">
            <p className="text-body-sm text-ink-2">
              {t('storefront.domain.removeBody', { hostname })}
            </p>
            {remove.error && <FormAlert message={errorCodeOf(remove.error)} />}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// The card

export function DomainCard() {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const refresh = useStorefrontRefresh();
  const query = useQuery({
    ...storefrontDomainQuery(tenantId),
    refetchInterval: (current) =>
      current.state.data?.domain?.status === 'pending' ? PENDING_REFETCH_MS : false,
  });
  const card = query.data;
  const status: CardStatus = card?.domain?.status ?? 'none';

  // The settings answer's shopUrl (View shop, the open card) follows the domain: an active one
  // is the shop's address, a failed or removed one gives the Omnivo address back. When the worker
  // moves the domain while the page is open (the minute's question finds it), read the rest again
  const lastStatus = useRef<CardStatus | null>(null);
  useEffect(() => {
    if (card === undefined) return;
    if (lastStatus.current !== null && lastStatus.current !== status) void refresh();
    lastStatus.current = status;
  }, [card, status, refresh]);

  // Every change answers the whole card, so it goes straight into the cache. An add or a remove
  // changes the status, and the effect above then reads the other answers again
  const changed = (next: StorefrontDomainCard) => {
    queryClient.setQueryData(storefrontDomainQuery(tenantId).queryKey, next);
  };

  const pill = STATUS_PILLS[status];

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <CardHeader
          title={t('storefront.domain.title')}
          subtitle={t('storefront.domain.description')}
        />
        {/* The card header's own padding on the right, its top line (the Online payment card's) */}
        {card !== undefined && (card.available || card.domain !== null) && (
          <span className="shrink-0 pt-[18px] pr-5">
            <Pill tone={pill.tone} icon={pill.icon}>
              {t(`storefront.domain.statuses.${status}`)}
            </Pill>
          </span>
        )}
      </div>
      {query.isError && (
        <p className="px-5 pt-3 pb-5 text-body-sm text-crit">{t('storefront.domain.loadFailed')}</p>
      )}
      {card !== undefined &&
        (card.domain !== null ? (
          // key: a new version (a check, the worker's answer) starts the view's mutations again
          <DomainView
            key={`${card.domain.hostname}-${String(card.domain.version)}`}
            card={card}
            domain={card.domain}
            onChanged={changed}
          />
        ) : card.available ? (
          <AddForm onAdded={changed} />
        ) : (
          // G8: no Cloudflare on this stack. A domain added before the token was taken away still
          // shows above, so it can be removed
          <div className="p-5">
            <DocumentNotice tone="neutral" icon={InformationCircleIcon}>
              {t('storefront.domain.off')}
            </DocumentNotice>
          </div>
        ))}
    </Card>
  );
}
