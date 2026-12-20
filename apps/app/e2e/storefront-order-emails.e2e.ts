import { expect, openFromNav, test, toastShown } from './helpers.js';

// Step 37 (M2): a member turns the emails for new orders off and on, on the Shop orders page
test.use({ shopOrders: true });

test('a member turns the emails for new shop orders off and on', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Shop orders');
  const box = page.getByRole('checkbox', { name: 'Email me when a new order comes in' });
  await expect(box).toBeChecked();

  await box.click();
  await toastShown(page, 'You will get no more emails for new orders');
  await expect(box).not.toBeChecked();

  await box.click();
  await toastShown(page, 'New orders will be emailed to you');
  await expect(box).toBeChecked();
});
