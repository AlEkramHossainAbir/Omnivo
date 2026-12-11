import {
  STAFF_CHALLENGE_MINUTES,
  STAFF_CHALLENGE_TRIES,
  STAFF_ROLES,
  STAFF_SESSION_HOURS,
  type AuditChanges,
  type PlatformAuditAction,
  type PlatformAuditEntityType,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  pgView,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { sessions } from './sessions.js';
import { users } from './users.js';

// Step 23: the Omnivo team's own people (staff) and what they did. Like plans.ts, no tenant_id
// and no row-level security: migration 0091 closes both tables to omnivo_app and opens them to
// omnivo_platform only.

// Raw bytes, as in storefront-payments.ts: drizzle 0.45 has no bytea column, and the postgres
// driver reads and writes one as a Buffer
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

// AES-256-GCM's nonce and tag are 12 and 16 bytes. The sealed text is the secret in Base32: 32
// characters for the 20 bytes the API makes, so 64 leaves room and still refuses junk
const SEALED_MIN_BYTES = 12 + 16 + 1;
const SEALED_MAX_BYTES = 12 + 16 + 64;

// A SHA-256 (or an HMAC-SHA-256) in lower-case hex, like a refresh token's hash
const HASH_PATTERN = '^[0-9a-f]{64}$';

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
    // The app's secret, sealed by the API with AES-256-GCM under CREDENTIALS_KEY, like a payment
    // gateway's password. The secret makes every future code, so the database never holds it open
    totpSealed: bytea('totp_sealed'),
    // Which CREDENTIALS_KEY sealed it, so the keys can be changed one row at a time
    totpKeyVersion: smallint('totp_key_version'),
    // When the app was set up: the first right code after the QR code
    totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
    // The 30-second step of the last code accepted (Unix time / 30). A code is accepted only for a
    // later step, so a code someone saw over a shoulder, or one sent twice, never works again.
    // Set with the secret: the first code typed after the QR code is the first one accepted.
    // An integer is enough: today is about step 59 million, and 2^31 steps is 2,000 years
    totpLastStep: integer('totp_last_step'),
    // For the team page ("Last signed in 2 hours ago"): set when the second step succeeds
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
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
    // Set up means all four, not set up means none. A secret without a key version could never be
    // opened, and an enabled_at without a secret would say "on" on the team page while every code
    // fails. Each "IS NULL" is true or false, never NULL, so this check can't let a row through by
    // giving NULL (23a.2's trap)
    check(
      'platform_staff_two_step_check',
      sql`(${table.totpSealed} IS NULL) = (${table.totpKeyVersion} IS NULL)
        AND (${table.totpSealed} IS NULL) = (${table.totpEnabledAt} IS NULL)
        AND (${table.totpSealed} IS NULL) = (${table.totpLastStep} IS NULL)`,
    ),
    check(
      'platform_staff_totp_sealed_check',
      sql`${table.totpSealed} IS NULL
        OR (octet_length(${table.totpSealed}) BETWEEN ${sql.raw(String(SEALED_MIN_BYTES))} AND ${sql.raw(String(SEALED_MAX_BYTES))}
          AND ${table.totpKeyVersion} >= 1
          AND ${table.totpLastStep} >= 0)`,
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
    // Step 24d (D19): the workspace the entry is about, when it is about one (more days, a bank
    // transfer, a note on a payment). A workspace's page lists its own history with it, for
    // Support, who has no platform.audit.read. NULL for the plans and the team. No foreign key,
    // like actor_user_id: the entry records what happened. Not called tenant_id on purpose: a
    // tenant_id column would make rls-coverage ask for row-level security on a table of the
    // platform's
    workspaceId: uuid('workspace_id'),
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
    // Step 24d: one workspace's history, newest first. Most entries name none, so they stay out
    index('platform_audit_logs_workspace_idx')
      .on(table.workspaceId, table.createdAt, table.id)
      .where(sql`${table.workspaceId} IS NOT NULL`),
  ],
);

// Step 24d (D3, D4, D18): who owns each workspace, for the console's Workspaces pages. A view made
// by migration 0099, not a table: `.existing()` tells drizzle-kit to leave it alone, and gives the
// API its typed columns.
//
// The console's role reads no workspace table (decision D4), yet the list shows each workspace's
// owner and its search finds a workspace by an owner's email, across every workspace. The view is
// that one window: it answers which person owns which workspace and since when, nothing about the
// other members or their roles. The names and emails come from users, which the role already reads
export const platformWorkspaceOwners = pgView('platform_workspace_owners', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  // When that person joined the workspace: the oldest is the one who signed up, unless that
  // person left
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull(),
}).existing();

// Step 31a: a person's workspaces, for the console's People page (migration 0113). One row per
// membership not removed, with whether it holds the owner role and the person's devices there
// (not revoked). Read only, and only by omnivo_platform; the console never sees a role's name, a
// permission, a device's name or its branch. .existing(): the migration makes it
export const platformPersonWorkspaces = pgView('platform_person_workspaces', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull(),
  isOwner: boolean('is_owner').notNull(),
  activeDevices: integer('active_devices').notNull(),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
}).existing();

// Step 23b: the time between the two steps of a sign-in (decision 2). The password step makes a
// Better Auth session and this row, and answers with a random token; only the token's hash is kept.
// The code step finds the row by that hash, and only then gives out a staff token for the session.
// A challenge is deleted when it is used, after its last wrong try, or once it has ended.
export const platformStaffChallenges = pgTable(
  'platform_staff_challenges',
  {
    id: baseColumns().id,
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // The session the password step made. It goes, the challenge goes: a sign-out of that session
    // (or the account's deletion) also ends a sign-in that is halfway
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    // What the second step is: 'code' (the app is set up, type its code) or 'setup' (the first
    // sign-in, or the first after a reset: scan the QR code, then type the first code). The same
    // words as the sign-in answer's `step` in @omnivo/contracts
    kind: text('kind', { enum: ['code', 'setup'] }).notNull(),
    // The new secret while it is being set up, sealed like platform_staff.totp_sealed. It moves to
    // platform_staff only when the first code is right, so a QR code that was never scanned (a
    // closed tab) leaves the person's row as it was
    secretSealed: bytea('secret_sealed'),
    secretKeyVersion: smallint('secret_key_version'),
    // Wrong codes so far. The API deletes the challenge at the last one
    tries: smallint('tries').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    uniqueIndex('platform_staff_challenges_token_hash_idx').on(table.tokenHash),
    // One challenge per sign-in: a second one for the same session would be a second set of tries
    uniqueIndex('platform_staff_challenges_session_idx').on(table.sessionId),
    // A new sign-in deletes the person's old challenges first
    index('platform_staff_challenges_user_idx').on(table.userId),
    check(
      'platform_staff_challenges_token_hash_check',
      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}'`,
    ),
    // A setup challenge has its sealed secret and a code challenge has none. A code challenge
    // with a secret would look like a setup to a bug that reads only the secret
    check(
      'platform_staff_challenges_kind_check',
      sql`${table.kind} IN ('code', 'setup')
        AND (${table.secretSealed} IS NULL) = (${table.kind} = 'code')
        AND (${table.secretSealed} IS NULL) = (${table.secretKeyVersion} IS NULL)
        AND (${table.secretSealed} IS NULL
          OR (octet_length(${table.secretSealed}) BETWEEN ${sql.raw(String(SEALED_MIN_BYTES))} AND ${sql.raw(String(SEALED_MAX_BYTES))}
            AND ${table.secretKeyVersion} >= 1))`,
    ),
    check(
      'platform_staff_challenges_tries_check',
      sql`${table.tries} BETWEEN 0 AND ${sql.raw(String(STAFF_CHALLENGE_TRIES))}`,
    ),
    // At most 5 minutes (STAFF_CHALLENGE_MINUTES). A bug that wrote a day would give a stolen
    // password a day of guesses
    check(
      'platform_staff_challenges_expiry_check',
      sql`${table.expiresAt} > ${table.createdAt}
        AND ${table.expiresAt} <= ${table.createdAt} + interval '${sql.raw(String(STAFF_CHALLENGE_MINUTES))} minutes'`,
    ),
  ],
);

// Step 23b: the 10 recovery codes of decision 3, for a lost phone. Only each code's hash is kept, so
// the codes exist in readable form once, on the page that shows them. Setting the app up again
// deletes the old ones and makes 10 new ones
export const platformStaffRecoveryCodes = pgTable(
  'platform_staff_recovery_codes',
  {
    id: baseColumns().id,
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    // Each code works once. NULL: not used yet. The API sets it in one UPDATE with "used_at IS
    // NULL" in its WHERE, so two requests with the same code can't both get in
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    // The lookup ("this person, this code"), and no code twice for one person
    uniqueIndex('platform_staff_recovery_codes_user_hash_idx').on(table.userId, table.codeHash),
    check(
      'platform_staff_recovery_codes_hash_check',
      sql`${table.codeHash} ~ '${sql.raw(HASH_PATTERN)}'`,
    ),
  ],
);

// Step 23b: a staff sign-in's refresh tokens (decision 4), like refresh_tokens (step 7) but without
// active_tenant_id, which is NOT NULL there: a staff sign-in has no workspace. Each refresh adds a
// row and marks the old one used; all the rows of one session are one "family", and an old token
// that comes back ends the whole family (someone copied it)
export const platformStaffRefreshTokens = pgTable(
  'platform_staff_refresh_tokens',
  {
    id: baseColumns().id,
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    // The session's user, kept here too: omnivo_platform can't read sessions (0093), and a reset,
    // a role change or a removal must end every staff sign-in of one person in one DELETE
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    // When the whole sign-in ends: 12 hours after the code, copied unchanged to every new row of the
    // family. A refresh renews the token, never the sign-in (decision 4)
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    uniqueIndex('platform_staff_refresh_tokens_token_hash_idx').on(table.tokenHash),
    index('platform_staff_refresh_tokens_session_idx').on(table.sessionId),
    index('platform_staff_refresh_tokens_user_idx').on(table.userId),
    check(
      'platform_staff_refresh_tokens_token_hash_check',
      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}'`,
    ),
    // Never more than 12 hours (STAFF_SESSION_HOURS) after the row was made. A rotated row is made
    // later with the same end, so it passes too; a bug that renewed the end on every refresh would
    // pass only for the first 12 hours of the sign-in, and is caught by the API's tests. No lower
    // bound: a refresh in the sign-in's last second makes a row that ends a moment later
    check(
      'platform_staff_refresh_tokens_expiry_check',
      sql`${table.expiresAt} <= ${table.createdAt} + interval '${sql.raw(String(STAFF_SESSION_HOURS))} hours'`,
    ),
  ],
);
