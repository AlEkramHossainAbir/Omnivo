import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { BILLING_RETURN_PATH, billingTranIdSchema, fakeValId } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, Logo } from '@omnivo/ui';
import { useSearch } from '@tanstack/react-router';
import { useEffect } from 'react';

import { API_URL } from '../lib/api';
import { moneyDecimals } from '../lib/plan-rules';

// Step 24c (decision C6): the fake gateway's page (24b B10). In development and CI the API's
// checkout answers this page's address in place of SSLCommerz's, with the try's transaction id and
// amount. It is in every build, like the shop's: on production the API asks SSLCommerz about every
// val_id, and a fake one pays nothing.
//
// No script decides anything here. The page is one real form that posts to the API's return path,
// exactly as SSLCommerz's page does, so the API's settle runs the same code it runs for the real
// gateway: the val_id says what happened (fakeValId, 27d.1), the API asks the fake gateway about it
// and answers 303 to /billing?payment=<id>.

// The amount the API sent: a decimal string, the shape readFakeValId() reads back. Anything else is
// a link someone typed or cut short
const AMOUNT = /^\d{1,12}(?:\.\d{1,4})?$/;

export function BillingTestPaymentPage() {
  const { t, format } = useLocale();
  const search = useSearch({ from: '/billing/test-payment' });
  // Text, whatever the router made of it: amount=7500 is the number 7500 (router.tsx)
  const tranId = String(search.tranId ?? '');
  const amount = String(search.amount ?? '');
  const valid = billingTranIdSchema.safeParse(tranId).success && AMOUNT.test(amount);

  // Not for search engines: the page is reached only from a checkout, and its address changes with
  // every try. The app is one HTML file, so the tag goes in while this page is open
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.append(meta);
    return () => {
      meta.remove();
    };
  }, []);

  const shown = valid ? format.money(amount, { decimals: moneyDecimals(amount) }) : '';
  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="grid w-full max-w-[440px] gap-6">
        <Logo />
        <Card className="grid gap-5 p-6 max-[860px]:p-[18px]">
          <h1 className="text-h1">{t('billing.testPayment.title')}</h1>
          {valid ? (
            <>
              <p className="flex items-start gap-2 rounded-control border border-line bg-subtle px-3 py-2.5 text-body-sm text-ink-2">
                <HugeiconsIcon
                  icon={InformationCircleIcon}
                  size={17}
                  strokeWidth={1.5}
                  className="mt-px shrink-0"
                />
                {t('billing.testPayment.notice')}
              </p>
              <dl className="grid gap-3 text-body-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-3">{t('billing.testPayment.amount')}</dt>
                  <dd className="font-medium tabular-nums">{shown}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-3">{t('billing.testPayment.transaction')}</dt>
                  <dd className="font-mono break-all">{tranId}</dd>
                </div>
              </dl>
              {/* One form, three buttons: the browser sends the name and value of the button that
                  was pressed, so each button is its own answer with no script. tran_id and val_id
                  are SSLCommerz's own field names (billingGatewayPostSchema) */}
              <form
                method="post"
                action={`${API_URL}${BILLING_RETURN_PATH}`}
                className="grid gap-3"
              >
                <input type="hidden" name="tran_id" value={tranId} />
                <Button
                  type="submit"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'paid', amount })}
                >
                  {t('billing.testPayment.pay', { amount: shown })}
                </Button>
                <Button
                  type="submit"
                  variant="secondary"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'failed' })}
                >
                  {t('billing.testPayment.fail')}
                </Button>
                <Button
                  type="submit"
                  variant="secondary"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'cancelled' })}
                >
                  {t('billing.testPayment.cancel')}
                </Button>
              </form>
            </>
          ) : (
            <p className="text-body-sm text-ink-2">{t('billing.testPayment.invalid')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
