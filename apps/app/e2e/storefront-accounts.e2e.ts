import { expect, expectNoSideScroll, openFromNav, test, toastShown } from './helpers.js';

// Step 35a: the switch that lets shoppers make an account (Shop settings → Customer accounts). Off
// until the owner ticks it; what the shop then shows is in apps/shop/e2e/accounts/.
test.use({ shopOrders: true });

test('the owner turns customer accounts on', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Shop settings');
  const box = page.getByRole('checkbox', { name: 'Let shoppers make an account' });
  await expect(box).not.toBeChecked();
  await box.check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Shop settings saved');
  await expect(box).toBeChecked();
  await expectNoSideScroll(page);
  // Saved, not only ticked: another page and back
  await openFromNav(page, 'Shop pages');
  await openFromNav(page, 'Shop settings');
  await expect(box).toBeChecked();
});
