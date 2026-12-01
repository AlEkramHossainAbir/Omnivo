import { CheckmarkCircle02Icon, PackageIcon } from '@hugeicons/core-free-icons';
import type { PlanReleaseSummary } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DataTable, dataTableColumns, EmptyState, PageHeader, Pill } from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { ApiRequestError } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { releasesQuery } from '../lib/releases';
import { localTimeZone } from '../lib/staff';

// Step 23b.7: the releases (decision 8), platform.plans.read. Newest first, paged by the server; a
// row opens the release with its products. The newest is the one on the website.

const column = dataTableColumns<PlanReleaseSummary>();

export function ReleasesPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(releasesQuery());
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  // The website shows the newest release, and the list is newest first
  const liveId = rows?.[0]?.id ?? null;

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const open = useCallback(
    (release: PlanReleaseSummary) => {
      void navigate({ to: '/releases/$releaseId', params: { releaseId: release.id } });
    },
    [navigate],
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'release',
          header: t('admin.releases.columns.release'),
          meta: { card: 'title' },
          cell: ({ row }) => {
            const release = row.original;
            return (
              <span className="grid justify-items-start gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium whitespace-nowrap text-ink tabular-nums">
                    {t('admin.releases.number', { number: release.number })}
                  </span>
                  {release.id === liveId && (
                    <Pill tone="good" icon={CheckmarkCircle02Icon}>
                      {t('admin.releases.live')}
                    </Pill>
                  )}
                </span>
                {release.restoredFrom !== null && (
                  <span className="text-caption font-normal text-ink-3 tabular-nums">
                    {t('admin.releases.again', { number: release.restoredFrom })}
                  </span>
                )}
              </span>
            );
          },
        }),
        column.display({
          id: 'published',
          header: t('admin.releases.columns.published'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.dateTime(new Date(row.original.publishedAt), localTimeZone())}
            </span>
          ),
        }),
        column.display({
          id: 'by',
          header: t('admin.releases.columns.by'),
          meta: { card: 'detail' },
          // null: that person's account is gone; the release stays
          cell: ({ row }) => row.original.publishedBy?.name ?? '—',
        }),
        column.display({
          id: 'products',
          header: t('admin.releases.columns.products'),
          meta: { card: 'detail', align: 'end' },
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              {t('admin.releases.products', { count: row.original.products })}
            </span>
          ),
        }),
        column.display({
          id: 'note',
          header: t('admin.releases.columns.note'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            // Up to 200 characters: two lines here, the whole note on the release's page
            <span className="line-clamp-2 whitespace-normal text-ink-2">
              {row.original.note ?? '—'}
            </span>
          ),
        }),
      ]),
    [t, format, liveId],
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.releases.title')} description={t('admin.releases.description')} />
      {isError ? (
        <EmptyState
          tone="crit"
          icon={PackageIcon}
          title={t('admin.releases.loadFailed')}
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
            label={t('admin.releases.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={PackageIcon}
                title={t('admin.releases.emptyTitle')}
                description={t('admin.releases.emptyBody')}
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
