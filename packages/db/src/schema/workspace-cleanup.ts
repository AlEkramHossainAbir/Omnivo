import { WORKSPACE_NOTICE_CLOSE_REASONS } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { baseColumns } from '../base-columns.js';
import { tenants } from './tenants.js';

// Step 41 (U5, U6): one row per warning email before an unused workspace is deleted. The
// platform's table: omnivo_app has no right on it (0126), so a workspace's own code can never
// write that it was warned, or close a warning. tenant_id with a key to tenants, so 31b's delete
// finds it in the catalog and its rows go with the workspace; the audit log is the record after.
export const workspaceDeletionNotices = pgTable(
  'workspace_deletion_notices',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // The use the 90 days counted from, as it was when the warning went. The email names its day
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull(),
    warnedAt: timestamp('warned_at', { withTimezone: true }).notNull().defaultNow(),
    // warned_at + 7 days. The email's day is this moment in the workspace's time zone
    deletesAt: timestamp('deletes_at', { withTimezone: true }).notNull(),
    // NULL while the warning is open. Closed once, never opened again (a trigger in 0126)
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedReason: text('closed_reason', { enum: WORKSPACE_NOTICE_CLOSE_REASONS }),
  },
  (table) => [
    // At most one open warning per workspace. The job inserts with ON CONFLICT DO NOTHING, so two
    // runs at the same moment (or a run again after a crash) never send the email twice
    uniqueIndex('workspace_deletion_notices_open_idx')
      .on(table.tenantId)
      .where(sql`${table.closedAt} IS NULL`),
    index('workspace_deletion_notices_tenant_idx').on(table.tenantId, table.warnedAt),
    check(
      'workspace_deletion_notices_closed_check',
      sql`(${table.closedAt} IS NULL) = (${table.closedReason} IS NULL)`,
    ),
    check(
      'workspace_deletion_notices_dates_check',
      sql`${table.deletesAt} > ${table.warnedAt} AND ${table.lastActiveAt} <= ${table.warnedAt}`,
    ),
  ],
);
