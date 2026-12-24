import {
  Clock01Icon,
  FilterHorizontalIcon,
  MinusSignCircleIcon,
  PaintBoardIcon,
  Store04Icon,
} from '@hugeicons/core-free-icons';
import {
  type ConsoleDesignRow,
  type ConsoleShopState,
  isShopDesignId,
  SHOP_DESIGN_IDS,
  type ShopDesignId,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  DataTable,
  dataTableColumns,
  Dialog,
  EmptyState,
  PageHeader,
  Pill,
  SelectField,
} from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import bentoPicture from '../assets/designs/bento.webp';
import classicPicture from '../assets/designs/classic.webp';
import { SearchBox } from '../components/search-box';
import { TemplateDialog } from '../components/template-dialog';
import { ApiRequestError } from '../lib/api';
import { templatesQuery, type TemplatesSearch } from '../lib/console';
import { problemText } from '../lib/form-errors';
import { initials } from '../lib/staff';

// Step 42: Templates (platform.designs.manage, super admins only). The shop templates we have, how
// many workspaces are on each, and every workspace with its one template and "Change template". An
// owner never sees this choice: the ERP shows a shop its own template and no other.

// The ERP's Design card draws the same two files (apps/app/src/assets/designs): the console never
// imports from apps/app, so it keeps its own copy
const PICTURES = {
  classic: classicPicture,
  bento: bentoPicture,
} satisfies Record<ShopDesignId, string>;

const SHOP_PILLS = {
  not_set_up: { tone: 'neutral', icon: MinusSignCircleIcon },
  not_open: { tone: 'brand', icon: Clock01Icon },
  open: { tone: 'good', icon: Store04Icon },
} as const satisfies Record<ConsoleShopState, unknown>;

const column = dataTableColumns<ConsoleDesignRow>();

export function TemplatesPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/templates' });
  const [changing, setChanging] = useState<ConsoleDesignRow | null>(null);
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(templatesQuery(search));
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  const counts = data?.pages[0]?.counts;

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const filter = (next: TemplatesSearch) => {
    void navigate({ to: '/templates', search: { ...search, ...next }, replace: true });
  };

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'workspace',
          header: t('admin.workspaces.columns.workspace'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="flex items-center gap-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                {initials(row.original.name)}
              </span>
              <span className="min-w-0">
                <Link
                  to="/workspaces/$tenantId"
                  params={{ tenantId: row.original.id }}
                  className="block truncate font-medium text-ink underline-offset-3 hover:underline"
                >
                  {row.original.name}
                </Link>
                <span className="block truncate font-mono text-caption font-normal text-ink-3">
                  {row.original.subdomain}
                </span>
              </span>
            </span>
          ),
        }),
        column.display({
          id: 'template',
          header: t('admin.templates.columns.template'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            <span className="font-medium text-ink">
              {t(`admin.templates.names.${row.original.design}`)}
            </span>
          ),
        }),
        column.display({
          id: 'shop',
          header: t('admin.templates.columns.shop'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const pill = SHOP_PILLS[row.original.shop];
            return (
              <Pill tone={pill.tone} icon={pill.icon}>
                {t(`admin.templates.shopStates.${row.original.shop}`)}
              </Pill>
            );
          },
        }),
        column.display({
          id: 'change',
          header: () => <span className="sr-only">{t('admin.templates.change')}</span>,
          meta: { card: 'trailing', align: 'end' },
          cell: ({ row }) => (
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('admin.templates.changeLabel', { name: row.original.name })}
              onClick={() => {
                setChanging(row.original);
              }}
            >
              {t('admin.templates.change')}
            </Button>
          ),
        }),
      ]),
    [t],
  );

  const designOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.templates.every') },
      ...SHOP_DESIGN_IDS.map((id) => ({ value: id, label: t(`admin.templates.names.${id}`) })),
    ],
    [t],
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.templates.title')}
        description={t('admin.templates.description')}
      />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {SHOP_DESIGN_IDS.map((id) => (
          <li key={id}>
            <Card className="grid gap-3 p-3">
              {/* The name is right under it, so the picture says nothing more */}
              <img
                src={PICTURES[id]}
                alt=""
                width={640}
                height={400}
                className="aspect-[16/10] w-full rounded-lg border border-line bg-subtle object-cover object-top"
              />
              <div className="grid gap-0.5 px-1 pb-1">
                <h2 className="text-h3 font-semibold text-ink">
                  {t(`admin.templates.names.${id}`)}
                </h2>
                <p className="text-label text-ink-3">{t(`admin.templates.lines.${id}`)}</p>
                {counts && (
                  <p className="text-body-sm text-ink-2 tabular-nums">
                    {t('admin.templates.usedBy', { count: counts[id] })}
                  </p>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>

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
          label={t('admin.templates.columns.template')}
          icon={FilterHorizontalIcon}
          options={designOptions}
          value={search.design ?? 'all'}
          onChange={(event) => {
            const value = event.target.value;
            filter({ design: isShopDesignId(value) ? value : undefined });
          }}
        />
      </div>

      {isError ? (
        <EmptyState
          tone="crit"
          icon={PaintBoardIcon}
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
            label={t('admin.templates.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={PaintBoardIcon}
                title={t('admin.workspaces.emptyFilteredTitle')}
                description={t('admin.workspaces.emptyFiltered')}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void navigate({ to: '/templates', search: {} });
                    }}
                  >
                    {t('admin.workspaces.showAll')}
                  </Button>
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

      <Dialog
        open={changing !== null}
        onOpenChange={(next) => {
          if (!next) setChanging(null);
        }}
      >
        {changing !== null && (
          <TemplateDialog
            key={changing.id}
            workspace={changing}
            current={changing.design}
            onDone={() => {
              setChanging(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
