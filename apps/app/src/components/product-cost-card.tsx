import { type Product, type Unit } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Card, CardHeader } from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { useCan } from '../lib/permissions';
import { productCostsQuery } from '../lib/queries';
import { useOnline } from '../lib/use-online';

// The product page's "Buying price" card: what one base unit cost, as the stock's average cost
// (step 14). It is never a box: the cost comes from the books (goods receipts, adjustments with a
// cost, revaluations), so it changes by itself when one of them posts. The same route as the
// products list's column (GET /product-costs), which needs inventory.stock.value: without it the
// card is not drawn at all. Its query key sits under ['stock', tenantId], which every save that
// moves stock refreshes.
export function ProductCostCard({
  tenantId,
  product,
  units,
}: {
  tenantId: string;
  product: Product;
  units: readonly Unit[];
}) {
  const { t, format } = useLocale();
  const canSee = useCan()('inventory.stock.value');
  const online = useOnline();
  // A service is never stocked, so it never has a cost
  const show = canSee && product.type !== 'service';
  const costs = useQuery({
    ...productCostsQuery(tenantId, [product.id]),
    enabled: show && online,
  });
  if (!show) return null;

  const unit = units.find((candidate) => candidate.id === product.baseUnitId)?.code ?? '';
  const cost = costs.data?.get(product.id);
  // The variants still sold, for the stock card links (an archived one is reached from Stock)
  const variants = product.variants.filter((variant) => variant.archivedAt === null);
  const money = (value: string) => format.money(value, { decimals: 2 });

  let body: React.ReactNode;
  if (!online) {
    body = <p className="text-body-sm text-ink-3">{t('products.costsOffline')}</p>;
  } else if (costs.isError) {
    body = <p className="text-body-sm text-crit">{t('products.costsFailed')}</p>;
  } else if (costs.data === undefined) {
    // Loading: the card keeps its place, so the form under it does not jump
    body = <p className="h-[31px]" aria-hidden />;
  } else if (cost === undefined) {
    body = <p className="text-body-sm text-ink-2">{t('products.cost.notBought')}</p>;
  } else {
    const same = cost.min === cost.max;
    body = (
      <div className="grid gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-kpi tracking-[-0.03em] tabular-nums">
            {same
              ? money(cost.min)
              : t('products.cost.range', { min: money(cost.min), max: money(cost.max) })}
          </span>
          {unit !== '' && (
            <span className="text-body-sm text-ink-3">{t('products.cost.per', { unit })}</span>
          )}
        </p>
        {!same && <p className="text-label text-ink-3">{t('products.cost.rangeHint')}</p>}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader
        title={t('products.cost.title')}
        subtitle={t('products.cost.subtitle', { unit })}
      />
      <div className="grid gap-3 p-5">
        {body}
        {variants.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm">
            {variants.length > 1 && (
              <span className="text-ink-3">{t('products.cost.stockCards')}:</span>
            )}
            {variants.map((variant) => (
              <Link
                key={variant.id}
                to="/stock/$variantId"
                params={{ variantId: variant.id }}
                className="font-medium text-brand underline-offset-3 hover:underline"
              >
                {variants.length === 1
                  ? t('products.cost.stockCard')
                  : variant.optionValues.length > 0
                    ? variant.optionValues.join(' / ')
                    : variant.sku}
              </Link>
            ))}
          </p>
        )}
      </div>
    </Card>
  );
}
