import { expect, test, type Page } from '@playwright/test';

import { expectNoSideScroll } from './helpers.js';

// Step 45: a shop whose owner ticked "Show a Telegram button in the shop" (SHOP_MOCK_CHATS=on). The
// same tests in both designs. A shop with no bot is every other file: the last lines of extras.e2e.ts
// say so.
const BOT = 'https://t.me/omnivo_mock_bot';

async function expectBotLink(page: Page, place: 'main' | 'contentinfo'): Promise<void> {
  const link = page.getByRole(place).getByRole('link', { name: 'Message us on Telegram' });
  await expect(link).toHaveCount(1);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', BOT);
  await expect(link).toHaveAttribute('target', '_blank');
  // Telegram never learns which shop or product the shopper came from
  await expect(link).toHaveAttribute('rel', /noreferrer/);
}

test('the footer links to the bot', async ({ page }) => {
  await page.goto('/');
  await expectBotLink(page, 'contentinfo');
  await expectNoSideScroll(page);
});

test('a product page links to the bot beside the hotline', async ({ page }) => {
  await page.goto('/p/dano-daily-pushti-milk-1kg');
  await expectBotLink(page, 'main');
  await expectBotLink(page, 'contentinfo');
  await expectNoSideScroll(page);
});
