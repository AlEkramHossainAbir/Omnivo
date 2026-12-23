import {
  Alert02Icon,
  ArrowLeft01Icon,
  BankIcon,
  Building06Icon,
  Calendar03Icon,
  CalendarAdd01Icon,
  CheckmarkCircle02Icon,
  CreditCardIcon,
  Delete02Icon,
  HourglassIcon,
  MinusSignCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  type ConsoleWorkspace,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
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
import { useState } from 'react';

import { BankTransferDialog } from '../components/bank-transfer-dialog';
import { WorkspaceStatePill } from '../components/console-pills';
import { ExtendDaysDialog, type ExtendKind } from '../components/extend-days-dialog';
import { HistoryCard } from '../components/history-card';
import { Notice } from '../components/notice';
import { PaymentsTable } from '../components/payments-table';
import { PersonDeleteDialog } from '../components/person-delete-dialog';
import { ShopDesignsCard } from '../components/shop-designs-card';
import { ApiRequestError } from '../lib/api';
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

type Acting =
  | { kind: 'extend'; extend: ExtendKind }
  | { kind: 'transfer' }
  // Step 31b: the delete of the one owner who never confirmed, with this workspace
  | { kind: 'delete'; userId: string }
  | null;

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
  const canManagePeople = useCan('platform.accounts.manage');
  const navigate = useNavigate();
  const [acting, setActing] = useState<Acting>(null);
  const { subscription } = workspace;
  // Step 31b (R2): only a workspace whose one owner never confirmed the email can go with them.
  // The API checks every other rule; the dialog shows what stops it
  const [owner] = workspace.owners;
  const deletable =
    canManagePeople &&
    workspace.owners.length === 1 &&
    owner !== undefined &&
    !owner.emailConfirmed;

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
      {deletable && (
        <Button
          variant="secondary"
          onClick={() => {
            setActing({ kind: 'delete', userId: owner.userId });
          }}
        >
          <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.5} />
          {t('admin.workspace.deleteWorkspace')}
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

      {/* Step 41 (41.5): the cleanup warned its owners. warn: someone must sign in, or it goes */}
      {workspace.deletionNotice !== null && (
        <Notice tone="warn" icon={HourglassIcon}>
          {t('admin.workspace.deletionNotice', {
            used: format.date(new Date(workspace.deletionNotice.lastActiveAt)),
            warned: format.date(new Date(workspace.deletionNotice.warnedAt)),
            deletes: format.date(new Date(workspace.deletionNotice.deletesAt)),
          })}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <PlanCard workspace={workspace} />
        <UsageCard workspace={workspace} />
        <OwnersCard workspace={workspace} />
        {/* Step 29e (F1): beside the owners, who are the ones that pick the design */}
        <ShopDesignsCard workspace={workspace} />
        <WorkspaceHistory tenantId={workspace.id} />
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
        {acting?.kind === 'delete' && (
          <PersonDeleteDialog
            userId={acting.userId}
            onDeleted={() => {
              close();
              // replace: Back must not open the deleted workspace's 404
              void navigate({ to: '/workspaces', replace: true });
            }}
          />
        )}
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
  // Step 31a: a super admin opens the owner's account in one click ("the owner of Karim
  // Electronics can't get in"). Without the key the name stays plain text
  const canSeePeople = useCan('platform.accounts.read');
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
                {canSeePeople ? (
                  <Link
                    to="/people/$userId"
                    params={{ userId: owner.userId }}
                    className={`truncate text-body-sm ${linkClass}`}
                  >
                    {owner.fullName}
                  </Link>
                ) : (
                  <span className="truncate text-body-sm font-medium text-ink">
                    {owner.fullName}
                  </span>
                )}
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
// What the team did to it (components/history-card.tsx, shared with a person's page)

function WorkspaceHistory({ tenantId }: { tenantId: string }) {
  const { t } = useLocale();
  const source = useInfiniteQuery(workspaceHistoryQuery(tenantId));
  return <HistoryCard source={source} hint={t('admin.workspace.historyHint')} />;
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
