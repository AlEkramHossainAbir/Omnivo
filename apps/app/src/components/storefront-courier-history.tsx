import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  MinusSignCircleIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { type CourierHistoryAnswer, routes } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Pill } from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { ApiRequestError, call } from '../lib/api';
import { useCan } from '../lib/permissions';
import { courierHistoryQuery, courierHistoryTone } from '../lib/storefront-orders';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 39: what Steadfast's panel says about the order's phone, under the phone's own history in
// the shopper card. Its own lazy chunk, so the order page's first load does not grow. The GET reads
// only what the API kept (it never calls Steadfast); the button asks Steadfast now, and its answer
// takes the GET's place in the cache with no second request
export function CourierHistory({ orderId }: { orderId: string }) {
  const { t, format, errorText } = useLocale();
  const timeZone = useTimeZone();
  const tenantId = useTenantId();
  const can = useCan();
  const canCheck = can('storefront.order.manage');
  const queryClient = useQueryClient();
  const query = courierHistoryQuery(tenantId, orderId);
  const { data, error: loadError } = useQuery(query);
  const check = useMutation({
    mutationFn: () => call(routes.courierHistory.checkCourierHistory, { params: { id: orderId } }),
    onSuccess: (answer: CourierHistoryAnswer) => {
      queryClient.setQueryData(query.queryKey, answer);
    },
  });

  // The first answer is quick (Redis); nothing is drawn until it comes, so the card never jumps
  // from a button to a line
  if (data === undefined && loadError === null) return null;

  const checkError =
    check.error === null
      ? null
      : errorText(check.error instanceof ApiRequestError ? check.error.code : 'unknown_error');
  const button = (label: string) =>
    canCheck && (
      <Button
        variant="secondary"
        size="sm"
        disabled={check.isPending}
        onClick={() => {
          check.mutate();
        }}
      >
        <HugeiconsIcon icon={Search01Icon} size={17} strokeWidth={1.5} />
        {check.isPending ? t('storefront.order.courierHistory.checking') : label}
      </Button>
    );

  let body;
  if (data === undefined) {
    body = (
      <span className="text-caption text-ink-3">
        {t('storefront.order.courierHistory.failedToLoad')}
      </span>
    );
  } else if (data.kind === 'unavailable') {
    // Only someone who may set up couriers gets the link; the others read where it is done
    body = (
      <span className="text-caption text-ink-3">
        {can('storefront.manage') ? (
          <UnavailableLine />
        ) : (
          t('storefront.order.courierHistory.unavailableNoLink')
        )}
      </span>
    );
  } else if (data.kind === 'none') {
    body = button(t('storefront.order.courierHistory.check'));
  } else {
    const { history } = data;
    const tone = courierHistoryTone(history);
    body = (
      <>
        <span className="text-caption text-ink-2 tabular-nums">
          {t('storefront.order.courierHistory.line', {
            total: format.number(history.total),
            delivered: format.number(history.delivered),
            cancelled: format.number(history.cancelled),
          })}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {tone.tone === 'none' ? (
            <Pill tone="neutral" icon={MinusSignCircleIcon}>
              {t('storefront.order.courierHistory.noParcels')}
            </Pill>
          ) : tone.tone === 'warn' ? (
            <Pill tone="warn" icon={Alert02Icon}>
              {t('storefront.order.courierHistory.risky')}
            </Pill>
          ) : (
            <Pill tone="good" icon={CheckmarkCircle02Icon}>
              {t('storefront.order.courierHistory.good', {
                percent: `${format.number(tone.percent)}%`,
              })}
            </Pill>
          )}
          <span className="text-caption text-ink-3 tabular-nums">
            {t('storefront.order.courierHistory.checkedAt', {
              date: format.dateTime(new Date(data.checkedAt), timeZone),
            })}
          </span>
          {canCheck && (
            <button
              type="button"
              className="text-caption font-medium text-brand underline-offset-3 hover:underline disabled:opacity-60"
              disabled={check.isPending}
              onClick={() => {
                check.mutate();
              }}
            >
              {check.isPending
                ? t('storefront.order.courierHistory.checking')
                : t('storefront.order.courierHistory.again')}
            </button>
          )}
        </span>
      </>
    );
  }

  return (
    <span className="mt-1.5 grid justify-items-start gap-1">
      {body}
      {checkError !== null && (
        <span role="alert" className="flex items-start gap-1.5 text-caption text-crit">
          <HugeiconsIcon
            icon={Alert02Icon}
            size={14}
            strokeWidth={1.5}
            className="mt-px shrink-0"
          />
          {checkError}
        </span>
      )}
    </span>
  );
}

// "Add a Steadfast panel sign-in in Shop couriers to check this phone.", with "Shop couriers" as a
// link: the sentence is split at the link's words, so both languages keep their own order
function UnavailableLine() {
  const { t } = useLocale();
  const sentence = t('storefront.order.courierHistory.unavailable');
  const link = t('storefront.order.courierHistory.unavailableLink');
  const at = sentence.indexOf(link);
  // A translation without the link's words keeps the sentence whole, with no link
  if (at < 0) return sentence;
  return (
    <>
      {sentence.slice(0, at)}
      <Link
        to="/storefront/couriers"
        className="font-medium text-brand underline-offset-3 hover:underline"
      >
        {link}
      </Link>
      {sentence.slice(at + link.length)}
    </>
  );
}
