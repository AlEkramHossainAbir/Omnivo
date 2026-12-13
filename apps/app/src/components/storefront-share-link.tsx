import { Copy01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { StorefrontListing } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, CardHeader, Checkbox, Field, Input, toast } from '@omnivo/ui';
import { useId, useState } from 'react';

// The listing editor's "Share link" card: the product's address in the shop, to paste into a
// Facebook post or a WhatsApp message. With ?add=1 the shop puts the product in the cart when the
// link opens (apps/shop/src/lib/add-from-link.ts). The address is the saved listing's, never the
// link name still being typed: that one opens "page not found" until it is saved.
export function ShareLinkCard({
  listing,
  shopOpen,
}: {
  listing: StorefrontListing;
  shopOpen: boolean;
}) {
  const { t } = useLocale();
  const linkId = useId();
  const addId = useId();
  const [add, setAdd] = useState(true);

  const url = new URL(listing.shopUrl);
  if (add) url.searchParams.set('add', '1');
  const link = url.href;
  // A draft's page, and every page of a shop not opened yet, is "page not found"
  const notYet =
    listing.status !== 'published'
      ? t('storefront.listing.share.draft')
      : shopOpen
        ? null
        : t('storefront.listing.share.notOpen');

  return (
    <Card>
      <CardHeader
        title={t('storefront.listing.share.title')}
        subtitle={t('storefront.listing.share.description')}
      />
      <div className="grid gap-3.5 px-5 pt-3.5 pb-5">
        {notYet !== null ? (
          <p className="text-body-sm text-ink-2">{notYet}</p>
        ) : (
          <>
            <Field id={linkId} label={t('storefront.listing.share.link')}>
              {/* Selected on focus, so it can be copied by hand when the clipboard refuses */}
              <Input
                id={linkId}
                readOnly
                value={link}
                onFocus={(event) => {
                  event.currentTarget.select();
                }}
              />
            </Field>
            <Checkbox
              id={addId}
              label={t('storefront.listing.share.add')}
              checked={add}
              onCheckedChange={(checked) => {
                setAdd(checked === true);
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                navigator.clipboard.writeText(link).then(
                  () => {
                    toast(t('storefront.listing.share.copied'));
                  },
                  () => {
                    toast(t('documentOutput.copyFailed'));
                  },
                );
              }}
            >
              <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
              {t('storefront.listing.share.copy')}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}
