import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  FolderLibraryIcon,
  Image01Icon,
  ImageAdd01Icon,
  Loading03Icon,
  PackageIcon,
  PlusSignIcon,
  Search01Icon,
  Store04Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ATTACHMENT_RULES,
  contractErrorMap,
  createStorefrontListingInputSchema,
  MAX_BULK_PRODUCTS,
  routes,
  STOREFRONT_PUBLISH_SKIPS,
  type StorefrontBulkPublished,
  type StorefrontCandidate,
  type StorefrontListingSort,
  type StorefrontListingSummary,
  todayIn,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Combobox,
  type ComboboxOption,
  DataTable,
  dataTableColumns,
  type DataTableSelection,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  FormField,
  Input,
  PageHeader,
  Pill,
  SearchSelect,
  SegmentedControl,
  Select,
  SelectField,
  type SortingState,
  toast,
} from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type SyntheticEvent, useCallback, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { PlanLockedNotice } from '../components/plan-parts';
import { SelectionBar } from '../components/selection-bar';
import {
  ListingStatusPill,
  ShopLine,
  StockPill,
  StorefrontOffline,
  useShopMoney,
  useStorefrontRefresh,
  ViewShopLink,
} from '../components/storefront-parts';
import { ApiRequestError, call } from '../lib/api';
import { useDraftPhotos } from '../lib/draft-photos';
import { applyApiError } from '../lib/field-errors';
import { packNumber } from '../lib/pack-number';
import { usePlanFeature } from '../lib/plan';
import {
  type ListingFilter,
  storefrontCandidatesQuery,
  storefrontCategoriesQuery,
  storefrontCategoryOptions,
  storefrontCategoryPickOptions,
  storefrontListingsQuery,
  storefrontSetupQuery,
} from '../lib/storefront';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 26g: the catalog, the shop's listings a page at a time (decision 1): searched, filtered and
// sorted on the server, like the devices list. A row opens the listing's editor; "Add to shop"
// makes a draft from one product variant and opens it.

const column = dataTableColumns<StorefrontListingSummary>();
const STATUSES = ['all', 'published', 'draft'] as const;
const NOTHING: ReadonlySet<string> = new Set();

// Step 32: what the summary says a draft can go into the shop with. The API checks it again
// (publishBlocker), and says "archived" too, which the list does not know
function isReady(listing: StorefrontListingSummary): boolean {
  return listing.image !== null && listing.price !== null;
}

// "2 need a photo · 1 needs a price", only what there is
function needsOf(
  listings: readonly StorefrontListingSummary[],
): ['needPhoto' | 'needPrice', number][] {
  const photo = listings.filter((listing) => listing.image === null).length;
  const price = listings.filter((listing) => listing.price === null).length;
  const needs: ['needPhoto' | 'needPrice', number][] = [];
  if (photo > 0) needs.push(['needPhoto', photo]);
  if (price > 0) needs.push(['needPrice', price]);
  return needs;
}

// A button inside a row that opens on a click: its events stay with it
function keepInside(event: SyntheticEvent): void {
  event.stopPropagation();
}

// Only the name sorts both ways; with no sort the newest change is first (the API's default)
function sortOf(state: SortingState): StorefrontListingSort {
  const first = state[0];
  if (first?.id === 'name') return first.desc ? '-name' : 'name';
  return '-updated';
}

// The photo, or a grey tile that says there is none (a draft before its first photo)
function Thumb({ url }: { url: string | null }) {
  const { t } = useLocale();
  return url === null ? (
    <span
      title={t('storefront.catalog.noPhoto')}
      className="grid size-10 shrink-0 place-items-center rounded-lg bg-subtle text-ink-3"
    >
      <HugeiconsIcon icon={Image01Icon} size={18} strokeWidth={1.5} />
    </span>
  ) : (
    <img
      src={url}
      alt=""
      className="size-10 shrink-0 rounded-lg border border-line bg-surface object-contain"
    />
  );
}

function AddDialog({ onDone }: { onDone: () => void }) {
  const { t, format } = useLocale();
  const tenantId = useTenantId();
  const navigate = useNavigate();
  const refresh = useStorefrontRefresh();
  const money = useShopMoney();
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 250);
  const candidates = useQuery(storefrontCandidatesQuery(tenantId, settled));
  const categories = useQuery(storefrontCategoriesQuery(tenantId)).data;
  const [picked, setPicked] = useState<StorefrontCandidate | null>(null);
  const {
    control,
    handleSubmit,
    register,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createStorefrontListingInputSchema, { error: contractErrorMap }),
    defaultValues: { variantId: '', unitId: '', categoryId: '' },
  });

  const options = useMemo<ComboboxOption[]>(
    () =>
      (candidates.data ?? []).map((candidate) => ({
        value: candidate.variantId,
        label: candidate.name,
        detail:
          candidate.salePrice === null
            ? candidate.sku
            : t('storefront.add.detail', { sku: candidate.sku, price: money(candidate.salePrice) }),
      })),
    [candidates.data, money, t],
  );
  const categoryChoices = useMemo(
    () => storefrontCategoryPickOptions(categories ?? []),
    [categories],
  );

  const onSubmit = handleSubmit(async (values) => {
    try {
      const listing = await call(routes.storefront.createListing, { body: values });
      await refresh();
      toast(t('storefront.add.added', { name: listing.name }));
      onDone();
      void navigate({ to: '/storefront/listings/$listingId', params: { listingId: listing.id } });
    } catch (error) {
      applyApiError(error, ['variantId', 'unitId', 'categoryId'], setError);
    }
  });

  return (
    <DialogContent
      title={t('storefront.add.title')}
      description={t('storefront.add.description')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            type="submit"
            form="add-to-shop"
            disabled={isSubmitting || categories?.length === 0}
          >
            {isSubmitting ? t('common.saving') : t('storefront.add.submit')}
          </Button>
        </>
      }
    >
      <form
        id="add-to-shop"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        <FormField control={control} name="variantId" label={t('storefront.add.product')}>
          {(field) => (
            <Combobox
              {...field}
              selectedLabel={picked?.variantId === field.value ? picked.name : null}
              options={options}
              search={search}
              onSearchChange={setSearch}
              onChange={(value) => {
                const candidate = candidates.data?.find((item) => item.variantId === value) ?? null;
                setPicked(candidate);
                // The first one not in the shop yet: the piece, or a pack when the piece is there
                setValue('unitId', candidate?.units[0]?.id ?? '');
                field.onChange(value);
              }}
              loading={candidates.isFetching}
              icon={PackageIcon}
              placeholder={t('storefront.add.productPlaceholder')}
              // The search box's name too (the ui's Combobox), so it says what it searches,
              // like the customer box's "Search customers"
              searchPlaceholder={t('storefront.add.searchLabel')}
              emptyText={t('storefront.add.noMatch')}
            />
          )}
        </FormField>
        {/* Step 43: a product with no packs has nothing to choose */}
        {picked !== null && picked.units.some((unit) => unit.id !== null) && (
          <SelectField
            label={t('storefront.add.sellAs')}
            hint={t('storefront.add.sellAsHint')}
            icon={PackageIcon}
            options={picked.units.map((unit) => {
              const name =
                unit.id === null
                  ? unit.code
                  : t('storefront.add.sellAsPack', {
                      unit: unit.code,
                      quantity: packNumber(format, unit.factor),
                      base: picked.baseUnitCode,
                    });
              return {
                value: unit.id ?? '',
                label:
                  unit.price === null
                    ? name
                    : t('storefront.add.sellAsPrice', { unit: name, price: money(unit.price) }),
              };
            })}
            error={errors.unitId?.message}
            {...register('unitId')}
          />
        )}
        {categories?.length === 0 ? (
          // A listing needs a category, and the shop has none yet: say where to make one
          <p className="text-body-sm text-ink-2">
            {t('storefront.add.noCategories')}{' '}
            <Link
              to="/storefront/categories"
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('storefront.add.addCategories')}
            </Link>
          </p>
        ) : (
          <FormField control={control} name="categoryId" label={t('storefront.add.category')}>
            {(field) => (
              <SearchSelect
                {...field}
                icon={FolderLibraryIcon}
                options={categoryChoices}
                placeholder={t('storefront.add.categoryPlaceholder')}
                searchPlaceholder={t('common.searchCategories')}
                emptyText={t('common.noCategoryMatches')}
              />
            )}
          </FormField>
        )}
      </form>
    </DialogContent>
  );
}

// Step 32: what a draft still needs before the shop can show it, both when it needs both
function NeedsPills({ listing }: { listing: StorefrontListingSummary }) {
  const { t } = useLocale();
  if (isReady(listing)) {
    return (
      <Pill tone="good" icon={CheckmarkCircle02Icon}>
        {t('storefront.catalog.needs.ready')}
      </Pill>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5">
      {listing.image === null && (
        <Pill tone="warn" icon={Alert02Icon}>
          {t('storefront.catalog.needs.photo')}
        </Pill>
      )}
      {listing.price === null && (
        <Pill tone="warn" icon={Alert02Icon}>
          {t('storefront.catalog.needs.price')}
        </Pill>
      )}
    </span>
  );
}

export function StorefrontCatalogPage() {
  const { t, format } = useLocale();
  const refresh = useStorefrontRefresh();
  // Step 24c (decision C9): without the shop in the plan its listings are still changed and taken
  // out of the shop; only a new one is closed (createListing, publishListing)
  const planOn = usePlanFeature('feature.storefront');
  const tenantId = useTenantId();
  const timeZone = useTimeZone();
  const online = useOnline();
  const navigate = useNavigate();
  const money = useShopMoney();
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 300);
  // Step 32: the tab is in the address (?status=draft), so "Open drafts" after a bulk add lands
  // here, and Back from an editor comes back to the same tab
  const { status = 'all' } = useSearch({ from: '/app/storefront/listings' });
  const setStatus = useCallback(
    (next: ListingFilter['status']) => {
      void navigate({
        to: '/storefront/listings',
        search: next === 'all' ? {} : { status: next },
        replace: true,
      });
    },
    [navigate],
  );
  const [categoryId, setCategoryId] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [adding, setAdding] = useState(false);

  const setup = useQuery({ ...storefrontSetupQuery(tenantId), enabled: online });
  const shop = setup.data?.shop ?? null;
  const categories = useQuery({ ...storefrontCategoriesQuery(tenantId), enabled: online }).data;
  const filter: ListingFilter = { search: settled, status, categoryId, sort: sortOf(sorting) };
  const { data, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    ...storefrontListingsQuery(tenantId, filter),
    // Listings need the shop first (storefront_not_set_up): no request before there is one
    enabled: online && shop !== null,
  });
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  const filtered = settled !== '' || status !== 'all' || categoryId !== '';

  // Step 32: the Drafts tab. A photo straight from the row, and many drafts shown at once
  const drafts = status === 'draft';
  const photos = useDraftPhotos(timeZone, refresh);
  const fileInput = useRef<HTMLInputElement>(null);
  // The draft whose "Add photo" opened the file picker
  const photoFor = useRef<string | null>(null);
  // Kept with its filter: another search starts with nothing ticked
  const pickKey = JSON.stringify([settled, categoryId]);
  const [picks, setPicks] = useState({ key: pickKey, ids: NOTHING });
  const picked = picks.key === pickKey ? picks.ids : NOTHING;
  const pick = (ids: ReadonlySet<string>) => {
    setPicks({ key: pickKey, ids });
  };
  // From the rows, not the ids: a draft shown meanwhile has left the list and counts no more
  const selected =
    drafts && planOn && online
      ? (rows ?? []).filter((row) => picked.has(row.id) && row.status === 'draft')
      : [];
  const ready = selected.filter(isReady);
  const counted = (count: number) => ({ count, formatted: format.number(count) });

  const publish = useMutation({
    // The ready ones first, so a hundred that still need a photo never push them out of the call.
    // The others go too: the API's answer says why each stayed, from what is saved now
    mutationFn: () =>
      call(routes.storefrontBulk.publishListings, {
        body: {
          items: [...ready, ...selected.filter((row) => !isReady(row))]
            .slice(0, MAX_BULK_PRODUCTS)
            .map(({ id, version }) => ({ id, version })),
        },
      }),
    onSuccess: async ({ published, skipped }: StorefrontBulkPublished) => {
      const reasons = STOREFRONT_PUBLISH_SKIPS.flatMap((reason) => {
        const count = skipped.filter((item) => item.reason === reason).length;
        return count === 0 ? [] : [t(`storefront.catalog.bulk.skipped.${reason}`, counted(count))];
      });
      toast(
        [
          published.length === 0
            ? t('storefront.catalog.bulk.shownNone')
            : t('storefront.catalog.bulk.shown', counted(published.length)),
          ...reasons,
        ].join(' '),
      );
      // The skipped ones stay ticked: add the photo, click again
      const shown = new Set(published);
      pick(new Set([...picked].filter((id) => !shown.has(id))));
      await refresh();
    },
  });

  const selection: DataTableSelection<StorefrontListingSummary> | undefined =
    drafts && planOn
      ? {
          selected: picked,
          onChange: pick,
          // The other tab's rows stay on the screen until the drafts come
          canSelect: (row) => row.status === 'draft',
          allLabel: t('storefront.catalog.bulk.selectAll'),
          rowLabel: (row) => t('storefront.catalog.bulk.selectRow', { name: row.name }),
        }
      : undefined;
  const photoSteps = photos.steps;

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('name', {
          header: t('storefront.catalog.columns.listing'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            // A least width: the Drafts tab has two columns more, and names cut to "P…" can't be
            // told apart
            <span className="flex min-w-0 items-center gap-3 min-[860px]:min-w-52">
              <Thumb url={row.original.image?.url ?? null} />
              <span className="grid min-w-0">
                <span className="truncate font-medium text-ink">{row.original.name}</span>
                <span className="truncate text-caption text-ink-3">
                  {row.original.packSize === '' ? (
                    <span className="font-mono">{row.original.sku}</span>
                  ) : (
                    <>
                      <span className="font-mono">{row.original.sku}</span> ·{' '}
                      {row.original.packSize}
                    </>
                  )}
                </span>
              </span>
            </span>
          ),
        }),
        column.accessor('categoryName', {
          header: t('storefront.catalog.columns.category'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span>,
        }),
        column.accessor('price', {
          header: t('storefront.catalog.columns.price'),
          enableSorting: false,
          meta: { align: 'end', card: 'trailing' },
          cell: ({ row }) =>
            row.original.price === null ? (
              <span className="text-ink-3">{t('storefront.catalog.noPrice')}</span>
            ) : (
              <span className="grid justify-items-end tabular-nums">
                <span className="font-medium">{money(row.original.price)}</span>
                {row.original.compareAtPrice !== null && (
                  <s className="text-caption text-ink-3">{money(row.original.compareAtPrice)}</s>
                )}
              </span>
            ),
        }),
        column.accessor('inStock', {
          header: t('storefront.catalog.columns.stock'),
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => <StockPill inStock={getValue()} />,
        }),
        // On the Drafts tab every row is a draft, so the column says what each still needs
        column.accessor('status', {
          header: t(
            drafts ? 'storefront.catalog.columns.needs' : 'storefront.catalog.columns.status',
          ),
          enableSorting: false,
          meta: { card: 'subtitle' },
          cell: ({ row, getValue }) =>
            drafts && getValue() === 'draft' ? (
              <NeedsPills listing={row.original} />
            ) : (
              <ListingStatusPill status={getValue()} />
            ),
        }),
        // Not on the Drafts tab: its place is the row's actions'
        ...(drafts
          ? []
          : [
              column.accessor('updatedAt', {
                header: t('storefront.catalog.columns.updated'),
                enableSorting: false,
                meta: { card: 'detail' },
                // The day in the workspace's time zone, like every other list's date
                cell: ({ getValue }) => (
                  <span className="text-ink-2 tabular-nums">
                    {format.date(new Date(`${todayIn(timeZone, new Date(getValue()))}T00:00:00`))}
                  </span>
                ),
              }),
            ]),
        ...(drafts
          ? [
              column.display({
                id: 'actions',
                header: () => (
                  <span className="sr-only">{t('storefront.catalog.columns.actions')}</span>
                ),
                meta: { align: 'end', card: 'detail' },
                cell: ({ row }) => {
                  const listing = row.original;
                  const step = photoSteps.get(listing.id);
                  if (listing.status !== 'draft' || (isReady(listing) && step === undefined)) {
                    return null;
                  }
                  return (
                    <span
                      className="flex flex-wrap items-center justify-end gap-2"
                      onClick={keepInside}
                      onKeyDown={keepInside}
                    >
                      {step !== undefined ? (
                        <span
                          role="status"
                          className="flex items-center gap-1.5 text-body-sm whitespace-nowrap text-ink-2"
                        >
                          <HugeiconsIcon
                            icon={Loading03Icon}
                            size={16}
                            strokeWidth={1.5}
                            className="motion-safe:animate-spin"
                          />
                          {t(`storefront.listing.${step}`)}
                        </span>
                      ) : (
                        listing.image === null && (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={t('storefront.catalog.addPhotoTo', { name: listing.name })}
                            onClick={() => {
                              photoFor.current = listing.id;
                              fileInput.current?.click();
                            }}
                          >
                            <HugeiconsIcon icon={ImageAdd01Icon} size={17} strokeWidth={1.5} />
                            {t('storefront.catalog.addPhoto')}
                          </Button>
                        )
                      )}
                      {listing.price === null && (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={t('storefront.catalog.setPriceOf', { name: listing.name })}
                          onClick={() => {
                            void navigate({
                              to: '/storefront/listings/$listingId',
                              params: { listingId: listing.id },
                              hash: 'priceOverride',
                            });
                          }}
                        >
                          {t('storefront.catalog.setPrice')}
                        </Button>
                      )}
                    </span>
                  );
                },
              }),
            ]
          : []),
      ]),
    [t, format, money, timeZone, drafts, photoSteps, navigate],
  );

  const statusOptions = STATUSES.map((value) => ({
    value,
    label: t(`storefront.catalog.statuses.${value}`),
  }));

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-5">
      <PageHeader
        title={t('storefront.catalog.title')}
        description={
          <>
            {t('storefront.catalog.description')}
            {shop !== null && <ShopLine />}
          </>
        }
        actions={
          shop !== null && (
            <>
              <ViewShopLink href={shop.shopUrl} />
              {planOn && (
                <Button
                  // One primary at a time: "Show in the shop" while drafts are ticked (step 32)
                  variant={selected.length > 0 ? 'secondary' : 'primary'}
                  onClick={() => {
                    setAdding(true);
                  }}
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                  {t('storefront.catalog.add')}
                </Button>
              )}
            </>
          )
        }
      />
      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
      {!online && <StorefrontOffline />}
      {online && (isError || setup.isError) && (
        <p className="text-body-sm text-crit">{t('storefront.catalog.loadFailed')}</p>
      )}
      {online && setup.data && shop === null && (
        <EmptyState
          icon={Store04Icon}
          title={t('storefront.catalog.notSetUpTitle')}
          description={t('storefront.catalog.notSetUpBody')}
          action={
            <Button
              onClick={() => {
                void navigate({ to: '/storefront/settings' });
              }}
            >
              {t('storefront.catalog.goToSettings')}
            </Button>
          }
        />
      )}
      {online && shop !== null && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-60 sm:max-w-80">
              <Input
                type="search"
                icon={Search01Icon}
                aria-label={t('storefront.catalog.searchLabel')}
                placeholder={t('storefront.catalog.searchPlaceholder')}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                }}
              />
            </div>
            <SegmentedControl
              label={t('storefront.catalog.status')}
              value={status}
              options={statusOptions}
              onChange={setStatus}
            />
            <div className="w-full sm:w-60">
              <Select
                aria-label={t('storefront.catalog.category')}
                icon={FolderLibraryIcon}
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                }}
                options={[
                  { value: '', label: t('storefront.catalog.allCategories') },
                  ...storefrontCategoryOptions(categories ?? []),
                ]}
              />
            </div>
          </div>
          {photos.failure !== null && <FormAlert message={photos.failure} />}
          {publish.error && (
            <FormAlert
              message={
                publish.error instanceof ApiRequestError ? publish.error.code : 'unknown_error'
              }
            />
          )}
          {rows && (
            <DataTable
              label={t('storefront.catalog.title')}
              data={rows}
              columns={columns}
              getRowId={(row) => row.id}
              sorting={{ state: sorting, onChange: setSorting }}
              onRowClick={(row) =>
                void navigate({
                  to: '/storefront/listings/$listingId',
                  params: { listingId: row.id },
                })
              }
              onEndReached={loadMore}
              selection={selection}
              empty={
                filtered ? (
                  <EmptyState
                    icon={Search01Icon}
                    title={t('storefront.catalog.noMatchTitle')}
                    description={t('storefront.catalog.noMatchBody')}
                    action={
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setSearch('');
                          setStatus('all');
                          setCategoryId('');
                        }}
                      >
                        {t('storefront.catalog.clearFilters')}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Store04Icon}
                    title={t('storefront.catalog.emptyTitle')}
                    description={t('storefront.catalog.emptyBody')}
                  />
                )
              }
              footer={
                isFetchingNextPage && (
                  <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
                )
              }
            />
          )}
          {selected.length > 0 && (
            <SelectionBar
              label={t('storefront.catalog.bulk.label')}
              summary={[
                t('storefront.catalog.bulk.selected', counted(selected.length)),
                ...(ready.length > 0
                  ? [t('storefront.catalog.bulk.ready', counted(ready.length))]
                  : []),
                ...needsOf(selected).map(([key, count]) =>
                  t(`storefront.catalog.bulk.${key}`, counted(count)),
                ),
              ].join(' · ')}
              clearLabel={t('storefront.catalog.bulk.clear')}
              onClear={() => {
                pick(NOTHING);
              }}
            >
              {ready.length === 0 && (
                <p className="text-label text-ink-3">{t('storefront.catalog.bulk.noneReady')}</p>
              )}
              {ready.length > MAX_BULK_PRODUCTS && (
                <p className="text-label text-ink-3">{t('storefront.catalog.bulk.tooMany')}</p>
              )}
              <Button
                disabled={ready.length === 0 || publish.isPending}
                onClick={() => {
                  publish.mutate();
                }}
              >
                <HugeiconsIcon icon={Store04Icon} size={17} strokeWidth={1.5} />
                {ready.length === 0
                  ? t('storefront.listing.publish')
                  : t(
                      'storefront.catalog.bulk.publish',
                      counted(Math.min(ready.length, MAX_BULK_PRODUCTS)),
                    )}
              </Button>
            </SelectionBar>
          )}
          <input
            ref={fileInput}
            type="file"
            accept={ATTACHMENT_RULES.storefront_image.contentTypes.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Emptied, so the same file again (after a failure) is a change again
              event.target.value = '';
              if (file && photoFor.current !== null) photos.add(photoFor.current, file);
            }}
          />
        </>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && (
          <AddDialog
            onDone={() => {
              setAdding(false);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
