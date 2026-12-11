import { FilterHorizontalIcon, UserSearch01Icon } from '@hugeicons/core-free-icons';
import { CONSOLE_PERSON_FILTERS, type ConsolePersonRow } from '@omnivo/contracts';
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

import { AccountStatusPill, EmailPill, TeamPill } from '../components/console-pills';
import { SearchBox } from '../components/search-box';
import { ApiRequestError } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { peopleQuery, type PeopleSearch, peopleSearch } from '../lib/people';
import { initials, localTimeZone } from '../lib/staff';

// Step 31a: People (P12), platform.accounts.read (super admins only, P1). Everyone with an Omnivo
// account, newest first, paged by the server. The search and the filter are in the address, like
// Workspaces', so Back undoes a filter and a link can open one. A row opens the person.

const column = dataTableColumns<ConsolePersonRow>();

export function PeoplePage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/people' });
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(peopleQuery(search));
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // replace: each word typed is not a step Back has to walk through
  const filter = (next: PeopleSearch) => {
    void navigate({ to: '/people', search: { ...search, ...next }, replace: true });
  };

  const open = useCallback(
    (row: ConsolePersonRow) => {
      void navigate({ to: '/people/$userId', params: { userId: row.id } });
    },
    [navigate],
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'person',
          header: t('admin.people.columns.person'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                {initials(row.original.fullName)}
              </span>
              <span className="grid min-w-0 justify-items-start gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate font-medium text-ink">{row.original.fullName}</span>
                  {row.original.isStaff && <TeamPill />}
                </span>
                <span className="block max-w-full truncate text-caption font-normal text-ink-3">
                  {row.original.email}
                </span>
              </span>
            </span>
          ),
        }),
        column.display({
          id: 'email',
          header: t('admin.people.columns.email'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => <EmailPill confirmed={row.original.emailConfirmed} />,
        }),
        column.accessor('workspaceCount', {
          header: t('admin.people.columns.workspaces'),
          // Paged by the server, newest first: a sort in the browser would sort only the rows it has
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const count = getValue();
            return count === 0 ? (
              <span className="text-ink-3">{t('admin.people.noWorkspace')}</span>
            ) : (
              <span className="text-ink-2 tabular-nums">{format.number(count)}</span>
            );
          },
        }),
        column.accessor('lastSignedInAt', {
          header: t('admin.people.columns.lastSignedIn'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const at = getValue();
            // NULL: not signed in since the column came (P11), so "not known", never "never"
            return at === null ? (
              <span className="text-ink-3">{t('admin.people.notKnown')}</span>
            ) : (
              <span className="whitespace-nowrap text-ink-2 tabular-nums">
                {format.dateTime(new Date(at), localTimeZone())}
              </span>
            );
          },
        }),
        column.accessor('createdAt', {
          header: t('admin.people.columns.joined'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.date(new Date(getValue()))}
            </span>
          ),
        }),
        column.display({
          id: 'status',
          header: t('admin.people.columns.status'),
          meta: { card: 'trailing' },
          cell: ({ row }) => <AccountStatusPill disabled={row.original.disabledAt !== null} />,
        }),
      ]),
    [t, format],
  );

  const filterOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.people.filters.all') },
      ...CONSOLE_PERSON_FILTERS.map((value) => ({
        value,
        label: t(`admin.people.filters.${value}`),
      })),
    ],
    [t],
  );

  const filtered = search.search !== undefined || search.filter !== undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.people.title')} description={t('admin.people.description')} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,320px)_minmax(0,240px)]">
        <SearchBox
          label={t('admin.people.search')}
          placeholder={t('admin.people.searchPlaceholder')}
          value={search.search ?? ''}
          onSearch={(next) => {
            filter({ search: next === '' ? undefined : next });
          }}
        />
        <SelectField
          label={t('admin.people.filter')}
          icon={FilterHorizontalIcon}
          options={filterOptions}
          value={search.filter ?? 'all'}
          onChange={(event) => {
            // The same parser as the address: anything else is Everyone
            filter({ filter: peopleSearch({ filter: event.target.value }).filter });
          }}
        />
      </div>

      {isError ? (
        <EmptyState
          tone="crit"
          icon={UserSearch01Icon}
          title={t('admin.people.loadFailed')}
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
            label={t('admin.people.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={UserSearch01Icon}
                title={t(filtered ? 'admin.people.emptyFilteredTitle' : 'admin.people.emptyTitle')}
                description={t(filtered ? 'admin.people.emptyFiltered' : 'admin.people.emptyBody')}
                action={
                  filtered && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        void navigate({ to: '/people', search: {} });
                      }}
                    >
                      {t('admin.people.showAll')}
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
