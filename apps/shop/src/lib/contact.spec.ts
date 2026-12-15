import type { ShopAccount } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { checkoutContacts } from './contact';

const ZONES = [{ id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' }];
const HOME = {
  id: '019a0000-0000-7000-8000-000000000001',
  name: 'Farhana Rahman',
  phone: '01812345678',
  address: 'House 7, Road 2, Dhanmondi',
  zoneId: 'inside_dhaka',
  isDefault: true,
};
const ACCOUNT: ShopAccount = {
  email: 'farhana@example.com',
  name: 'Farhana',
  phone: null,
  marketing: false,
  addresses: [HOME],
};

describe('what the checkout starts with', () => {
  it('is nothing for a guest, or for an account that knows nothing yet', () => {
    expect(checkoutContacts(null, ZONES)).toEqual([]);
    expect(checkoutContacts({ ...ACCOUNT, name: null, addresses: [] }, ZONES)).toEqual([]);
  });

  it('is the saved addresses, the default first', () => {
    expect(checkoutContacts(ACCOUNT, ZONES)).toMatchObject([
      { id: HOME.id, label: 'Farhana Rahman · House 7, Road 2, Dhanmondi', zoneId: 'inside_dhaka' },
    ]);
  });

  it('asks for the area again when the shop no longer has it', () => {
    const moved = { ...ACCOUNT, addresses: [{ ...HOME, zoneId: 'gone' }] };
    expect(checkoutContacts(moved, ZONES)[0]?.zoneId).toBe('');
  });

  it('is the name alone while no address is saved', () => {
    expect(checkoutContacts({ ...ACCOUNT, addresses: [] }, ZONES)).toEqual([
      { id: '', label: '', name: 'Farhana', phone: '', address: '', zoneId: '' },
    ]);
  });
});
