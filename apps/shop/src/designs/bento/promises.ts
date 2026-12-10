import {
  ArrowTurnBackwardIcon,
  CheckmarkBadge01Icon,
  CustomerSupportIcon,
  DeliveryTruck01Icon,
  Location01Icon,
  Money03Icon,
  PackageDeliveredIcon,
  ShippingTruck01Icon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type {
  BentoSettings,
  PublicShop,
  ShopCheckoutSettings,
  ShopPromiseIcon,
} from '@omnivo/contracts';

import type { ShopLocale } from '../../lib/locale';

// Step 29c.4: the four promise cards above Bento's footer (CLAUDE.md → Bento design → Layout). The
// tenant's own cards when the ERP has some (Shop appearance → Bento's promise cards, 29b); else the
// shop's own facts, worked out from its checkout settings, so a new shop never shows four empty
// cards and never promises something it does not do (free delivery it does not give, a payment it
// does not take). Pure: promises.spec.ts checks every mix.

export interface PromiseCard {
  icon: IconSvgElement;
  title: string;
  line: string;
}

// The tenant's keys (SHOP_PROMISE_ICONS) to icons. `satisfies`: a new key fails the type check
// here until it has an icon
const PROMISE_ICONS = {
  origin: Location01Icon,
  delivery: DeliveryTruck01Icon,
  payment: Money03Icon,
  returns: ArrowTurnBackwardIcon,
  quality: CheckmarkBadge01Icon,
  support: CustomerSupportIcon,
} satisfies Record<ShopPromiseIcon, IconSvgElement>;

// The most cards the strip draws (SHOP_PROMISES_MAX is the ERP's limit, the same 4)
const CARDS = 4;

export function promiseCards(
  settings: BentoSettings,
  // null when the page did not load them: the tenant's cards need none (designs/needs.ts)
  checkout: ShopCheckoutSettings | null,
  shop: Pick<PublicShop, 'hotline'>,
  locale: Pick<ShopLocale, 't' | 'money'>,
): PromiseCard[] {
  if (settings.promises.length > 0) {
    return settings.promises.map((promise) => ({
      icon: PROMISE_ICONS[promise.icon],
      title: promise.title,
      line: promise.line,
    }));
  }
  if (checkout === null) return [];
  const { t, money } = locale;

  // Each fact only when it is true for this shop, in the order a shopper asks: where, how much,
  // how to pay, and what then
  const facts: (PromiseCard | null)[] = [
    {
      icon: ShippingTruck01Icon,
      title: t('shop.bento.promise.delivery'),
      // "Inside Dhaka ৳80 · Outside Dhaka ৳120": the zones are at most 6 short names
      line: checkout.zones.map((zone) => `${zone.name} ${money(zone.charge)}`).join(' · '),
    },
    checkout.freeDeliveryFrom === null
      ? null
      : {
          icon: PackageDeliveredIcon,
          title: t('shop.bento.promise.freeDelivery'),
          line: t('shop.bento.promise.freeDeliveryLine', {
            amount: money(checkout.freeDeliveryFrom),
          }),
        },
    {
      icon: Money03Icon,
      ...paymentWords(checkout.paymentMethods, t),
    },
    {
      icon: CheckmarkBadge01Icon,
      title: t('shop.bento.promise.track'),
      line: t('shop.bento.promise.trackLine'),
    },
    {
      icon: CustomerSupportIcon,
      title: t('shop.bento.promise.hotline'),
      line: shop.hotline,
    },
  ];
  return facts.filter((card) => card !== null).slice(0, CARDS);
}

// What the payment card says. A shop takes Cash on Delivery, paying online, or both (at least one:
// the contract's .min(1))
function paymentWords(
  methods: ShopCheckoutSettings['paymentMethods'],
  t: ShopLocale['t'],
): Pick<PromiseCard, 'title' | 'line'> {
  const cod = methods.includes('cod');
  const online = methods.includes('online');
  if (cod && online) {
    return { title: t('shop.bento.promise.cod'), line: t('shop.bento.promise.codAndOnline') };
  }
  if (cod) return { title: t('shop.bento.promise.cod'), line: t('shop.bento.promise.codLine') };
  return { title: t('shop.bento.promise.online'), line: t('shop.bento.promise.onlineLine') };
}
