import {
  Archive02Icon,
  ArchiveRestoreIcon,
  CouponPercentIcon,
  Edit02Icon,
  MoreHorizontalIcon,
  PlusSignIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  consoleCouponRoutes,
  PLAN_COUPON_VIEWS,
  type PlanCoupon,
  type PlanCouponView,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  FormAlert,
  IconButton,
  PageHeader,
  SegmentedControl,
  toast,
} from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { CouponDialog } from '../components/coupon-dialog';
import { CouponStatusPill } from '../components/console-pills';
import { refusalText } from '../components/plan-archive';
import { SearchBox } from '../components/search-box';
import { ApiRequestError, call } from '../lib/api';
import { COUPONS_KEY, couponsQuery, dayDate } from '../lib/console';
import { problemText } from '../lib/form-errors';
import { planListQuery, useMoney } from '../lib/plans';
import { useCan } from '../lib/staff';

// Step 24d.5 (D9): Coupons, platform.coupons.read (super admins, catalog managers and Finance). The
// platform's own coupons, which the app's checkout takes (24b), never a shop's. Newest first, paged
// by the server, with how many paid payments took each. Add, change, archive and restore need
// platform.coupons.manage; the others see the list only.

const column = dataTableColumns<PlanCoupon>();

type Acting = { kind: 'edit'; coupon: PlanCoupon | null } | { kind: 'archive'; coupon: PlanCoupon };

export function CouponsPage() {
  const { t, format } = useLocale();
  const money = useMoney();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.coupons.manage');
  // Not in the address: the list is short, and a link to a search is rare (like the plans' view)
  const [view, setView] = useState<PlanCouponView>('current');
  const [search, setSearch] = useState('');
  const [acting, setActing] = useState<Acting | null>(null);
  // The plans' names for the Plans column; the list itself has only their codes
  const plans = useQuery(planListQuery('current'));

  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(couponsQuery(view, search));
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Restore does not ask: the checkout takes the code again, and Archive takes it away again. A
  // refusal has no dialog to show it in, so the toast says it
  const restore = useMutation({
    mutationFn: (coupon: PlanCoupon) =>
      call(consoleCouponRoutes.restore, {
        params: { id: coupon.id },
        body: { version: coupon.version },
      }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: COUPONS_KEY });
      toast(t('admin.coupons.restored', { code: saved.code }));
    },
    onError: async (failure) => {
      toast(refusalText(failure));
      await queryClient.invalidateQueries({ queryKey: COUPONS_KEY });
    },
  });
  const { mutate: restoreCoupon, isPending: restoring } = restore;

  const columns = useMemo(() => {
    const planName = (code: string) =>
      plans.data?.items.find((product) => product.code === code)?.name.en ?? code;
    return column.columns([
      column.display({
        id: 'code',
        header: t('admin.coupons.columns.code'),
        meta: { card: 'title' },
        cell: ({ row }) => {
          const { code, planCodes } = row.original;
          return (
            <span className="grid">
              <span className="font-mono font-medium text-ink">{code}</span>
              <span className="text-caption text-ink-3">
                {planCodes.length === 0
                  ? t('admin.coupons.everyPlan')
                  : planCodes.map(planName).join(', ')}
              </span>
            </span>
          );
        },
      }),
      column.display({
        id: 'takesOff',
        header: t('admin.coupons.columns.takesOff'),
        meta: { card: 'subtitle' },
        cell: ({ row }) => {
          const { kind, value, duration, months } = row.original;
          return (
            <span className="grid">
              <span className="whitespace-nowrap tabular-nums">
                {kind === 'percent'
                  ? t('admin.coupons.percentOff', { value: format.number(value) })
                  : t('admin.coupons.amountOff', { amount: money(value) })}
              </span>
              <span className="text-caption text-ink-3">
                {duration === 'first_payment'
                  ? t('admin.coupons.onFirstPayment')
                  : t('admin.coupons.forMonths', { count: months ?? 0 })}
              </span>
            </span>
          );
        },
      }),
      column.display({
        id: 'days',
        header: t('admin.coupons.columns.days'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const { startsOn, lastDay } = row.original;
          const day = (iso: string) => format.date(dayDate(iso));
          let words = t('admin.coupons.anyDay');
          if (startsOn !== null && lastDay !== null) {
            words = t('admin.coupons.between', { from: day(startsOn), to: day(lastDay) });
          } else if (startsOn !== null) {
            words = t('admin.coupons.from', { date: day(startsOn) });
          } else if (lastDay !== null) {
            words = t('admin.coupons.until', { date: day(lastDay) });
          }
          return <span className="whitespace-nowrap text-ink-2 tabular-nums">{words}</span>;
        },
      }),
      column.display({
        id: 'used',
        header: t('admin.coupons.columns.used'),
        meta: { align: 'end', card: 'detail' },
        cell: ({ row }) => {
          const { uses, maxUses } = row.original;
          return (
            <span className="whitespace-nowrap tabular-nums">
              {maxUses === null
                ? t('admin.coupons.used', { count: uses })
                : t('admin.coupons.usedOf', {
                    used: format.number(uses),
                    max: format.number(maxUses),
                  })}
            </span>
          );
        },
      }),
      column.accessor('status', {
        header: t('admin.coupons.columns.status'),
        enableSorting: false,
        meta: { card: 'detail' },
        cell: ({ getValue }) => <CouponStatusPill status={getValue()} />,
      }),
      column.display({
        id: 'actions',
        header: () => <span className="sr-only">{t('admin.coupons.columns.actions')}</span>,
        meta: { align: 'end', card: 'trailing' },
        cell: ({ row }) => {
          if (!canManage) return null;
          const coupon = row.original;
          const archived = coupon.status === 'archived';
          return (
            // The row opens the dialog on a click; the menu's own clicks must not (React passes
            // them up its tree, through the menu's portal too). `contents`: no box of its own
            <div
              className="contents"
              onClick={(event) => {
                event.stopPropagation();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
              }}
            >
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    icon={MoreHorizontalIcon}
                    label={t('admin.coupons.actionsFor', { code: coupon.code })}
                    className="-my-1"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {archived ? (
                    <DropdownMenuItem
                      icon={ArchiveRestoreIcon}
                      disabled={restoring}
                      onSelect={() => {
                        restoreCoupon(coupon);
                      }}
                    >
                      {t('admin.coupons.restore')}
                    </DropdownMenuItem>
                  ) : (
                    <>
                      <DropdownMenuItem
                        icon={Edit02Icon}
                        onSelect={() => {
                          setActing({ kind: 'edit', coupon });
                        }}
                      >
                        {t('admin.coupons.edit')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        icon={Archive02Icon}
                        onSelect={() => {
                          setActing({ kind: 'archive', coupon });
                        }}
                      >
                        {t('admin.coupons.archive')}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      }),
    ]);
  }, [t, format, money, plans.data, canManage, restoring, restoreCoupon]);

  const add = canManage && (
    <Button
      onClick={() => {
        setActing({ kind: 'edit', coupon: null });
      }}
    >
      <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
      {t('admin.coupons.add')}
    </Button>
  );

  let empty = (
    <EmptyState
      icon={CouponPercentIcon}
      title={t('admin.coupons.emptyTitle')}
      description={t('admin.coupons.emptyBody')}
      action={add}
    />
  );
  if (search !== '') {
    empty = (
      <EmptyState
        icon={Search01Icon}
        title={t('admin.coupons.noMatchTitle')}
        description={t('admin.coupons.noMatchBody')}
      />
    );
  } else if (view === 'archived') {
    empty = (
      <EmptyState
        icon={Archive02Icon}
        title={t('admin.coupons.emptyArchivedTitle')}
        description={t('admin.coupons.emptyArchivedBody')}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.coupons.title')}
        description={t('admin.coupons.description')}
        actions={add}
      />
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full max-w-xs">
          <SearchBox
            label={t('admin.coupons.search')}
            placeholder={t('admin.coupons.searchPlaceholder')}
            value={search}
            onSearch={setSearch}
          />
        </div>
        <SegmentedControl
          label={t('admin.coupons.views.label')}
          value={view}
          options={PLAN_COUPON_VIEWS.map((value) => ({
            value,
            label: t(`admin.coupons.views.${value}`),
          }))}
          onChange={setView}
        />
      </div>

      {isError ? (
        <EmptyState
          tone="crit"
          icon={CouponPercentIcon}
          title={t('admin.coupons.loadFailed')}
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
            label={t('admin.coupons.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            // An archived coupon opens nothing: Restore is its one action
            {...(canManage && {
              onRowClick: (coupon: PlanCoupon) => {
                if (coupon.status !== 'archived') setActing({ kind: 'edit', coupon });
              },
            })}
            onEndReached={loadMore}
            empty={empty}
            footer={
              isFetchingNextPage && (
                <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
              )
            }
          />
        )
      )}

      <Dialog
        open={acting !== null}
        onOpenChange={(next) => {
          if (!next) setActing(null);
        }}
      >
        {acting?.kind === 'edit' && (
          <CouponDialog
            key={acting.coupon?.id ?? 'new'}
            coupon={acting.coupon}
            onDone={() => {
              setActing(null);
            }}
          />
        )}
        {acting?.kind === 'archive' && (
          <ArchiveCouponDialog
            key={acting.coupon.id}
            coupon={acting.coupon}
            onDone={() => {
              setActing(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// Archive asks first: the checkout stops taking the code at once. Payments that took it keep their
// discount, and Restore gives the code back
function ArchiveCouponDialog({ coupon, onDone }: { coupon: PlanCoupon; onDone: () => void }) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const archive = useMutation({
    mutationFn: () =>
      call(consoleCouponRoutes.archive, {
        params: { id: coupon.id },
        body: { version: coupon.version },
      }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: COUPONS_KEY });
      toast(t('admin.coupons.archived', { code: saved.code }));
      onDone();
    },
    // A version clash: the list is asked again, so Cancel shows the coupon as it is now
    onError: () => queryClient.invalidateQueries({ queryKey: COUPONS_KEY }),
  });
  return (
    <DialogContent
      title={t('admin.coupons.confirmArchive', { code: coupon.code })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={archive.isPending}
            onClick={() => {
              archive.mutate();
            }}
          >
            {t('admin.coupons.archive')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {archive.error && <FormAlert message={refusalText(archive.error)} />}
        <p className="text-body-sm text-ink-2">{t('admin.coupons.archiveBody')}</p>
      </div>
    </DialogContent>
  );
}
