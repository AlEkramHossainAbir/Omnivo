import {
  CheckmarkSquare02Icon,
  Loading03Icon,
  ShoppingCart01Icon,
  SquareIcon,
  Alert02Icon,
  InformationCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ShopCartQuote, ShopPaymentMethod } from '@omnivo/contracts';
import type { Language } from '@omnivo/i18n';
import { navigate } from 'astro:transitions/client';

import { fill, shortBy } from './checkout';
import type { CheckoutContact } from '../../lib/contact';
import { CheckoutLines } from './CheckoutLines';
import { FieldError, RadioCards, SavedAddressSelect, TextField } from './fields';
import { PromoBox } from './PromoBox';
import { useCheckout } from './use-checkout';
import type { CheckoutChoice, CheckoutWords } from './words';

// Step 38: the phone code (or /checkout/paid) swaps in with the router, as on Bento. A function at
// the module's top, not inline: useCheckout gets the same function on every render, so nothing in
// it runs again for a new function
function goInShop(href: string): void {
  void navigate(href);
}

// Step 26c: /checkout's one React island (decision 1; Figma checkout_process 37:3765). Everything
// it shows comes as props from the Astro page (the words, the zones, the payment methods), so no
// translation code reaches the browser. The cart comes from this browser's storage, the prices
// from the server's quote; the island adds no money itself.
// Step 29c.6: what the form does is in use-checkout.ts, shared with Bento's form; this file draws
// Classic's checkout card
interface CheckoutFormProps {
  words: CheckoutWords;
  zones: CheckoutChoice[];
  // Step 35a: a signed-in shopper's saved addresses, empty for a guest
  contacts: CheckoutContact[];
  payments: CheckoutChoice<ShopPaymentMethod>[];
  minimumOrder: string | null;
  language: Language;
  numberLocale: string;
}

export default function CheckoutForm({
  words,
  zones,
  contacts,
  payments,
  minimumOrder,
  language,
  numberLocale,
}: CheckoutFormProps) {
  const {
    form: { register },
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
    frozen,
    termsAccepted,
    paymentMethod,
    contact,
    coupon,
    submit,
    submitError,
    leaving,
    busy,
    canOrder,
    removedText,
  } = useCheckout({ words, payments, language, numberLocale, contacts, go: goInShop });

  if (empty) {
    return <EmptyCheckout words={words} />;
  }

  return (
    // Figma: 848px wide, 36px under the header (16px on a phone), a 4px glass frame. Every gap
    // below is Figma's, measured between trimmed text boxes (trim-text, as on the product page):
    // the header is 65px tall, not the 78px a 30px line would make. Figma has 160px from the card
    // to the footer: the footer's own 80px top margin collapses into this 160px, it does not add
    <div className="mx-auto mt-4 max-w-[848px] rounded-2xl bg-card-glass p-1 shadow-card md:mt-9">
      <div className="rounded-t-xl bg-cream p-6 text-center">
        <h1 className="trim-text text-sf-title font-semibold">{words.heading}</h1>
      </div>
      {/* noValidate: the browser's own bubbles would show English on a Bangla shop */}
      <form
        noValidate
        // Step 26e: nothing in the form can take the focus, a tap or a key until this script runs.
        // The server draws the form, so on a slow phone a shopper could type into it before the
        // island starts, and react-hook-form then writes its empty defaults into the boxes as it
        // takes them over: the name they typed would be gone, with nothing to say so (26e.4's
        // Playwright test found it). The cart is null only in the server's HTML (hooks.ts →
        // useCart), so this is exactly "not running yet"
        inert={cart === null}
        onSubmit={(event) => {
          void submit(event);
        }}
        // Figma: the body starts 36px under the header and ends 36px above the card's edge, both
        // counted from the card, so 32px inside the 4px frame at the sides and the bottom
        className="flex flex-col gap-8 p-5 md:px-8 md:pt-9 md:pb-8"
      >
        {contacts.length > 1 && (
          <SavedAddressSelect
            label={words.savedAddresses}
            contacts={contacts}
            value={contact.id}
            onChoose={contact.choose}
            labelClass="trim-text font-semibold"
            selectClass="h-12 rounded-lg border-field bg-card hover:border-muted-line focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand"
          />
        )}
        <div className="grid gap-8 md:grid-cols-2 md:gap-4">
          <TextField
            label={words.name}
            autoComplete="name"
            error={errorOf(errors.name?.message)}
            {...register('name')}
          />
          {/* type="tel": the phone keyboard. The schema takes "+880 1786-120356" or Bangla
              digits as they are, so the box asks for no format */}
          <TextField
            label={words.phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            error={errorOf(errors.phone?.message)}
            {...register('phone')}
          />
        </div>
        <TextField
          label={words.address}
          autoComplete="street-address"
          error={errorOf(errors.address?.message)}
          {...register('address')}
        />

        <RadioCards
          legend={words.zone}
          choices={zones}
          field={register('zoneId')}
          error={errorOf(errors.zoneId?.message)}
          hint={
            words.freeDeliveryFrom !== null && (
              <p className="trim-text mt-3 text-sf-small text-muted">{words.freeDeliveryFrom}</p>
            )
          }
        />

        {quote === null || lines === null ? (
          state.status === 'failed' ? (
            <QuoteFailed words={words} onRetry={retry} />
          ) : (
            <QuoteLoading words={words} />
          )
        ) : (
          // Figma: 36px from the location cards to the lines, 4px more than the form's gap
          <div className="mt-1">
            <CheckoutLines
              lines={shown}
              quantities={quantities}
              changed={changed}
              pricing={pricing}
              frozen={frozen}
              words={words}
              language={language}
              money={money}
              count={count}
            />
            <Totals
              quote={quote}
              couponCode={coupon.result?.status === 'applied' ? coupon.result.code : null}
              pricing={pricing}
              minimumOrder={minimumOrder}
              words={words}
              money={money}
            />
          </div>
        )}
        {/* "2 items are no longer sold…": nothing on screen says it, so a screen reader hears it */}
        <p role="status" className="sr-only">
          {removedText}
        </p>

        <PromoBox
          words={words}
          money={money}
          text={coupon.text}
          onTextChange={coupon.change}
          onApply={coupon.apply}
          onRemove={coupon.remove}
          applying={coupon.applying}
          result={coupon.result}
          formatError={coupon.formatError}
        />

        {/* Figma: 48px around the payment cards, 16px more than the form's gap */}
        <div className="mt-4">
          <RadioCards
            legend={words.payment}
            choices={payments}
            field={register('paymentMethod')}
            error={errorOf(errors.paymentMethod?.message)}
            // Step 27d: where the shopper pays, before they press the button that takes them there
            hint={
              paymentMethod === 'online' && (
                <p className="trim-text mt-3 text-sf-small text-muted">{words.onlineHint}</p>
              )
            }
          />
        </div>

        <div className="mt-4 flex flex-col gap-6">
          <label className="flex cursor-pointer items-center gap-3 text-[18px] text-body">
            {/* The real checkbox stays for the keyboard and screen readers; the 20px icon is
                what shows (CLAUDE.md: CheckmarkSquare02 when ticked) */}
            <input type="checkbox" className="peer sr-only" {...register('termsAccepted')} />
            <span className="grid size-5 shrink-0 place-items-center rounded-sm text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
              <HugeiconsIcon
                icon={termsAccepted ? CheckmarkSquare02Icon : SquareIcon}
                size={20}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </span>
            {/* Trimmed, so the row is the icon's 20px, as in Figma */}
            <span className="trim-text">
              {words.termsBefore}
              {/* A new tab: following the link must not lose what the shopper typed here */}
              <a
                href="/pages/terms"
                target="_blank"
                rel="noopener"
                className="underline underline-offset-3"
              >
                {words.termsLink}
              </a>
              {words.termsAfter}
            </span>
          </label>

          <div>
            {/* role="alert": the shopper pressed the button and waits for this answer. Always in
                the page, like the promo box's status, and 12px above the button only when it
                says something */}
            <div role="alert" className="not-empty:pb-3">
              {submitError !== null && <FieldError text={submitError} />}
            </div>
            {/* Step 29e: why the button stays off in a design preview. Not an alert: it is there
                from the start, before anything was pressed */}
            {words.ordersOff !== null && (
              <p className="flex items-start gap-2 pb-3 text-sf-small font-medium text-brand">
                <HugeiconsIcon
                  icon={InformationCircleIcon}
                  size={20}
                  strokeWidth={1.5}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                {words.ordersOff}
              </p>
            )}
            <button
              type="submit"
              disabled={!canOrder}
              className="h-16 w-full rounded-lg bg-accent text-[18px] font-semibold transition-[background-color,color,scale] duration-150 ease-shop active:scale-[0.98] not-disabled:hover:bg-brand not-disabled:hover:text-accent disabled:bg-canvas disabled:text-muted"
            >
              {leaving === 'pay' ? words.openingPayment : busy ? words.placing : words.confirm}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// The rows under the lines (Figma y 598–695): Discount (only with an applied code, decision 15),
// Delivery Charge between two rules, then Total. Figma has 24px between a rule and the trimmed text
// next to it, so the rows inside the rules are 24px apart too. The trim goes on the spans:
// text-box does not apply to a flex container, only to the block boxes inside it.
// The amounts are the quote's, grey while a newer cart is being priced
interface TotalsProps {
  quote: ShopCartQuote;
  couponCode: string | null;
  pricing: boolean;
  minimumOrder: string | null;
  words: CheckoutWords;
  money: (value: string) => string;
}

function Totals({ quote, couponCode, pricing, minimumOrder, words, money }: TotalsProps) {
  const amount = `tabular-nums transition-colors duration-150 ${pricing ? 'text-muted' : ''}`;
  const delivery =
    quote.deliveryCharge === null
      ? words.pickZone
      : quote.freeDelivery
        ? words.free
        : money(quote.deliveryCharge);
  return (
    // Figma: the first rule 30px under the lines, and 48px from Total to the promo box (the form's
    // 32px gap plus this 16px)
    <div className="mt-[30px] pb-4">
      <div className="flex flex-col gap-6 border-y border-rule py-6 font-semibold">
        {couponCode !== null && (
          <p className="flex items-center justify-between gap-4">
            <span className="trim-text">{fill(words.discount, { code: couponCode })}</span>
            {/* U+2212, the minus sign, not a hyphen: it is a sum, and it lines up with digits */}
            <span className={`trim-text ${amount}`}>−{money(quote.discount)}</span>
          </p>
        )}
        <p className="flex items-center justify-between gap-4">
          <span className="trim-text">{words.deliveryCharge}</span>
          <span className={`trim-text ${quote.deliveryCharge === null ? 'text-muted' : amount}`}>
            {delivery}
          </span>
        </p>
      </div>
      <p className="flex items-center justify-between gap-4 pt-6 text-sf-subtitle leading-5 font-bold">
        <span className="trim-text">{words.total}</span>
        <span className={`trim-text ${amount} ${pricing ? '' : 'text-price'}`}>
          {money(quote.total)}
        </span>
      </p>
      {/* Under the minimum: Confirm Order is disabled, and this says how much more to add */}
      {quote.belowMinimum && minimumOrder !== null && (
        <div className="mt-3">
          <FieldError
            text={fill(words.belowMinimum, {
              minimum: money(minimumOrder),
              more: money(shortBy(minimumOrder, quote.subtotal)),
            })}
          />
        </div>
      )}
    </div>
  );
}

function QuoteLoading({ words }: { words: CheckoutWords }) {
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2.5 py-10 font-medium text-muted"
    >
      <HugeiconsIcon
        icon={Loading03Icon}
        size={24}
        strokeWidth={1.5}
        className="animate-spin"
        aria-hidden="true"
      />
      {words.loading}
    </p>
  );
}

// The drawer's failed state at the lines' place: without prices nothing can be ordered
function QuoteFailed({ words, onRetry }: { words: CheckoutWords; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-6 py-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-promo-soft text-promo">
        <HugeiconsIcon icon={Alert02Icon} size={28} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <p className="max-w-80">{words.failed}</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-11 rounded-lg bg-cream px-6 font-semibold transition-[background-color,color,scale] duration-150 ease-shop active:scale-[0.98] hover:bg-accent"
      >
        {words.retry}
      </button>
    </div>
  );
}

// CLAUDE.md → Storefront → Empty state, at the checkout card's width
function EmptyCheckout({ words }: { words: CheckoutWords }) {
  return (
    <div className="mx-auto mt-4 flex max-w-[848px] flex-col items-center gap-4 rounded-2xl bg-card p-12 text-center shadow-card md:mt-9">
      <span className="grid size-16 place-items-center rounded-full bg-cream">
        <HugeiconsIcon icon={ShoppingCart01Icon} size={28} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <h1 className="text-sf-title font-semibold">{words.emptyTitle}</h1>
      <p className="max-w-80 text-muted">{words.emptyText}</p>
      <a
        href="/"
        className="mt-2 flex h-11 items-center rounded-lg bg-accent px-6 font-semibold transition-[background-color,color,scale] duration-150 ease-shop active:scale-[0.98] hover:bg-brand hover:text-accent"
      >
        {words.continueShopping}
      </a>
    </div>
  );
}
