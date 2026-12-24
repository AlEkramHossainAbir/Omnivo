import {
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  LinkSquare02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { routes, type ShopDesignId, type StorefrontDesignChoice } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, CardHeader, FormAlert, Pill, toast } from '@omnivo/ui';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';

import bentoPicture from '../assets/designs/bento.webp';
import classicPicture from '../assets/designs/classic.webp';
import { ApiRequestError, call } from '../lib/api';
import { useTenantId } from '../lib/workspace';

// The Design card, the first card of Shop appearance. Step 42: it only shows the shop's one design.
// The Omnivo team picks it in the console, so no other design is named here. A lazy chunk of its
// own (29e, F5): it brings its pictures and the design contracts with it.

// One small picture per design: the mock shop's home page at 1280 × 800, made 640 × 400 (twice the
// size the card draws it, for sharp screens) and saved as WebP, about 20 KB each. Vite gives each
// file a hashed address, so a new picture is never stuck in a browser's cache, and the service
// worker keeps it for offline only because `globPatterns` in vite.config.ts names `webp`.
// `satisfies`: a design added to SHOP_DESIGN_IDS without a picture fails the type check here
const PICTURES = {
  classic: classicPicture,
  bento: bentoPicture,
} satisfies Record<ShopDesignId, string>;

// Under ['storefront', tenantId] like the rest of the menu, so every save on the page asks again
function storefrontDesignQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'design'],
    queryFn: () => call(routes.storefrontDesign.getDesign),
  });
}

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
        {query.data && <ShopDesign choice={query.data} launched={launched} />}
      </div>
    </Card>
  );
}

function ShopDesign({ choice, launched }: { choice: StorefrontDesignChoice; launched: boolean }) {
  const { t } = useLocale();
  const { design } = choice;

  const preview = useMutation({
    mutationFn: () => call(routes.storefrontDesign.previewDesign, { body: { design } }),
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
    preview.mutate(undefined, {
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

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-4">
        {/* The picture repeats the name next to it, so it is hidden from screen readers.
            width and height: the box keeps its 16:10 place while the file loads */}
        <img
          src={PICTURES[design]}
          alt=""
          width={640}
          height={400}
          loading="lazy"
          className="aspect-[16/10] w-full max-w-60 rounded-lg border border-line bg-subtle object-cover object-top"
        />
        <div className="grid min-w-0 flex-1 basis-52 gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-body-sm font-medium text-ink">
              {t(`storefront.appearance.design.names.${design}`)}
            </span>
            <Pill tone="neutral" icon={CheckmarkCircle02Icon}>
              {t('storefront.appearance.design.current')}
            </Pill>
          </span>
          <span className="text-label text-ink-3">
            {t(`storefront.appearance.design.lines.${design}`)}
          </span>
        </div>
      </div>

      <p className="flex items-start gap-2 text-label text-ink-3">
        <HugeiconsIcon
          icon={InformationCircleIcon}
          size={16}
          strokeWidth={1.5}
          className="mt-px shrink-0"
        />
        {t('storefront.appearance.design.pickedByTeam')}
      </p>
      {preview.error && (
        <FormAlert
          message={preview.error instanceof ApiRequestError ? preview.error.code : 'unknown_error'}
        />
      )}

      {/* An open shop has View shop; before that, a preview is the only way to see it (F2) */}
      {!launched && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
          <p className="mr-auto text-label text-ink-3">
            {t('storefront.appearance.design.previewHint')}
          </p>
          <Button variant="secondary" disabled={preview.isPending} onClick={openPreview}>
            <HugeiconsIcon icon={LinkSquare02Icon} size={17} strokeWidth={1.5} />
            {t('storefront.appearance.design.preview')}
          </Button>
        </div>
      )}
    </div>
  );
}
