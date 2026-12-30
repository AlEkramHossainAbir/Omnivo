import {
  Add01Icon,
  Alert02Icon,
  Cash01Icon,
  CheckmarkCircle02Icon,
  CheckmarkSquare02Icon,
  CouponPercentIcon,
  CreditCardIcon,
  Delete02Icon,
  InformationCircleIcon,
  Loading03Icon,
  MinusSignIcon,
  ShoppingBasket01Icon,
  SmartPhone01Icon,
  SquareIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type {
  ShopCartQuote,
  ShopCouponResult,
  ShopOnlineChannel,
  ShopPaymentMethod,
  ShopSlotChoice,
} from '@omnivo/contracts';
import type { Language } from '@omnivo/i18n';
import { navigate } from 'astro:transitions/client';
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { MAX_QUANTITY, removeFromCart, setQuantity, stepInCart } from '../../../lib/cart';
import type { CheckoutContact } from '../../../lib/contact';
import { lineStock, oneLess } from '../../../lib/quote';
import { discountText, errorText, fill, type PaymentChoice, shortBy, slotValue } from '../checkout';
import type { ShownLine } from '../CheckoutLines';
import { SavedAddressSelect } from '../fields';
import { OriginBadge } from '../OriginBadge';
import { useCheckout } from '../use-checkout';
import type { CheckoutChoice, CheckoutWords } from '../words';
import { withCountryCode } from './phone';
import type { BentoCheckoutWords, BentoPaymentRow, BentoSlotWords, BentoZoneRow } from './words';

// Step 29c.6: Bento's checkout (CLAUDE.md → Bento design → Checkout; spec § 3.4). The /checkout
// page drawn as one sheet, not a modal: the lines with a stepper, Your details, Delivery area as
// rows, Payment, the promo pill, the totals on `soft`, the terms and "Place order ৳…".
// Everything it does comes from islands/checkout/use-checkout.ts, the hook Classic's form uses too:
// this file is only markup. The words come as props from the page (no i18next in the browser).
// Step 29d.6: the delivery time under the area (only when the picked area has times), and Pay
// online as the shop's bKash, Nagad and Card buttons when it shows them.
interface BentoCheckoutFormProps {
  words: CheckoutWords;
  bento: BentoCheckoutWords;
  zones: BentoZoneRow[];
  // The methods, for the hook's first pick; the rows the shopper sees are paymentRows
  payments: CheckoutChoice<ShopPaymentMethod>[];
  paymentRows: BentoPaymentRow[];
  channels: ShopOnlineChannel[];
  slots: ShopSlotChoice[];
  slotWords: Record<string, BentoSlotWords>;
  // Step 29d.7: the header's delivery area, checked against the zones (pages/checkout.astro)
  zoneId: string | null;
  // Step 35a: a signed-in shopper's saved addresses, empty for a guest
  contacts: CheckoutContact[];
  minimumOrder: string | null;
  language: Language;
  numberLocale: string;
}

// One mark per row. A phone for the two wallets (HugeIcons has no bKash or Nagad mark, and a
// brand's logo is not ours to draw: decision E8's reason), a card for Card and one Pay online
const PAYMENT_ICONS: Record<PaymentChoice, IconSvgElement> = {
  cod: Cash01Icon,
  online: CreditCardIcon,
  bkash: SmartPhone01Icon,
  nagad: SmartPhone01Icon,
  card: CreditCardIcon,
};

// The sheet (spec § 2.5) at the 848px width of a page with an order on it
const SHEET =
  'mx-auto mt-4 max-w-[848px] rounded-[28px] border border-rule bg-card p-5 shadow-bento md:mt-6 md:p-9';
const SECTION_TITLE = 'text-[18px] leading-6 font-extrabold text-ink';

// Step 29c.7: the phone code (or /checkout/paid) swaps in with the router, like every other page of a
// Bento shop. A function here, not inline, so useCheckout gets the same one on every render
function goInShop(href: string): void {
  void navigate(href);
}

export default function BentoCheckoutForm({
  words,
  bento,
  zones,
  payments,
  paymentRows,
  channels,
  slots,
  slotWords,
  zoneId,
  contacts,
  minimumOrder,
  language,
  numberLocale,
}: BentoCheckoutFormProps) {
  const {
    form: { register },
    errors,
    errorOf,
    money,
    count,
    cart,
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
    payment,
    slots: zoneSlots,
    coupon,
    submit,
    submitError,
    leaving,
    busy,
    canOrder,
    removedText,
  } = useCheckout({
    words,
    payments,
    language,
    numberLocale,
    go: goInShop,
    channels,
    slots,
    zoneId,
    contacts,
  });
  const id = useId();

  if (empty) return <EmptyBasket words={words} bento={bento} />;

  const buttonText =
    leaving === 'pay'
      ? words.openingPayment
      : busy
        ? words.placing
        : quote !== null && quote.itemCount > 0
          ? fill(bento.placeOrder, { amount: money(quote.total) })
          : bento.placeOrderPlain;

  return (
    <div className={SHEET}>
      <h1 className="text-[24px] leading-tight font-extrabold tracking-[-0.8px] text-ink md:text-[28px]">
        {bento.title}
      </h1>
      {/* noValidate: the browser's own bubbles would show English on a Bangla shop. inert until
          the island runs, for the reason Classic's form gives (26e): nothing typed is lost */}
      <form
        noValidate
        inert={cart === null}
        onSubmit={(event) => {
          void submit(event);
        }}
        className="mt-6 flex flex-col gap-8"
      >
        <section aria-labelledby={`${id}-basket`}>
          <h2 id={`${id}-basket`} className={SECTION_TITLE}>
            {bento.basket}
          </h2>
          <div className="mt-3">
            {quote === null ? (
              state.status === 'failed' ? (
                <QuoteFailed words={words} onRetry={retry} />
              ) : (
                <QuoteLoading words={words} />
              )
            ) : (
              <BentoLines
                lines={shown}
                quantities={quantities}
                changed={changed}
                pricing={pricing}
                frozen={frozen}
                words={words}
                language={language}
                bento={bento}
                money={money}
                count={count}
              />
            )}
          </div>
          <p role="status" className="sr-only">
            {removedText}
          </p>
        </section>

        <section aria-labelledby={`${id}-details`} className="flex flex-col gap-5">
          <h2 id={`${id}-details`} className={SECTION_TITLE}>
            {bento.details}
          </h2>
          {contacts.length > 1 && (
            <SavedAddressSelect
              label={words.savedAddresses}
              contacts={contacts}
              value={contact.id}
              onChoose={contact.choose}
              labelClass="text-[14px] font-semibold text-ink"
              selectClass="h-12 rounded-2xl border-field bg-card text-[15px] text-ink outline-none focus:border-brand focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_14%,transparent)]"
            />
          )}
          <div className="grid gap-5 md:grid-cols-2 md:gap-4">
            <Field
              label={bento.name}
              autoComplete="name"
              error={errorOf(errors.name?.message)}
              {...register('name')}
            />
            {/* The +880 in front is the box's prefix; withCountryCode() puts it on a number typed
                without its 0, and "01786…" still goes as typed */}
            <Field
              label={bento.phone}
              prefix="+880"
              hint={bento.phoneHint}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              error={errorOf(errors.phone?.message)}
              {...register('phone', { setValueAs: withCountryCode })}
            />
          </div>
          <Field
            label={bento.address}
            placeholder={bento.addressPlaceholder}
            autoComplete="street-address"
            error={errorOf(errors.address?.message)}
            {...register('address')}
          />
        </section>

        <ChoiceRows
          legend={bento.area}
          radio={() => register('zoneId')}
          error={errorOf(errors.zoneId?.message)}
          rows={zones.map((zone) => ({ id: zone.id, label: zone.name, end: zone.charge }))}
          hint={words.freeDeliveryFrom}
        />

        {/* Step 29d.6: only once an area with times is picked. The times are the API's, for the
            next days in the shop's time zone; a full one stays in its place, disabled */}
        {zoneSlots.length > 0 && (
          <SlotRows
            legend={bento.time}
            slots={zoneSlots}
            slotWords={slotWords}
            full={bento.full}
            field={register('deliverySlot')}
            error={errorOf(errors.deliverySlot?.message)}
          />
        )}

        {/* Step 29d.6: the rows set two fields (the method and the button), so they are controlled
            radios, not one registered field. One name, so the arrow keys still move between them */}
        <ChoiceRows
          legend={bento.payment}
          radio={(row) => ({
            name: `${id}-payment`,
            checked: payment.choice === row.id,
            onChange: () => {
              payment.choose(row.id);
            },
          })}
          error={errorOf(errors.paymentMethod?.message)}
          rows={paymentRows.map((row) => ({ ...row, icon: PAYMENT_ICONS[row.id] }))}
          // Step 27d: where the shopper pays, before they press the button that takes them there
          hint={paymentMethod === 'online' ? words.onlineHint : null}
        />

        <PromoPill
          words={words}
          bento={bento}
          money={money}
          text={coupon.text}
          onTextChange={coupon.change}
          onApply={coupon.apply}
          onRemove={coupon.remove}
          applying={coupon.applying}
          result={coupon.result}
          formatError={coupon.formatError}
        />

        {quote !== null && (
          <Totals
            quote={quote}
            couponCode={coupon.result?.status === 'applied' ? coupon.result.code : null}
            pricing={pricing}
            minimumOrder={minimumOrder}
            words={words}
            bento={bento}
            money={money}
          />
        )}

        <div className="flex flex-col gap-5">
          <label className="flex cursor-pointer items-center gap-3 text-[15px] text-body">
            {/* The real checkbox stays for the keyboard and screen readers; the icon shows */}
            <input type="checkbox" className="peer sr-only" {...register('termsAccepted')} />
            <span className="grid size-5 shrink-0 place-items-center rounded-sm text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
              <HugeiconsIcon
                icon={termsAccepted ? CheckmarkSquare02Icon : SquareIcon}
                size={20}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </span>
            <span>
              {words.termsBefore}
              {/* A new tab: following the link must not lose what the shopper typed here */}
              <a
                href="/pages/terms"
                target="_blank"
                rel="noopener"
                className="font-semibold text-ink underline underline-offset-3"
              >
                {words.termsLink}
              </a>
              {words.termsAfter}
            </span>
          </label>

          <div>
            {/* role="alert": the shopper pressed the button and waits for this answer. Always in
                the page; 12px above the button only when it says something */}
            <div role="alert" className="not-empty:pb-3">
              {submitError !== null && <BentoError text={submitError} />}
            </div>
            {/* Step 29e: why Place order stays off in a design preview (Classic's form says the
                same). Not an alert: it is there from the start */}
            {words.ordersOff !== null && (
              <p className="flex items-start gap-1.5 pb-3 text-[14px] font-medium text-body">
                <HugeiconsIcon
                  icon={InformationCircleIcon}
                  size={16}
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
              className="h-14 w-full rounded-2xl bg-accent text-[16px] font-bold text-brand tabular-nums transition-[scale,opacity] duration-150 ease-shop not-disabled:active:scale-[0.98] disabled:opacity-40"
            >
              {buttonText}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function BentoError({ id, text }: { id?: string; text: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-[14px] font-medium text-sale">
      <HugeiconsIcon
        icon={Alert02Icon}
        size={16}
        strokeWidth={1.5}
        className="mt-0.5 shrink-0"
        aria-hidden="true"
      />
      <span>{text}</span>
    </p>
  );
}

// A box with its label, an optional prefix inside it ("+880"), a hint and an error. Everything else
// (register's name, onChange, onBlur and ref, type, autoComplete) goes to the <input> as it is
type FieldProps = ComponentProps<'input'> & {
  label: string;
  error: string | undefined;
  prefix?: string;
  hint?: string;
};

function Field({ label, error, prefix, hint, ...input }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const described = [hint === undefined ? null : hintId, error === undefined ? null : errorId]
    .filter((part) => part !== null)
    .join(' ');
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[14px] font-semibold text-ink">
        {label}
      </label>
      <div className="flex h-12 items-center rounded-2xl border border-field bg-card transition-[border-color,box-shadow] duration-150 focus-within:border-brand focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_14%,transparent)] has-aria-invalid:border-sale">
        {prefix !== undefined && (
          // aria-hidden: the hint says it in words ("With or without +880")
          <span aria-hidden="true" className="pl-4 text-[15px] font-semibold text-muted">
            {prefix}
          </span>
        )}
        <input
          id={id}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={described === '' ? undefined : described}
          className="h-full w-full min-w-0 rounded-2xl bg-transparent px-4 text-[15px] text-ink outline-none placeholder:text-muted"
          {...input}
        />
      </div>
      {hint !== undefined && (
        <p id={hintId} className="sr-only">
          {hint}
        </p>
      )}
      {error !== undefined && <BentoError id={errorId} text={error} />}
    </div>
  );
}

// Option C's slot rows: one row per choice, the whole row a <label> around a real radio, so the
// arrow keys move between them and a screen reader says "1 of 2"
interface ChoiceRow<T extends string = string> {
  id: T;
  label: string;
  // Under the label (the payment's way): 13px muted
  line?: string;
  // On the right (the area's charge, or "Full")
  end?: string;
  icon?: IconSvgElement;
  // Step 29d.6: a full delivery time, shown and not pickable
  disabled?: boolean;
}

// One row. `input` is what the radio needs besides its value: a registered field's name, onChange,
// onBlur and ref, or (Step 29d.6, the payment rows) a name, checked and onChange of its own
function RadioRow<T extends string>({
  row,
  input,
}: {
  row: ChoiceRow<T>;
  input: ComponentProps<'input'>;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-field bg-card px-4 py-3 transition-colors duration-150 hover:border-brand has-checked:border-brand has-checked:bg-soft has-disabled:cursor-not-allowed has-disabled:border-field has-disabled:bg-soft has-disabled:opacity-60 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand">
      {/* A 20px circle: the brand dot when picked, with a ring of the card's white */}
      <input
        type="radio"
        value={row.id}
        disabled={row.disabled}
        className="size-5 shrink-0 appearance-none rounded-full border-[1.5px] border-muted bg-card checked:border-brand checked:bg-brand checked:shadow-[inset_0_0_0_3.5px_var(--color-card)] focus-visible:outline-none"
        {...input}
      />
      {row.icon !== undefined && (
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-soft text-brand">
          <HugeiconsIcon icon={row.icon} size={18} strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold text-ink tabular-nums">{row.label}</span>
        {row.line !== undefined && <span className="text-[13px] text-muted">{row.line}</span>}
      </span>
      {row.end !== undefined && (
        <span className="shrink-0 text-[15px] font-bold text-ink tabular-nums">{row.end}</span>
      )}
    </label>
  );
}

// The hint and the error under a group of rows
function RowsFooter({
  hint,
  error,
  errorId,
}: {
  hint: string | null;
  error: string | undefined;
  errorId: string;
}) {
  return (
    <>
      {hint !== null && <p className="mt-2.5 text-[14px] text-muted">{hint}</p>}
      {error !== undefined && (
        <div className="mt-2.5">
          <BentoError id={errorId} text={error} />
        </div>
      )}
    </>
  );
}

interface ChoiceRowsProps<T extends string> {
  legend: string;
  rows: ChoiceRow<T>[];
  radio: (row: ChoiceRow<T>) => ComponentProps<'input'>;
  error: string | undefined;
  hint: string | null;
}

function ChoiceRows<T extends string>({ legend, rows, radio, error, hint }: ChoiceRowsProps<T>) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <fieldset aria-describedby={error === undefined ? undefined : errorId}>
      <legend className={SECTION_TITLE}>{legend}</legend>
      <div className="mt-3 grid gap-2.5 md:grid-cols-2">
        {rows.map((row) => (
          <RadioRow key={row.id} row={row} input={radio(row)} />
        ))}
      </div>
      <RowsFooter hint={hint} error={error} errorId={errorId} />
    </fieldset>
  );
}

// Step 29d.6: the delivery times, one group per day ("Today", "Tomorrow", "Thu 10 Dec") in the
// answer's order (by day, then by hour). One registered field across the groups: one time is picked
interface SlotRowsProps {
  legend: string;
  slots: ShopSlotChoice[];
  slotWords: Record<string, BentoSlotWords>;
  full: string;
  field: UseFormRegisterReturn;
  error: string | undefined;
}

function SlotRows({ legend, slots, slotWords, full, field, error }: SlotRowsProps) {
  const id = useId();
  const errorId = `${id}-error`;
  // The days in their order, each with its times. A Map keeps the order it was filled in
  const days = new Map<string, ShopSlotChoice[]>();
  for (const slot of slots) days.set(slot.date, [...(days.get(slot.date) ?? []), slot]);
  return (
    <fieldset aria-describedby={error === undefined ? undefined : errorId}>
      <legend className={SECTION_TITLE}>{legend}</legend>
      <div className="mt-3 flex flex-col gap-4">
        {[...days].map(([date, times]) => {
          // Every time of a day has the same day's words; the first one's are enough
          const first = times[0];
          const day = first === undefined ? date : (slotWords[slotValue(first)]?.day ?? date);
          return (
            <div key={date} role="group" aria-labelledby={`${id}-${date}`}>
              <p id={`${id}-${date}`} className="text-[14px] font-semibold text-muted">
                {day}
              </p>
              <div className="mt-2 grid gap-2.5 md:grid-cols-2">
                {times.map((slot) => {
                  const value = slotValue(slot);
                  return (
                    <RadioRow
                      key={value}
                      row={{
                        id: value,
                        // A time with no words (an answer newer than the page) says its hours
                        label: slotWords[value]?.hours ?? `${slot.from} – ${slot.to}`,
                        ...(slot.full ? { end: full, disabled: true } : {}),
                      }}
                      input={field}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <RowsFooter hint={null} error={error} errorId={errorId} />
    </fieldset>
  );
}

// The lines, with Bento's stepper: the count between − and +, and at 1 the minus takes the line
// out (it shows a delete icon then), as in the cart drawer. An out-of-stock line keeps only delete
interface BentoLinesProps {
  lines: ShownLine[];
  quantities: ReadonlyMap<string, number>;
  changed: ReadonlyMap<string, string>;
  pricing: boolean;
  frozen: boolean;
  words: CheckoutWords;
  language: Language;
  bento: BentoCheckoutWords;
  money: (value: string) => string;
  count: (value: number) => string;
}

const STEP =
  'grid size-9 place-items-center rounded-2xl text-brand transition-colors duration-150 not-aria-disabled:hover:bg-brand not-aria-disabled:hover:text-accent aria-disabled:opacity-40';

function BentoLines({
  lines,
  quantities,
  changed,
  pricing,
  frozen,
  words,
  language,
  bento,
  money,
  count,
}: BentoLinesProps) {
  const list = useRef<HTMLUListElement>(null);
  // The line whose first button should have the focus after the next drawing (see remove())
  const focusNext = useRef<string | null>(null);

  useEffect(() => {
    const next = focusNext.current;
    if (next === null) return;
    focusNext.current = null;
    list.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(next)}"] button`)?.focus();
  });

  // The focus goes to the next line (or the one before), so a shopper clearing the basket from the
  // keyboard keeps pressing Enter. The line is gone only after React draws the new cart
  function remove(index: number, listingId: string): void {
    const neighbour = lines[index + 1] ?? lines[index - 1];
    focusNext.current = neighbour?.listingId ?? null;
    removeFromCart(new Set([listingId]));
  }

  return (
    <ul ref={list} aria-label={words.items} className="divide-y divide-rule">
      {lines.map((line, index) => {
        const quantity = quantities.get(line.listingId) ?? line.quantity;
        const inStock = line.status === 'available';
        const name = { name: line.name };
        const was = changed.get(line.listingId);
        const atOne = quantity <= 1;
        // Classic's rule (lib/quote.ts): too many is lowered with the minus; only none left has no
        // stepper
        const stock = lineStock(line.maxQuantity, quantity);
        const max = { max: count(line.maxQuantity) };
        const mostNow = Math.min(line.maxQuantity, MAX_QUANTITY);
        return (
          <li key={line.listingId} data-line={line.listingId} className="flex gap-3.5 py-4">
            <span className="block size-20 shrink-0 overflow-hidden rounded-[18px] bg-tint">
              <img
                src={line.image.url}
                alt=""
                className={`size-full object-contain p-1.5 mix-blend-multiply ${stock === 'none' ? 'opacity-60 grayscale' : ''}`}
              />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <a
                href={`/p/${encodeURIComponent(line.slug)}`}
                className="line-clamp-2 text-[16px] leading-5 font-bold text-ink hover:underline"
              >
                {line.name}
              </a>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                {line.packSize}
                {line.originCountry !== null && (
                  <OriginBadge
                    country={line.originCountry}
                    language={language}
                    label={words.madeIn}
                    design="bento"
                  />
                )}
              </p>
              {was !== undefined && (
                <p className="mt-1 text-[13px] font-medium text-muted">
                  {fill(words.priceChanged, { old: money(was) })}
                </p>
              )}
              {(stock === 'none' || stock === 'over') && (
                <p className="mt-1 flex items-center gap-1 text-[13px] font-semibold text-sale">
                  <HugeiconsIcon
                    icon={Alert02Icon}
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {stock === 'none' ? bento.outOfStock : fill(words.overStock, max)}
                </p>
              )}
              {stock === 'limit' && !frozen && (
                <p className="mt-1 text-[13px] font-medium text-muted">
                  {fill(words.stockLimit, max)}
                </p>
              )}
              <div className="mt-2.5 flex items-center justify-between gap-3">
                {stock !== 'none' ? (
                  <div className="flex items-center rounded-2xl bg-accent">
                    <button
                      type="button"
                      aria-label={fill(atOne ? words.remove : bento.less, name)}
                      aria-disabled={frozen}
                      onClick={() => {
                        if (frozen) return;
                        if (atOne) remove(index, line.listingId);
                        else setQuantity(line.listingId, oneLess(line.maxQuantity, quantity));
                      }}
                      className={STEP}
                    >
                      <HugeiconsIcon
                        icon={atOne ? Delete02Icon : MinusSignIcon}
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    </button>
                    <span className="min-w-8 text-center text-[15px] font-bold text-brand tabular-nums">
                      {count(quantity)}
                    </span>
                    <button
                      type="button"
                      aria-label={fill(bento.more, name)}
                      aria-disabled={frozen || quantity >= mostNow}
                      onClick={() => {
                        if (!frozen && quantity < mostNow) stepInCart(line.listingId, 1);
                      }}
                      className={STEP}
                    >
                      <HugeiconsIcon
                        icon={Add01Icon}
                        size={16}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={fill(words.remove, name)}
                    aria-disabled={frozen}
                    onClick={() => {
                      if (!frozen) remove(index, line.listingId);
                    }}
                    className="grid size-9 place-items-center rounded-2xl bg-soft text-sale transition-colors duration-150 not-aria-disabled:hover:bg-sale not-aria-disabled:hover:text-white"
                  >
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                )}
                {inStock && (
                  <span
                    className={`ml-auto shrink-0 text-[16px] font-extrabold text-ink tabular-nums transition-opacity duration-150 ${pricing ? 'opacity-60' : ''}`}
                  >
                    {money(line.lineTotal)}
                  </span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// The promo pill: the code box and Apply inside one `soft` pill. Not part of the form: a code goes
// with the order as the code the last quote applied (Classic's decision 2)
interface PromoPillProps {
  words: CheckoutWords;
  bento: BentoCheckoutWords;
  money: (value: string) => string;
  text: string;
  onTextChange: (text: string) => void;
  onApply: () => void;
  onRemove: () => void;
  applying: boolean;
  result: Exclude<ShopCouponResult, { status: 'none' }> | null;
  formatError: string | null;
}

function PromoPill({
  words,
  bento,
  money,
  text,
  onTextChange,
  onApply,
  onRemove,
  applying,
  result,
  formatError,
}: PromoPillProps) {
  const id = useId();
  const statusId = `${id}-status`;
  const remove = (
    <button
      type="button"
      onClick={onRemove}
      className="font-semibold text-ink underline underline-offset-3"
    >
      {words.removeCoupon}
    </button>
  );
  let status: ReactNode = null;
  if (formatError !== null) {
    status = <BentoError text={formatError} />;
  } else if (result?.status === 'applied') {
    const off = discountText(result.discount, money);
    status = (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-medium text-ink">
        <span className="flex items-center gap-1.5">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            size={16}
            strokeWidth={1.5}
            className="text-brand"
            aria-hidden="true"
          />
          {result.upTo === null
            ? fill(words.couponApplied, { code: result.code, off })
            : fill(words.couponAppliedUpTo, { code: result.code, off, upTo: money(result.upTo) })}
        </span>
        {remove}
      </p>
    );
  } else if (result?.status === 'refused') {
    status = (
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 text-[14px]">
        <BentoError
          text={errorText(words, result.reason, {
            minimum: result.minimum === null ? '' : money(result.minimum),
          })}
        />
        {remove}
      </div>
    );
  }

  return (
    <div>
      <div className="flex h-14 items-center gap-2 rounded-full border border-field bg-soft p-1.5 pl-4 transition-[border-color,box-shadow] duration-150 focus-within:border-brand focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_14%,transparent)]">
        <HugeiconsIcon
          icon={CouponPercentIcon}
          size={20}
          strokeWidth={1.5}
          className="shrink-0 text-muted"
          aria-hidden="true"
        />
        <label htmlFor={id} className="sr-only">
          {words.promo}
        </label>
        <input
          id={id}
          type="text"
          value={text}
          // Codes come from a flyer: no autofill, no spelling fixes, capitals on a phone keyboard
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder={bento.promoPlaceholder}
          aria-describedby={statusId}
          onChange={(event) => {
            onTextChange(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            // Enter applies the code; without this it would submit the whole order
            if (event.key !== 'Enter') return;
            event.preventDefault();
            onApply();
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-ink uppercase outline-none placeholder:font-normal placeholder:text-muted placeholder:normal-case"
        />
        <button
          type="button"
          onClick={onApply}
          aria-disabled={applying}
          className="h-full shrink-0 rounded-full bg-brand px-5 text-[15px] font-semibold text-white transition-[background-color,scale] duration-150 ease-shop not-aria-disabled:hover:bg-ink not-aria-disabled:active:scale-[0.97] aria-disabled:opacity-60"
        >
          {applying ? words.applying : bento.apply}
        </button>
      </div>
      {/* role="status", always in the page: a live region that appears with its text is often not
          read. Its space only when it has something to say */}
      <div id={statusId} role="status" className="px-4 not-empty:pt-2.5">
        {status}
      </div>
    </div>
  );
}

// The totals on `soft` (CLAUDE.md → Bento design → Checkout): Subtotal, Discount (only with an
// applied code), Delivery (or "Pick a location" before an area is picked), then Total. The amounts
// are the quote's, faded while a newer cart is being priced
interface TotalsProps {
  quote: ShopCartQuote;
  couponCode: string | null;
  pricing: boolean;
  minimumOrder: string | null;
  words: CheckoutWords;
  bento: BentoCheckoutWords;
  money: (value: string) => string;
}

function Totals({ quote, couponCode, pricing, minimumOrder, words, bento, money }: TotalsProps) {
  const amount = `tabular-nums transition-opacity duration-150 ${pricing ? 'opacity-60' : ''}`;
  const delivery =
    quote.deliveryCharge === null
      ? words.pickZone
      : quote.freeDelivery
        ? words.free
        : money(quote.deliveryCharge);
  return (
    <div className="rounded-[20px] bg-soft p-5">
      <dl className="flex flex-col gap-2.5 text-[15px] text-body">
        <div className="flex items-center justify-between gap-4">
          <dt>{bento.subtotal}</dt>
          <dd className={`font-semibold text-ink ${amount}`}>{money(quote.subtotal)}</dd>
        </div>
        {couponCode !== null && (
          <div className="flex items-center justify-between gap-4">
            <dt>{fill(words.discount, { code: couponCode })}</dt>
            {/* U+2212, the minus sign, not a hyphen: it is a sum, and it lines up with digits */}
            <dd className={`font-semibold text-ink ${amount}`}>−{money(quote.discount)}</dd>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <dt>{bento.delivery}</dt>
          <dd
            className={
              quote.deliveryCharge === null ? 'text-muted' : `font-semibold text-ink ${amount}`
            }
          >
            {delivery}
          </dd>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-rule pt-3.5">
          <dt className="text-[17px] font-bold text-ink">{words.total}</dt>
          <dd className={`text-[22px] font-extrabold text-ink ${amount}`}>{money(quote.total)}</dd>
        </div>
      </dl>
      {/* Under the minimum: Place order is disabled, and this says how much more to add */}
      {quote.belowMinimum && minimumOrder !== null && (
        <div className="mt-3">
          <BentoError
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
      className="flex items-center justify-center gap-2.5 py-8 font-medium text-muted"
    >
      <HugeiconsIcon
        icon={Loading03Icon}
        size={24}
        strokeWidth={1.5}
        className="animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      {words.loading}
    </p>
  );
}

// The drawer's failed tile at the lines' place: without prices nothing can be ordered
function QuoteFailed({ words, onRetry }: { words: CheckoutWords; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-4 rounded-[26px] bg-soft p-8 text-center"
    >
      <span className="grid size-[72px] place-items-center rounded-full bg-card text-sale">
        <HugeiconsIcon icon={Alert02Icon} size={30} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <p className="max-w-80 text-[15px] leading-6 text-body">{words.failed}</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-12 rounded-2xl bg-brand px-6 text-[15px] font-semibold text-white transition-[background-color,scale] duration-150 ease-shop hover:bg-ink active:scale-[0.97]"
      >
        {words.retry}
      </button>
    </div>
  );
}

// The empty state (spec § 2.6) in the sheet's place
function EmptyBasket({ words, bento }: { words: CheckoutWords; bento: BentoCheckoutWords }) {
  return (
    <div className="mx-auto mt-4 flex max-w-[848px] flex-col items-center rounded-[26px] bg-soft px-6 py-8 text-center md:mt-6 md:p-12">
      <span className="grid size-[72px] place-items-center rounded-full bg-card text-brand">
        <HugeiconsIcon icon={ShoppingBasket01Icon} size={30} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-[22px] leading-7 font-extrabold text-ink">{bento.emptyTitle}</h1>
      <p className="mt-2 max-w-[420px] text-[15px] leading-6 text-body">{bento.emptyText}</p>
      <a
        href="/"
        className="mt-6 flex h-12 items-center rounded-2xl bg-brand px-6 text-[15px] font-semibold text-white transition-[background-color,scale] duration-150 ease-shop hover:bg-ink active:scale-[0.97]"
      >
        {words.continueShopping}
      </a>
    </div>
  );
}
