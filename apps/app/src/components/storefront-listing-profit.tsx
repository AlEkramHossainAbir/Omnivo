import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  MinusSignCircleIcon,
} from '@hugeicons/core-free-icons';
import {
  absMoney,
  compareMoney,
  multiplyMoney,
  type StorefrontListing,
  type UpdateStorefrontListingInput,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Card, CardHeader, Pill } from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type Control, useWatch } from 'react-hook-form';

import { useCan } from '../lib/permissions';
import { productQuery, stockCardQuery, taxRatesQuery } from '../lib/queries';
import { type ListingFormValues, pricePreview } from '../lib/storefront';
import { listingProfit, salePriceOf } from '../lib/storefront-profit';
import { useShopMoney } from './storefront-parts';

// The listing editor's "Buying price and profit" card: what one unit cost (the variant's average
// cost, step 14) against what the shop sells it for, at the shop price and at the sale price, so an
// offer that sells at a loss shows before it is saved. It follows the form as it is typed.
// Only with inventory.stock.value: the stock card answers the cost as null without it, and the card
// is not drawn. A shop price holds the VAT, so the profit is worked out without it (listingProfit).

type FormControl = Control<ListingFormValues, unknown, UpdateStorefrontListingInput>;

export function ListingProfitCard({
  tenantId,
  listing,
  control,
  timeZone,
}: {
  tenantId: string;
  listing: StorefrontListing;
  control: FormControl;
  timeZone: string;
}) {
  const canSee = useCan()('inventory.stock.value');
  if (!canSee) return null;
  return <ProfitCard tenantId={tenantId} listing={listing} control={control} timeZone={timeZone} />;
}

function ProfitCard({
  tenantId,
  listing,
  control,
  timeZone,
}: {
  tenantId: string;
  listing: StorefrontListing;
  control: FormControl;
  timeZone: string;
}) {
  const { t, format } = useLocale();
  const shopMoney = useShopMoney();
  const [priceOverride, sale] = useWatch({ control, name: ['priceOverride', 'sale'] });
  const card = useQuery(stockCardQuery(tenantId, listing.variant.id));
  // The VAT rate its sales order will use: the product's own, else the workspace's default
  const product = useQuery(productQuery(tenantId, listing.product.id));
  const rates = useQuery(taxRatesQuery(tenantId));

  const money = (value: string) => format.money(value, { decimals: 2 });
  const failed = card.isError || product.isError || rates.isError;
  const ready = card.data !== undefined && product.data !== undefined && rates.data !== undefined;

  let body: React.ReactNode;
  if (failed) {
    body = <p className="text-body-sm text-crit">{t('storefront.listing.profit.failed')}</p>;
  } else if (!ready) {
    // Loading: keeps its place, so the column under it does not jump
    body = <p className="h-[52px]" aria-hidden />;
  } else {
    // The stock card's cost is per base unit; a pack listing (step 43) costs what its pieces do
    const pieceCost = card.data.item.unitCost;
    const cost =
      pieceCost === null || listing.pack === null
        ? pieceCost
        : multiplyMoney(listing.pack.factor, pieceCost);
    const rateId = product.data.taxRateId;
    const rate =
      rates.data.find((candidate) =>
        rateId === null ? candidate.isDefault : candidate.id === rateId,
      )?.rate ?? '0';
    const preview = pricePreview(
      priceOverride ?? '',
      listing.variant.salePrice,
      sale,
      timeZone,
      new Date(),
    );
    if (cost === null) {
      body = <p className="text-body-sm text-ink-2">{t('storefront.listing.profit.notBought')}</p>;
    } else {
      const salePrice =
        preview.kind === 'priced' ? salePriceOf(preview.regular, sale, timeZone) : null;
      body = (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-body-sm text-ink-2">{t('storefront.listing.profit.cost')}</span>
            <span className="text-body font-medium tabular-nums">{money(cost)}</span>
          </div>
          {preview.kind === 'none' ? (
            <p className="text-body-sm text-ink-2">{t('storefront.listing.profit.noPrice')}</p>
          ) : (
            <>
              <ProfitRow
                label={t('storefront.listing.profit.atShopPrice', {
                  price: shopMoney(preview.regular),
                })}
                price={preview.regular}
                rate={rate}
                cost={cost}
              />
              {salePrice !== null && (
                <ProfitRow
                  label={t('storefront.listing.profit.atSalePrice', {
                    price: shopMoney(salePrice),
                  })}
                  price={salePrice}
                  rate={rate}
                  cost={cost}
                  note={
                    preview.sale === 'on'
                      ? t('storefront.listing.profit.saleOn')
                      : preview.sale === 'later' && sale.startsAt !== ''
                        ? t('storefront.listing.previewLater', {
                            date: format.date(new Date(`${sale.startsAt}T00:00:00`)),
                          })
                        : preview.sale === 'ended' && sale.endsAt !== ''
                          ? t('storefront.listing.previewEnded', {
                              date: format.date(new Date(`${sale.endsAt}T00:00:00`)),
                            })
                          : undefined
                  }
                />
              )}
            </>
          )}
        </>
      );
    }
  }

  return (
    <Card>
      <CardHeader
        title={t('storefront.listing.profit.title')}
        subtitle={t('storefront.listing.profit.subtitle')}
      />
      <div className="grid gap-3 px-5 pt-3.5 pb-5">
        {body}
        <Link
          to="/stock/$variantId"
          params={{ variantId: listing.variant.id }}
          className="justify-self-start text-label font-medium text-brand underline-offset-3 hover:underline"
        >
          {t('storefront.listing.profit.stockCard')}
        </Link>
      </div>
    </Card>
  );
}

function ProfitRow({
  label,
  price,
  rate,
  cost,
  note,
}: {
  label: string;
  price: string;
  rate: string;
  cost: string;
  note?: string | undefined;
}) {
  const { t, format } = useLocale();
  const result = listingProfit(price, rate, cost);
  const sign = compareMoney(result.profit, '0');
  const amount = format.money(absMoney(result.profit), { decimals: 2 });
  // The percent without its sign: the words say profit or loss
  const percent = result.percent === null ? '' : format.number(result.percent.replace(/^-/, ''), 1);
  return (
    <div className="grid gap-1 rounded-control bg-subtle px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body-sm text-ink-2 tabular-nums">{label}</span>
        {sign > 0 ? (
          <Pill tone="good" icon={CheckmarkCircle02Icon}>
            {t('storefront.listing.profit.pills.profit')}
          </Pill>
        ) : sign < 0 ? (
          <Pill tone="crit" icon={Alert02Icon}>
            {t('storefront.listing.profit.pills.loss')}
          </Pill>
        ) : (
          <Pill tone="neutral" icon={MinusSignCircleIcon}>
            {t('storefront.listing.profit.pills.even')}
          </Pill>
        )}
      </div>
      <p className="text-body-sm font-medium tabular-nums">
        {sign === 0
          ? t('storefront.listing.profit.even')
          : t(sign > 0 ? 'storefront.listing.profit.profit' : 'storefront.listing.profit.loss', {
              amount,
              percent,
            })}
      </p>
      {compareMoney(result.net, price) !== 0 && (
        <p className="text-caption text-ink-3 tabular-nums">
          {t('storefront.listing.profit.net', {
            amount: format.money(result.net, { decimals: 2 }),
          })}
        </p>
      )}
      {note !== undefined && <p className="text-caption text-ink-3">{note}</p>}
    </div>
  );
}
