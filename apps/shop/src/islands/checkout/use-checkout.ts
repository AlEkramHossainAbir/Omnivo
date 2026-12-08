import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type Problem,
  type ShopCartQuote,
  type ShopPaymentMethod,
} from '@omnivo/contracts';
import type { Language } from '@omnivo/i18n';
import { formatNumber } from '@omnivo/i18n/format';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { removeFromCart, type CartLine } from '../../lib/cart';
import { shopMoney } from '../../lib/money';
import { announceOrderConfirmed } from '../../lib/order-events';
import { placeOrder } from './api';
import {
  changedPrices,
  checkoutFormSchema,
  errorText,
  fill,
  orderRequest,
  parseCouponCode,
  refusalErrors,
  type CheckoutFormInput,
  type CheckoutFormValues,
} from './checkout';
import type { ShownLine } from './CheckoutLines';
import { useCart, useCheckoutQuote } from './hooks';
import type { CheckoutChoice, CheckoutWords } from './words';

// Step 29c.6: everything the checkout does, apart from how it looks. Until 29c this lived inside
// Classic's CheckoutForm.tsx; Bento's form (islands/checkout/bento/BentoCheckoutForm.tsx) needs the
// very same rules (the form's checks, the quote, the coupon, the refusals, the way to the phone code
// or the payment page), so they moved here, unchanged, and each design's form draws what this hook
// returns. A rule fixed here is fixed for every design (CLAUDE.md → Storefront designs: "a design
// changes markup only").

interface CheckoutOptions {
  words: CheckoutWords;
  payments: CheckoutChoice<ShopPaymentMethod>[];
  language: Language;
  numberLocale: string;
  // Step 29c.7: how the browser moves to another page of this shop once the order is placed (the
  // phone code, or /checkout/paid when no payment page opened). Classic's pages have no router, so
  // the default is a page load; Bento's island passes the router's navigate(), so the phone code
  // swaps in. The gateway's own page is always a page load: the router cannot follow another site
  go?: (href: string) => void;
}

// A page load to another page of the shop: Classic's way, and the default of `go`
function loadPage(href: string): void {
  window.location.assign(href);
}

// What stays on screen once the order is confirmed: the dialog opens over the checkout as it was
// (Figma confirmation_status), while the cart is already empty
interface Placed {
  quote: ShopCartQuote;
  lines: CartLine[];
}

export function useCheckout({
  words,
  payments,
  language,
  numberLocale,
  go = loadPage,
}: CheckoutOptions) {
  const money = (value: string): string => shopMoney(value, language);
  const numbers = useMemo(() => new Intl.NumberFormat(numberLocale), [numberLocale]);
  const count = (value: number): string => numbers.format(value);

  const form = useForm<CheckoutFormInput, unknown, CheckoutFormValues>({
    // contractErrorMap: Zod's own issues come out as our codes (`required`), so every message
    // is a code the words have a sentence for
    resolver: zodResolver(checkoutFormSchema, { error: contractErrorMap }),
    defaultValues: {
      name: '',
      phone: '',
      address: '',
      // No zone is picked for the shopper: a wrong guess would show a wrong delivery charge
      zoneId: '',
      // The first method the shop takes; the cards are the same price, so a default costs nothing
      paymentMethod: payments[0]?.id ?? 'cod',
      termsAccepted: false,
    },
  });
  const {
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = form;
  const zoneId = useWatch({ control, name: 'zoneId' });
  const termsAccepted = useWatch({ control, name: 'termsAccepted' });
  // Step 27d: the hint under the payment cards, and the button's words on the way to the gateway
  const paymentMethod = useWatch({ control, name: 'paymentMethod' });

  const cart = useCart();
  // The promo box's text, and the code sent with every quote since Apply (decision 2)
  const [couponText, setCouponText] = useState('');
  const [couponCode, setCouponCode] = useState<string | undefined>(undefined);
  const [couponFormatError, setCouponFormatError] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  // The quote the shopper saw when Confirm Order was refused with shop_order_changed
  const [refusedQuote, setRefusedQuote] = useState<ShopCartQuote | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Going to /checkout/verify (step 27d: or to the payment page): the button keeps saying what is
  // happening until the page goes, so a second press cannot place a second order
  const [leaving, setLeaving] = useState<'verify' | 'pay' | null>(null);

  // No more quotes once the order is placed: the cart is empty then, and the screen stays as it was
  const { state, pricing, retry, refresh } = useCheckoutQuote(
    placed ? null : cart,
    zoneId,
    couponCode,
  );

  const quote = placed?.quote ?? (state.status === 'ready' ? state.quote : null);
  const lines = placed?.lines ?? cart;
  // A cart emptied here, in the drawer or in another tab. Not before the browser has read the
  // stored cart (null), and not after the order: its cart is emptied on purpose
  const empty = placed === null && lines !== null && lines.length === 0;

  const quantities = new Map((lines ?? []).map((line) => [line.listingId, line.quantity]));
  // The quote's lines still in the cart, in the quote's order (the cart's order)
  const shown =
    quote?.lines.filter(
      (line): line is ShownLine => line.status !== 'unavailable' && quantities.has(line.listingId),
    ) ?? [];
  const outOfStock = shown.some((line) => line.status === 'out_of_stock');
  const changed =
    refusedQuote !== null && quote !== null && !pricing
      ? changedPrices(refusedQuote, quote)
      : new Map<string, string>();

  // What the last quote did with the code in the box: only an answer for this very code counts
  const couponResult =
    quote !== null && quote.coupon.status !== 'none' && quote.coupon.code === couponCode
      ? quote.coupon
      : null;
  const applying = couponCode !== undefined && couponResult === null && state.status !== 'failed';
  const busy = isSubmitting || leaving !== null;
  // Confirm Order waits for an answer for this exact cart, zone and code. Every reason it is
  // disabled is on screen: the terms box, the grey amounts, the out-of-stock line, the minimum
  const canOrder =
    placed === null &&
    quote !== null &&
    !pricing &&
    quote.itemCount > 0 &&
    !outOfStock &&
    !quote.belowMinimum &&
    termsAccepted &&
    !busy;

  function applyCoupon(): void {
    const parsed = parseCouponCode(couponText);
    // null: an empty box, which does nothing and says nothing
    setCouponFormatError(parsed?.ok === false);
    if (!parsed?.ok) return;
    // The box shows the code as the shop writes it ("WELCOME10")
    setCouponText(parsed.code);
    setCouponCode(parsed.code);
  }

  function removeCoupon(): void {
    setCouponText('');
    setCouponCode(undefined);
    setCouponFormatError(false);
  }

  function changeCouponText(text: string): void {
    setCouponText(text);
    setCouponFormatError(false);
  }

  function showRefusal(problem: Problem, seen: ShopCartQuote): void {
    const { fields, general } = refusalErrors(problem);
    fields.forEach(({ field, code }, index) => {
      // The first field with an error gets the focus, like a refusal from the form's own check
      setError(field, { type: 'server', message: code }, { shouldFocus: index === 0 });
    });
    if (problem.code === 'shop_order_changed') {
      // Price the cart again; the lines whose price moved then say what it was (decision 10)
      setRefusedQuote(seen);
      refresh();
    } else if (problem.code === 'shop_order_below_minimum' || problem.code === 'shop_cart_empty') {
      refresh();
    }
    const minimum = problem.params?.minimum;
    // Step 27a: shop_order_limit's wait, in the shop's digits ("১২ মিনিট" in Bangla)
    const minutes = problem.params?.minutes;
    setSubmitError(
      general === null
        ? null
        : errorText(words, general, {
            minimum: minimum === undefined ? '' : money(String(minimum)),
            minutes: typeof minutes === 'number' ? formatNumber(minutes, language) : '',
          }),
    );
  }

  const submit = handleSubmit(async (values) => {
    if (lines === null || quote === null || !canOrder) return;
    const request = orderRequest(values, lines, couponCode, quote);
    if (request === null) return;
    setSubmitError(null);
    setRefusedQuote(null);

    const result = await placeOrder(request);
    if (result.kind === 'failed') {
      setSubmitError(words.orderFailed);
      return;
    }
    if (result.kind === 'refused') {
      showRefusal(result.problem, quote);
      return;
    }
    const { answer } = result;
    if (answer.next === 'verify') {
      // Cash on Delivery: the order waits for its code. The cart stays until the code is right,
      // so a shopper who gives up on the code still has it
      setLeaving('verify');
      go('/checkout/verify');
      return;
    }
    if (answer.next === 'pay') {
      // Step 27d: Pay online. The browser goes to the gateway's page, or, when none opened, to
      // /checkout/paid, which says so and offers "Try again". The cart stays until the payment
      // arrives, for the same reason as above. The address came from the API through the shop's
      // own route and was checked there (shopPaymentUrlSchema: http or https only)
      setLeaving('pay');
      if (answer.paymentUrl === null) go('/checkout/paid');
      else window.location.assign(answer.paymentUrl);
      return;
    }
    // Confirmed at once (only the mock did this, before step 27d): the screen stays as it is, the
    // ordered lines leave the cart, and the "Order Confirmed" dialog (26c.5) hears the event
    setPlaced({ quote, lines });
    removeFromCart(new Set(lines.map((line) => line.listingId)));
    announceOrderConfirmed({ orderNo: answer.orderNo, phone: answer.phone });
  });

  const errorOf = (code: string | undefined): string | undefined =>
    code === undefined ? undefined : errorText(words, code);

  // "2 items are no longer sold…": nothing on screen says it, so a screen reader hears it
  const removedText =
    state.status === 'ready' && state.removed > 0
      ? fill(
          new Intl.PluralRules(numberLocale).select(state.removed) === 'one'
            ? words.removedOne
            : words.removedOther,
          { count: count(state.removed) },
        )
      : '';

  return {
    form,
    errors,
    errorOf,
    money,
    count,
    cart,
    lines,
    empty,
    quote,
    state,
    pricing,
    retry,
    shown,
    quantities,
    changed,
    frozen: placed !== null,
    termsAccepted,
    paymentMethod,
    coupon: {
      text: couponText,
      change: changeCouponText,
      apply: applyCoupon,
      remove: removeCoupon,
      applying,
      result: couponResult,
      formatError: couponFormatError ? errorText(words, 'shop_coupon_format') : null,
    },
    submit,
    submitError,
    leaving,
    busy,
    canOrder,
    removedText,
  };
}
