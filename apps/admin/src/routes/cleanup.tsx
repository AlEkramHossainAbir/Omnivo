import {
  Alert02Icon,
  Building06Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Delete02Icon,
  InformationCircleIcon,
  Mail01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type {
  ConsoleCleanup,
  ConsoleCleanupSignup,
  ConsoleCleanupState,
  ConsoleCleanupWorkspace,
  WorkspaceCleanupMode,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  Pill,
  type PillTone,
  SectionHeader,
} from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { Notice } from '../components/notice';
import { ApiRequestError } from '../lib/api';
import { cleanupQuery } from '../lib/cleanup';
import { problemText } from '../lib/form-errors';
import { initials } from '../lib/staff';

// Step 41 (41.5): what the unused-workspace cleanup will warn about and delete, worked out by the
// API at the moment of the request with the job's own reads. Read only: the team never deletes or
// keeps a workspace from here (a sign-in by a member is what keeps one, U5)

const DAY_MS = 24 * 60 * 60 * 1000;

// The mode's notice. live is warn: what this page lists really goes
const MODE_NOTICE = {
  off: { tone: 'neutral', icon: InformationCircleIcon },
  dry_run: { tone: 'neutral', icon: InformationCircleIcon },
  live: { tone: 'warn', icon: Alert02Icon },
} as const satisfies Record<
  WorkspaceCleanupMode,
  { tone: 'neutral' | 'warn'; icon: IconSvgElement }
>;

// 'due' is brand (work on its way), 'warned' warn (someone must sign in, or it goes)
const STATE_PILL = {
  due: { tone: 'brand', icon: Clock01Icon },
  warned: { tone: 'warn', icon: Mail01Icon },
} as const satisfies Record<ConsoleCleanupState, { tone: PillTone; icon: IconSvgElement }>;

const workspaceColumn = dataTableColumns<ConsoleCleanupWorkspace>();
const signupColumn = dataTableColumns<ConsoleCleanupSignup>();

export function CleanupPage() {
  const { t } = useLocale();
  const { data, isError, error, refetch } = useQuery(cleanupQuery());

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.cleanup.title')} description={t('admin.cleanup.description')} />
      {isError ? (
        <EmptyState
          tone="crit"
          icon={Delete02Icon}
          title={t('admin.cleanup.loadFailed')}
          description={error instanceof ApiRequestError ? problemText(error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        data && <CleanupView cleanup={data} />
      )}
    </div>
  );
}

function CleanupView({ cleanup }: { cleanup: ConsoleCleanup }) {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const mode = MODE_NOTICE[cleanup.mode];
  // Days counted at the server's clock, like every console page, so a wrong clock here never says
  // 89 days for 91
  const now = new Date(cleanup.serverTime).getTime();

  const openWorkspace = useCallback(
    (row: ConsoleCleanupWorkspace) => {
      void navigate({ to: '/workspaces/$tenantId', params: { tenantId: row.tenantId } });
    },
    [navigate],
  );

  const workspaceColumns = useMemo(
    () =>
      workspaceColumn.columns([
        workspaceColumn.display({
          id: 'workspace',
          header: t('admin.cleanup.columns.workspace'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                <HugeiconsIcon icon={Building06Icon} size={16} strokeWidth={1.5} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{row.original.name}</span>
                <span className="block truncate font-mono text-caption font-normal text-ink-3">
                  {row.original.subdomain}
                </span>
              </span>
            </span>
          ),
        }),
        workspaceColumn.accessor('lastActiveAt', {
          header: t('admin.cleanup.columns.lastUsed'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const at = new Date(getValue());
            return (
              <span className="grid">
                <span className="whitespace-nowrap text-ink-2 tabular-nums">{format.date(at)}</span>
                <span className="text-caption text-ink-3 tabular-nums">
                  {t('admin.cleanup.daysAgo', {
                    count: Math.floor((now - at.getTime()) / DAY_MS),
                  })}
                </span>
              </span>
            );
          },
        }),
        workspaceColumn.accessor('state', {
          header: t('admin.cleanup.columns.state'),
          enableSorting: false,
          meta: { card: 'trailing' },
          cell: ({ getValue }) => {
            const state = getValue();
            const pill = STATE_PILL[state];
            return (
              <Pill tone={pill.tone} icon={pill.icon}>
                {t(`admin.cleanup.states.${state}`)}
              </Pill>
            );
          },
        }),
        workspaceColumn.accessor('deletesAt', {
          header: t('admin.cleanup.columns.deletesOn'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const at = getValue();
            return at === null ? (
              <span className="text-ink-3">{t('admin.cleanup.afterWarning')}</span>
            ) : (
              <span className="whitespace-nowrap text-ink-2 tabular-nums">
                {format.date(new Date(at))}
              </span>
            );
          },
        }),
      ]),
    [t, format, now],
  );

  const signupColumns = useMemo(
    () =>
      signupColumn.columns([
        signupColumn.display({
          id: 'person',
          header: t('admin.cleanup.columns.person'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                {initials(row.original.fullName)}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{row.original.fullName}</span>
                <span className="block truncate text-caption font-normal text-ink-3">
                  {row.original.email}
                </span>
              </span>
            </span>
          ),
        }),
        signupColumn.accessor('createdAt', {
          header: t('admin.cleanup.columns.signedUp'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.date(new Date(getValue()))}
            </span>
          ),
        }),
        signupColumn.accessor('workspace', {
          header: t('admin.cleanup.columns.workspace'),
          enableSorting: false,
          meta: { card: 'subtitle' },
          cell: ({ getValue }) => {
            const workspace = getValue();
            return workspace === null ? (
              <span className="text-ink-3">{t('admin.cleanup.noWorkspace')}</span>
            ) : (
              <span className="grid min-w-0">
                <span className="truncate">{workspace.name}</span>
                <span className="truncate font-mono text-caption text-ink-3">
                  {workspace.subdomain}
                </span>
              </span>
            );
          },
        }),
      ]),
    [t, format],
  );

  return (
    <>
      <Notice tone={mode.tone} icon={mode.icon}>
        {t(`admin.cleanup.modes.${cleanup.mode}`)}
      </Notice>

      <div className="grid grid-cols-1 gap-3">
        <SectionHeader
          title={t('admin.cleanup.workspacesTitle')}
          subtitle={t('admin.cleanup.workspacesSubtitle')}
        />
        <DataTable
          label={t('admin.cleanup.workspacesTitle')}
          data={cleanup.workspaces}
          columns={workspaceColumns}
          getRowId={(row) => row.tenantId}
          onRowClick={openWorkspace}
          empty={
            <EmptyState
              icon={CheckmarkCircle02Icon}
              title={t('admin.cleanup.noWorkspacesTitle')}
              description={t('admin.cleanup.noWorkspacesBody')}
            />
          }
        />
        {cleanup.more.workspaces && (
          <p className="text-label text-ink-3">{t('admin.cleanup.firstOnly')}</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3">
        <SectionHeader
          title={t('admin.cleanup.signupsTitle')}
          subtitle={t('admin.cleanup.signupsSubtitle')}
        />
        <DataTable
          label={t('admin.cleanup.signupsTitle')}
          data={cleanup.signups}
          columns={signupColumns}
          getRowId={(row) => row.userId}
          empty={
            <EmptyState
              icon={CheckmarkCircle02Icon}
              title={t('admin.cleanup.noSignupsTitle')}
              description={t('admin.cleanup.noSignupsBody')}
            />
          }
        />
        <p className="text-label text-ink-3">
          {t('admin.cleanup.signupsNote')}
          {cleanup.more.signups && ` ${t('admin.cleanup.firstOnly')}`}
        </p>
      </div>
    </>
  );
}
