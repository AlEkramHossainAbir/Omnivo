import {
  Alert02Icon,
  Archive02Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardNotAcceptIcon,
  GiftIcon,
  HourglassIcon,
  Unlink04Icon,
  UserBlock01Icon,
  UserShield01Icon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type {
  ConsoleWorkspaceState,
  PlanCouponStatus,
  SubscriptionPaymentStatus,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill, type PillTone } from '@omnivo/ui';

// Step 24d.5: the pills of the console's workspaces, payments and coupons.

// A workspace's plan, as the ERP's Plan and billing page draws it (CLAUDE.md → Plan status pills),
// plus the Free plan: neutral, because nobody has to act on it (warn is for what someone must act
// on), with its own icon so it reads apart from a trial
const STATE_PILLS = {
  trialing: { tone: 'brand', icon: Clock01Icon },
  active: { tone: 'good', icon: CheckmarkCircle02Icon },
  past_due: { tone: 'warn', icon: HourglassIcon },
  read_only: { tone: 'crit', icon: Alert02Icon },
  free: { tone: 'neutral', icon: GiftIcon },
} as const satisfies Record<ConsoleWorkspaceState, { tone: PillTone; icon: IconSvgElement }>;

export function WorkspaceStatePill({ state }: { state: ConsoleWorkspaceState }) {
  const { t } = useLocale();
  const pill = STATE_PILLS[state];
  return (
    <Pill tone={pill.tone} icon={pill.icon}>
      {t(`admin.workspaceStates.${state}`)}
    </Pill>
  );
}

// A payment, as the ERP draws it (CLAUDE.md → Plan payment statuses): work in progress is brand,
// the ends that need nobody are neutral. A refused card is not crit: nothing in Omnivo is broken
const PAYMENT_PILLS = {
  started: { tone: 'brand', icon: Clock01Icon },
  paid: { tone: 'good', icon: CheckmarkCircle02Icon },
  failed: { tone: 'neutral', icon: CreditCardNotAcceptIcon },
  cancelled: { tone: 'neutral', icon: CancelCircleIcon },
  expired: { tone: 'neutral', icon: HourglassIcon },
  not_opened: { tone: 'neutral', icon: Unlink04Icon },
} as const satisfies Record<SubscriptionPaymentStatus, { tone: PillTone; icon: IconSvgElement }>;

export function PaymentStatusPill({ status }: { status: SubscriptionPaymentStatus }) {
  const { t } = useLocale();
  const pill = PAYMENT_PILLS[status];
  return (
    <Pill tone={pill.tone} icon={pill.icon}>
      {t(`admin.paymentStatuses.${status}`)}
    </Pill>
  );
}

// A coupon, like the shop's coupons (CLAUDE.md → Shop coupon statuses): taken now is good, a
// first day still to come is brand, ended and archived are neutral
const COUPON_PILLS = {
  active: { tone: 'good', icon: CheckmarkCircle02Icon },
  scheduled: { tone: 'brand', icon: Calendar03Icon },
  ended: { tone: 'neutral', icon: HourglassIcon },
  archived: { tone: 'neutral', icon: Archive02Icon },
} as const satisfies Record<PlanCouponStatus, { tone: PillTone; icon: IconSvgElement }>;

export function CouponStatusPill({ status }: { status: PlanCouponStatus }) {
  const { t } = useLocale();
  const pill = COUPON_PILLS[status];
  return (
    <Pill tone={pill.tone} icon={pill.icon}>
      {t(`admin.couponStatuses.${status}`)}
    </Pill>
  );
}

// Step 31a: a person's email and account. Not confirmed is warn: that person can't get in until
// someone acts. Turned off is crit, the same weight as a workspace's Read only: it blocks every use
export function EmailPill({ confirmed }: { confirmed: boolean }) {
  const { t } = useLocale();
  return confirmed ? (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('admin.people.confirmed')}
    </Pill>
  ) : (
    <Pill tone="warn" icon={Alert02Icon}>
      {t('admin.people.notConfirmed')}
    </Pill>
  );
}

export function AccountStatusPill({ disabled }: { disabled: boolean }) {
  const { t } = useLocale();
  return disabled ? (
    <Pill tone="crit" icon={UserBlock01Icon}>
      {t('admin.people.disabled')}
    </Pill>
  ) : (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('admin.people.active')}
    </Pill>
  );
}

// Someone on the Omnivo team: the People page never changes their account (P7)
export function TeamPill() {
  const { t } = useLocale();
  return (
    <Pill tone="brand" icon={UserShield01Icon}>
      {t('admin.people.team')}
    </Pill>
  );
}
