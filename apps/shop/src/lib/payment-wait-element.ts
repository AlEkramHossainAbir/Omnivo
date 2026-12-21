// Step 29c.7: /checkout/paid's <payment-wait> element, moved here unchanged from the <script> of
// src/pages/checkout/paid.astro (step 27d), so Classic's and Bento's bodies share it. Its presses end
// in full loads on purpose (window.location): "Try again" leaves for the gateway's site, and the
// others draw the page again from the server's state (docs/step-29c-bento-pages.en.md § 1.4).

import { removeFromCart } from './cart';
import { announceOrderConfirmed } from './order-events';
import { codConfirmedOf, isCodeWait, paymentUrlOf } from './payment';

const WORD_KEYS = ['tryAgain', 'opening', 'payOnDelivery', 'sendingCode', 'failed'] as const;
// Step 29c.7: exported, so the page's `words` are checked against what this element reads
export type PaymentWaitWordKey = (typeof WORD_KEYS)[number];

// How long "checking" waits before it asks again. Long enough not to ask the gateway in a loop,
// short enough that a shopper who just paid is not left looking at it
const CHECK_AGAIN_MS = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function bodyOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

class PaymentWait extends HTMLElement {
  private words: Record<string, unknown> = {};
  private busy = false;
  private timer: number | undefined;

  connectedCallback(): void {
    const words: unknown = JSON.parse(this.dataset.words ?? '{}');
    this.words = isRecord(words) ? words : {};
    // Every word is read once now, so a missing one fails when the page opens
    for (const key of WORD_KEYS) this.word(key);

    const state = this.dataset.state;
    if (state === 'paid') this.paid();
    if (state === 'checking') {
      // replace(), not reload(): the address stays /checkout/paid, and the Back button does not
      // walk through every look
      this.timer = window.setTimeout(() => {
        window.location.replace('/checkout/paid');
      }, CHECK_AGAIN_MS);
    }
    this.querySelector('[data-retry]')?.addEventListener('click', () => {
      void this.retry();
    });
    this.querySelector('[data-cod]')?.addEventListener('click', () => {
      void this.payOnDelivery();
    });
    // The buttons are drawn aria-disabled, so a press before this script runs (a slow phone,
    // or the router's scripts loading first since step 38) is never lost in silence. Now that
    // both listeners are in place, they can be pressed
    this.setBusy(null, null);
  }

  disconnectedCallback(): void {
    window.clearTimeout(this.timer);
  }

  private word(key: PaymentWaitWordKey): string {
    const word = this.words[key];
    if (typeof word !== 'string') throw new Error(`payment wait: word ${key} is missing`);
    return word;
  }

  // The order is real now: its lines leave this browser's cart (as after a right phone code),
  // and the dialog opens over the page
  private paid(): void {
    const ids: unknown = JSON.parse(this.dataset.listingIds ?? '[]');
    removeFromCart(
      new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []),
    );
    const { orderNo, phone } = this.dataset;
    if (orderNo === undefined || phone === undefined) return;
    // Step 34a: a paid order is confirmed like one with a right code: SMS updates, and no call
    announceOrderConfirmed({ orderNo, phone, codCheck: 'sms_code' });
  }

  private buttons(): HTMLButtonElement[] {
    return [...this.querySelectorAll<HTMLButtonElement>('[data-retry], [data-cod]')];
  }

  // One press at a time: both buttons wait, and the one pressed says what it does
  private setBusy(pressed: HTMLButtonElement | null, text: string | null): void {
    this.busy = pressed !== null;
    for (const button of this.buttons()) {
      button.setAttribute('aria-disabled', String(this.busy));
    }
    if (pressed !== null && text !== null) pressed.textContent = text;
  }

  private showError(): void {
    const line = this.querySelector<HTMLElement>('[data-error]');
    const text = this.querySelector('[data-error-text]');
    if (line === null || text === null) return;
    text.textContent = this.word('failed');
    line.hidden = false;
  }

  // The press reached the server and was refused, or answered something unexpected: the page is
  // drawn again from the server's own state (paid meanwhile, Cash on Delivery in another tab, no
  // tries left), which says more than any message here could
  private redraw(): void {
    window.location.replace('/checkout/paid');
  }

  private async post(url: string): Promise<{ response: Response; body: unknown } | null> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      });
      return { response, body: await bodyOf(response) };
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  private async retry(): Promise<void> {
    const button = this.querySelector<HTMLButtonElement>('[data-retry]');
    if (this.busy || button === null) return;
    this.setBusy(button, this.word('opening'));
    const answer = await this.post('/api/payments/retry');
    if (answer === null) {
      // No answer: the press may not have reached the shop. The buttons work again
      this.setBusy(null, null);
      button.textContent = this.word('tryAgain');
      this.showError();
      return;
    }
    const url = answer.response.ok ? paymentUrlOf(answer.body) : undefined;
    // The gateway's page. The button keeps "Opening the payment page…" until it opens
    if (typeof url === 'string') window.location.assign(url);
    // null: no page opened (the try counts); anything else: see redraw()
    else this.redraw();
  }

  private async payOnDelivery(): Promise<void> {
    const button = this.querySelector<HTMLButtonElement>('[data-cod]');
    if (this.busy || button === null) return;
    this.setBusy(button, this.word('sendingCode'));
    const answer = await this.post('/api/payments/cod');
    if (answer === null) {
      this.setBusy(null, null);
      button.textContent = this.word('payOnDelivery');
      this.showError();
      return;
    }
    // The order waits for its code now, with the same cookie
    if (answer.response.ok && isCodeWait(answer.body)) {
      window.location.assign('/checkout/verify');
      return;
    }
    // Step 34a: no code in this shop. The order's own page says what comes next (the call). With
    // replace(), so Back does not return to a payment page whose order is done
    const confirmed = answer.response.ok ? codConfirmedOf(answer.body) : null;
    if (confirmed !== null) {
      removeFromCart(new Set(confirmed.listingIds));
      window.location.replace(`/order/${encodeURIComponent(confirmed.orderNo)}`);
      return;
    }
    this.redraw();
  }
}

customElements.define('payment-wait', PaymentWait);
