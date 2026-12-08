import { Delete02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  CONTRAST_TEXT,
  type CreateStorefrontTileInput,
  routes,
  type StorefrontTile,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DialogClose,
  DialogContent,
  FormAlert,
  FormField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useCallback, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import type { PhotoState } from '../lib/storefront';
import { tileFormValues, tileResolver, useAppearanceCache } from '../lib/storefront-appearance';
import { ColorInput, ContrastList } from './storefront-color';
import { LinkPicker } from './storefront-link';
import { useStorefrontRefresh } from './storefront-parts';
import { PictureField } from './storefront-picture';

// Step 29b (8.5): add or change a tile, in the Tiles card's dialog (storefront-design-cards.tsx).
// A lazy chunk of its own, loaded when Add tile or Edit is clicked: the link picker, the picture box
// and the color boxes are most of its weight, and the card's own chunk stays inside its budget.

const TILE_FORM = 'storefront-tile';

export function TileDialog({
  tile,
  onDone,
  onDelete,
}: {
  // null = a new tile
  tile: StorefrontTile | null;
  onDone: () => void;
  onDelete: (tile: StorefrontTile) => void;
}) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const [pictures, setPictures] = useState<ReadonlyMap<string, PhotoState>>(
    () =>
      new Map(
        tile?.image ? [[tile.image.id, { status: 'ready', url: tile.image.url } as const]] : [],
      ),
  );
  const onPictureState = useCallback((id: string, next: PhotoState) => {
    setPictures((current) => new Map(current).set(id, next));
  }, []);

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: tileResolver, defaultValues: tileFormValues(tile) });
  const [imageId, backgroundColor, textColor] = useWatch({
    control,
    name: ['image.id', 'backgroundColor', 'textColor'],
  });
  const pictureId = imageId;
  // Save waits for the picture's job, like a picture banner's
  const busy = pictureId !== '' && pictures.get(pictureId)?.status !== 'ready';

  const onSubmit = handleSubmit(async (values: CreateStorefrontTileInput) => {
    // The schema turned an empty eyebrow into null; the body is its input, which takes ''
    const body = { ...values, eyebrow: values.eyebrow ?? '' };
    try {
      if (tile === null) {
        const next = await call(routes.storefrontAppearance.createTile, { body });
        updateCache((current) => ({ ...current, tiles: [...current.tiles, next] }));
        toast(t('storefront.appearance.tiles.added'));
      } else {
        const next = await call(routes.storefrontAppearance.updateTile, {
          params: { id: tile.id },
          body: { ...body, version: tile.version },
        });
        updateCache((current) => ({
          ...current,
          tiles: current.tiles.map((item) => (item.id === next.id ? next : item)),
        }));
        toast(t('storefront.appearance.tiles.saved'));
      }
      await refresh();
      onDone();
    } catch (error) {
      applyApiError(
        error,
        [
          'href',
          'eyebrow',
          'headline',
          'backgroundColor',
          'textColor',
          'image',
          'image.id',
          'image.alt',
        ],
        setError,
      );
    }
  });

  return (
    <DialogContent
      className="sm:max-w-140"
      title={
        tile === null
          ? t('storefront.appearance.tiles.newTitle')
          : t('storefront.appearance.tiles.editTitle', { headline: tile.headline })
      }
      description={t('storefront.appearance.tiles.dialogDescription')}
      footer={
        <>
          {tile !== null && (
            <Button
              variant="secondary"
              className="sm:mr-auto"
              onClick={() => {
                onDelete(tile);
              }}
            >
              <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.5} />
              {t('storefront.appearance.tiles.delete')}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form={TILE_FORM} disabled={isSubmitting || busy}>
            {isSubmitting
              ? t('common.saving')
              : tile === null
                ? t('storefront.appearance.tiles.submit')
                : t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={TILE_FORM}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-[18px]"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 sm:gap-x-4">
          <TextField
            label={t('storefront.appearance.tiles.eyebrow')}
            optional
            placeholder={t('storefront.appearance.tiles.eyebrowPlaceholder')}
            {...register('eyebrow')}
            error={errors.eyebrow?.message}
          />
          <TextField
            label={t('storefront.appearance.tiles.headline')}
            placeholder={t('storefront.appearance.tiles.headlinePlaceholder')}
            {...register('headline')}
            error={errors.headline?.message}
          />
          {(['backgroundColor', 'textColor'] as const).map((name) => (
            <FormField
              key={name}
              control={control}
              name={name}
              label={t(`storefront.appearance.tiles.${name}`)}
            >
              {(field) => (
                <ColorInput {...field} label={t(`storefront.appearance.tiles.${name}`)} />
              )}
            </FormField>
          ))}
        </div>
        <ContrastList
          lines={[
            {
              label: t('storefront.appearance.tiles.contrast'),
              first: backgroundColor,
              second: textColor,
              // The eyebrow is small text, so the pair keeps 4.5:1 (the contract's check)
              min: CONTRAST_TEXT,
            },
          ]}
        />
        <PictureField
          label={t('storefront.appearance.tiles.image')}
          hint={t('storefront.appearance.tiles.imageHint')}
          aspectClass="aspect-square"
          value={pictureId}
          state={pictures.get(pictureId)}
          onPicked={(id) => {
            setValue('image.id', id, { shouldDirty: true });
          }}
          onState={onPictureState}
          alt={register('image.alt')}
          altPlaceholder={t('storefront.appearance.tiles.altPlaceholder')}
          altError={errors.image?.alt?.message}
          idError={errors.image?.id?.message ?? errors.image?.message}
        />
        <Controller
          control={control}
          name="href"
          render={({ field, fieldState }) => (
            <LinkPicker
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              ref={field.ref}
            />
          )}
        />
      </form>
    </DialogContent>
  );
}
