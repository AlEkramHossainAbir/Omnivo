import { INDUSTRIES, SETUP_STATUSES } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';

export const tenants = pgTable(
  'tenants',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    deletedAt: baseColumns().deletedAt,
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    // Picked once in the onboarding wizard; NULL until then. It chooses the starting template.
    industry: text('industry', { enum: INDUSTRIES }),
    // The tenant lifecycle's first stage (system-design §4.7). Here, not in tenant_settings:
    // settings is the company profile the owner edits; this is state the system moves forward.
    setupStatus: text('setup_status', { enum: SETUP_STATUSES }).notNull().default('pending'),
    // Step 41 (U2): the last time anyone used this workspace: a sign-in, a switch or a token
    // refresh (AuthService.reissue). Written at most once an hour (workspace-activity.ts), so it
    // may be up to an hour old. NOT NULL with a default: a new workspace starts "used now", and
    // the cleanup job never has to guess what NULL means. updated_at is not moved with it
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('tenants_slug_idx').on(table.slug),
    // The cleanup job and the console's Cleanup page ask "last used before …" every hour
    index('tenants_last_active_idx')
      .on(table.lastActiveAt)
      .where(sql`${table.deletedAt} IS NULL`),
  ],
);
