import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

import type { PreviewWord } from './fake-api.js';

// Like the shop's: the page never scrolls sideways at any width. A block that is too wide shows up
// as the page being wider than the screen
export async function expectNoSideScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra, 'the page is wider than the screen').toBe(0);
}

// A preview link's "#" part, as the console makes it: a token of its own for every test. The
// fake API answers by the first word (fake-api.ts); the random rest keeps two tests, and a retry,
// from ever sharing a token. Longer than planPreviewTokenSchema's 20 characters, so the website's
// server asks the API instead of calling the link ended by itself
export function previewHash(word: PreviewWord): string {
  return `#${word}-${randomUUID()}`;
}
