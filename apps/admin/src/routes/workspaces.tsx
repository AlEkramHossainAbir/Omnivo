import { Building06Icon, FilterHorizontalIcon } from '@hugeicons/core-free-icons';
import {
  CONSOLE_WORKSPACE_STATES,
  type ConsoleWorkspaceRow,
  type ConsoleWorkspaceState,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  SelectField,
} from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { WorkspaceStatePill } from '../components/console-pills';
import { SearchBox } from '../components/search-box';
import { ApiRequestError } from '../lib/api';
import { endWordsOf, workspacesQuery, type WorkspacesSearch } from '../lib/console';
import { problemText } from '../lib/form-errors';
import { initials } from '../lib/staff';

// Step 24d.5: Workspaces (D3), platform.workspaces.read. Every workspace, newest first, paged by
// the server: who owns it, its plan and when its days end. The search and the state are in the
// address, so Back undoes a filter and a link can open one. A row opens the workspace.

const column = dataTableColumns<ConsoleWorkspaceRow>();

function isState(value: string): value is ConsoleWorkspaceState {
  return CONSOLE_WORKSPACE_STATES.some((state) => state === value);
}

export function WorkspacesPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/workspaces' });
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(workspacesQuery(search));
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // replace: each word typed is not a step Back has to walk through
  const filter = (next: WorkspacesSearch) => {
    void navigate({ to: '/workspaces', search: { ...search, ...next }, replace: true });
  };

  const open = useCallback(
    (row: ConsoleWorkspaceRow) => {
      void navigate({ to: '/workspaces/$tenantId', params: { tenantId: row.id } });
    },
    [navigate],
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'workspace',
          header: t('admin.workspaces.columns.workspace'),
          meta: { card: 'title' },
          // CLAUDE.md → Table: a 30px tile with the initials, the name and an ink-3 sub-line. The
          // subdomain is what an owner reads out on the phone, so it is in Geist Mono
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                {initials(row.original.name)}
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
        column.display({
          id: 'owner',
          header: t('admin.workspaces.columns.owner'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => {
            const { owner, ownerCount } = row.original;
            // A workspace whose every owner left: it happens (an owner deleted their account),
            // and support needs to see it
            if (owner === null)
              return <span className="text-ink-3">{t('admin.workspaces.noOwner')}</span>;
            return (
              <span className="grid min-w-0">
                <span className="truncate">{owner.fullName}</span>
                <span className="truncate text-caption text-ink-3">
                  {ownerCount > 1
                    ? t('admin.workspaces.ownerMore', { email: owner.email, count: ownerCount - 1 })
                    : owner.email}
                </span>
              </span>
            );
          },
        }),
        column.display({
          id: 'plan',
          header: t('admin.workspaces.columns.plan'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const { plan, interval, state } = row.original;
            return (
              <span className="grid justify-items-start gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  {/* A trial has no plan: its pill says "Trial" already, so no name beside it */}
                  {plan !== null && <span className="font-medium text-ink">{plan.name.en}</span>}
                  <WorkspaceStatePill state={state} />
                </span>
                {interval !== null && (
                  <span className="text-caption text-ink-3">
                    {t(`admin.workspaces.intervals.${interval}`)}
                  </span>
                )}
              </span>
            );
          },
        }),
        column.display({
          id: 'ends',
          header: t('admin.workspaces.columns.ends'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const words = endWordsOf(row.original);
            return (
              <span className="whitespace-nowrap text-ink-2 tabular-nums">
                {words.key === 'noEnd'
                  ? t('admin.workspaces.ends.noEnd')
                  : t(`admin.workspaces.ends.${words.key}`, {
                      date: format.date(new Date(words.at)),
                    })}
              </span>
            );
          },
        }),
        column.accessor('createdAt', {
          header: t('admin.workspaces.columns.created'),
          // Paged by the server, newest first: a sort in the browser would sort only the rows it
          // has
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.date(new Date(getValue()))}
            </span>
          ),
        }),
      ]),
    [t, format],
  );

  const stateOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.workspaces.allStates') },
      ...CONSOLE_WORKSPACE_STATES.map((state) => ({
        value: state,
        label: t(`admin.workspaceStates.${state}`),
      })),
    ],
    [t],
  );

  const filtered = search.search !== undefined || search.state !== undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.workspaces.title')}
        description={t('admin.workspaces.description')}
      />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,320px)_minmax(0,240px)]">
        <SearchBox
          label={t('admin.workspaces.search')}
          placeholder={t('admin.workspaces.searchPlaceholder')}
          value={search.search ?? ''}
          onSearch={(next) => {
            filter({ search: next === '' ? undefined : next });
          }}
        />
        <SelectField
          label={t('admin.workspaces.state')}
          icon={FilterHorizontalIcon}
          options={stateOptions}
          value={search.state ?? 'all'}
          onChange={(event) => {
            const value = event.target.value;
            filter({ state: isState(value) ? value : undefined });
          }}
        />
      </div>

      {isError ? (
        <EmptyState
          tone="crit"
          icon={Building06Icon}
          title={t('admin.workspaces.loadFailed')}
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
        rows && (
          <DataTable
            label={t('admin.workspaces.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={Building06Icon}
                title={t(
                  filtered ? 'admin.workspaces.emptyFilteredTitle' : 'admin.workspaces.emptyTitle',
                )}
                description={t(
                  filtered ? 'admin.workspaces.emptyFiltered' : 'admin.workspaces.emptyBody',
                )}
                action={
                  filtered && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        void navigate({ to: '/workspaces', search: {} });
                      }}
                    >
                      {t('admin.workspaces.showAll')}
                    </Button>
                  )
                }
              />
            }
            footer={
              isFetchingNextPage && (
                <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
              )
            }
          />
        )
      )}
    </div>
  );
}
