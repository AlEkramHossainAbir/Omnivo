import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Delete02Icon,
  Edit02Icon,
  FolderAddIcon,
  FolderLibraryIcon,
  MoreHorizontalIcon,
  PlusSignIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  routes,
  SHOP_CATEGORY_ICONS,
  SHOP_TINTS,
  slugFromName,
  type StorefrontCategory,
  updateStorefrontCategoryInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  filterTree,
  FormAlert,
  FormField,
  IconButton,
  Input,
  PageHeader,
  SearchSelect,
  SelectField,
  TextField,
  toast,
  TreeList,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';

import { PlanLockedNotice } from '../components/plan-parts';
import { CATEGORY_ICON_GLYPHS } from '../components/storefront-design-parts';
import {
  ShopLine,
  StorefrontOffline,
  useStorefrontRefresh,
  ViewShopLink,
} from '../components/storefront-parts';
import { ApiRequestError, call } from '../lib/api';
import { usePlanFeature } from '../lib/plan';
import { applyApiError } from '../lib/field-errors';
import { categoryPickOptions } from '../lib/products';
import { productCategoriesQuery } from '../lib/queries';
import {
  siblingPlace,
  storefrontCategoriesQuery,
  storefrontCategoryPickOptions,
  storefrontCategoryTree,
  storefrontSetupQuery,
} from '../lib/storefront';
import { useDesignHas } from '../lib/storefront-design';
import { useOnline } from '../lib/use-online';
import { useTenantId } from '../lib/workspace';

// Step 26g: the shop's categories, in the order the shop's menu shows them. Like the product
// categories page (TreeList, one dialog form for new and edit), plus what a shop needs: a link name
// (slug), Move up / Move down among the siblings (decision 15: buttons, so a keyboard can do it),
// and each category's listing count.

const FIELDS = updateStorefrontCategoryInputSchema.in.keyof().options;

function CategoryForm({
  categories,
  category,
  parentId,
  onDone,
}: {
  categories: StorefrontCategory[];
  category: StorefrontCategory | null;
  parentId: string;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const tenantId = useTenantId();
  // Step 32: the ERP's own categories, for "Fills from" (any member may read them)
  const productCategories = useQuery(productCategoriesQuery(tenantId)).data;
  const savedLink = category?.productCategoryId ?? '';
  // Step 29b: the boxes only some designs show; hidden, their saved values still go back
  const showAltName = useDesignHas('alt_names');
  const showIcons = useDesignHas('category_icons');
  const parents = useMemo(
    () => [
      { value: '', label: t('storefront.categories.topLevel') },
      ...storefrontCategoryPickOptions(categories, category?.id),
    ],
    [categories, category, t],
  );
  const {
    control,
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(updateStorefrontCategoryInputSchema, { error: contractErrorMap }),
    defaultValues: {
      parentId: category ? (category.parentId ?? '') : parentId,
      name: category?.name ?? '',
      slug: category?.slug ?? '',
      // Step 29b: the saved second name, icon and tint go back with every save, so a shop whose
      // design shows no box for them (Classic) never wipes them ('' = none, as the schema reads it)
      altName: category?.altName ?? '',
      icon: category?.icon ?? '',
      tint: category?.tint ?? '',
      productCategoryId: savedLink,
      // A new category has no version; 1 passes the schema, and the create route never reads it
      version: category?.version ?? 1,
    },
  });
  // What an empty link name becomes, as the schema makes it (decision 12): shown as the box's
  // placeholder and in its hint, so the person sees the link before saving
  const name = watch('name');
  const slug = watch('slug');
  const madeSlug = slugFromName(name);
  const shownSlug = slug.trim() === '' ? madeSlug : slug.trim().toLowerCase();
  // The icon box's own icon is the one picked, so the select shows what the key draws: a native
  // select can't draw an icon beside each choice
  const icon = watch('icon');
  const iconOptions = useMemo(
    () => [
      { value: '', label: t('storefront.categories.iconNone') },
      ...SHOP_CATEGORY_ICONS.map((key) => ({
        value: key,
        label: t(`storefront.categories.icons.${key}`),
      })),
    ],
    [t],
  );
  const tintOptions = useMemo(
    () => [
      { value: '', label: t('storefront.categories.tintAuto') },
      ...SHOP_TINTS.map((key) => ({ value: key, label: t(`storefront.categories.tints.${key}`) })),
    ],
    [t],
  );

  // Step 32: a product category fills one shop category, so picking a taken one moves it. Said
  // before the save, not found out after it
  const link = watch('productCategoryId') ?? '';
  const holder =
    link === '' || link === savedLink
      ? undefined
      : categories.find((item) => item.productCategoryId === link);
  // Until the product categories are here, the saved link is its own option, so the box shows
  // "…" and not the placeholder (which would read as no link)
  const linkOptions = useMemo(() => {
    const known = categoryPickOptions(productCategories ?? []);
    return [
      { value: '', label: t('storefront.categories.fillsFromNone') },
      ...(savedLink !== '' && !known.some((option) => option.value === savedLink)
        ? [{ value: savedLink, label: '…' }]
        : []),
      ...known,
    ];
  }, [productCategories, savedLink, t]);

  const onSubmit = handleSubmit(async ({ version, productCategoryId = null, ...rest }) => {
    // The link goes with the save only when this form changed it: a bulk "Add to shop" may have
    // remembered one since the form opened (that changes no version), and it must stay
    const fields =
      category && (productCategoryId ?? '') === savedLink ? rest : { ...rest, productCategoryId };
    try {
      const saved = category
        ? await call(routes.storefront.updateCategory, {
            params: { id: category.id },
            body: { ...fields, version },
          })
        : await call(routes.storefront.createCategory, { body: fields });
      await refresh();
      toast(
        t(category ? 'storefront.categories.updated' : 'storefront.categories.created', {
          name: saved.name,
        }),
      );
      onDone();
    } catch (error) {
      applyApiError(error, FIELDS, setError);
    }
  });

  return (
    <DialogContent
      title={
        category
          ? t('storefront.categories.editTitle', { name: category.name })
          : t('storefront.categories.newTitle')
      }
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form="shop-category-form" disabled={isSubmitting}>
            {isSubmitting
              ? t('common.saving')
              : category
                ? t('common.save')
                : t('storefront.categories.add')}
          </Button>
        </>
      }
    >
      <form
        id="shop-category-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-5"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        <FormField control={control} name="parentId" label={t('storefront.categories.parent')}>
          {(field) => (
            <SearchSelect
              {...field}
              // The schema takes null as top level; the box reads it as ''
              value={field.value ?? ''}
              icon={FolderLibraryIcon}
              options={parents}
              searchPlaceholder={t('common.searchCategories')}
              emptyText={t('common.noCategoryMatches')}
            />
          )}
        </FormField>
        <TextField
          label={t('storefront.categories.name')}
          placeholder={t('storefront.categories.namePlaceholder')}
          {...register('name')}
          error={errors.name?.message}
        />
        <TextField
          label={t('storefront.categories.slug')}
          optional
          prefix="/c/"
          autoComplete="off"
          spellCheck={false}
          placeholder={madeSlug}
          hint={
            category && shownSlug !== category.slug
              ? t('storefront.categories.slugChangeHint')
              : t('storefront.categories.slugHint', { slug: shownSlug || '…' })
          }
          {...register('slug')}
          error={errors.slug?.message}
        />
        {showAltName && (
          <TextField
            label={t('storefront.categories.altName')}
            optional
            placeholder={t('storefront.categories.altNamePlaceholder')}
            hint={t('storefront.categories.altNameHint')}
            {...register('altName')}
            error={errors.altName?.message}
          />
        )}
        {showIcons && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-4">
            <SelectField
              label={t('storefront.categories.icon')}
              optional
              icon={icon ? CATEGORY_ICON_GLYPHS[icon] : undefined}
              options={iconOptions}
              hint={t('storefront.categories.iconHint')}
              {...register('icon')}
              error={errors.icon?.message}
            />
            <SelectField
              label={t('storefront.categories.tint')}
              optional
              options={tintOptions}
              hint={t('storefront.categories.tintHint')}
              {...register('tint')}
              error={errors.tint?.message}
            />
          </div>
        )}
        <FormField
          control={control}
          name="productCategoryId"
          label={t('storefront.categories.fillsFrom')}
          optional
          hint={
            holder
              ? t('storefront.categories.fillsFromMoves', { name: holder.name })
              : t('storefront.categories.fillsFromHint')
          }
        >
          {(field) => (
            <SearchSelect
              {...field}
              // The schema reads '' as no link; the form starts with '' too
              value={field.value ?? ''}
              icon={FolderLibraryIcon}
              options={linkOptions}
              searchPlaceholder={t('common.searchCategories')}
              emptyText={t('common.noCategoryMatches')}
            />
          )}
        </FormField>
      </form>
    </DialogContent>
  );
}

function DeleteDialog({ category, onDone }: { category: StorefrontCategory; onDone: () => void }) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const remove = useMutation({
    mutationFn: () =>
      call(routes.storefront.deleteCategory, {
        params: { id: category.id },
        query: { version: category.version },
      }),
    onSuccess: async () => {
      await refresh();
      toast(t('storefront.categories.deleted', { name: category.name }));
      onDone();
    },
  });
  return (
    <DialogContent
      title={t('storefront.categories.confirmDelete', { name: category.name })}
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
            {t('storefront.categories.delete')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {remove.error && (
          <FormAlert
            message={remove.error instanceof ApiRequestError ? remove.error.code : 'unknown_error'}
          />
        )}
        <p className="text-body-sm text-ink-2">{t('storefront.categories.deleteWarning')}</p>
      </div>
    </DialogContent>
  );
}

type Editing =
  | null
  | { kind: 'new'; parentId: string }
  | { kind: 'edit'; category: StorefrontCategory }
  | { kind: 'delete'; category: StorefrontCategory };

function CategoryRow({
  category,
  categories,
  fillsFrom,
  canMove,
  canAdd,
  moving,
  onMove,
  onEdit,
}: {
  category: StorefrontCategory;
  categories: readonly StorefrontCategory[];
  // Step 32: the product category a bulk "Add to shop" puts here, by name
  fillsFrom: string | undefined;
  // Not while a search hides some siblings: "up" would jump over rows nobody can see
  canMove: boolean;
  // Step 24c: false while the plan has no shop (a new category is closed)
  canAdd: boolean;
  moving: boolean;
  onMove: (category: StorefrontCategory, direction: 'up' | 'down') => void;
  onEdit: (editing: Editing) => void;
}) {
  const { t, format } = useLocale();
  const place = siblingPlace(categories, category);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          onEdit({ kind: 'edit', category });
        }}
        className={
          category.parentId === null
            ? 'min-w-0 truncate text-left text-body-sm font-medium text-ink underline-offset-3 hover:underline'
            : 'min-w-0 truncate text-left text-body-sm text-ink-2 underline-offset-3 hover:underline'
        }
      >
        {category.name}
      </button>
      <span className="hidden truncate font-mono text-caption text-ink-3 sm:inline">
        /c/{category.slug}
      </span>
      {fillsFrom !== undefined && (
        <span className="hidden min-w-0 truncate text-caption text-ink-3 md:inline">
          {t('storefront.categories.from', { name: fillsFrom })}
        </span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-0.5">
        <span className="mr-2 text-caption text-ink-3 tabular-nums">
          {t('storefront.categories.listingCount', {
            count: category.listingCount,
            formatted: format.number(category.listingCount),
          })}
        </span>
        {canAdd && (
          <IconButton
            icon={FolderAddIcon}
            label={t('storefront.categories.addTo', { name: category.name })}
            // CLAUDE.md → Tree list: on hover or focus with a mouse, always on a touch screen
            className="-my-1 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100"
            onClick={() => {
              onEdit({ kind: 'new', parentId: category.id });
            }}
          />
        )}
        <IconButton
          icon={ArrowUp01Icon}
          label={t('storefront.categories.moveUpLabel', { name: category.name })}
          className="-my-1"
          disabled={!canMove || moving || place.first}
          onClick={() => {
            onMove(category, 'up');
          }}
        />
        <IconButton
          icon={ArrowDown01Icon}
          label={t('storefront.categories.moveDownLabel', { name: category.name })}
          className="-my-1"
          disabled={!canMove || moving || place.last}
          onClick={() => {
            onMove(category, 'down');
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              icon={MoreHorizontalIcon}
              label={t('storefront.categories.actions', { name: category.name })}
              className="-my-1"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              icon={Edit02Icon}
              onSelect={() => {
                onEdit({ kind: 'edit', category });
              }}
            >
              {t('storefront.categories.edit')}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon={Delete02Icon}
              onSelect={() => {
                onEdit({ kind: 'delete', category });
              }}
            >
              {t('storefront.categories.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </>
  );
}

export function StorefrontCategoriesPage() {
  const { t } = useLocale();
  // Step 24c (decision C9): without the shop in the plan the categories are still renamed, moved
  // and deleted; only a new one is closed
  const planOn = usePlanFeature('feature.storefront');
  const tenantId = useTenantId();
  const online = useOnline();
  const queryClient = useQueryClient();
  const shop = useQuery({ ...storefrontSetupQuery(tenantId), enabled: online }).data?.shop;
  const { data: categories, isError } = useQuery({
    ...storefrontCategoriesQuery(tenantId),
    enabled: online,
  });
  // Step 32: the names behind "From Snacks", asked only when a category has a link
  const productCategories = useQuery({
    ...productCategoriesQuery(tenantId),
    enabled: online && categories?.some((item) => item.productCategoryId !== null) === true,
  }).data;
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Editing>(null);
  const query = search.trim().toLowerCase();

  // The move answers the whole list (decision 15: both siblings changed), so the page takes it as
  // it is instead of asking again
  const move = useMutation({
    mutationFn: ({
      category,
      direction,
    }: {
      category: StorefrontCategory;
      direction: 'up' | 'down';
    }) =>
      call(routes.storefront.moveCategory, {
        params: { id: category.id },
        body: { direction, version: category.version },
      }),
    onSuccess: (list) => {
      queryClient.setQueryData(storefrontCategoriesQuery(tenantId).queryKey, list.items);
    },
  });

  const tree = useMemo(() => {
    const full = storefrontCategoryTree(categories ?? []);
    return query === ''
      ? full
      : filterTree(
          full,
          (category) =>
            category.name.toLowerCase().includes(query) || category.slug.includes(query),
        );
  }, [categories, query]);

  const isOpen = useCallback(
    (id: string) => query !== '' || !collapsed.has(id),
    [query, collapsed],
  );
  const toggle = useCallback((id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const onMove = useCallback(
    (category: StorefrontCategory, direction: 'up' | 'down') => {
      move.mutate({ category, direction });
    },
    [move],
  );

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-5">
      <PageHeader
        title={t('storefront.categories.title')}
        description={
          <>
            {t('storefront.categories.description')}
            <ShopLine />
          </>
        }
        actions={
          <>
            {shop && <ViewShopLink href={shop.shopUrl} />}
            {planOn && (
              <Button
                disabled={!online}
                onClick={() => {
                  setEditing({ kind: 'new', parentId: '' });
                }}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                {t('storefront.categories.add')}
              </Button>
            )}
          </>
        }
      />
      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
      {!online && <StorefrontOffline />}
      {online && isError && (
        <p className="text-body-sm text-crit">{t('storefront.categories.loadFailed')}</p>
      )}
      {online && categories && categories.length > 0 && (
        <div className="max-w-sm">
          <Input
            type="search"
            icon={Search01Icon}
            aria-label={t('storefront.categories.searchLabel')}
            placeholder={t('storefront.categories.searchPlaceholder')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </div>
      )}
      {move.error && (
        <FormAlert
          message={move.error instanceof ApiRequestError ? move.error.code : 'unknown_error'}
        />
      )}
      {online && categories?.length === 0 && (
        <EmptyState
          icon={FolderLibraryIcon}
          title={t('storefront.categories.emptyTitle')}
          description={t('storefront.categories.emptyBody')}
        />
      )}
      {online && categories && categories.length > 0 && tree.length === 0 && (
        <EmptyState
          icon={Search01Icon}
          title={t('storefront.categories.noMatchTitle')}
          description={t('storefront.categories.noMatchBody')}
        />
      )}
      {online && categories && tree.length > 0 && (
        <TreeList
          label={t('storefront.categories.title')}
          nodes={tree}
          isOpen={isOpen}
          onToggle={toggle}
          toggleLabel={(category, shown) =>
            t(shown ? 'storefront.categories.collapse' : 'storefront.categories.expand', {
              name: category.name,
            })
          }
          renderRow={(category) => (
            <CategoryRow
              category={category}
              categories={categories}
              fillsFrom={
                productCategories?.find((item) => item.id === category.productCategoryId)?.name
              }
              canMove={query === ''}
              canAdd={planOn}
              moving={move.isPending}
              onMove={onMove}
              onEdit={setEditing}
            />
          )}
        />
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(shown) => {
          if (!shown) setEditing(null);
        }}
      >
        {categories && editing?.kind === 'delete' && (
          <DeleteDialog
            category={editing.category}
            onDone={() => {
              setEditing(null);
            }}
          />
        )}
        {categories && (editing?.kind === 'new' || editing?.kind === 'edit') && (
          <CategoryForm
            key={editing.kind === 'edit' ? editing.category.id : `new-${editing.parentId}`}
            categories={categories}
            category={editing.kind === 'edit' ? editing.category : null}
            parentId={editing.kind === 'new' ? editing.parentId : ''}
            onDone={() => {
              setEditing(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
