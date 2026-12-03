import { Alert02Icon, SquareLock02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { PlanFlagKey, PlanLimitKey } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { cn, EmptyState } from '@omnivo/ui';
import { Link } from '@tanstack/react-router';

import { FEATURE_WORDS, LIMIT_WORDS } from '../lib/plan-rules';
import { useCan } from '../lib/permissions';
import { DocumentNotice } from './document-notice';

// Step 24c: what a page shows when the plan closes its feature (C9) or its limit is near (C10).
// Small and free of queries: the page passes what it knows, so each page asks the plan once.

// "See plans" as the primary button's look. A link, not a button: it opens a page, and can be
// opened in a new tab
const SEE_PLANS =
  'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control bg-brand px-4 text-body font-medium whitespace-nowrap text-brand-ink shadow-sm transition-colors duration-150 hover:bg-brand-hover';

// The neutral line above a page whose feature the plan does not have. The page still opens and
// finishes what was started, and says so, so nobody thinks their open purchase orders are gone.
// Someone who may pay gets "See plans"; anyone else is told who can act (C2)
export function PlanLockedNotice({ feature }: { feature: PlanFlagKey }) {
  const { t } = useLocale();
  const canPay = useCan()('core.billing.manage');
  const sentence = t('billing.locked.notice', {
    feature: t(`billing.features.${FEATURE_WORDS[feature]}`),
  });
  return (
    <DocumentNotice
      tone="neutral"
      icon={SquareLock02Icon}
      action={
        canPay && (
          <Link
            to="/billing/plans"
            className="font-medium text-brand underline-offset-3 hover:underline"
          >
            {t('billing.locked.seePlans')}
          </Link>
        )
      }
    >
      {canPay ? sentence : `${sentence} ${t('billing.locked.askOwner')}`}
    </DocumentNotice>
  );
}

// In the place of a page that only sets the feature up (the approval levels): with the flag off
// there is nothing on it to do. `pos` is the POS screen's own words (C13): its sales already saved
// on the device still sync, and the sentence says so
export function PlanLockedState({ feature }: { feature: PlanFlagKey }) {
  const { t } = useLocale();
  const canPay = useCan()('core.billing.manage');
  const pos = feature === 'feature.pos';
  const name = t(`billing.features.${FEATURE_WORDS[feature]}`);
  const body = pos ? t('billing.locked.posBody') : t('billing.locked.body');
  return (
    <EmptyState
      icon={SquareLock02Icon}
      title={pos ? t('billing.locked.posTitle') : t('billing.locked.title', { feature: name })}
      description={canPay ? body : `${body} ${t('billing.locked.askOwner')}`}
      action={
        canPay && (
          <Link to="/billing/plans" className={SEE_PLANS}>
            {t('billing.locked.seePlans')}
          </Link>
        )
      }
    />
  );
}

// The limits that have a page of their own to count on (C10). Invoices a month is only the API's
// refusal and the usage card: no page lists a month's posted invoices to count
type CountedLimit = Extract<PlanLimitKey, 'limit.users' | 'limit.branches' | 'limit.pos_registers'>;

const FULL_WORDS = {
  'limit.users': 'usersFull',
  'limit.branches': 'branchesFull',
  'limit.pos_registers': 'posRegistersFull',
} as const satisfies Record<CountedLimit, string>;

// true when one more would go over. undefined (nothing known) and null (no limit) are never full,
// like everything else the plan does not say (C12)
export function limitFull(limit: number | null | undefined, used: number): boolean {
  return typeof limit === 'number' && used >= limit;
}

// "4 of 5 users" under a page's header; `warn` with what frees a place once it is full. Nothing when
// the plan has no limit or is not known: "4 of no limit" says nothing
export function LimitLine({
  limitKey,
  limit,
  used,
  className,
}: {
  limitKey: CountedLimit;
  limit: number | null | undefined;
  used: number;
  className?: string;
}) {
  const { t, format } = useLocale();
  if (typeof limit !== 'number') return null;
  const full = limitFull(limit, used);
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-label',
        full ? 'font-medium text-warn' : 'text-ink-3',
        className,
      )}
    >
      {full && (
        <HugeiconsIcon icon={Alert02Icon} size={15} strokeWidth={1.5} className="mt-px shrink-0" />
      )}
      <span>
        {t(`billing.limitLine.${LIMIT_WORDS[limitKey]}`, {
          count: limit,
          formatted: format.number(limit),
          used: format.number(used),
        })}
        {full && ` ${t(`billing.limitLine.${FULL_WORDS[limitKey]}`)}`}
      </span>
    </p>
  );
}
