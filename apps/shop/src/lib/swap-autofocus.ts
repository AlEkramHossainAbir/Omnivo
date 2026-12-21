// Step 38: a browser honours `autofocus` only on a full page load. Astro's router swaps the new
// page in and never looks at it, so an error line or a box marked `autofocus` (the /track refusal,
// the first box to fix) got no focus after a form's POST under the router, and a screen reader
// did not read it first. After each swap this gives the focus to the first such element, as a
// page load would. The first load is the browser's own: `swapped` is false then
export function startSwapAutofocus(): void {
  let swapped = false;
  document.addEventListener('astro:after-swap', () => {
    swapped = true;
  });
  // page-load, not after-swap: it comes after the router has put back the focus of a persisted
  // element (the header's search box), so ours is the last word
  document.addEventListener('astro:page-load', () => {
    if (!swapped) return;
    swapped = false;
    document.querySelector<HTMLElement>('[autofocus]')?.focus();
  });
}
