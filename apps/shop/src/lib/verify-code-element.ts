// Step 29c.7: the phone code's <verify-code> element, moved here unchanged from the <script> of
// src/pages/checkout/verify.astro (step 26c, 27a). Classic's and Bento's verify bodies both import
// it, so the rules of the code (tries, the wait, the end) are written once and each design only
// draws the markup the element finds by its data-* hooks. A custom element suits the router too: a
// swap removes it (disconnectedCallback clears the timer) and a new page's element starts again.

import { removeFromCart } from './cart';
import { announceOrderConfirmed } from './order-events';
import {
  codeDigits,
  fillWords,
  isOrderConfirmed,
  problemParts,
  resendSeconds,
  waitText,
  type ProblemParts,
} from './verify';

// The page's words, as the server wrote them (`words` in src/pages/checkout/verify.astro)
const WORD_KEYS = [
  'wrong',
  'triesOne',
  'triesOther',
  'tooMany',
  'noOrder',
  'expired',
  'sendsUsed',
  'format',
  'wait',
  'failed',
  'resendIn',
  'resent',
  'checking',
  'confirm',
] as const;
// Step 29c.7: exported, so the page's `words` are checked against what this element reads
export type VerifyWordKey = (typeof WORD_KEYS)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readIds(json: string | undefined): Set<string> {
  const value: unknown = JSON.parse(json ?? '[]');
  return new Set(
    Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [],
  );
}

// Step 29c.7: the element's type is passed and checked, so a part is never assumed to be what it is
// not (a .ts file is linted more strictly than an .astro <script>, which allowed a bare <T>)
function part<T extends Element>(
  root: ParentNode,
  selector: string,
  type: abstract new () => T,
): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`verify: ${selector} is missing`);
  return element;
}

async function post(url: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

// A body that is not JSON (a proxy's error page) is "no body", not a crash
async function bodyOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

class VerifyCode extends HTMLElement {
  private words: Record<string, unknown> = {};
  private length = 6;
  private numbers = 'en-IN';
  private listingIds = new Set<string>();
  private resendAt = 0;
  private timer: number | undefined;
  private busy = false;
  private done = false;

  connectedCallback(): void {
    const words: unknown = JSON.parse(this.dataset.words ?? '{}');
    this.words = isRecord(words) ? words : {};
    // Every word is read once now, so a missing one fails when the page opens, not when a
    // shopper first types a wrong code
    for (const key of WORD_KEYS) this.word(key);
    this.length = Number(this.dataset.length ?? '6');
    this.numbers = this.dataset.numberLocale ?? 'en-IN';
    this.listingIds = readIds(this.dataset.listingIds);
    this.startWait(Number(this.dataset.resendIn ?? '0'));

    const input = this.input;
    // Bangla digits become ASCII as they are typed, and anything else is dropped (CLAUDE.md)
    input.addEventListener('input', () => {
      const digits = codeDigits(input.value, this.length);
      if (digits !== input.value) input.value = digits;
    });
    part(this, 'form', HTMLFormElement).addEventListener('submit', (event) => {
      event.preventDefault();
      void this.verify();
    });
    part(this, '[data-resend]', HTMLElement).addEventListener('click', () => {
      void this.resend();
    });
  }

  disconnectedCallback(): void {
    window.clearInterval(this.timer);
  }

  // JSON from our own page, checked anyway: a missing word would show "undefined" to a shopper
  private word(key: VerifyWordKey): string {
    const word = this.words[key];
    if (typeof word !== 'string') throw new Error(`verify: word ${key} is missing`);
    return word;
  }

  private get input(): HTMLInputElement {
    return part(this, '#verify-code', HTMLInputElement);
  }

  private showError(text: string | null): void {
    const line = part(this, '[data-error]', HTMLElement);
    part(this, '[data-error-text]', HTMLElement).textContent = text ?? '';
    line.hidden = text === null;
    // The box is outlined in promo while its code is the problem
    if (text === null) this.input.removeAttribute('aria-invalid');
    else this.input.setAttribute('aria-invalid', 'true');
  }

  private say(text: string): void {
    part(this, '[data-status]', HTMLElement).textContent = text;
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    const submit = part(this, '[data-submit]', HTMLButtonElement);
    submit.textContent = busy ? this.word('checking') : this.word('confirm');
    submit.setAttribute('aria-disabled', String(busy || this.done));
  }

  // The order can no longer get a code: too many wrong ones, or it is gone. The form goes; the
  // way back to the checkout takes its place and the focus
  private end(text: string): void {
    this.done = true;
    window.clearInterval(this.timer);
    for (const selector of ['[data-code-field]', '[data-submit]', '[data-resend-row]']) {
      part(this, selector, HTMLElement).hidden = true;
    }
    this.say('');
    part(this, '[data-error]', HTMLElement).hidden = false;
    part(this, '[data-error-text]', HTMLElement).textContent = text;
    const back = part(this, '[data-start-again]', HTMLAnchorElement);
    back.hidden = false;
    back.focus();
  }

  private async verify(): Promise<void> {
    if (this.busy || this.done) return;
    const code = codeDigits(this.input.value, this.length);
    if (code.length !== this.length) {
      this.showError(this.word('format'));
      this.input.focus();
      return;
    }
    this.showError(null);
    this.say('');
    this.setBusy(true);

    let response: Response;
    try {
      response = await post('/api/orders/verify', { code });
    } catch (error) {
      console.error(error);
      this.setBusy(false);
      this.showError(this.word('failed'));
      return;
    }
    const body = await bodyOf(response);

    if (response.ok && isOrderConfirmed(body)) {
      // The order is real now: its lines leave this browser's cart (decision 23), and the
      // dialog opens over this page. The form stays, unusable, behind it
      this.done = true;
      this.setBusy(false);
      window.clearInterval(this.timer);
      removeFromCart(this.listingIds);
      announceOrderConfirmed(body);
      return;
    }
    this.setBusy(false);
    this.refused(response.ok ? null : problemParts(body));
  }

  private refused(problem: ProblemParts | null): void {
    switch (problem?.code) {
      case 'shop_code_wrong': {
        const left = problem.params.triesLeft;
        const tries =
          typeof left === 'number'
            ? ` ${fillWords(
                new Intl.PluralRules(this.numbers).select(left) === 'one'
                  ? this.word('triesOne')
                  : this.word('triesOther'),
                { count: new Intl.NumberFormat(this.numbers).format(left) },
              )}`
            : '';
        this.showError(`${this.word('wrong')}${tries}`);
        // Ready for the next try: the wrong digits go, the focus stays in the box
        this.input.value = '';
        this.input.focus();
        return;
      }
      case 'shop_code_too_many':
        this.end(this.word('tooMany'));
        return;
      case 'shop_code_no_order':
        this.end(this.word('noOrder'));
        return;
      // Step 27a: no try was spent. The digits go, and "Resend code" below is the way on
      case 'shop_code_expired':
        this.showError(this.word('expired'));
        this.input.value = '';
        this.input.focus();
        return;
      // The route's own check (400) says the same as the page's check above
      case 'invalid_input':
        this.showError(this.word('format'));
        this.input.focus();
        return;
      default:
        this.showError(this.word('failed'));
    }
  }

  private async resend(): Promise<void> {
    if (this.done || this.waiting()) return;
    this.say('');
    let response: Response;
    try {
      response = await post('/api/orders/resend');
    } catch (error) {
      console.error(error);
      this.showError(this.word('failed'));
      return;
    }
    const body = await bodyOf(response);
    const seconds = resendSeconds(body);

    if (response.ok && seconds !== null) {
      this.showError(null);
      this.say(this.word('resent'));
      this.startWait(seconds);
      return;
    }
    const problem = problemParts(body);
    if (problem?.code === 'shop_code_no_order') {
      this.end(this.word('noOrder'));
    } else if (problem?.code === 'shop_code_sends_used') {
      this.sendsUsed();
    } else if (problem?.code === 'shop_code_resend_wait' && seconds !== null) {
      // Another tab asked a moment ago: the server's wait is the one that counts
      this.say(this.word('wait'));
      this.startWait(seconds);
    } else {
      this.showError(this.word('failed'));
    }
  }

  // Step 27a: the order has had its three codes. Not end(): the last code may still be on its way
  // or still work for a few minutes, so the box and Confirm Order stay. "Resend code" goes, and
  // the way back to the checkout shows under them, for a shopper whose phone never gets the SMS
  private sendsUsed(): void {
    window.clearInterval(this.timer);
    part(this, '[data-resend-row]', HTMLElement).hidden = true;
    this.say('');
    this.showError(this.word('sendsUsed'));
    part(this, '[data-start-again]', HTMLElement).hidden = false;
  }

  private waiting(): boolean {
    return Date.now() < this.resendAt;
  }

  // "Resend code in 0:45", counted down from the server's number of seconds. The clock is the
  // browser's; the server checks its own clock again when the button is pressed
  private startWait(seconds: number): void {
    window.clearInterval(this.timer);
    this.resendAt = Date.now() + seconds * 1000;
    this.tick();
    if (seconds > 0) {
      this.timer = window.setInterval(() => {
        this.tick();
      }, 1000);
    }
  }

  private tick(): void {
    const left = (this.resendAt - Date.now()) / 1000;
    const button = part(this, '[data-resend]', HTMLButtonElement);
    const label = part(this, '[data-resend-wait]', HTMLElement);
    if (left <= 0) {
      window.clearInterval(this.timer);
      button.removeAttribute('aria-disabled');
      label.hidden = true;
      return;
    }
    button.setAttribute('aria-disabled', 'true');
    label.hidden = false;
    label.textContent = fillWords(this.word('resendIn'), {
      time: waitText(left, this.numbers),
    });
  }
}

customElements.define('verify-code', VerifyCode);
