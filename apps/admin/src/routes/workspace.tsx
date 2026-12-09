import {
  Alert02Icon,
  ArrowLeft01Icon,
  BankIcon,
  Building06Icon,
  Calendar03Icon,
  CalendarAdd01Icon,
  CheckmarkCircle02Icon,
  CreditCardIcon,
  MinusSignCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  type ConsoleWorkspace,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  type PlatformAuditEntry,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  EmptyState,
  PageHeader,
  Pill,
  SectionHeader,
} from '@omnivo/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { BankTransferDialog } from '../components/bank-transfer-dialog';
import { WorkspaceStatePill } from '../components/console-pills';
import { ExtendDaysDialog, type ExtendKind } from '../components/extend-days-dialog';
import { PaymentsTable } from '../components/payments-table';
import { ShopDesignsCard } from '../components/shop-designs-card';
import { ApiRequestError } from '../lib/api';
import {
  ACTION_NAMES,
  auditValueText,
  isAuditField,
  isPlatformAuditAction,
  useAuditFormats,
} from '../lib/audit';
import { endWordsOf, workspaceHistoryQuery, workspaceQuery } from '../lib/console';
import { problemText } from '../lib/form-errors';
import { FEATURE_NAMES } from '../lib/plans';
import { initials, localTimeZone, useCan } from '../lib/staff';

// Step 24d.5 (D4): one workspace, platform.workspaces.read. Its owners, its plan and how much of
// each limit it uses; what the team did to it; its payments. Never what is inside it (its books,
// customers, stock): the console has no way to read them, and no reason to.
//
// The buttons: More trial days and More grace days (platform.workspaces.extend, shown only when the
// rules allow them now: the API's canExtendTrial / canExtendGrace), and Record bank transfer
// (platform.payments.record). Step 29e: the Shop designs card has its own buttons
// (platform.designs.manage).

const linkClass = 'font-medium text-brand underline-offset-3 hover:underline';

type Acting = { kind: 'extend'; extend: ExtendKind } | { kind: 'transfer' } | null;

function BackToList() {
  const { t } = useLocale();
  return (
    <Link
      to="/workspaces"
      className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
      {t('admin.workspace.back')}
    </Link>
  );
}

function WorkspaceView({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t, format } = useLocale();
  const canExtend = useCan('platform.workspaces.extend');
  const canRecord = useCan('platform.payments.record');
  const canSeePayments = useCan('platform.payments.read');
  const [acting, setActing] = useState<Acting>(null);
  const { subscription } = workspace;

  const close = () => {
    setActing(null);
  };

  const actions = (
    <>
      {canExtend && subscription.canExtendTrial && (
        <Button
          variant="secondary"
          onClick={() => {
            setActing({ kind: 'extend', extend: 'trial' });
          }}
        >
          <HugeiconsIcon icon={CalendarAdd01Icon} size={17} strokeWidth={1.5} />
          {t('admin.workspace.extendTrial')}
        </Button>
      )}
      {canExtend && subscription.canExtendGrace && (
        <Button
          variant="secondary"
          onClick={() => {
            setActing({ kind: 'extend', extend: 'grace' });
          }}
        >
          <HugeiconsIcon icon={CalendarAdd01Icon} size={17} strokeWidth={1.5} />
          {t('admin.workspace.extendGrace')}
        </Button>
      )}
      {canRecord && (
        <Button
          onClick={() => {
            setActing({ kind: 'transfer' });
          }}
        >
          <HugeiconsIcon icon={BankIcon} size={17} strokeWidth={1.5} />
          {t('admin.workspace.recordTransfer')}
        </Button>
      )}
    </>
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <BackToList />
        <PageHeader
          title={workspace.name}
          description={
            <>
              <span className="font-mono">{workspace.subdomain}</span>
              {' · '}
              {t('admin.workspace.made', { date: format.date(new Date(workspace.createdAt)) })}
            </>
          }
          actions={actions}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <PlanCard workspace={workspace} />
        <UsageCard workspace={workspace} />
        <OwnersCard workspace={workspace} />
        {/* Step 29e (F1): beside the owners, who are the ones that pick the design */}
        <ShopDesignsCard workspace={workspace} />
        <HistoryCard tenantId={workspace.id} />
      </div>

      {canSeePayments && (
        <section className="grid gap-3">
          <SectionHeader
            title={t('admin.workspace.payments')}
            subtitle={t('admin.workspace.paymentsHint')}
          />
          <PaymentsTable
            filters={{ tenantId: workspace.id }}
            withWorkspace={false}
            empty={
              <EmptyState
                icon={CreditCardIcon}
                title={t('admin.workspace.noPayments')}
                description={t('admin.workspace.noPaymentsBody')}
              />
            }
          />
        </section>
      )}

      <Dialog
        open={acting !== null}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        {acting?.kind === 'extend' && (
          <ExtendDaysDialog
            key={acting.extend}
            kind={acting.extend}
            workspace={workspace}
            onDone={close}
          />
        )}
        {acting?.kind === 'transfer' && <BankTransferDialog workspace={workspace} onDone={close} />}
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan

function PlanCard({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t, format } = useLocale();
  const { subscription } = workspace;
  const day = (iso: string) => format.date(new Date(iso));
  const { nextPeriod, plan, interval } = subscription;
  // While a paid period waits, the days running now end when it starts (24b, decision 52): the
  // stored end is the waiting period's
  const ends = endWordsOf({ ...subscription, nextPeriodStartsAt: nextPeriod?.startsAt ?? null });

  return (
    <Card>
      <CardHeader
        title={t('admin.workspace.plan')}
        actions={<WorkspaceStatePill state={subscription.state} />}
      />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <div className="grid gap-1">
          <p className="text-kpi font-semibold tracking-[-0.03em]">
            {plan === null ? t('admin.workspaces.trial') : plan.name.en}
          </p>
          {interval !== null && (
            <p className="text-label text-ink-3">
              {subscription.release === null
                ? t(`admin.workspaces.intervals.${interval}`)
                : t('admin.workspace.intervalRelease', {
                    interval: t(`admin.workspaces.intervals.${interval}`),
                    number: subscription.release,
                  })}
            </p>
          )}
          <p className="text-body-sm text-ink-2 tabular-nums">
            {ends.key === 'noEnd'
              ? t('admin.workspace.freeNoEnd')
              : t(`admin.workspaces.ends.${ends.key}`, { date: day(ends.at) })}
            {/* The day it goes read only, while its days run: what Support says on the phone */}
            {(subscription.state === 'trialing' || subscription.state === 'active') &&
              nextPeriod === null &&
              subscription.graceEndsAt !== null &&
              ` ${t('admin.workspace.thenReadOnly', { date: day(subscription.graceEndsAt) })}`}
          </p>
          {nextPeriod !== null && (
            <p className="flex items-center gap-1.5 text-body-sm text-ink-2">
              <HugeiconsIcon
                icon={Calendar03Icon}
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
              {t('admin.workspace.next', {
                plan: nextPeriod.plan.name.en,
                interval: t(`admin.workspaces.intervals.${nextPeriod.interval}`),
                date: day(nextPeriod.startsAt),
              })}
            </p>
          )}
          {/* The website's button the owner came from: what to offer when they call */}
          {subscription.periodKind === 'trial' && subscription.chosenPlanCode !== null && (
            <p className="text-body-sm text-ink-2">
              {t('admin.workspace.chosePlan', { code: subscription.chosenPlanCode })}
            </p>
          )}
        </div>

        {subscription.addons.length > 0 && (
          <div className="grid gap-2">
            <p className="text-label font-medium text-ink">{t('admin.workspace.addons')}</p>
            <ul className="grid gap-1 text-body-sm text-ink-2">
              {subscription.addons.map((addon) => (
                <li key={addon.code}>
                  {addon.quantity > 1
                    ? t('admin.workspace.addonQuantity', {
                        name: addon.name.en,
                        quantity: format.number(addon.quantity),
                      })
                    : addon.name.en}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-2">
          <p className="text-label font-medium text-ink">{t('admin.workspace.gives')}</p>
          <ul className="grid gap-1.5">
            {PLAN_FLAG_KEYS.map((key) => {
              const on = subscription.entitlements.features.includes(key);
              return (
                <li key={key} className="flex items-center gap-2 text-body-sm">
                  <HugeiconsIcon
                    icon={on ? CheckmarkCircle02Icon : MinusSignCircleIcon}
                    size={16}
                    strokeWidth={1.5}
                    className={on ? 'shrink-0 text-good' : 'shrink-0 text-ink-3'}
                  />
                  <span className={on ? 'text-ink-2' : 'text-ink-3'}>
                    {t(`admin.featureNames.${FEATURE_NAMES[key]}`)}
                    {/* The icon is never the only sign (CLAUDE.md: never color alone) */}
                    {!on && (
                      <span className="sr-only">{`, ${t('admin.workspace.notIncluded')}`}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="text-caption text-ink-3 tabular-nums">
          {subscription.updatedBy === null
            ? t('admin.workspace.changedBySystem', {
                date: format.dateTime(new Date(subscription.updatedAt), localTimeZone()),
              })
            : t('admin.workspace.changedBy', {
                name: subscription.updatedBy.fullName,
                date: format.dateTime(new Date(subscription.updatedAt), localTimeZone()),
              })}
        </p>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The usage, as the ERP's Plan and billing page draws it (CLAUDE.md → Plan and billing)

// The usage answer's keys are plain strings (a newer API may count more), so the page shows the
// ones it has words for
function isLimitKey(key: string): key is PlanLimitKey {
  return PLAN_LIMIT_KEYS.some((known) => known === key);
}

function UsageCard({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t, format } = useLocale();
  const { usage } = workspace;
  const month = format.month(new Date(`${usage.invoiceMonth}-01T00:00:00`));
  return (
    <Card>
      <CardHeader
        title={t('admin.workspace.usage')}
        subtitle={t('admin.workspace.usageHint', { zone: workspace.timeZone })}
      />
      <ul className="grid gap-4 px-5 pt-3 pb-5">
        {usage.items.map((item) => {
          if (!isLimitKey(item.key)) return null;
          const { used, limit } = item;
          const full = limit !== null && used >= limit;
          const over = limit !== null && used > limit;
          return (
            <li key={item.key} className="grid gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="grid">
                  <span className="text-body-sm font-medium">
                    {t(`admin.featureNames.${FEATURE_NAMES[item.key]}`)}
                  </span>
                  {item.key === 'limit.invoices_per_month' && (
                    <span className="text-caption text-ink-3">
                      {t('admin.workspace.invoicesIn', { month })}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 text-body-sm tabular-nums">
                  {limit === null
                    ? t('admin.workspace.noLimit', { used: format.number(used) })
                    : t('admin.workspace.ofLimit', {
                        used: format.number(used),
                        limit: format.number(limit),
                      })}
                  {full && (
                    <Pill tone="warn" icon={Alert02Icon}>
                      {over ? t('admin.workspace.over') : t('admin.workspace.full')}
                    </Pill>
                  )}
                </span>
              </div>
              {/* A magnitude bar: brand, never a status color; the pill and the words say when
                  it is full */}
              {limit !== null && limit > 0 && (
                <span className="h-1.5 overflow-hidden rounded-full bg-subtle" aria-hidden="true">
                  <span
                    className="block h-full rounded-full bg-brand"
                    style={{ width: `${String(Math.min(100, (used / limit) * 100))}%` }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The owners

function OwnersCard({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t } = useLocale();
  return (
    <Card>
      <CardHeader title={t('admin.workspace.owners')} subtitle={t('admin.workspace.ownersHint')} />
      {workspace.owners.length === 0 ? (
        <p className="px-5 pt-3 pb-5 text-body-sm text-ink-3">{t('admin.workspaces.noOwner')}</p>
      ) : (
        <ul className="grid gap-3 px-5 pt-3 pb-5">
          {workspace.owners.map((owner) => (
            <li key={owner.userId} className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                {initials(owner.fullName)}
              </span>
              <span className="grid min-w-0">
                <span className="truncate text-body-sm font-medium text-ink">{owner.fullName}</span>
                {/* A real mailto: support writes to the owner from here */}
                <a href={`mailto:${owner.email}`} className={`truncate text-caption ${linkClass}`}>
                  {owner.email}
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// What the team did to it: the platform's audit log for this workspace, for everyone who may
// read the workspace (Support has no platform.audit.read, and still needs to see who gave days)

// The fields an entry's line shows as a quote, not as a change: the why
const QUOTED_FIELDS: ReadonlySet<string> = new Set(['reason', 'note']);

function HistoryCard({ tenantId }: { tenantId: string }) {
  const { t } = useLocale();
  const formats = useAuditFormats();
  const { data, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery(
    workspaceHistoryQuery(tenantId),
  );
  const entries = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);

  const line = (entry: PlatformAuditEntry) => {
    const changes = Object.entries(entry.changes);
    const quoted = changes.filter(([field]) => QUOTED_FIELDS.has(field));
    const shown = changes.filter(([field]) => !QUOTED_FIELDS.has(field));
    return (
      <li key={entry.id} className="grid gap-1 py-3 first:pt-0 last:pb-0">
        <p className="text-body-sm font-medium text-ink">
          {isPlatformAuditAction(entry.action)
            ? t(`admin.audit.actions.${ACTION_NAMES[entry.action]}`)
            : entry.action}
        </p>
        <p className="text-caption text-ink-3 tabular-nums">
          {t('admin.workspace.historyBy', {
            name: entry.actor?.fullName ?? t('admin.audit.command'),
            date: formats.dateTime(entry.createdAt),
          })}
        </p>
        {quoted.map(([field, change]) => (
          <q key={field} className="text-body-sm text-ink-2">
            {auditValueText(field, change.to, formats)}
          </q>
        ))}
        {shown.length > 0 && (
          <ul className="grid gap-0.5 text-caption text-ink-2">
            {shown.map(([field, change]) => (
              <li key={field} className="break-words">
                <span className="text-ink-3">
                  {isAuditField(field) ? t(`admin.audit.fields.${field}`) : field}:
                </span>{' '}
                {change.from === null
                  ? auditValueText(field, change.to, formats)
                  : `${auditValueText(field, change.from, formats)} → ${auditValueText(field, change.to, formats)}`}
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Card>
      <CardHeader
        title={t('admin.workspace.history')}
        subtitle={t('admin.workspace.historyHint')}
      />
      <div className="grid gap-3 px-5 pt-3 pb-5">
        {isError ? (
          <p className="text-body-sm text-crit">{t('admin.workspace.historyFailed')}</p>
        ) : !entries ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('admin.workspace.loading')}
          </p>
        ) : entries.length === 0 ? (
          <p className="text-body-sm text-ink-3">{t('admin.workspace.historyEmpty')}</p>
        ) : (
          <ul className="grid divide-y divide-line">{entries.map(line)}</ul>
        )}
        {hasNextPage && (
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-start"
            disabled={isFetchingNextPage}
            onClick={() => {
              void fetchNextPage();
            }}
          >
            {isFetchingNextPage ? t('common.loadingMore') : t('admin.workspace.historyMore')}
          </Button>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The page

export function WorkspacePage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { tenantId } = useParams({ from: '/console/workspaces/$tenantId' });
  const workspace = useQuery(workspaceQuery(tenantId));

  if (workspace.isError) {
    const missing = workspace.error instanceof ApiRequestError && workspace.error.status === 404;
    return (
      <div className="grid gap-5">
        <BackToList />
        <EmptyState
          tone="crit"
          icon={Building06Icon}
          title={t(missing ? 'admin.workspace.notFound' : 'admin.workspace.loadFailed')}
          description={
            !missing && workspace.error instanceof ApiRequestError
              ? problemText(workspace.error)
              : ''
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (missing) void navigate({ to: '/workspaces' });
                else void workspace.refetch();
              }}
            >
              {missing ? t('admin.workspace.back') : t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }
  if (!workspace.data) return null;
  return <WorkspaceView key={workspace.data.id} workspace={workspace.data} />;
}
