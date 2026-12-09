import {
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  LinkSquare02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  hasDesignColors,
  routes,
  SHOP_DESIGNS,
  type ShopDesignId,
  type StorefrontDesignChoice,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  Pill,
  toast,
} from '@omnivo/ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import bentoPicture from '../assets/designs/bento.webp';
import classicPicture from '../assets/designs/classic.webp';
import { ApiRequestError, call } from '../lib/api';
import { useAppearanceCache } from '../lib/storefront-appearance';
import { useTenantId } from '../lib/workspace';
import { useStorefrontRefresh } from './storefront-parts';

// Step 29e (11.1, decisions F4–F6): the Design card, the first card of Shop appearance. A lazy
// chunk of its own (F5): the Appearance page's chunk is at 164.8 of its 165 KB, and this card
// brings its pictures, its question and the design-choice contracts with it.

// One small picture per design: the mock shop's home page at 1280 × 800, made 640 × 400 (twice the
// size the card draws it, for sharp screens) and saved as WebP, about 20 KB each. Vite gives each
// file a hashed address, so a new picture is never stuck in a browser's cache, and the service
// worker keeps it for offline only because `globPatterns` in vite.config.ts names `webp`.
// `satisfies`: a design added to SHOP_DESIGN_IDS without a picture fails the type check here
const PICTURES = {
  classic: classicPicture,
  bento: bentoPicture,
} satisfies Record<ShopDesignId, string>;

// The card's read. Under ['storefront', tenantId] like the rest of the menu, so every other save
// on the page (Logo and colors, the spotlight) reads it again through useStorefrontRefresh(): they
// all move the settings row's version, which "Use this design" sends
function storefrontDesignQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'design'],
    queryFn: () => call(routes.storefrontDesign.getDesign),
  });
}

// ---------------------------------------------------------------------------------------------
// The question before the switch

function UseDesignDialog({
  choice,
  design,
  onDone,
}: {
  choice: StorefrontDesignChoice;
  design: ShopDesignId;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const updateCache = useAppearanceCache();
  const refresh = useStorefrontRefresh();
  const checkboxId = useId();
  const name = t(`storefront.appearance.design.names.${design}`);
  const own = SHOP_DESIGNS[design].colors;
  // Decision F4: the box is only worth asking when the design's pair is not the shop's pair now.
  // Lower case on both sides, like hasDesignColors(): the API keeps colors lower case
  const colorsDiffer =
    choice.brandColor.toLowerCase() !== own.brandColor ||
    choice.accentColor.toLowerCase() !== own.accentColor;
  // Ticked while the shop still has its current design's own colors (nobody chose colors, so
  // nothing is lost); unticked when the tenant saved their own on Logo and colors
  const [useColors, setUseColors] = useState(() => hasDesignColors(choice.design, choice));

  const save = useMutation({
    mutationFn: () =>
      call(routes.storefrontDesign.setDesign, {
        body: {
          design,
          version: choice.version,
          // Without the box there is nothing to change: false keeps the colors as they are
          useDesignColors: colorsDiffer && useColors,
        },
      }),
    onSuccess: async (next) => {
      queryClient.setQueryData(storefrontDesignQuery(tenantId).queryKey, next);
      // The colors and the row's version live in the Appearance read too. Logo and colors and the
      // spotlight send that version, so it moves here at once, before the refresh below answers
      updateCache((current) => ({
        ...current,
        theme: {
          ...current.theme,
          brandColor: next.brandColor,
          accentColor: next.accentColor,
          version: next.version,
          updatedAt: next.updatedAt,
        },
        spotlight: { ...current.spotlight, version: next.version },
      }));
      toast(t('storefront.appearance.design.switched', { name }));
      // Every Storefront read again: the settings read carries the design, so the editors that
      // follow it (useDesignHas: tiles, second names, slots…) come and go with this switch
      await refresh();
      onDone();
    },
  });

  return (
    <DialogContent
      title={t('storefront.appearance.design.confirmTitle', { name })}
      description={t('storefront.appearance.design.confirmBody', { name })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={save.isPending}
            onClick={() => {
              save.mutate();
            }}
          >
            {t('storefront.appearance.design.confirm', { name })}
          </Button>
        </>
      }
    >
      {save.error && (
        <FormAlert
          message={save.error instanceof ApiRequestError ? save.error.code : 'unknown_error'}
        />
      )}
      {colorsDiffer && (
        <div className="grid gap-1.5">
          <Checkbox
            id={checkboxId}
            label={t('storefront.appearance.design.useColors', { name })}
            checked={useColors}
            onCheckedChange={(checked) => {
              // Radix gives 'indeterminate' too; this box is never in that state
              setUseColors(checked === true);
            }}
          />
          <p className="pl-[27px] text-label text-ink-3">
            {t('storefront.appearance.design.useColorsHint', { name })}
          </p>
        </div>
      )}
    </DialogContent>
  );
}

// ---------------------------------------------------------------------------------------------
// The card

export function DesignChoiceCard({ launched }: { launched: boolean }) {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const query = useQuery(storefrontDesignQuery(tenantId));
  return (
    <Card>
      <CardHeader
        title={t('storefront.appearance.design.title')}
        subtitle={t('storefront.appearance.design.description')}
      />
      <div className="p-5">
        {query.isError && (
          <p className="text-body-sm text-crit">{t('storefront.appearance.design.loadFailed')}</p>
        )}
        {query.data && (
          // Keyed by the design in use: after a switch the selection starts again from it
          <DesignChoices key={query.data.design} choice={query.data} launched={launched} />
        )}
      </div>
    </Card>
  );
}

function DesignChoices({
  choice,
  launched,
}: {
  choice: StorefrontDesignChoice;
  launched: boolean;
}) {
  const { t } = useLocale();
  const radioName = useId();
  const [selected, setSelected] = useState<ShopDesignId>(choice.design);
  const [asking, setAsking] = useState(false);

  const preview = useMutation({
    mutationFn: (design: ShopDesignId) =>
      call(routes.storefrontDesign.previewDesign, { body: { design } }),
  });

  // The tab opens inside the click, before the request: a browser lets a page open a tab only
  // while it handles the person's click, and a tab opened after an await is blocked as a pop-up.
  // It starts empty and goes to the link once the API answers. opener = null before it leaves
  // this origin: the shop's page must not reach back into the ERP's tab (window.opener)
  const openPreview = () => {
    const tab = window.open('', '_blank');
    if (tab === null) {
      toast(t('storefront.appearance.design.previewBlocked'));
      return;
    }
    tab.opener = null;
    preview.mutate(selected, {
      onSuccess: (link) => {
        // replace: the empty page is not left in the tab's history for Back to land on
        tab.location.replace(link.url);
        toast(t('storefront.appearance.design.previewOpened'));
      },
      onError: () => {
        tab.close();
      },
    });
  };

  const onlyOne = choice.designs.length === 1;
  // Preview of the design in use shows only what View shop shows, once the shop is open; before
  // that it is the only way to see the shop (decision F2)
  const canPreview = selected !== choice.design || !launched;

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">{t('storefront.appearance.design.legend')}</legend>
        {choice.designs.map((design) => {
          const isSelected = design === selected;
          return (
            <label
              key={design}
              className={cn(
                // The selectable card's look (CLAUDE.md → Selectable card), with a picture on top.
                // relative: keeps the sr-only radio inside this box
                'relative grid cursor-pointer gap-3 rounded-control border p-3 shadow-sm transition-colors duration-150 has-[:focus-visible]:shadow-ring',
                isSelected
                  ? 'border-brand bg-brand-soft'
                  : 'border-line-strong bg-surface hover:bg-subtle',
              )}
            >
              <input
                type="radio"
                name={radioName}
                value={design}
                checked={isSelected}
                onChange={() => {
                  setSelected(design);
                }}
                className="sr-only"
              />
              {/* The picture repeats the name next to it, so it is hidden from screen readers.
                  width and height: the box keeps its 16:10 place while the file loads */}
              <img
                src={PICTURES[design]}
                alt=""
                width={640}
                height={400}
                loading="lazy"
                className="aspect-[16/10] w-full rounded-lg border border-line bg-subtle object-cover object-top"
              />
              <span className="grid gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-body-sm font-medium text-ink">
                    {t(`storefront.appearance.design.names.${design}`)}
                  </span>
                  {design === choice.design && (
                    <Pill tone="neutral" icon={CheckmarkCircle02Icon}>
                      {t('storefront.appearance.design.current')}
                    </Pill>
                  )}
                </span>
                <span className="text-label text-ink-3">
                  {t(`storefront.appearance.design.lines.${design}`)}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>

      {onlyOne && (
        <p className="flex items-center gap-2 text-label text-ink-3">
          <HugeiconsIcon icon={InformationCircleIcon} size={16} strokeWidth={1.5} />
          {t('storefront.appearance.design.onlyOne')}
        </p>
      )}
      {preview.error && (
        <FormAlert
          message={preview.error instanceof ApiRequestError ? preview.error.code : 'unknown_error'}
        />
      )}

      {(canPreview || !onlyOne) && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          {canPreview && (
            <p className="mr-auto text-label text-ink-3">
              {t('storefront.appearance.design.previewHint')}
            </p>
          )}
          {canPreview && (
            <Button variant="secondary" disabled={preview.isPending} onClick={openPreview}>
              <HugeiconsIcon icon={LinkSquare02Icon} size={17} strokeWidth={1.5} />
              {t('storefront.appearance.design.preview')}
            </Button>
          )}
          {!onlyOne && (
            <Button
              disabled={selected === choice.design}
              onClick={() => {
                setAsking(true);
              }}
            >
              {t('storefront.appearance.design.use')}
            </Button>
          )}
        </div>
      )}

      <Dialog open={asking} onOpenChange={setAsking}>
        {asking && (
          <UseDesignDialog
            choice={choice}
            design={selected}
            onDone={() => {
              setAsking(false);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
