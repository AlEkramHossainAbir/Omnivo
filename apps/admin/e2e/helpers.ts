import type { StaffRole } from '@omnivo/contracts';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

import {
  MOCK_OTHER_PUBLISHER_KEY,
  MOCK_SIGNED_IN_KEY,
  STAFF,
  STAFF_BY_ROLE,
} from '../src/mocks/fixtures.js';

export { expect };

// The key that says the fixture has filled this tab's storage once. An init script runs again on
// every load of the tab: without it, a sign-out followed by a reload would sign the test back in
const SEEDED_KEY = 'omnivo.admin.mock.seeded';

// Step 23b.8: every test imports `test` from here. A test starts signed in as a super admin
// (Nusrat), as if her refresh cookie were in the browser: the console's first refresh then opens
// her console, and only the sign-in tests type a password. A test of another role says
// test.use({ signedInAs: 'support' }); a sign-in test says test.use({ signedInAs: null }).
//
// The mock's data starts again on every page load (its handlers live in the page), so a test moves
// between pages by clicking (openFromNav), never with page.goto, once it has changed something.
export const test = base.extend<{
  signedInAs: StaffRole | null;
  otherPublisher: boolean;
}>({
  signedInAs: ['super_admin', { option: true }],
  // Tanvir publishes a moment before this test does (fixtures.ts → MOCK_OTHER_PUBLISHER_KEY)
  otherPublisher: [false, { option: true }],
  // `provide`, not Playwright's usual `use`: the React hooks lint rule reads `use(…)` as a hook
  page: async ({ page, signedInAs, otherPublisher }, provide) => {
    const entries: [string, string][] = [];
    if (signedInAs !== null) entries.push([MOCK_SIGNED_IN_KEY, staffId(STAFF_BY_ROLE[signedInAs])]);
    if (otherPublisher) entries.push([MOCK_OTHER_PUBLISHER_KEY, '1']);
    await page.addInitScript(
      ({ seeded, values }) => {
        if (sessionStorage.getItem(seeded) !== null) return;
        sessionStorage.setItem(seeded, '1');
        for (const [key, value] of values) sessionStorage.setItem(key, value);
      },
      { seeded: SEEDED_KEY, values: entries },
    );
    await provide(page);
  },
});

export function staffId(email: string): string {
  const person = STAFF.find((member) => member.email === email);
  if (person === undefined) throw new Error(`${email} is not on the mock team (fixtures.ts)`);
  return person.userId;
}

// The sidebar's link, then the page's own title. On a phone the links are one row that scrolls
// sideways; Playwright scrolls to the link itself. The title is the link's words on every page but
// one (Your account), so a test passes its own when they differ
export async function openFromNav(page: Page, link: string, title = link): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Admin console' })
    .getByRole('link', { name: link })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

// A table's row on a desktop, its card on a phone (role="button" when the row opens something)
export function listItem(page: Page, name: string | RegExp): Locator {
  return page.getByRole('row', { name }).or(page.getByRole('button', { name }));
}

// A row of a list nothing opens (the team, the audit log): a row on a desktop, a plain <li> on a
// phone. A list item takes no name from its text (ARIA), so it is found by its text
export function readOnlyItem(page: Page, text: string | RegExp): Locator {
  return page.getByRole('row').or(page.getByRole('listitem')).filter({ hasText: text });
}

// The page never scrolls sideways (CLAUDE.md → Page gutters): a wide table scrolls in its own box
export async function expectNoSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

// A toast, then wait for it to close: on a phone it sits over the buttons at the bottom, and it
// stays while the pointer rests on it, so the pointer moves away first
export async function toastShown(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text)).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.getByText(text)).toBeHidden({ timeout: 10_000 });
}
