import {
  Archive02Icon,
  ArchiveRestoreIcon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Edit02Icon,
  Layers01Icon,
  MoreHorizontalIcon,
  PlusSignIcon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { adminPlanRoutes, PLAN_PRODUCT_VIEWS, type PlanProduct } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  PageHeader,
  SegmentedControl,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import { Notice } from '../components/notice';
import { ArchiveDialog, refusalText, useRestorePlan } from '../components/plan-archive';
import { PlanStatusPill, PlanTypePill } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, planListQuery, type PlanView, usePriceLines } from '../lib/plans';
import { DRAFT_KEY, draftQuery } from '../lib/releases';
import { useCan } from '../lib/staff';

// Step 23b.6: Plans (decision 8), platform.plans.read. The draft's products: the current ones in
// the website's order, with Move up / down, and the archived ones. A row opens the product's page.
// Nothing here changes the website: Publish (23b.7) does.

const column = dataTableColumns<PlanProduct>();

export function PlansPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.plans.manage');
  const canPublish = useCan('platform.plans.publish');
  const priceLines = usePriceLines();
  // The view is not in the address: the list is short, and a link to the archived ones is rare
  const [view, setView] = useState<PlanView>('current');
  const [archiving, setArchiving] = useState<PlanProduct | null>(null);

  const list = useQuery(planListQuery(view));
  // Step 23b.7: whether the draft differs from the website, for the line above the list. The
  // API works the changes out; this page only counts them
  const draft = useQuery(draftQuery());
  const changes = draft.data?.changes.length ?? 0;
  const live = draft.data?.live ?? null;
  const rows = list.data?.items;

  // useCallback: the columns use it, and a new function on every render would rebuild them
  const open = useCallback(
    (product: PlanProduct) => {
      void navigate({ to: '/plans/$planId', params: { planId: product.id } });
    },
    [navigate],
  );

  // The API answers a move with the whole current list in its new order, so the table is drawn
  // from that answer at once; the product pages are asked again for their new version
  const move = useMutation({
    mutationFn: ({ product, direction }: { product: PlanProduct; direction: 'up' | 'down' }) =>
      call(adminPlanRoutes.moveProduct, {
        params: { id: product.id },
        body: { direction, version: product.version },
      }),
    onSuccess: async (next) => {
      queryClient.setQueryData(planListQuery('current').queryKey, next);
      await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'product'] });
      // Step 23b.7: a move changes the draft's change list too ("place on the page"). Found in
      // the smoke run: without this, Publish listed the draft from before the move
      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
    },
    // No dialog to show it in. A clash means the list on screen is old: the toast says so, and the
    // list is asked again, so the next click moves what the person sees
    onError: async (error) => {
      toast(refusalText(error));
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
    },
  });
  const restore = useRestorePlan();
  // mutate is stable; the mutation objects are new on every render and would rebuild the columns
  const { mutate: moveProduct, isPending: moving } = move;
  const { mutate: restoreProduct, isPending: restoring } = restore;

  const columns = useMemo(() => {
    const count = rows?.length ?? 0;
    return column.columns([
      column.display({
        id: 'product',
        header: t('admin.plans.columns.product'),
        meta: { card: 'title' },
        cell: ({ row }) => (
          <span className="grid">
            <span className="font-medium text-ink">{row.original.name.en}</span>
            {/* The code names it in links and, from step 24, on every subscription */}
            <span className="font-mono text-caption font-normal text-ink-3">
              {row.original.code}
            </span>
          </span>
        ),
      }),
      column.accessor('type', {
        header: t('admin.plans.columns.type'),
        enableSorting: false,
        meta: { card: 'subtitle' },
        cell: ({ getValue }) => <PlanTypePill type={getValue()} />,
      }),
      column.display({
        id: 'price',
        header: t('admin.plans.columns.price'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const lines = priceLines(row.original);
          return (
            <span className="grid whitespace-nowrap tabular-nums">
              {lines.length === 0 ? '—' : lines.map((line) => <span key={line}>{line}</span>)}
            </span>
          );
        },
      }),
      column.display({
        id: 'website',
        header: t('admin.plans.columns.website'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const { showOnWebsite, highlight } = row.original;
          let words = t('admin.plans.hidden');
          if (showOnWebsite) words = t(highlight ? 'admin.plans.highlighted' : 'admin.plans.shown');
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
              <HugeiconsIcon
                icon={showOnWebsite ? ViewIcon : ViewOffSlashIcon}
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
              {words}
            </span>
          );
        },
      }),
      column.display({
        id: 'status',
        header: t('admin.plans.columns.status'),
        meta: { card: 'detail' },
        cell: ({ row }) => <PlanStatusPill product={row.original} />,
      }),
      column.display({
        id: 'changed',
        header: t('admin.plans.columns.changed'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const { archivedAt, updatedAt } = row.original;
          return (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {archivedAt === null
                ? format.date(new Date(updatedAt))
                : t('admin.plans.archivedOn', { date: format.date(new Date(archivedAt)) })}
            </span>
          );
        },
      }),
      column.display({
        id: 'actions',
        header: () => <span className="sr-only">{t('admin.plans.columns.actions')}</span>,
        meta: { align: 'end', card: 'trailing' },
        cell: ({ row }) => {
          const product = row.original;
          const name = product.name.en;
          const current = product.archivedAt === null;
          return (
            // The row opens the product on a click or Enter. React passes the buttons' and the
            // menu's events up its own tree (through the menu's portal too), so without this
            // wrapper a Move up would also open the product. `contents`: it draws no box
            <div
              className="contents"
              onClick={(event) => {
                event.stopPropagation();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
              }}
            >
              <span className="inline-flex items-center gap-0.5">
                {canManage && current && (
                  <>
                    <IconButton
                      icon={ArrowUp01Icon}
                      label={t('admin.plans.moveUp', { name })}
                      disabled={row.index === 0 || moving}
                      className="-my-1"
                      onClick={() => {
                        moveProduct({ product, direction: 'up' });
                      }}
                    />
                    <IconButton
                      icon={ArrowDown01Icon}
                      label={t('admin.plans.moveDown', { name })}
                      disabled={row.index === count - 1 || moving}
                      className="-my-1"
                      onClick={() => {
                        moveProduct({ product, direction: 'down' });
                      }}
                    />
                  </>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      icon={MoreHorizontalIcon}
                      label={t('admin.plans.actionsFor', { name })}
                      className="-my-1"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {/* Without platform.plans.manage the page opens read-only: "Open", not "Edit" */}
                    <DropdownMenuItem
                      icon={Edit02Icon}
                      onSelect={() => {
                        open(product);
                      }}
                    >
                      {t(canManage && current ? 'admin.plans.edit' : 'admin.plans.open')}
                    </DropdownMenuItem>
                    {canManage && current && (
                      <DropdownMenuItem
                        icon={Archive02Icon}
                        onSelect={() => {
                          setArchiving(product);
                        }}
                      >
                        {t('admin.plans.archive')}
                      </DropdownMenuItem>
                    )}
                    {canManage && !current && (
                      <DropdownMenuItem
                        icon={ArchiveRestoreIcon}
                        disabled={restoring}
                        onSelect={() => {
                          restoreProduct(product);
                        }}
                      >
                        {t('admin.plans.restore')}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          );
        },
      }),
    ]);
  }, [
    t,
    format,
    priceLines,
    rows,
    canManage,
    moving,
    restoring,
    moveProduct,
    restoreProduct,
    open,
  ]);

  const add = canManage && (
    <Button
      onClick={() => {
        void navigate({ to: '/plans/new' });
      }}
    >
      <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
      {t('admin.plans.add')}
    </Button>
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.plans.title')}
        description={t('admin.plans.description')}
        actions={add}
      />
      {changes > 0 && (
        <Notice
          action={
            <Link
              to="/publish"
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t(canPublish ? 'admin.plans.review' : 'admin.plans.seeChanges')}
            </Link>
          }
        >
          {live === null
            ? t('admin.plans.draftFirst')
            : t('admin.plans.draftChanged', { count: changes, number: live.number })}
        </Notice>
      )}
      <div>
        <SegmentedControl
          label={t('admin.plans.views.label')}
          value={view}
          options={PLAN_PRODUCT_VIEWS.map((value) => ({
            value,
            label: t(`admin.plans.views.${value}`),
          }))}
          onChange={setView}
        />
      </div>

      {list.isError ? (
        <EmptyState
          tone="crit"
          icon={Layers01Icon}
          title={t('admin.plans.loadFailed')}
          description={list.error instanceof ApiRequestError ? problemText(list.error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void list.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        rows && (
          <DataTable
            label={t('admin.plans.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            empty={
              view === 'current' ? (
                <EmptyState
                  icon={Layers01Icon}
                  title={t('admin.plans.emptyTitle')}
                  description={t('admin.plans.emptyBody')}
                  action={add}
                />
              ) : (
                <EmptyState
                  icon={Archive02Icon}
                  title={t('admin.plans.emptyArchivedTitle')}
                  description={t('admin.plans.emptyArchivedBody')}
                />
              )
            }
          />
        )
      )}

      <Dialog
        open={archiving !== null}
        onOpenChange={(next) => {
          if (!next) setArchiving(null);
        }}
      >
        {archiving !== null && (
          <ArchiveDialog
            key={archiving.id}
            product={archiving}
            onDone={() => {
              setArchiving(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
