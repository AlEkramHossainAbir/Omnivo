import {
  FileImportIcon,
  PackageIcon,
  PlusSignIcon,
  Search01Icon,
  Store04Icon,
  WifiDisconnected02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  isTrackingMode,
  MAX_COST_IDS,
  PRODUCT_STATUSES,
  type ProductStatus,
  type ProductSummary,
  type StorefrontProductStatus,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  type DataTableSelection,
  Dialog,
  EmptyState,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  type SortingState,
} from '@omnivo/ui';
import {
  allRows,
  type LocalCopy,
  type LocalProductSort,
  productPage,
  productSummaryOf,
} from '@omnivo/sync';
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, type SyntheticEvent, useCallback, useMemo, useState } from 'react';

import { LocalState, SyncNotice } from '../components/local-state';
import { SelectionBar } from '../components/selection-bar';
import { ListingStatusPill } from '../components/storefront-parts';
import { useLocalData, useLocalQuery } from '../lib/local-data';
import { useCan } from '../lib/permissions';
import { usePlanFeature } from '../lib/plan';
import { categoryAndBelow, categoryOptions, categoryPath } from '../lib/products';
import {
  productCategoriesQuery,
  productCostsQuery,
  productListQuery,
  unitsQuery,
} from '../lib/queries';
import { useSession } from '../lib/session-store';
import { storefrontProductStatusQuery, storefrontSetupQuery } from '../lib/storefront-products';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';

// A row with its buying price: the lowest and highest average cost of its variants. undefined =
// not known here (offline, still loading, or never bought); the column then shows a dash.
// Step 32: and where it stands in the shop. undefined = no listing, or not known (yet).
type ProductRow = ProductSummary & {
  cost?: { min: string; max: string };
  shop?: StorefrontProductStatus;
};

// Step 32: loaded the first time "Add to shop" is clicked
const AddToShopDialog = lazy(() =>
  import('../components/add-to-shop-dialog').then((module) => ({
    default: module.AddToShopDialog,
  })),
);

const column = dataTableColumns<ProductRow>();

// Step 18a: the active products are read from the device, this many more each time the list is
// scrolled to its end. The first screen reads a hundred rows, not the whole catalog.
const PAGE = 100;

// The small lists of the rows' categories and units, whole. Outside the component: a read must be
// one stable function (useLocalQuery).
const readCategories = (copy: LocalCopy) => allRows(copy, copy.db.productCategories);
const readUnits = (copy: LocalCopy) => allRows(copy, copy.db.units);

// The ids of the rows, in groups the costs route takes (like the customer balances): a group keeps
// its ids while the rows before it do not change, so scrolling further asks only for the new group
function chunksOf(ids: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += MAX_COST_IDS) {
    chunks.push(ids.slice(start, start + MAX_COST_IDS));
  }
  return chunks;
}

// The groups' answers as one map. Outside the component, so TanStack's `combine` keeps one map
// while the answers stay the same.
function combineCosts(
  results: { data?: Map<string, { min: string; max: string }> | undefined; isError: boolean }[],
) {
  return {
    byId: new Map(results.flatMap((result) => [...(result.data ?? [])])),
    failed: results.some((result) => result.isError),
  };
}

// Step 32: the same for the Shop column
function combineShop(
  results: { data?: Map<string, StorefrontProductStatus> | undefined; isError: boolean }[],
) {
  return {
    byId: new Map(results.flatMap((result) => [...(result.data ?? [])])),
    failed: results.some((result) => result.isError),
  };
}

const NOTHING: ReadonlySet<string> = new Set();

// The pill is a link inside a row that opens the product: its click and its Enter stay with it
function keepInside(event: SyntheticEvent): void {
  event.stopPropagation();
}

// The table's sort → the list's. Two sortable columns, each with an index on the device and a
// stable order on the server.
function sortOf(state: SortingState): LocalProductSort {
  const [first] = state;
  if (first?.id === 'code') return first.desc ? '-code' : 'code';
  if (first?.id === 'name') return first.desc ? '-name' : 'name';
  return 'name';
}

export function ProductsPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const tenantId = useSession((state) => state.me?.tenant.id) ?? '';
  const can = useCan();
  const canManage = can('inventory.product.manage');
  // The buying price column is left out without the permission, instead of a column of dashes.
  // An owner keeps it from a role by taking inventory.stock.value off it in Settings → Roles.
  const canSeeCost = can('inventory.stock.value');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus>('active');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'name', desc: false }]);
  const settled = useDebounced(search.trim());
  const sort = sortOf(sorting);
  const archived = status === 'archived';
  const online = useOnline();
  const { view, notice } = useLocalData();
  const hasCopy = view.kind === 'ready';

  // The categories and units of the rows: from the device, or from the server while the device
  // has no copy (the archived tab works without one)
  const localCategories = useLocalQuery(readCategories);
  const localUnits = useLocalQuery(readUnits);
  const serverCategories = useQuery({
    ...productCategoriesQuery(tenantId),
    enabled: !hasCopy,
  }).data;
  const serverUnits = useQuery({ ...unitsQuery(tenantId), enabled: !hasCopy }).data;
  const categories = hasCopy ? localCategories : serverCategories;
  const units = hasCopy ? localUnits : serverUnits;
  const unitCode = useMemo(() => new Map(units?.map((unit) => [unit.id, unit.code])), [units]);

  // How far the list has been scrolled, for this filter only: a new search or sort starts at the
  // top again. Kept with its filter instead of reset in an effect, so there is no render with
  // the old length.
  const filterKey = JSON.stringify([settled, categoryId, sort]);
  const [grown, setGrown] = useState({ key: filterKey, limit: PAGE });
  const limit = grown.key === filterKey ? grown.limit : PAGE;
  const categoryIds = useMemo(
    () => (categoryId === '' ? null : categoryAndBelow(categories ?? [], categoryId)),
    [categories, categoryId],
  );
  // The active tab (decision 5): a live query, so a pull that changes a product changes its row
  const readPage = useCallback(
    (copy: LocalCopy) => productPage(copy, { search: settled, categoryIds, sort, limit }),
    [settled, categoryIds, sort, limit],
  );
  const local = useLocalQuery(archived ? null : readPage);
  // The archived tab: the server's pages, as before, online only (decision 11)
  const server = useInfiniteQuery({
    ...productListQuery(tenantId, { search: settled, categoryId, status, sort }),
    enabled: archived && online,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = server;

  const summaries = useMemo(
    () =>
      archived
        ? server.data?.pages.flatMap((page) => page.items)
        : local?.rows.map(productSummaryOf),
    [archived, server.data, local],
  );
  // The costs of the rows shown, online and with the permission only: the device keeps no cost a
  // list may show, and offline the column shows a dash
  const costs = useQueries({
    queries: chunksOf(summaries?.map((product) => product.id) ?? []).map((ids) => ({
      ...productCostsQuery(tenantId, ids),
      enabled: canSeeCost && online,
    })),
    combine: combineCosts,
  });

  // Step 32: the Shop column and the ticks, only where they can do something: the person manages
  // the shop, it is set up, the browser is online, and the list is the active one (an archived
  // product can't be added). For everyone else this list is what it was
  const canShop = can('storefront.manage');
  const setup = useQuery({ ...storefrontSetupQuery(tenantId), enabled: canShop && online });
  const shopTools = canShop && online && !archived && (setup.data?.shop ?? null) !== null;
  const planOn = usePlanFeature('feature.storefront');
  const shop = useQueries({
    queries: chunksOf(summaries?.map((product) => product.id) ?? []).map((ids) => ({
      ...storefrontProductStatusQuery(tenantId, ids),
      enabled: shopTools,
    })),
    combine: combineShop,
  });
  // Kept with its filter, like `grown`: a new search starts with nothing ticked, so a product
  // nobody can see any more is never added. The sort changes no row, so it keeps the ticks
  const pickKey = JSON.stringify([settled, categoryId, status]);
  const [picks, setPicks] = useState({ key: pickKey, ids: NOTHING });
  const picked = picks.key === pickKey ? picks.ids : NOTHING;
  const pick = (ids: ReadonlySet<string>) => {
    setPicks({ key: pickKey, ids });
  };
  const [adding, setAdding] = useState(false);
  const selecting = shopTools && planOn && picked.size > 0;

  const products = useMemo(
    (): ProductRow[] | undefined =>
      summaries?.map((product) => {
        const cost = online ? costs.byId.get(product.id) : undefined;
        const listed = shopTools ? shop.byId.get(product.id) : undefined;
        return {
          ...product,
          ...(cost !== undefined && { cost }),
          ...(listed !== undefined && { shop: listed }),
        };
      }),
    [summaries, costs.byId, online, shopTools, shop.byId],
  );
  const selection: DataTableSelection<ProductRow> | undefined =
    shopTools && planOn
      ? {
          selected: picked,
          onChange: pick,
          // A service is never in the shop, and a product whose every variant is there has nothing
          // left to add. Not known yet = can be ticked: the dialog asks the server anyway
          canSelect: (product) =>
            product.type === 'goods' &&
            (product.shop === undefined ||
              product.shop.published + product.shop.drafts < product.variantCount),
          allLabel: t('products.bulk.selectAll'),
          rowLabel: (product) => t('products.bulk.selectRow', { name: product.name }),
        }
      : undefined;

  const more = local?.more ?? false;
  // Ask for the next rows only once the ones asked for are here. Without this the end of the list,
  // still in view while the device reads, asked again on every render, and each ask started the
  // read over: one scroll grew the list by thousands, and "Select every product shown" with it
  const arrived = (local?.rows.length ?? 0) >= limit;
  const loadMore = useCallback(() => {
    if (!archived) {
      if (more && arrived) setGrown({ key: filterKey, limit: limit + PAGE });
    } else if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [
    archived,
    more,
    arrived,
    filterKey,
    limit,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    setGrown,
  ]);

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('code', {
          header: t('products.fields.code'),
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="font-mono text-caption text-ink-2 tabular-nums">{getValue()}</span>
          ),
        }),
        column.accessor('name', {
          header: t('products.columns.product'),
          meta: { card: 'title' },
          cell: ({ row }) => {
            const where = categoryPath(categories ?? [], row.original.categoryId);
            return (
              // A least width: with the ticks and the Shop column (step 32) a laptop squeezed the
              // names to "Kids polo …", all alike. The table scrolls inside its box instead
              <span className="grid max-w-[22rem] min-[860px]:min-w-44">
                <span className="truncate font-medium">{row.original.name}</span>
                {where !== '' && <span className="truncate text-caption text-ink-3">{where}</span>}
              </span>
            );
          },
        }),
        // Beside the name, not at the end: on a laptop the end of the table is scrolled away, and
        // this is what the ticks are decided by
        ...(shopTools
          ? [
              column.accessor((product) => product.shop?.listingId ?? '', {
                id: 'shop',
                header: t('products.columns.shop'),
                enableSorting: false,
                meta: { card: 'detail' },
                cell: ({ row }) => {
                  const { shop: listed } = row.original;
                  if (listed === undefined) return <span className="text-ink-3">—</span>;
                  return (
                    <Link
                      to="/storefront/listings/$listingId"
                      params={{ listingId: listed.listingId }}
                      onClick={keepInside}
                      onKeyDown={keepInside}
                      className="inline-flex rounded-full"
                    >
                      <ListingStatusPill status={listed.published > 0 ? 'published' : 'draft'} />
                    </Link>
                  );
                },
              }),
            ]
          : []),
        column.accessor('variantCount', {
          header: t('products.columns.variants'),
          enableSorting: false,
          meta: { card: 'subtitle' },
          cell: ({ row }) =>
            row.original.hasVariants
              ? t('products.variantCount', { count: row.original.variantCount })
              : t('products.simple'),
        }),
        column.accessor('baseUnitId', {
          header: t('products.columns.unit'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => (
            <span className="font-mono text-caption">{unitCode.get(getValue()) ?? ''}</span>
          ),
        }),
        column.accessor('tracking', {
          header: t('products.columns.tracking'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const mode = getValue();
            return isTrackingMode(mode) ? t(`products.trackings.${mode}`) : mode;
          },
        }),
        column.accessor((product) => product.minPrice ?? '', {
          id: 'price',
          header: t('products.columns.price'),
          enableSorting: false,
          meta: { align: 'end', card: 'trailing' },
          // A sale price is a unit price: 2 decimals (CLAUDE.md → Money). A range when the
          // variants differ.
          cell: ({ row }) => {
            const { minPrice, maxPrice } = row.original;
            if (minPrice === null || maxPrice === null) return '—';
            const low = format.money(minPrice, { decimals: 2 });
            return minPrice === maxPrice
              ? low
              : `${low} – ${format.money(maxPrice, { decimals: 2 })}`;
          },
        }),
        ...(canSeeCost
          ? [
              column.accessor((product) => product.cost?.min ?? '', {
                id: 'cost',
                header: t('products.columns.cost'),
                enableSorting: false,
                meta: { align: 'end', card: 'detail' },
                // Per base unit, a unit cost: 2 decimals shown of the 4 kept (CLAUDE.md → Stock
                // values). A range when the variants differ.
                cell: ({ row }) => {
                  const { cost } = row.original;
                  if (cost === undefined) {
                    return (
                      <span className="text-ink-3">
                        —{!online && <span className="sr-only">{t('products.costsOffline')}</span>}
                      </span>
                    );
                  }
                  const low = format.money(cost.min, { decimals: 2 });
                  return cost.min === cost.max
                    ? low
                    : `${low} – ${format.money(cost.max, { decimals: 2 })}`;
                },
              }),
            ]
          : []),
      ]),
    [t, format, categories, unitCode, canSeeCost, online, shopTools],
  );

  const filtered = settled !== '' || categoryId !== '';
  const empty =
    settled !== '' ? (
      <EmptyState
        icon={Search01Icon}
        title={t('products.noMatchTitle', { query: settled })}
        description={t('products.noMatchBody')}
      />
    ) : archived ? (
      <EmptyState
        icon={PackageIcon}
        title={t('products.archivedEmptyTitle')}
        description={t('products.archivedEmptyBody')}
      />
    ) : (
      <EmptyState
        icon={PackageIcon}
        title={t('products.emptyTitle')}
        description={t('products.emptyBody')}
        action={
          canManage &&
          !filtered && (
            <Button onClick={() => void navigate({ to: '/products/new' })}>
              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
              {t('products.add')}
            </Button>
          )
        }
      />
    );

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-5">
      <PageHeader
        title={t('products.title')}
        description={t('products.description')}
        actions={
          canManage && (
            <>
              <Button
                variant="secondary"
                onClick={() => void navigate({ to: '/products/imports' })}
              >
                <HugeiconsIcon icon={FileImportIcon} size={17} strokeWidth={1.5} />
                {t('products.import')}
              </Button>
              <Button
                // One primary at a time: "Add to shop" while something is ticked (step 32)
                variant={selecting ? 'secondary' : 'primary'}
                onClick={() => void navigate({ to: '/products/new' })}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                {t('products.add')}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <Input
            type="search"
            icon={Search01Icon}
            aria-label={t('products.searchLabel')}
            placeholder={t('products.searchPlaceholder')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </div>
        <div className="min-w-0 basis-56">
          <Select
            aria-label={t('products.category')}
            options={[
              { value: '', label: t('products.allCategories') },
              ...categoryOptions(categories ?? []),
            ]}
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
            }}
          />
        </div>
        <SegmentedControl
          label={t('products.show')}
          value={status}
          options={PRODUCT_STATUSES.map((value) => ({
            value,
            label: t(`products.statuses.${value}`),
          }))}
          onChange={setStatus}
        />
      </div>
      {!canManage && <p className="text-body-sm text-ink-3">{t('products.readOnly')}</p>}
      {notice !== null && <SyncNotice code={notice} />}
      {canSeeCost && !online && products !== undefined && (
        <p className="text-body-sm text-ink-3">{t('products.costsOffline')}</p>
      )}
      {canSeeCost && online && costs.failed && (
        <p className="text-body-sm text-crit">{t('products.costsFailed')}</p>
      )}
      {shopTools && shop.failed && (
        <p className="text-body-sm text-crit">{t('products.bulk.shopFailed')}</p>
      )}
      {archived && server.isError && (
        <p className="text-body-sm text-crit">{t('products.loadFailed')}</p>
      )}
      {!archived && view.kind !== 'ready' && <LocalState view={view} />}
      {archived && !online && (
        <EmptyState
          icon={WifiDisconnected02Icon}
          title={t('sync.needsConnectionTitle')}
          description={t('products.archivedOfflineBody')}
        />
      )}
      {products && (archived ? online : view.kind === 'ready') && (
        <DataTable
          label={t('products.title')}
          data={products}
          columns={columns}
          getRowId={(product) => product.id}
          sorting={{ state: sorting, onChange: setSorting }}
          onRowClick={(product) =>
            void navigate({ to: '/products/$productId', params: { productId: product.id } })
          }
          onEndReached={loadMore}
          selection={selection}
          maxHeight={640}
          empty={empty}
          footer={
            isFetchingNextPage && (
              <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
            )
          }
        />
      )}
      {selecting && (
        <SelectionBar
          label={t('products.bulk.label')}
          summary={t('products.bulk.selected', {
            count: picked.size,
            formatted: format.number(picked.size),
          })}
          clearLabel={t('products.bulk.clear')}
          onClear={() => {
            pick(NOTHING);
          }}
        >
          <Button
            onClick={() => {
              setAdding(true);
            }}
          >
            <HugeiconsIcon icon={Store04Icon} size={17} strokeWidth={1.5} />
            {t('products.bulk.addToShop')}
          </Button>
        </SelectionBar>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && (
          <Suspense fallback={null}>
            <AddToShopDialog
              productIds={[...picked]}
              onAdded={(sent) => {
                setAdding(false);
                pick(new Set([...picked].filter((id) => !sent.includes(id))));
              }}
            />
          </Suspense>
        )}
      </Dialog>
    </div>
  );
}
