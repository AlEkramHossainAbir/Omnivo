import { expect, test } from '@playwright/test';

// Step 29d.8: a Classic shop has none of 29d's shopper extras (the guide's § 10), and must not get
// any of them by asking. A file of its own, so the Classic files from 26e stay as they were.

test('a Classic shop has no saved items page and no hearts', async ({ page, request }) => {
  const response = await page.goto('/saved');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  await page.goto('/c/all');
  await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Saved items/ })).toHaveCount(0);

  const cards = await request.post('/saved/cards', {
    data: { ids: ['any'] },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(cards.status()).toBe(404);
});

test('a Classic shop has no language switch, and the language route sets nothing', async ({
  page,
  request,
}) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: /^Read this shop in/ })).toHaveCount(0);

  // A form posted by hand: back to the page, with no cookie (the shop has no switch)
  const answer = await request.post('/api/language', {
    form: { language: 'bn', back: '/c/all' },
    headers: { Origin: new URL(page.url()).origin },
    maxRedirects: 0,
  });
  expect(answer.status()).toBe(303);
  expect(answer.headers().location).toBe('/c/all');
  expect(answer.headers()['set-cookie']).toBeUndefined();
});

// Step 35a: accounts are off until the owner turns them on, and then nothing of them is in the shop
test('a shop without accounts has no account button and no account page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Account' })).toHaveCount(0);
  for (const path of ['/account', '/account/sign-in', '/account/orders/W-000123']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

// Step 45: the button is off until the owner ticks it
test('a shop without a bot has no Telegram link', async ({ page }) => {
  for (const path of ['/', '/p/dano-daily-pushti-milk-1kg']) {
    await page.goto(path);
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Message us on Telegram' })).toHaveCount(0);
  }
});
