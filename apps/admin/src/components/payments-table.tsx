import { CreditCardIcon } from '@hugeicons/core-free-icons';
import type { ConsolePaymentRow } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DataTable, dataTableColumns, EmptyState } from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useCallback, useMemo } from 'react';

import { PaymentStatusPill } from './console-pills';
import { ApiRequestError } from '../lib/api';
import { type PaymentFilters, paymentsQuery } from '../lib/console';
import { problemText } from '../lib/form-errors';
import { useMoney } from '../lib/plans';
import { localTimeZone } from '../lib/staff';

// Step 24d.5: a list of payments, newest first, paged by the server: on the Payments page (every
// workspace's, with the workspace column) and on one workspace's page (its own, without it). A row
// opens the payment.

const column = dataTableColumns<ConsolePaymentRow>();

export function PaymentsTable({
  filters,
  withWorkspace,
  empty,
}: {
  filters: PaymentFilters;
  withWorkspace: boolean;
  empty: ReactNode;
}) {
  const { t, format } = useLocale();
  const money = useMoney();
  const navigate = useNavigate();
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(paymentsQuery(filters));
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const open = useCallback(
    (row: ConsolePaymentRow) => {
      void navigate({ to: '/payments/$paymentId', params: { paymentId: row.id } });
    },
    [navigate],
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('createdAt', {
          header: t('admin.payments.columns.date'),
          // Paged by the server, newest first: no sort in the browser
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.dateTime(new Date(getValue()), localTimeZone())}
            </span>
          ),
        }),
        ...(withWorkspace
          ? [
              column.display({
                id: 'workspace',
                header: t('admin.payments.columns.workspace'),
                meta: { card: 'title' },
                cell: ({ row }) => (
                  <span className="grid min-w-0">
                    <span className="truncate font-medium text-ink">
                      {row.original.workspace.name}
                    </span>
                    <span className="truncate font-mono text-caption font-normal text-ink-3">
                      {row.original.workspace.subdomain}
                    </span>
                  </span>
                ),
              }),
            ]
          : []),
        column.display({
          id: 'plan',
          header: t('admin.payments.columns.plan'),
          meta: { card: withWorkspace ? 'subtitle' : 'title' },
          cell: ({ row }) => (
            <span className="grid">
              <span className={withWorkspace ? undefined : 'font-medium text-ink'}>
                {t('admin.payments.planInterval', {
                  plan: row.original.plan.name.en,
                  interval: t(`admin.workspaces.intervals.${row.original.interval}`),
                })}
              </span>
              <span className="text-caption text-ink-3">
                {t(`admin.payments.kinds.${row.original.kind}`)}
              </span>
            </span>
          ),
        }),
        column.accessor('method', {
          header: t('admin.payments.columns.method'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap text-ink-2">
              {t(`admin.payments.methods.${getValue()}`)}
            </span>
          ),
        }),
        column.accessor('total', {
          header: t('admin.payments.columns.total'),
          enableSorting: false,
          meta: { align: 'end', card: 'trailing' },
          cell: ({ getValue }) => (
            <span className="font-medium whitespace-nowrap tabular-nums">{money(getValue())}</span>
          ),
        }),
        column.accessor('status', {
          header: t('admin.payments.columns.status'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => <PaymentStatusPill status={getValue()} />,
        }),
        column.accessor('receiptNo', {
          header: t('admin.payments.columns.receipt'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const number = getValue();
            return number === null ? (
              <span className="text-ink-3">—</span>
            ) : (
              <span className="font-mono whitespace-nowrap text-ink-2">{number}</span>
            );
          },
        }),
      ]),
    [t, format, money, withWorkspace],
  );

  if (isError) {
    return (
      <EmptyState
        tone="crit"
        icon={CreditCardIcon}
        title={t('admin.payments.loadFailed')}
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
    );
  }
  if (!rows) return null;
  return (
    <DataTable
      label={t('admin.payments.tableLabel')}
      data={rows}
      columns={columns}
      getRowId={(row) => row.id}
      onRowClick={open}
      onEndReached={loadMore}
      empty={empty}
      footer={
        isFetchingNextPage && <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
      }
    />
  );
}
