import type { ShopCodCheck, ShopOrderConfirmed } from '@omnivo/contracts';

import { ORDER_CONFIRMED_EVENT, type OrderConfirmedEvent } from './order-events';
import { spacedPhone } from './phone';

// Step 29c.7: the "Order confirmed" dialog's element, moved out of components/OrderConfirmedDialog.astro
// (step 26c) so Classic's dialog and Bento's (designs/bento/OrderConfirmedDialog.astro) share it.
// Each design draws its own markup with the same data-* hooks (a <dialog>, [data-close], [data-text],
// [data-details], [data-continue]) and defines its own tag with this function. Only one thing
// differs: how the dialog leaves for the home page. Classic loads it (no router on its pages); Bento
// swaps it in with the router's navigate(). Passed in, so Classic's pages never carry the router's
// code for a call they would not use.

// The markup is in the same file as the tag's definition: a missing part is a bug to see at once
// Step 29c.7: the element's type is passed and checked, so a part is never assumed to be what it is
// not (a .ts file is linted more strictly than an .astro <script>, which allowed a bare <T>)
function part<T extends Element>(
  root: ParentNode,
  selector: string,
  type: abstract new () => T,
): T {
  const element = root.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`order confirmed dialog: ${selector} is missing`);
  return element;
}

// Step 34a: the dialog's title and the two parts of its sentence, the phone between them, by how
// the order was checked. Each design writes its own words into [data-sentences]
export interface ConfirmedSentence {
  title: string;
  before: string;
  after: string;
}
export type ConfirmedSentences = Record<ShopCodCheck, ConfirmedSentence>;

export function defineOrderConfirmed(tag: string, goHome: (href: string) => void): void {
  class OrderConfirmed extends HTMLElement {
    // Set when one of the two links is pressed: the link leaves the page itself, so the dialog's
    // close (which a router swap may or may not cause) must not start a second navigation, or send
    // a shopper who asked for the order's details home instead
    private leaving = false;

    private readonly onConfirmed = (event: OrderConfirmedEvent): void => {
      this.open(event.detail);
    };

    connectedCallback(): void {
      document.addEventListener(ORDER_CONFIRMED_EVENT, this.onConfirmed);
      const dialog = part(this, 'dialog', HTMLDialogElement);

      part(this, '[data-close]', HTMLElement).addEventListener('click', () => {
        dialog.close();
      });
      // A click on the dim backdrop lands on the <dialog> itself (see the cart drawer)
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
      for (const link of [
        part(this, '[data-details]', HTMLElement),
        part(this, '[data-continue]', HTMLElement),
      ]) {
        link.addEventListener('click', () => {
          this.leaving = true;
        });
      }
      // CLAUDE.md: closing it any way is "Continue shopping". The cart is already empty and the
      // page behind is an order that is done, so there is nothing to go back to. "Continue
      // shopping" is a link to "/" as well, for a page whose script did not run
      dialog.addEventListener('close', () => {
        if (!this.leaving) goHome('/');
      });
    }

    // The document listener goes with the element: after a router swap the old page's dialog must
    // not open over the new page
    disconnectedCallback(): void {
      document.removeEventListener(ORDER_CONFIRMED_EVENT, this.onConfirmed);
    }

    private open(order: ShopOrderConfirmed): void {
      const dialog = part(this, 'dialog', HTMLDialogElement);
      if (dialog.open) return;
      const text = part(this, '[data-text]', HTMLElement);
      const phone = document.createElement('span');
      // Each design says how the number looks (Classic: 500 in `body`; Bento: bold in `ink`).
      // nowrap is in both: "01786 120356" stays on one line
      phone.className = text.dataset.phoneClass ?? '';
      phone.textContent = spacedPhone(order.phone);
      // Our own attribute, written by the dialog's markup with `satisfies ConfirmedSentences`
      const sentences = JSON.parse(text.dataset.sentences ?? '{}') as ConfirmedSentences;
      const sentence = sentences[order.codCheck];
      part(this, '[data-title]', HTMLElement).textContent = sentence.title;
      // Text nodes, never innerHTML: the words and the phone are text, whatever they hold
      text.replaceChildren(sentence.before, phone, sentence.after);
      // encodeURIComponent: the number comes from the server, but a link is built from it
      part(this, '[data-details]', HTMLAnchorElement).href =
        `/order/${encodeURIComponent(order.orderNo)}`;
      dialog.showModal();
      // CLAUDE.md: "Continue shopping" has the focus. showModal() would give it to the first
      // button (the close X), so it is moved here
      part(this, '[data-continue]', HTMLAnchorElement).focus();
    }
  }

  customElements.define(tag, OrderConfirmed);
}
