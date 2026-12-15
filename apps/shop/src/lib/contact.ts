import type { ShopAccount, ShopAccountAddress, ShopDeliveryZone } from '@omnivo/contracts';

// Step 35a: what the checkout starts with for a signed-in shopper. Every box can still be changed:
// an order goes with what is in the boxes, never with what the account says.
export interface CheckoutContact {
  // The saved address's id, or '' for a name and phone without one
  id: string;
  // In the select: "Farhana Rahman · House 12, Road 5"
  label: string;
  name: string;
  phone: string;
  address: string;
  // '' when the shop no longer has the area it was saved with: the shopper picks again
  zoneId: string;
}

function contactOf(
  { id, name, phone, address, zoneId }: ShopAccountAddress,
  zones: readonly ShopDeliveryZone[],
): CheckoutContact {
  return {
    id,
    label: `${name} · ${address}`,
    name,
    phone,
    address,
    zoneId: zones.some((zone) => zone.id === zoneId) ? zoneId : '',
  };
}

// The first one fills the form (the account's addresses start with the default). None for a guest
export function checkoutContacts(
  account: ShopAccount | null,
  zones: readonly ShopDeliveryZone[],
): CheckoutContact[] {
  if (account === null) return [];
  if (account.addresses.length > 0) return account.addresses.map((one) => contactOf(one, zones));
  if (account.name === null && account.phone === null) return [];
  const { name, phone } = account;
  return [{ id: '', label: '', name: name ?? '', phone: phone ?? '', address: '', zoneId: '' }];
}
