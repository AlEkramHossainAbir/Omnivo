import { boolean, pgTable, uuid, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { tenants } from './tenants.js';
import { users } from './users.js';

export const memberships = pgTable(
  'memberships',
  {
    ...baseColumns(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    // Step 37 (M2): an email for each new shop order. Only read when the person may also read the
    // orders (an owner, or storefront.order.read), so it can stay true for a member without that
    // permission. On the membership, not on users: the same person may want the emails of one
    // workspace and not of another
    shopOrderEmails: boolean('shop_order_emails').notNull().default(true),
  },
  (table) => [
    uniqueIndex('memberships_tenant_user_idx').on(table.tenantId, table.userId),
    // membership_roles-এর composite FK-এর target
    uniqueIndex('memberships_tenant_id_idx').on(table.tenantId, table.id),
    // লগইনে "এই ইউজার কোন কোন টেন্যান্টে আছে" — ইচ্ছাকৃতভাবে cross-tenant lookup, তাই tenant_id দিয়ে শুরু না
    index('memberships_user_idx').on(table.userId),
  ],
);
