import { Alert02Icon, FolderLibraryIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  MAX_BULK_PRODUCTS,
  routes,
  type StorefrontBulkPreviewItem,
  type StorefrontCategory,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Checkbox,
  DialogClose,
  DialogContent,
  Field,
  FormAlert,
  SearchSelect,
  SegmentedControl,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { ApiRequestError, call } from '../lib/api';
import {
  addable,
  bulkInput,
  type BulkMode,
  pickCategory,
  rememberOffers,
  startChoices,
} from '../lib/bulk-add';
import { storefrontCategoriesQuery, storefrontCategoryPickOptions } from '../lib/storefront';
import { useTenantId } from '../lib/workspace';
import { DocumentNotice } from './document-notice';
import { useStorefrontRefresh } from './storefront-parts';

// Step 32: the products list's "Add to shop", for many products at once. The API says what adding
// them would do and finds each a shop category; only the ones nothing matched ask for one. Its own
// lazy chunk: the products page is open all day for people who never open this.

const FORM_ID = 'bulk-add-to-shop';

function codeOf(error: Error): string {
  return error instanceof ApiRequestError ? error.code : 'unknown_error';
}

export function AddToShopDialog({
  productIds,
  onAdded,
}: {
  productIds: readonly string[];
  // The products this sent: the list unticks them, and keeps the ones over the first 100
  onAdded: (sent: readonly string[]) => void;
}) {
  const { t, format } = useLocale();
  const tenantId = useTenantId();
  // Once, when the dialog opens: the ids it was opened with, whatever the list does behind it
  const [ids] = useState(() => productIds.slice(0, MAX_BULK_PRODUCTS));
  const [over] = useState(() => productIds.length > MAX_BULK_PRODUCTS);
  const preview = useQuery({
    // Not under ['storefront', tenantId]: the refresh after the save would ask it again for a
    // dialog that is closing. No cache either: the next opening must see what is in the shop then
    queryKey: ['storefront-bulk-preview', tenantId, ids],
    queryFn: async () =>
      (await call(routes.storefrontBulk.previewListings, { body: { productIds: [...ids] } })).items,
    gcTime: 0,
    staleTime: Infinity,
  });
  const categories = useQuery(storefrontCategoriesQuery(tenantId));

  const title = t('storefront.bulk.title', {
    count: ids.length,
    formatted: format.number(ids.length),
  });
  if (preview.data && categories.data) {
    return (
      <BulkForm
        title={title}
        over={over}
        items={preview.data}
        categories={categories.data}
        onAdded={() => {
          onAdded(ids);
        }}
      />
    );
  }
  const failed = preview.error ?? categories.error;
  return (
    <DialogContent
      title={title}
      description={t('storefront.bulk.description')}
      className="max-w-[600px]"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          {failed && (
            <Button
              onClick={() => {
                void preview.refetch();
                void categories.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          )}
        </>
      }
    >
      {failed ? (
        <FormAlert message={codeOf(failed)} />
      ) : (
        <p role="status" className="text-body-sm text-ink-2">
          {t('storefront.bulk.finding')}
        </p>
      )}
    </DialogContent>
  );
}

function BulkForm({
  title,
  over,
  items,
  categories,
  onAdded,
}: {
  title: string;
  over: boolean;
  items: readonly StorefrontBulkPreviewItem[];
  categories: readonly StorefrontCategory[];
  onAdded: () => void;
}) {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const refresh = useStorefrontRefresh();
  const [choices, setChoices] = useState(() => startChoices(items));
  const rows = addable(items);
  const drafts = rows.reduce((sum, item) => sum + item.newVariants, 0);
  const listed = items.filter((item) => item.newVariants === 0 && item.listedVariants > 0).length;
  // Archived since the list was read, or a service
  const closed = items.length - rows.length - listed;
  const input = bulkInput(items, choices, categories);
  const offers = new Map(
    rememberOffers(items, choices, categories).map((offer) => [offer.productId, offer]),
  );
  // No '' option: a product must get a category, so the button says "Pick…" until one is chosen
  const options = useMemo(() => storefrontCategoryPickOptions(categories), [categories]);
  const counted = (count: number) => ({ count, formatted: format.number(count) });

  const add = useMutation({
    mutationFn: (body: NonNullable<typeof input>) =>
      call(routes.storefrontBulk.createListings, { body }),
    onSuccess: async ({ created }) => {
      // A variant archived or listed by someone else while this was open
      const missed = drafts - created;
      if (created === 0) toast(t('storefront.bulk.doneNone'));
      else {
        toast(
          [
            t('storefront.bulk.done', counted(created)),
            ...(missed > 0 ? [t('storefront.bulk.missed', counted(missed))] : []),
          ].join(' '),
          {
            label: t('storefront.bulk.openDrafts'),
            onClick: () => {
              void navigate({ to: '/storefront/listings', search: { status: 'draft' } });
            },
          },
        );
      }
      onAdded();
      await refresh();
    },
  });

  return (
    <DialogContent
      title={title}
      description={t('storefront.bulk.description')}
      className="max-w-[600px]"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          {rows.length > 0 && categories.length > 0 && (
            <Button type="submit" form={FORM_ID} disabled={input === null || add.isPending}>
              {add.isPending ? t('common.saving') : t('storefront.bulk.submit', counted(drafts))}
            </Button>
          )}
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="grid grid-cols-1 gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (input !== null && !add.isPending) add.mutate(input);
        }}
      >
        {add.error && <FormAlert message={codeOf(add.error)} />}
        {over && <DocumentNotice tone="neutral">{t('storefront.bulk.tooMany')}</DocumentNotice>}
        {rows.length > 0 && categories.length === 0 && (
          <p className="text-body-sm text-ink-2">
            {t('storefront.add.noCategories')}{' '}
            <Link
              to="/storefront/categories"
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('storefront.add.addCategories')}
            </Link>
          </p>
        )}
        {rows.length > 0 && categories.length > 0 && (
          <>
            <SegmentedControl<BulkMode>
              label={t('storefront.bulk.how')}
              value={choices.mode}
              options={[
                { value: 'each', label: t('storefront.bulk.matchEach') },
                { value: 'one', label: t('storefront.bulk.oneCategory') },
              ]}
              onChange={(mode) => {
                setChoices((current) => ({ ...current, mode }));
              }}
            />
            {choices.mode === 'one' ? (
              <Field id="bulk-one-category" label={t('storefront.add.category')}>
                <SearchSelect
                  id="bulk-one-category"
                  icon={FolderLibraryIcon}
                  options={options}
                  value={choices.one}
                  placeholder={t('storefront.add.categoryPlaceholder')}
                  searchPlaceholder={t('common.searchCategories')}
                  emptyText={t('common.noCategoryMatches')}
                  onChange={(one) => {
                    setChoices((current) => ({ ...current, one }));
                  }}
                />
              </Field>
            ) : (
              // The list scrolls, not the dialog: the button stays in reach with 100 products
              <ul className="max-h-[46dvh] divide-y divide-line overflow-y-auto rounded-control border border-line">
                {rows.map((item) => {
                  const offer = offers.get(item.productId);
                  return (
                    <li
                      key={item.productId}
                      className="grid grid-cols-1 gap-x-4 gap-y-2 p-3 sm:grid-cols-[minmax(0,1fr)_232px]"
                    >
                      <span className="grid min-w-0 content-center">
                        <span className="truncate text-body-sm font-medium text-ink">
                          {item.name}
                        </span>
                        <span className="truncate text-caption text-ink-3">
                          {[
                            item.productCategory?.name,
                            t('storefront.bulk.variants', counted(item.newVariants)),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <span className="grid min-w-0 grid-cols-1 gap-1.5">
                        <SearchSelect
                          aria-label={t('storefront.bulk.categoryOf', { name: item.name })}
                          options={options}
                          value={choices.picked.get(item.productId) ?? ''}
                          placeholder={t('storefront.add.categoryPlaceholder')}
                          searchPlaceholder={t('common.searchCategories')}
                          emptyText={t('common.noCategoryMatches')}
                          onChange={(categoryId) => {
                            setChoices((current) =>
                              pickCategory(items, current, item.productId, categoryId),
                            );
                          }}
                        />
                        {item.suggestion?.how === 'same_name' &&
                          choices.picked.get(item.productId) === item.suggestion.categoryId && (
                            <span className="text-caption text-ink-3">
                              {t('storefront.bulk.byName')}
                            </span>
                          )}
                        {item.suggestion === null && choices.picked.get(item.productId) === '' && (
                          <span className="flex items-start gap-1.5 text-caption text-warn">
                            <HugeiconsIcon
                              icon={Alert02Icon}
                              size={14}
                              strokeWidth={1.5}
                              className="mt-px shrink-0"
                            />
                            {item.productCategory === null
                              ? t('storefront.bulk.noProductCategory')
                              : t('storefront.bulk.noMatch', { name: item.productCategory.name })}
                          </span>
                        )}
                        {offer !== undefined && item.productCategory !== null && (
                          <Checkbox
                            id={`remember-${offer.productCategoryId}`}
                            label={t('storefront.bulk.remember', {
                              from: item.productCategory.name,
                            })}
                            checked={!choices.forget.has(offer.productCategoryId)}
                            onCheckedChange={(checked) => {
                              setChoices((current) => {
                                const forget = new Set(current.forget);
                                if (checked === true) forget.delete(offer.productCategoryId);
                                else forget.add(offer.productCategoryId);
                                return { ...current, forget };
                              });
                            }}
                          />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        {listed > 0 && (
          <p className="text-body-sm text-ink-2">
            {t('storefront.bulk.alreadyIn', counted(listed))}
          </p>
        )}
        {closed > 0 && (
          <p className="text-body-sm text-ink-2">{t('storefront.bulk.cantAdd', counted(closed))}</p>
        )}
      </form>
    </DialogContent>
  );
}
