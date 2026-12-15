import { expect, test } from '@playwright/test';

// Step 29a: the Classic guard (docs/step-29-storefront-designs.en.md → 7.7). Screenshots of the
// Classic shop's main pages, compared with the ones taken before step 29's work began, so a change
// that was meant for another design and moved one pixel of nirvorshop's shop is found before it
// ships. Run by hand with `pnpm --filter @omnivo/shop test:guard`, never in CI: fonts render
// differently on macOS, Windows and Linux, so a picture taken on one never matches another. The
// pictures stay on the machine that took them (.gitignore).
//
// First, on a commit before the change: `pnpm --filter @omnivo/shop test:guard --update-snapshots`.
// Then after the change: `pnpm --filter @omnivo/shop test:guard`.

const PAGES = [
  { name: 'home', path: '/' },
  { name: 'category', path: '/c/cosmetics' },
  { name: 'all', path: '/c/all?sort=price_asc' },
  { name: 'search', path: '/search?q=neem' },
  { name: 'product', path: '/p/himalaya-purifying-neem-face-wash-50ml' },
  { name: 'checkout', path: '/checkout' },
  { name: 'track', path: '/track' },
  { name: 'text-page', path: '/pages/terms' },
  { name: 'not-found', path: '/no-such-page' },
] as const;

for (const { name, path } of PAGES) {
  test(`Classic ${name} looks as it did`, async ({ page }) => {
    // On a phone the lists load by themselves near the button (LoadMore.astro). A full-page
    // screenshot would set that off, or not, from run to run. Without the observer the page keeps
    // the button alone, so every picture shows the same cards
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'IntersectionObserver');
    });
    await page.goto(path);
    // Fonts and photos first: a screenshot taken before them is a different picture every time. A
    // card photo below the fold is `loading="lazy"`, and a full-page screenshot that scrolls past it
    // catches it half decoded (a few dozen pixels inside the photo, on a different page each run).
    // So every photo loads now, and the picture waits until each one is decoded
    await page.evaluate(async () => {
      await document.fonts.ready;
      const photos = Array.from(document.images);
      for (const photo of photos) photo.loading = 'eager';
      await Promise.all(photos.map((photo) => photo.decode().catch(() => undefined)));
    });
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      // A countdown or a "Placed 2 minutes ago" moves on every run
      mask: [page.locator('sale-countdown, time')],
      animations: 'disabled',
      // Chromium scales a downsized photo a little differently from run to run: the same commit
      // compared with its own pictures differs by 27–36 pixels inside one or two card photos. A
      // real change (a card, a gap or a word moved by 1px) changes thousands, so 100 hides nothing
      maxDiffPixels: 100,
    });
  });
}
