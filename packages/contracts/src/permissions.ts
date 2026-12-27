// সিস্টেম-জোড়া permission-এর একমাত্র তালিকা। API-র guard, DB-র catalog, UI-র matrix আর অনুবাদ —
// সবাই এখান থেকে টাইপ পায়। নতুন permission = এখানে এক লাইন + en.ts/bn.ts-এ তার লেখা (না লিখলে
// typecheck fail) + packages/db-র বিবরণ। নাম: module.resource.action (system-design §৩.১০)
export const PERMISSION_KEYS = [
  'core.user.read',
  'core.user.invite',
  'core.user.manage',
  'core.device.manage',
  'core.role.manage',
  'core.settings.manage',
  'core.branch.manage',
  'core.audit.read',
  'core.report.schedule',
  // Step 24: the workspace's plan: how much of each limit is used, and (24b) paying, changing the
  // plan and the add-ons. No template gets it: the Owner has every permission, and a plan is the
  // owner's money
  'core.billing.manage',
  'accounting.account.manage',
  'accounting.journal.read',
  'accounting.journal.create',
  'accounting.journal.post',
  'accounting.period.close',
  'accounting.report.read',
  'inventory.product.manage',
  'inventory.warehouse.manage',
  'inventory.stock.adjust',
  'inventory.stock.transfer',
  'inventory.stock.value',
  'inventory.stock.revalue',
  'inventory.report.read',
  'sales.customer.manage',
  'sales.customer.balance',
  'sales.price_list.manage',
  'sales.quotation.manage',
  'sales.order.manage',
  'sales.delivery.manage',
  'sales.invoice.manage',
  'sales.receipt.manage',
  'sales.credit.override',
  // Cost floor: confirm an order or post an invoice with a line below its buying price (plus the
  // lowest margin). Apart from the POS's pos.sale.below_cost; no template has it either.
  'sales.cost.override',
  'sales.return.manage',
  'sales.credit_note.manage',
  'sales.refund.manage',
  'sales.report.read',
  'purchase.supplier.manage',
  'purchase.supplier.balance',
  'purchase.requisition.manage',
  'purchase.order.manage',
  'purchase.receipt.manage',
  'purchase.bill.manage',
  'purchase.payment.manage',
  'purchase.return.manage',
  'purchase.debit_note.manage',
  'purchase.refund.manage',
  'purchase.report.read',
  'pos.sale.create',
  'pos.price.override',
  // Selling a line at the POS for less than what it cost (the average cost). Apart from
  // pos.price.override: a manager may give more than the register's discount and still not sell
  // at a loss. No template has it; the Owner has every permission.
  'pos.sale.below_cost',
  'pos.register.manage',
  'pos.shift.manage',
  'pos.return.create',
  // Step 26g: everything in the Storefront menu, from the settings and the launch to the listings
  'storefront.manage',
  // Step 27a: the shop's orders, apart from running the shop (decision 11). A packer reads them and
  // moves them on without changing the shop's prices, and an order holds a phone and an address
  'storefront.order.read',
  'storefront.order.manage',
  // Step 28c (decision 9): the couriers' payouts. Apart from running the shop and from moving its
  // orders: a payout moves the courier's money into the bank, so it is the accountant's
  'storefront.payout.manage',
  // Step 44a: the chat inbox. read: what customers wrote. reply: answer, take and close
  'storefront.chat.read',
  'storefront.chat.reply',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

// me.permissions আর role.permissions তারে z.string() (নতুন সার্ভারের নতুন key পুরনো অফলাইন ক্লায়েন্টে
// parse ভাঙে না) — UI এই guard দিয়ে চেনা key-তে নামায়, cast ছাড়া
export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_KEYS.some((key) => key === value);
}

// matrix-এর সারি কোন দলে: key-র মাঝের অংশ (resource) দিয়ে না, হাতে বাছা — "Team" দলে user আর role
// দুটোই থাকে, কারণ মানুষ দুটোকে একই কাজ ভাবে। Record<PermissionKey, …>: নতুন key দল ছাড়া থাকতে পারে না
export const PERMISSION_GROUPS = [
  'team',
  'workspace',
  'accounting',
  'inventory',
  'sales',
  'purchase',
  'pos',
  'storefront',
] as const;
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number];

export const PERMISSION_GROUP_OF = {
  'core.user.read': 'team',
  'core.user.invite': 'team',
  'core.user.manage': 'team',
  'core.device.manage': 'team',
  'core.role.manage': 'team',
  'core.settings.manage': 'workspace',
  'core.branch.manage': 'workspace',
  'core.audit.read': 'workspace',
  'core.report.schedule': 'workspace',
  'core.billing.manage': 'workspace',
  'accounting.account.manage': 'accounting',
  'accounting.journal.read': 'accounting',
  'accounting.journal.create': 'accounting',
  'accounting.journal.post': 'accounting',
  'accounting.period.close': 'accounting',
  'accounting.report.read': 'accounting',
  'inventory.product.manage': 'inventory',
  'inventory.warehouse.manage': 'inventory',
  'inventory.stock.adjust': 'inventory',
  'inventory.stock.transfer': 'inventory',
  'inventory.stock.value': 'inventory',
  'inventory.stock.revalue': 'inventory',
  'inventory.report.read': 'inventory',
  'sales.customer.manage': 'sales',
  'sales.customer.balance': 'sales',
  'sales.price_list.manage': 'sales',
  'sales.quotation.manage': 'sales',
  'sales.order.manage': 'sales',
  'sales.delivery.manage': 'sales',
  'sales.invoice.manage': 'sales',
  'sales.receipt.manage': 'sales',
  'sales.credit.override': 'sales',
  'sales.cost.override': 'sales',
  'sales.return.manage': 'sales',
  'sales.credit_note.manage': 'sales',
  'sales.refund.manage': 'sales',
  'sales.report.read': 'sales',
  'purchase.supplier.manage': 'purchase',
  'purchase.supplier.balance': 'purchase',
  'purchase.requisition.manage': 'purchase',
  'purchase.order.manage': 'purchase',
  'purchase.receipt.manage': 'purchase',
  'purchase.bill.manage': 'purchase',
  'purchase.payment.manage': 'purchase',
  'purchase.return.manage': 'purchase',
  'purchase.debit_note.manage': 'purchase',
  'purchase.refund.manage': 'purchase',
  'purchase.report.read': 'purchase',
  'pos.sale.create': 'pos',
  'pos.price.override': 'pos',
  'pos.sale.below_cost': 'pos',
  'pos.register.manage': 'pos',
  'pos.shift.manage': 'pos',
  'pos.return.create': 'pos',
  'storefront.manage': 'storefront',
  'storefront.order.read': 'storefront',
  'storefront.order.manage': 'storefront',
  'storefront.payout.manage': 'storefront',
  'storefront.chat.read': 'storefront',
  'storefront.chat.reply': 'storefront',
} as const satisfies Record<PermissionKey, PermissionGroup>;
