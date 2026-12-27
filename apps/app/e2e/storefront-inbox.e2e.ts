import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
} from './helpers.js';

// Step 44a: the Telegram card on Shop settings and the Inbox. Connecting a bot in the mock brings
// three waiting customers (mocks/storefront-chat-data.ts)

const TOKEN = '123456789:AAEhBOweik6ad9r_QXMENQjcrGbqCr4K-bc';

function card(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Telegram', exact: true }) });
}

async function connect(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop settings');
  await card(page).getByLabel('Bot token').fill(TOKEN);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await toastShown(page, '@rahman_fashion_bot is connected');
}

test('a bad token says what is wrong, and a good one connects the bot', async ({ page }) => {
  await page.goto('/');
  await waitForCopy(page);
  await openFromNav(page, 'Shop settings');
  await expect(card(page).getByText('Not connected')).toBeVisible();
  const token = card(page).getByLabel('Bot token');
  await token.fill('123456789');
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText(/does not look like a bot token/)).toBeVisible();
  await token.fill(`40100000${TOKEN.slice(9)}`);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText(/Telegram does not know this token/)).toBeVisible();
  await token.fill(TOKEN);
  await card(page).getByRole('button', { name: 'Connect bot' }).click();
  await expect(card(page).getByText('Connected', { exact: true })).toBeVisible();
  // The token never comes back
  await expect(card(page).getByLabel('Bot token')).toHaveCount(0);
  await expect(card(page).getByRole('link', { name: 't.me/rahman_fashion_bot' })).toBeVisible();
});

test('a member reads a chat, answers it, and it leaves Waiting', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  const waiting = page.getByRole('list', { name: 'Waiting' });
  await expect(waiting.getByRole('listitem')).toHaveCount(3);
  // The longest wait first
  await expect(waiting.getByRole('listitem').first()).toContainText('Farhana Akter');
  await waiting.getByRole('link', { name: /Farhana Akter/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with Farhana Akter' });
  await expect(chat.getByText('And how much is delivery to Sylhet?')).toBeVisible();
  const box = chat.getByRole('textbox', { name: 'Your answer' });
  await box.fill('Yes, XL is in stock.');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText('Yes, XL is in stock.')).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(chat.getByText('Sent', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(chat.getByText('Answered')).toBeVisible();
  await expectNoSideScroll(page);
});

test('a reply that may have arrived is sent again only by hand', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  await page.getByRole('link', { name: /Rakib Hasan/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with Rakib Hasan' });
  await expect(chat.getByText('Voice message')).toBeVisible();
  await chat.getByRole('textbox', { name: 'Your answer' }).fill('fake: unsure');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText(/the customer may have it already/)).toBeVisible();
  await chat.getByRole('button', { name: 'Send again' }).click();
  await expect(chat.getByText('Sent', { exact: true })).toBeVisible({ timeout: 10_000 });
});

test('a closed chat moves to Closed, and a blocked one has no box', async ({ page }) => {
  await connect(page);
  await openFromNav(page, 'Inbox');
  await page.getByRole('link', { name: /সুমাইয়া ইসলাম/ }).click();
  const chat = page.getByRole('region', { name: 'Conversation with সুমাইয়া ইসলাম' });
  await chat.getByRole('textbox', { name: 'Your answer' }).fill('fake: blocked');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(chat.getByText(/You can answer again once they write/)).toBeVisible();
  await expect(chat.getByRole('textbox')).toHaveCount(0);
  await chat.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(chat.getByRole('button', { name: 'Open again' })).toBeVisible();
  // The menu's link, not page.goto: a reload starts the mock again, with no bot
  await openFromNav(page, 'Inbox');
  await page.getByRole('radio', { name: 'Closed' }).check({ force: true });
  await expect(page.getByRole('list', { name: 'Closed' }).getByRole('listitem')).toHaveCount(1);
});

test('the bot is disconnected from its card, and the audit log says it in its own words', async ({
  page,
}) => {
  await connect(page);
  await card(page).getByRole('button', { name: 'Disconnect' }).click();
  const dialog = page.getByRole('dialog', { name: 'Disconnect @rahman_fashion_bot?' });
  await dialog.getByRole('button', { name: 'Disconnect' }).click();
  await toastShown(page, 'The bot is disconnected');
  await expect(dialog).toHaveCount(0);
  await expect(card(page).getByText('Not connected')).toBeVisible();
  await expect(card(page).getByLabel('Bot token')).toBeVisible();
  await openFromNav(page, 'Audit log');
  await expect(page.getByText('Bot: — → @rahman_fashion_bot')).toBeVisible();
  await expect(page.getByText('App: — → telegram')).toBeVisible();
  await expect(page.getByText('How it books')).toHaveCount(0);
});

// Found on the demo: the greeting was changed on a laptop, and the phone's open page could not
// disconnect the bot, however often it was pressed
test('a page opened before a change made elsewhere still disconnects the bot', async ({ page }) => {
  await connect(page);
  await card(page).getByRole('button', { name: 'Disconnect' }).click();
  const dialog = page.getByRole('dialog', { name: 'Disconnect @rahman_fashion_bot?' });
  await expect(dialog).toBeVisible();
  // The other device's save, with this page's own next request to the card
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes('/storefront/chat-channel')) return send(input, init);
      window.fetch = send;
      const at = url.replace(/chat-channel.*$/, 'chat-channel');
      const headers = new Headers(init?.headers);
      headers.set('content-type', 'application/json');
      const card = (await (await send(at, { headers })).json()) as {
        channel: { id: string; version: number };
      };
      const saved = await send(`${at}/${card.channel.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ greeting: 'From the laptop', version: card.channel.version }),
      });
      document.title = `saved ${String(saved.status)}`;
      return send(input, init);
    };
  });
  await dialog.getByRole('button', { name: 'Disconnect' }).click();
  await toastShown(page, 'The bot is disconnected');
  await expect(page).toHaveTitle('saved 200');
  await expect(card(page).getByText('Not connected')).toBeVisible();
});

test('a bot token typed into the greeting is refused', async ({ page }) => {
  await connect(page);
  await card(page).getByLabel('Greeting').fill(`Welcome! ${TOKEN}`);
  await card(page).getByRole('button', { name: 'Save greeting' }).click();
  await expect(card(page).getByText(/This is a bot token/)).toBeVisible();
});
