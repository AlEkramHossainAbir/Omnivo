import {
  STAFF_ROLES,
  type AuditChanges,
  type PlatformAuditAction,
  type PlatformAuditEntityType,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { check, index, inet, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { users } from './users.js';

// Step 23: the Omnivo team's own people (staff) and what they did. Like plans.ts, no tenant_id
// and no row-level security: migration 0091 closes both tables to omnivo_app and opens them to
// omnivo_platform only.

// A staff member is a user like everyone else (one email, one password, one sign-in) plus this
// row (decision 8). No row = not staff, whatever the person's workspaces say. One role each
// (decision 15). Step 23a only reads it; 23b's server command adds the first super admin
export const platformStaff = pgTable(
  'platform_staff',
  {
    // The account goes, the role goes with it
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: STAFF_ROLES }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    // The list from the contracts, as SQL (sql.raw is safe: code writes it, never a person)
    check(
      'platform_staff_role_check',
      sql`${table.role} IN (${sql.raw(STAFF_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
  ],
);

// What a staff member changed, in the shape of a workspace's entry (audit_logs): the action, the
// thing it was done to, and the changed fields' old and new values. Append-only: omnivo_platform
// may INSERT and SELECT, nothing else (0091), so a row says for good who did what
export const platformAuditLogs = pgTable(
  'platform_audit_logs',
  {
    id: baseColumns().id,
    // NULL when no person did it (23b's server command). No foreign key, as in audit_logs: the
    // row records what happened, and stays when the account goes
    actorUserId: uuid('actor_user_id'),
    action: text('action').$type<PlatformAuditAction>().notNull(),
    entityType: text('entity_type').$type<PlatformAuditEntityType>().notNull(),
    entityId: uuid('entity_id').notNull(),
    payload: jsonb('payload').$type<{ changes: AuditChanges }>(),
    requestId: text('request_id'),
    ipAddress: inet('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Newest first, keyset on (created_at, id)
    index('platform_audit_logs_created_id_idx').on(table.createdAt, table.id),
    // One thing's history ("who changed Growth's price?")
    index('platform_audit_logs_entity_idx').on(
      table.entityType,
      table.entityId,
      table.createdAt,
      table.id,
    ),
  ],
);
