import {
  Delete02Icon,
  Edit02Icon,
  InformationCircleIcon,
  LayoutGridIcon,
  MoreHorizontalIcon,
  PlusSignIcon,
  Store04Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  bentoSettingsSchema,
  type BentoSettings,
  contractErrorMap,
  routes,
  saveStorefrontSpotlightInputSchema,
  type SaveStorefrontSpotlightInput,
  SHOP_DESIGNS,
  SHOP_PROMISE_ICONS,
  SHOP_PROMISES_MAX,
  STOREFRONT_TILES_MAX,
  type StorefrontAppearance,
  type StorefrontDesignSettings,
  type StorefrontListingSummary,
  type StorefrontSpotlight,
  type StorefrontTile,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Combobox,
  type ComboboxOption,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  FormAlert,
  IconButton,
  SelectField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';

import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { usePlanFeature } from '../lib/plan';
import { rowPath } from '../lib/products';
import {
  spotlightFormValues,
  storefrontListingSearchQuery,
  useAppearanceCache,
} from '../lib/storefront-appearance';
import { useDesignHas, useShopDesign } from '../lib/storefront-design';
import { useDebounced } from '../lib/use-debounced';
import { useTenantId } from '../lib/workspace';
import { DocumentNotice } from './document-notice';
import { PROMISE_ICON_GLYPHS } from './storefront-design-parts';
import { ListingStatusPill, useShopMoney, useStorefrontRefresh } from './storefront-parts';

// Step 29b (8.5, 8.6, 8.8): the Shop appearance cards only some designs use: the tiles, the
// spotlight and the design's own options (Bento's promise cards). A lazy chunk of its own: the page
// loads it only when the shop's design shows one of them, so a Classic shop's staff never download
// a line of it.

// ---------------------------------------------------------------------------------------------
// Tiles

// The tile dialog is a lazy chunk of its own: its link picker, picture box and color boxes would
// push this chunk over its budget, and most visits never open it
const TileDialog = lazy(async () => ({
  default: (await import('./storefront-tile-dialog')).TileDialog,
}));

function DeleteTileDialog({ tile, onDone }: { tile: StorefrontTile; onDone: () => void }) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const remove = useMutation({
    mutationFn: () =>
      call(routes.storefrontAppearance.deleteTile, {
        params: { id: tile.id },
        query: { version: tile.version },
      }),
    onSuccess: async () => {
      updateCache((current) => ({
        ...current,
        tiles: current.tiles.filter((item) => item.id !== tile.id),
      }));
      toast(t('storefront.appearance.tiles.deleted', { headline: tile.headline }));
      await refresh();
      onDone();
    },
  });
  return (
    <DialogContent
      title={t('storefront.appearance.tiles.confirmDelete', { headline: tile.headline })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate();
            }}
          >
            {t('storefront.appearance.tiles.delete')}
          </Button>
        </>
      }
    >
      {remove.error && (
        <FormAlert
          message={remove.error instanceof ApiRequestError ? remove.error.code : 'unknown_error'}
        />
      )}
      <p className="text-body-sm text-ink-2">{t('storefront.appearance.tiles.deleteBody')}</p>
    </DialogContent>
  );
}

function TilesCard({ tiles, shown }: { tiles: readonly StorefrontTile[]; shown: number }) {
  const { t, format } = useLocale();
  const planOn = usePlanFeature('feature.storefront');
  // The dialog: a tile to change, 'new', or closed; and the tile waiting for "Delete?"
  const [editing, setEditing] = useState<StorefrontTile | 'new' | null>(null);
  const [deleting, setDeleting] = useState<StorefrontTile | null>(null);
  const full = tiles.length >= STOREFRONT_TILES_MAX;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 pr-5">
        <CardHeader
          title={t('storefront.appearance.tiles.title')}
          subtitle={t('storefront.appearance.tiles.description')}
        />
        <span className="mt-[21px] shrink-0 text-caption font-normal text-ink-3 tabular-nums">
          {t('storefront.appearance.tiles.count', {
            count: format.number(tiles.length),
            max: format.number(STOREFRONT_TILES_MAX),
          })}
        </span>
      </div>
      <div className="grid gap-4 p-5">
        {/* A shop keeps four, a design draws its first few (SHOP_DESIGNS[id].limits.tiles) */}
        <p className="flex items-center gap-2 text-caption font-normal text-ink-3">
          <HugeiconsIcon icon={InformationCircleIcon} size={14} strokeWidth={1.5} />
          {t('storefront.appearance.tiles.shownRule', {
            count: shown,
            formatted: format.number(shown),
          })}
        </p>
        {tiles.length === 0 ? (
          <EmptyState
            icon={LayoutGridIcon}
            title={t('storefront.appearance.tiles.emptyTitle')}
            description={t('storefront.appearance.tiles.emptyBody')}
          />
        ) : (
          <ol className="rounded-control border border-line">
            {tiles.map((tile, index) => (
              <li
                key={tile.id}
                className="flex min-h-16 items-center gap-3 border-t border-line py-2.5 pr-2.5 pl-3 first:border-t-0"
              >
                {/* The tile drawn small: its color, which no token can name, and its picture */}
                <span
                  aria-hidden="true"
                  className="size-10 shrink-0 overflow-hidden rounded-md border border-line max-sm:hidden"
                  style={{ background: tile.backgroundColor }}
                >
                  {tile.image !== null && (
                    <img src={tile.image.url} alt="" className="size-full object-contain" />
                  )}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(tile);
                    }}
                    className="truncate text-left text-body-sm font-medium text-ink underline-offset-3 hover:underline"
                  >
                    {tile.headline}
                  </button>
                  <span className="truncate text-caption font-normal text-ink-3">
                    {index < shown
                      ? t('storefront.appearance.tiles.shownLine', { href: tile.href })
                      : t('storefront.appearance.tiles.hiddenLine')}
                  </span>
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      icon={MoreHorizontalIcon}
                      label={t('storefront.appearance.tiles.actions', {
                        headline: tile.headline,
                      })}
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      icon={Edit02Icon}
                      onSelect={() => {
                        setEditing(tile);
                      }}
                    >
                      {t('storefront.appearance.home.edit')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon={Delete02Icon}
                      onSelect={() => {
                        setDeleting(tile);
                      }}
                    >
                      {t('storefront.appearance.home.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ol>
        )}
        {/* Like a picture banner: a new tile is closed without the shop in the plan (createTile
            is gated), the ones there are still changed and deleted */}
        {planOn && (
          <div className="grid gap-2">
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={full}
                onClick={() => {
                  setEditing('new');
                }}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                {t('storefront.appearance.tiles.add')}
              </Button>
            </div>
            {full && (
              <p className="text-label text-ink-3">
                {t('storefront.appearance.tiles.full', {
                  max: format.number(STOREFRONT_TILES_MAX),
                })}
              </p>
            )}
          </div>
        )}
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null && (
          <Suspense fallback={null}>
            <TileDialog
              key={editing === 'new' ? 'new' : editing.id}
              tile={editing === 'new' ? null : editing}
              onDone={() => {
                setEditing(null);
              }}
              onDelete={(tile) => {
                setEditing(null);
                setDeleting(tile);
              }}
            />
          </Suspense>
        )}
      </Dialog>
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        {deleting !== null && (
          <DeleteTileDialog
            tile={deleting}
            onDone={() => {
              setDeleting(null);
            }}
          />
        )}
      </Dialog>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The spotlight

const SPOTLIGHT_FORM = 'storefront-spotlight';

function SpotlightCard({ spotlight }: { spotlight: StorefrontSpotlight }) {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const money = useShopMoney();
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 250);
  const matches = useQuery(storefrontListingSearchQuery(tenantId, settled));
  // The listings the box can name: the saved one and every one picked since
  const [known, setKnown] = useState<ReadonlyMap<string, StorefrontListingSummary>>(
    () => new Map(spotlight.listing === null ? [] : [[spotlight.listing.id, spotlight.listing]]),
  );

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(saveStorefrontSpotlightInputSchema, { error: contractErrorMap }),
    defaultValues: spotlightFormValues(spotlight),
  });
  const listingId = useWatch({ control, name: 'listingId' }) ?? '';
  const chosen = listingId === '' ? null : (known.get(listingId) ?? null);
  const options = useMemo<ComboboxOption[]>(
    () =>
      (matches.data ?? []).map((listing) => ({
        value: listing.id,
        label: listing.name,
        detail: [
          listing.sku,
          listing.price === null ? null : money(listing.price),
          listing.status === 'draft' ? t('storefront.statuses.draft') : null,
        ]
          .filter((part) => part !== null)
          .join(' · '),
      })),
    [matches.data, money, t],
  );

  const onSubmit = handleSubmit(async (values: SaveStorefrontSpotlightInput) => {
    try {
      const next = await call(routes.storefrontAppearance.saveSpotlight, {
        body: {
          // The settings row's version as the page knows it now, not the one the form started
          // with: the logo and the colors save on the same version and move it
          version: spotlight.version,
          listingId: values.listingId ?? '',
          eyebrow: values.eyebrow ?? '',
        },
      });
      updateCache((current) => ({
        ...current,
        spotlight: next,
        theme: { ...current.theme, version: next.version },
      }));
      reset(spotlightFormValues(next));
      toast(t('storefront.appearance.spotlight.saved'));
      await refresh();
    } catch (error) {
      applyApiError(error, ['listingId', 'eyebrow'], setError);
    }
  });

  return (
    <Card>
      <CardHeader
        title={t('storefront.appearance.spotlight.title')}
        subtitle={t('storefront.appearance.spotlight.description')}
      />
      <form id={SPOTLIGHT_FORM} noValidate onSubmit={(event) => void onSubmit(event)}>
        <div className="grid gap-[18px] p-5">
          {errors.root?.server?.message !== undefined && (
            <FormAlert message={errors.root.server.message} />
          )}
          <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-[minmax(0,1fr)_240px] sm:gap-x-4">
            <Controller
              control={control}
              name="listingId"
              render={({ field, fieldState }) => (
                <Field
                  id="spotlight-listing"
                  label={t('storefront.appearance.spotlight.product')}
                  optional
                  hint={t('storefront.appearance.spotlight.productHint')}
                  error={fieldState.error?.message}
                >
                  <Combobox
                    id="spotlight-listing"
                    value={field.value ?? ''}
                    selectedLabel={chosen?.name ?? null}
                    options={options}
                    search={search}
                    onSearchChange={setSearch}
                    onChange={(value) => {
                      const listing = matches.data?.find((item) => item.id === value);
                      if (listing !== undefined) {
                        setKnown((current) => new Map(current).set(listing.id, listing));
                      }
                      field.onChange(value);
                    }}
                    loading={matches.isFetching}
                    icon={Store04Icon}
                    placeholder={t('storefront.appearance.spotlight.productPlaceholder')}
                    searchPlaceholder={t('storefront.collection.searchLabel')}
                    emptyText={t('storefront.appearance.spotlight.noMatch')}
                  />
                </Field>
              )}
            />
            <TextField
              label={t('storefront.appearance.spotlight.eyebrow')}
              optional
              placeholder={t('storefront.appearance.spotlight.eyebrowPlaceholder')}
              hint={t('storefront.appearance.spotlight.eyebrowHint')}
              {...register('eyebrow')}
              error={errors.eyebrow?.message}
            />
          </div>
          {chosen !== null && (
            <div className="flex flex-wrap items-center gap-3">
              <ListingStatusPill status={chosen.status} />
              <Controller
                control={control}
                name="listingId"
                render={({ field }) => (
                  <button
                    type="button"
                    onClick={() => {
                      field.onChange('');
                    }}
                    className="text-body-sm font-medium text-brand underline-offset-3 hover:underline"
                  >
                    {t('storefront.appearance.spotlight.clear')}
                  </button>
                )}
              />
            </div>
          )}
          {chosen?.status === 'draft' && (
            <DocumentNotice tone="neutral">
              {t('storefront.appearance.spotlight.draftNotice', { name: chosen.name })}
            </DocumentNotice>
          )}
        </div>
        {/* Its own footer, like Logo and colors: the card saves apart from the rest */}
        {isDirty && (
          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-5 py-4">
            <Button
              variant="secondary"
              onClick={() => {
                reset();
              }}
            >
              {t('storefront.discard')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// A design's own options

const PROMISES_FORM = 'storefront-promises';

// Bento's four cards above its footer (8.8). No card = the shop's own facts, so the card says
// what shows until one is typed
function PromisesCard({
  settings,
}: {
  settings: Extract<StorefrontDesignSettings, { design: 'bento' }>;
}) {
  const { t, format } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(bentoSettingsSchema, { error: contractErrorMap }),
    defaultValues: settings.settings,
  });
  const cards = useFieldArray({ control, name: 'promises' });

  const onSubmit = handleSubmit(async (values: BentoSettings) => {
    try {
      const next = await call(routes.storefrontAppearance.saveDesignSettings, {
        // version null makes the shop's row for this design (its first save)
        body: { design: 'bento', version: settings.version, settings: values },
      });
      updateCache((current) => ({ ...current, designSettings: next }));
      // The answer is this design's (the request named it); the union says so only after a check
      if (next.design === 'bento') reset(next.settings);
      toast(t('storefront.appearance.promises.saved'));
      await refresh();
    } catch (error) {
      // The resolver checked every box with the route's own schema, so what the API can still
      // refuse names no box (version_conflict, storefront_not_set_up): it goes to the top
      applyApiError(error, [], setError);
    }
  });

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 pr-5">
        <CardHeader
          title={t('storefront.appearance.promises.title')}
          subtitle={t('storefront.appearance.promises.description')}
        />
        <span className="mt-[21px] shrink-0 text-caption font-normal text-ink-3 tabular-nums">
          {t('storefront.appearance.promises.count', {
            count: format.number(cards.fields.length),
            max: format.number(SHOP_PROMISES_MAX),
          })}
        </span>
      </div>
      <form id={PROMISES_FORM} noValidate onSubmit={(event) => void onSubmit(event)}>
        <div className="grid gap-4 p-5">
          {errors.root?.server?.message !== undefined && (
            <FormAlert message={errors.root.server.message} />
          )}
          {cards.fields.length === 0 && (
            <DocumentNotice tone="neutral">
              {t('storefront.appearance.promises.none')}
            </DocumentNotice>
          )}
          {cards.fields.map((card, index) => {
            // watch() of an array row may be undefined for a moment after a remove; the row's own
            // field value is the fallback
            const icon = watch(rowPath('promises', index, 'icon')) ?? card.icon;
            const number = format.number(index + 1);
            return (
              <div
                key={card.id}
                role="group"
                aria-label={t('storefront.appearance.promises.card', { number })}
                className="grid gap-4 rounded-control border border-line p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-label font-medium text-ink-2">
                    {t('storefront.appearance.promises.card', { number })}
                  </span>
                  <IconButton
                    icon={Delete02Icon}
                    label={t('storefront.appearance.promises.remove', { number })}
                    onClick={() => {
                      cards.remove(index);
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-x-4">
                  <SelectField
                    label={t('storefront.appearance.promises.icon')}
                    icon={PROMISE_ICON_GLYPHS[icon]}
                    options={SHOP_PROMISE_ICONS.map((key) => ({
                      value: key,
                      label: t(`storefront.appearance.promises.icons.${key}`),
                    }))}
                    {...register(rowPath('promises', index, 'icon'))}
                    error={errors.promises?.[index]?.icon?.message}
                  />
                  <TextField
                    label={t('storefront.appearance.promises.cardTitle')}
                    placeholder={t('storefront.appearance.promises.cardTitlePlaceholder')}
                    {...register(rowPath('promises', index, 'title'))}
                    error={errors.promises?.[index]?.title?.message}
                  />
                </div>
                <TextField
                  label={t('storefront.appearance.promises.line')}
                  optional
                  placeholder={t('storefront.appearance.promises.linePlaceholder')}
                  {...register(rowPath('promises', index, 'line'))}
                  error={errors.promises?.[index]?.line?.message}
                />
              </div>
            );
          })}
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={cards.fields.length >= SHOP_PROMISES_MAX}
              onClick={() => {
                cards.append({ icon: 'delivery', title: '', line: '' });
              }}
            >
              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
              {t('storefront.appearance.promises.add')}
            </Button>
          </div>
        </div>
        {isDirty && (
          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-5 py-4">
            <Button
              variant="secondary"
              onClick={() => {
                reset();
              }}
            >
              {t('storefront.discard')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

// One card per design with options of its own; a design with none (Classic) has no card. A switch
// on the answer's design, like the shop's dispatchers: each member has its own settings type, and
// a design added to the union without a case here fails the type check
function DesignSettingsCard({ settings }: { settings: StorefrontDesignSettings }) {
  switch (settings.design) {
    case 'classic':
      return null;
    case 'bento':
      // key: a save in another tab (a new version) starts the form again from it
      return <PromisesCard key={settings.version ?? 'new'} settings={settings} />;
  }
}

// ---------------------------------------------------------------------------------------------
// The chunk's one export

export function DesignCards({ appearance }: { appearance: StorefrontAppearance }) {
  const design = useShopDesign();
  const showTiles = useDesignHas('tiles');
  const showSpotlight = useDesignHas('spotlight');
  return (
    <>
      {showTiles && design !== null && (
        <TilesCard tiles={appearance.tiles} shown={SHOP_DESIGNS[design].limits.tiles} />
      )}
      {showSpotlight && (
        <SpotlightCard
          key={`${appearance.spotlight.listing?.id ?? 'none'}-${appearance.spotlight.eyebrow ?? ''}`}
          spotlight={appearance.spotlight}
        />
      )}
      <DesignSettingsCard settings={appearance.designSettings} />
    </>
  );
}
