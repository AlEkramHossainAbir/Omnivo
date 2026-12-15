// The header's search box shows products while the shopper types. Shared by both designs' headers:
// each draws the form with an empty panel (data-search-panel) and a line for screen readers
// (data-search-status), and calls this once per form. The rows come as HTML from the partial
// /search/suggest (components/SearchSuggestions.astro), so no words and no money rules are here.
//
// Without this script, or when a request fails, the form is what it was: Enter opens /search.

// One letter matches half the shop and is never a real search
const MIN_CHARACTERS = 2;
// Long enough that a word typed at a normal speed is one request or two, not one per letter
const WAIT_MS = 250;

// `signal` takes every listener away: Bento's header is disconnected and connected again on every
// page change. Classic loads a new page each time, so it passes none
export function startSearchSuggestions(form: HTMLFormElement, signal?: AbortSignal): void {
  const input = form.querySelector<HTMLInputElement>('input[type="search"]');
  const panel = form.querySelector<HTMLElement>('[data-search-panel]');
  const status = form.querySelector<HTMLElement>('[data-search-status]');
  if (!input || !panel || !status) return;
  // No `signal: undefined`: the option's type takes a signal or no key at all
  const options: AddEventListenerOptions = signal ? { signal } : {};

  let timer = 0;
  let request: AbortController | null = null;
  // The words the panel's rows are for, so opening it again needs no new request
  let loaded = '';

  const typed = (): string => input.value.trim().replace(/\s+/gu, ' ');

  // Drops the waiting request too. Without it a slow answer for "ne" could land after the one for
  // "neem" and replace it, or open the panel again after the shopper shut it
  const cancel = (): void => {
    window.clearTimeout(timer);
    request?.abort();
    request = null;
  };
  const close = (): void => {
    cancel();
    panel.hidden = true;
    status.textContent = '';
  };
  const show = (): void => {
    panel.hidden = false;
    // The count, in the shop's language, as the partial wrote it
    status.textContent =
      panel.querySelector<HTMLElement>('[data-suggest-count]')?.dataset.suggestCount ?? '';
  };

  const load = async (words: string): Promise<void> => {
    const current = new AbortController();
    request = current;
    try {
      const response = await fetch(`/search/suggest?q=${encodeURIComponent(words)}`, {
        signal: current.signal,
      });
      // 204: the server found no words in it. Anything else is an error page, never for the panel
      const html = response.status === 200 ? await response.text() : null;
      if (current.signal.aborted) return;
      if (html === null) {
        close();
        return;
      }
      panel.innerHTML = html;
      panel.scrollTop = 0;
      loaded = words;
      show();
    } catch {
      // Offline, or a newer request took this one's place (then the panel is that one's)
      if (!current.signal.aborted) close();
    }
  };

  const ask = (wait: number): void => {
    cancel();
    const words = typed();
    if (Array.from(words).length < MIN_CHARACTERS) {
      close();
      return;
    }
    if (words === loaded) {
      show();
      return;
    }
    // The old rows stay until the new ones come, so the panel does not blink on every letter
    timer = window.setTimeout(() => void load(words), wait);
  };

  // No check of event.isComposing: Android's keyboards compose English words too, so skipping those
  // events would leave a phone with no suggestions until the word is finished
  input.addEventListener(
    'input',
    () => {
      ask(WAIT_MS);
    },
    options,
  );
  // A click in the box opens the panel again after Escape or a click outside
  input.addEventListener(
    'click',
    () => {
      if (panel.hidden) ask(0);
    },
    options,
  );

  form.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        if (panel.hidden) {
          // A request on its way must not open the panel after Escape shut the phone's search
          cancel();
          return;
        }
        // Only the panel: the words stay (the browser would clear the box), and the phone's search
        // row stays open (the header shuts it on an Escape that reaches it)
        event.preventDefault();
        event.stopPropagation();
        input.focus();
        close();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      if (panel.hidden) {
        if (event.key === 'ArrowDown') ask(0);
        return;
      }
      // The box, then the links, one after the other. Tab walks them too: they are plain links
      const links = [...panel.querySelectorAll<HTMLAnchorElement>('a[href]')];
      const at = links.findIndex((link) => link === document.activeElement);
      const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
      if (at === -1 && event.key === 'ArrowUp') return;
      event.preventDefault();
      if (next < 0) input.focus();
      else links[next]?.focus();
    },
    options,
  );

  form.addEventListener('submit', close, options);
  // The focus moved to something outside (Tab). relatedTarget is null when a link is pressed in
  // Safari, which does not focus links: shutting the panel then would lose the click
  form.addEventListener(
    'focusout',
    (event) => {
      if (event.relatedTarget instanceof Node && !form.contains(event.relatedTarget)) close();
    },
    options,
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Node && !form.contains(event.target)) close();
    },
    options,
  );

  // A page change. Bento's header stays on the new page, and the browser may keep Classic's page
  // for Back: neither may show the old panel
  document.addEventListener('astro:after-swap', close, options);
  window.addEventListener('pagehide', close, options);
  signal?.addEventListener('abort', close, { once: true });
}
