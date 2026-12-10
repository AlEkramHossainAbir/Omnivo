# Step 30: Forgot password

This step lets a person who forgot their password set a new one. There is a "Forgot password?" link on the
sign-in page, an email with a link that works once for one hour, and a page to type the new password. Before this
step, the only way back in was the password itself. "Forgot PIN?" on the lock screen also falls back to the
password, so a person who forgot both was stuck until someone changed the database by hand.

## 30.0 Decisions (agreed 2026-12-10, all R)

| # | Decision |
|---|---|
| H1 | A link works for **60 minutes** and **once**. The database keeps only the token's SHA-256 hash, in our own table `password_resets` (one row per person). A new request ends the old link at once. |
| H2 | A reset **ends every sign-in** of the person (their `sessions` rows, and with them every refresh token). Devices are **not** revoked: the device's sealed copy and its unsent changes stay, and the next sign-in on that browser takes the device back. |
| H3 | No sign-in after the reset. The page sends the person to `/login` with a notice, and the normal sign-in picks the workspace and checks the email. |
| H4 | A reset does **not** confirm an unconfirmed email. Confirming it emits `workspace.created` (the welcome email and the first setup jobs), and a reset must not skip that. The next sign-in sends the confirmation link as it does today. |
| H5 | After a reset, a second email says "Your password was changed", so a person who did not ask for it finds out. |
| H6 | Limits: one email a minute and five an hour per address; 20 requests an hour per network address (an IPv6 /64 counts as one). The answer is always 204, also when a limit is reached. |
| H7 | A device that was opened offline with its PIN stays open until it is online again. Then its refresh fails and it signs out, like any ended session. This is accepted. |
| H8 | Named step 30; this guide is `docs/step-30-forgot-password.en.md`. |

Why not Better Auth's own password reset: it stores the token in plain text (in its `verifications` table), it
sends the email inside the request, and its endpoints only exist when its HTTP handler is mounted, which Omnivo never
does. Our own table follows the rules of the email confirmation link from step 3: a random token, only its hash in the
database, and the token made by the worker right before the email is sent, so it never sits in a queue or a backup.

What is out of scope: the Admin console's staff passwords (a staff member's password is reset with the `staff` command
on the server, step 23b), and a "change password" form for a person who is signed in (a later step).

## The parts

| Part | What |
|---|---|
| 30.1 | Contracts: the three routes, their schemas, the link, the error code, the audit action |
| 30.2 | Database: the `password_resets` table (migration `0111`) |
| 30.3 | API: the queue, the emails, the limits, setting the password |
| 30.4 | API tests |
| 30.5 | The app's three screens, the mock API and the browser tests |
| 30.6 | Checks, and the notes in `CLAUDE.md` |

<!-- PART 30.1 -->

## 30.1 The contracts

This part adds the words the app and the API agree on. Nothing visible changes yet.

One check fails after this part until 30.3: the API's `src/contract.spec.ts` asks every route in the contracts for a
handler, and the three new routes get theirs in 30.3. The routes cannot wait in a separate file like step 29f's did,
because `authRoutes` is the object `routes.ts` already uses.

### The routes and their schemas

```diff
@@ -107,6 +107,44 @@ export const resendVerificationInputSchema = z.object({
 });
 export type ResendVerificationInput = z.infer<typeof resendVerificationInputSchema>;
 
+// Step 30: "Forgot password?". The page that asks for the address, and the email's link,
+// /reset-password#<token>. The token sits after the # for the same reason as the confirmation
+// link's: the browser never sends it to a server, so it is never in a log or a Referer header
+export const FORGOT_PASSWORD_PATH = '/forgot-password';
+export const RESET_PASSWORD_PATH = '/reset-password';
+
+export function resetPasswordLink(appOrigin: string, token: string): string {
+  return `${appOrigin}${RESET_PASSWORD_PATH}#${token}`;
+}
+
+// How long a reset link works (decision H1). Shorter than the confirmation link's day: this link
+// changes the password, so a forgotten email in an open inbox must not stay a way in for long. An
+// hour still covers a slow mail server and a coffee
+export const PASSWORD_RESET_TTL_MINUTES = 60;
+
+export const forgotPasswordInputSchema = z.object({
+  email: emailSchema,
+});
+export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
+
+// The same token shape as the confirmation link's (32 random bytes in base64url). The max only
+// keeps a huge body out
+const resetTokenSchema = z.string().min(1).max(200);
+
+export const passwordResetCheckInputSchema = z.object({
+  token: resetTokenSchema,
+});
+export type PasswordResetCheckInput = z.infer<typeof passwordResetCheckInputSchema>;
+
+// The new password has the sign-up's rules (newPasswordSchema), so a reset can never set a
+// password that sign-up would refuse. "Type it again" is the page's own check: it never reaches
+// the API
+export const resetPasswordInputSchema = z.object({
+  token: resetTokenSchema,
+  password: newPasswordSchema,
+});
+export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
+
 export const loginInputSchema = z.object({
   // Step 3b: a hint, not a demand. The server opens this workspace when the person belongs to
   // it, and ignores it otherwise. The sign-in page sends the workspace this browser used last.
@@ -176,6 +214,41 @@ export const authRoutes = {
     body: resendVerificationInputSchema,
     response: z.void(),
   }),
+  // Step 30. Always 204, like resendVerification: no account, a limit reached and a sent email all
+  // get the same answer, so the page can't be used to find out who has an account
+  forgotPassword: defineRoute({
+    method: 'POST',
+    path: '/auth/forgot-password',
+    summary: 'Email a link that sets a new password, when the address has an account',
+    auth: 'public',
+    status: 204,
+    body: forgotPasswordInputSchema,
+    response: z.void(),
+  }),
+  // Asked when the link's page opens, so nobody types a new password into a link that has ended.
+  // 204 when the link works now, else 400 password_reset_link_invalid. It changes nothing: the
+  // link still works once, for resetPassword
+  checkPasswordReset: defineRoute({
+    method: 'POST',
+    path: '/auth/reset-password/check',
+    summary: 'Say whether a password reset link still works',
+    auth: 'public',
+    status: 204,
+    body: passwordResetCheckInputSchema,
+    response: z.void(),
+  }),
+  // Sets the password and ends every sign-in of the person (decision H2). No session in the
+  // answer (H3): the person signs in with the new password, which picks the workspace and checks
+  // the email like any sign-in
+  resetPassword: defineRoute({
+    method: 'POST',
+    path: '/auth/reset-password',
+    summary: 'Set a new password with the link’s token, and sign out every device',
+    auth: 'public',
+    status: 204,
+    body: resetPasswordInputSchema,
+    response: z.void(),
+  }),
   login: defineRoute({
     method: 'POST',
     path: '/auth/login',
```

Why it is written this way:

- **The token goes after the `#`.** `resetPasswordLink()` builds `https://app.omnivosoft.com/reset-password#<token>`.
  A browser never sends the part after `#` to any server. So the token is not in Caddy's access log, not in
  Cloudflare's logs, and not in the `Referer` header if the page loads something from another site. The confirmation
  link does the same (`verifyEmailLink()` above it).
- **`FORGOT_PASSWORD_PATH` and `RESET_PASSWORD_PATH` live here.** The router (30.5) and the API's email (30.3) both
  need the reset path. One constant means the email can never point to a page the app does not have.
- **60 minutes (H1).** The confirmation link works for a day because it only proves an address. This link changes the
  password, so an old email in an inbox someone else can read must not stay a way in for long.
- **Three routes, not two.** `checkPasswordReset` changes nothing. The page asks it as soon as it opens, so a person
  whose link has ended sees "This link no longer works" before they type a new password twice, not after. The token
  still works once; only `resetPassword` uses it up.
- **All three answer 204.** `forgotPassword` gives the same empty answer whether the address has an account, has
  none, or has hit its limit. A different answer, or even a different status, would let anyone test which addresses
  have an account. `resetPassword` returns no session (H3), so there is nothing to send back either.
- **`newPasswordSchema` is used again.** A reset must not set a password that sign-up would refuse (8 to 128
  characters, the same limit as Better Auth's `maxPasswordLength`). "Type it again" is checked by the page only:
  the API never needs both copies.
- **`resetTokenSchema` has a `max(200)`.** A real token is 43 characters. The limit only keeps a huge body away from
  the hash function and the database.

### The error code and the audit action

```diff
@@ -44,6 +44,8 @@ export const ERROR_CODES = [
   'not_a_member',
   'email_not_verified',
   'verification_link_invalid',
+  // Step 30: a reset link that is unknown, used or past its hour
+  'password_reset_link_invalid',
   'sign_in_required',
   'session_ended',
   'access_revoked',
```

```diff
@@ -13,6 +13,8 @@ export const AUDIT_ACTIONS = [
   'auth.signed_in',
   'auth.switched_in',
   'auth.email_verified',
+  // Step 30: written in every workspace of the person, like a sign-in, so each owner sees it
+  'auth.password_reset',
   'settings.updated',
   'settings.logo_changed',
   'branch.created',
```

- **One error code for every bad link.** Unknown, used and ended links all get `password_reset_link_invalid`. Telling
  them apart would tell someone who holds an old link that it was once real.
- **`auth.password_reset` is a workspace audit action.** A person has no audit log of their own; the API writes this
  row into every workspace the person is a member of (30.3), like `auth.signed_in`. So each owner can see that a
  member's password changed.

### The words

```diff
@@ -7958,6 +7958,7 @@ export const en = {
         signed_in: 'Signed in',
         switched_in: 'Switched into this workspace',
         email_verified: 'Confirmed their email',
+        password_reset: 'Set a new password with an email link',
       },
       settings: { updated: 'Changed the settings', logo_changed: 'Changed the logo' },
       branch: {
@@ -9068,6 +9069,9 @@ export const en = {
       'Confirm your email first. We sent a new link to your email: open it to sign in.',
     verification_link_invalid:
       'This link no longer works. Sign in with your email and password to get a new one.',
+    // Step 30: the reset page offers "Ask for a new link" under it
+    password_reset_link_invalid:
+      'This link no longer works. It works for one hour and only once. Ask for a new link.',
     sign_in_required: 'Sign in to continue.',
     session_ended: 'Your session has ended. Sign in again.',
     access_revoked: 'You no longer have access to this workspace. Sign in again.',
```

```diff
@@ -7275,6 +7275,7 @@ export const bn: Messages = {
         signed_in: 'সাইন ইন করেছেন',
         switched_in: 'এই ওয়ার্কস্পেসে এসেছেন',
         email_verified: 'ইমেইল নিশ্চিত করেছেন',
+        password_reset: 'ইমেইলের লিংক দিয়ে নতুন পাসওয়ার্ড দিয়েছেন',
       },
       settings: { updated: 'সেটিংস বদলেছেন', logo_changed: 'লোগো বদলেছেন' },
       branch: {
@@ -8313,6 +8314,8 @@ export const bn: Messages = {
       'আগে আপনার ইমেইল নিশ্চিত করুন। আপনার ইমেইলে নতুন একটা লিংক পাঠিয়েছি: সাইন ইন করতে সেটা খুলুন।',
     verification_link_invalid:
       'এই লিংক আর কাজ করে না। নতুন লিংক পেতে ইমেইল আর পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
+    password_reset_link_invalid:
+      'এই লিংক আর কাজ করে না। এটা এক ঘণ্টা আর একবারই কাজ করে। নতুন লিংক চান।',
     sign_in_required: 'চালিয়ে যেতে সাইন ইন করুন।',
     session_ended: 'আপনার সেশন শেষ হয়েছে। আবার সাইন ইন করুন।',
     access_revoked: 'এই ওয়ার্কস্পেসে আপনার অ্যাক্সেস আর নেই। আবার সাইন ইন করুন।',
```

- The error says what to do next ("Ask for a new link"), and the page puts that action right under it (30.5).
- `bn.ts` must have every key `en.ts` has, or the type check fails. That is why the two files change together.

### The tests

```diff
@@ -1,6 +1,13 @@
 import { describe, expect, it } from 'vitest';
 
-import { loginInputSchema, newWorkspaceSlugSchema, signUpInputSchema } from './auth.js';
+import {
+  forgotPasswordInputSchema,
+  loginInputSchema,
+  newWorkspaceSlugSchema,
+  resetPasswordInputSchema,
+  resetPasswordLink,
+  signUpInputSchema,
+} from './auth.js';
 
 describe('auth contracts', () => {
   it('normalizes email and slug before validating', () => {
@@ -32,4 +39,28 @@ describe('auth contracts', () => {
     });
     expect(result.success).toBe(true);
   });
+
+  // Step 30
+  it('puts the reset token after the #, so the browser never sends it to a server', () => {
+    const link = resetPasswordLink('https://app.omnivosoft.com', 'abc_DEF-123');
+    expect(link).toBe('https://app.omnivosoft.com/reset-password#abc_DEF-123');
+    expect(new URL(link).search).toBe('');
+  });
+
+  it('reads the forgot-password address like sign-up reads it', () => {
+    const parsed = forgotPasswordInputSchema.parse({ email: '  Farhana@RahmanGarments.com ' });
+    expect(parsed.email).toBe('farhana@rahmangarments.com');
+  });
+
+  it('gives a reset the sign-up password rules', () => {
+    const short = resetPasswordInputSchema.safeParse({ token: 't', password: 'short' });
+    expect(short.success).toBe(false);
+    const long = resetPasswordInputSchema.safeParse({ token: 't', password: 'x'.repeat(129) });
+    expect(long.success).toBe(false);
+    const fine = resetPasswordInputSchema.safeParse({ token: 't', password: 'jute-mill-42' });
+    expect(fine.success).toBe(true);
+    expect(
+      resetPasswordInputSchema.safeParse({ token: '', password: 'jute-mill-42' }).success,
+    ).toBe(false);
+  });
 });
```

- The link test also checks `new URL(link).search` is empty: a token in the query string would be sent to the server
  and land in its logs, which is exactly what the `#` avoids.
- The password test covers both ends of the length rule and an empty token.

**Checks run for 30.1:** contracts and i18n type checks, the contracts' unit tests (922 pass), the API's and the app's
type checks, ESLint and Prettier on the changed files. Expected to fail until 30.3: the API's `src/contract.spec.ts`.

## 30.2 The database

One new table, `password_resets`, and its migration `0111`. Nothing else in the database changes.

### The table

```ts
import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from './users.js';

// The "Forgot password?" link (step 30). One row per person, made by the first request and reused
// by every later one: a new request writes over the row, which kills the old link at once (only one
// link per person ever works). A global table like users and sessions: a person's password is not
// a workspace's, so there is no tenant_id and no RLS. omnivo_app gets its rights from the init
// script's default privileges (01-roles.sql); the worker's email job connects as omnivo_app too.
//
// The link's token is never stored, only its SHA-256, like email_verifications and invitations: a
// leaked database dump cannot reset anyone's password.
export const passwordResets = pgTable(
  'password_resets',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    // NULL until the worker makes the link, right before the email goes out, so the token never
    // sits in Redis or in a backup. A new request sets it back to NULL first (the old link dies),
    // and a used link sets it to NULL again (it works once).
    tokenHash: text('token_hash'),
    // 60 minutes from the email (PASSWORD_RESET_TTL_MINUTES), written again by the worker
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Set by the worker once the mail server has taken the email. NULL = an email still to send
    sentAt: timestamp('sent_at', { withTimezone: true }),
    // When the link set a new password. Kept for support ("did they reset it?"); a new request
    // sets it back to NULL
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // The link's lookup: by the token's hash, before anyone is known. Unique, and many NULLs are allowed
  (table) => [uniqueIndex('password_resets_token_hash_idx').on(table.tokenHash)],
);
```

- **One row per person (`user_id` is the primary key).** The first "Forgot password?" makes the row; every later one
  writes over it (an upsert, 30.3). Writing over it sets `token_hash` back to `NULL`, so the old link stops working
  at once. Only the newest link can ever work. Many rows per person would need a cleanup job and a rule for which
  one wins.
- **No `tenant_id`, so no row-level security.** A password belongs to the person, not to a workspace: one person can
  be in three workspaces and has one password. The table sits with `users`, `sessions` and `accounts`, which are
  global too. The RLS coverage test (`rls-coverage.tenant-leak.int.spec.ts`) checks only tables with a `tenant_id`,
  so it stays green.
- **Only the token's hash is kept.** The token itself is made by the worker right before the email goes out (30.3),
  like the email confirmation link. A copy of the database, or a backup, holds no working link.
- **`token_hash` may be `NULL`.** It is `NULL` while the email waits to be sent, and again after the link was used.
  A unique index allows many `NULL`s in Postgres, so this costs nothing and still makes two equal hashes
  impossible.
- **`expires_at` is not null.** The API writes "60 minutes from now" with the request, and the worker writes it again
  when it sends the email, so the hour counts from the email (decision H1). A link is good only while
  `expires_at > now()`.
- **`sent_at` and `used_at`.** `sent_at` tells the worker that a working link is already out (a retried job must not
  send a second email that kills the first link). `used_at` is kept for support: "did this person reset the
  password, and when?". Without it, a used row would look the same as a new one.
- **`ON DELETE CASCADE` on the person.** When an account is deleted, its reset row goes with it. Nothing else points
  at this table.

### The export

```diff
@@ -10,6 +10,7 @@ export * from './sessions.js';
 export * from './accounts.js';
 export * from './verifications.js';
 export * from './email-verifications.js';
+export * from './password-resets.js';
 export * from './refresh-tokens.js';
 export * from './attachments.js';
 export * from './tenant-settings.js';
```

The table sits next to `email-verifications`, the other "link in an email" table, so they are easy to find
together. `@omnivo/db` is read from its `dist/` folder: run `pnpm --filter @omnivo/db build` before the API can see
`passwordResets`.

### The migration

```sql
-- Step 30: the "Forgot password?" link. A global table like users and sessions (no tenant_id, so no
-- RLS); omnivo_app gets SELECT, INSERT, UPDATE and DELETE from the init script's default privileges.
-- Safe while the old API still runs: the old code never reads this table.
CREATE TABLE "password_resets" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text,
	"expires_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "password_resets_token_hash_idx" ON "password_resets" USING btree ("token_hash");
```

Made by `pnpm --filter @omnivo/db generate --name password-resets`, then the three comment lines were added on top.
`drizzle-kit` also writes `meta/0111_snapshot.json` and a new entry in `meta/_journal.json`; keep both (they are
generated, so they are not shown here).

- **No `GRANT`.** The init script (`infra/docker/postgres/init/01-roles.sql`) gives `omnivo_app` `SELECT`, `INSERT`,
  `UPDATE` and `DELETE` on every table the migrator makes. The API and the worker's email job both connect as
  `omnivo_app`, so they need nothing more. `omnivo_worker` (the outbox relay's role) gets nothing: it has no
  reason to see this table.
- **Safe with the old code.** The migration only adds a table. On a `main` deploy the old API keeps running while it
  runs, and the old API never reads `password_resets`.

**Checks run for 30.2:** every migration on a fresh Postgres 17 (a throwaway container on port 55432, with the init
script, never the dev database), then these checks as `omnivo_app`: two rows with a `NULL` hash are allowed; a second
row for the same person is refused, and the upsert used by 30.3 works; the same hash on two rows is refused; a row
found by its hash `FOR UPDATE` and then marked used is no longer found by that hash; `omnivo_app` may delete a row;
deleting the person deletes the row; `omnivo_worker` is refused (`permission denied`). Also the `@omnivo/db` type
check, build and unit tests, ESLint and Prettier. Expected to fail until 30.3: the API's `src/contract.spec.ts` (as
after 30.1).

## 30.3 The API

Three routes, one Redis limit, two emails and a small queue of their own. The order below is the order to write
the files in: each one only uses the ones before it.

### The password in the auth package

Better Auth lives only in `packages/auth` (ADR 0002). The reset needs two things from it: a password hashed the
way sign-up hashes one, and a way to save that hash.

```diff
@@ -1,6 +1,6 @@
-import { eq } from 'drizzle-orm';
+import { and, eq } from 'drizzle-orm';
 import { isAPIError } from 'better-auth/api';
-import { sessions, users, type Db } from '@omnivo/db';
+import { accounts, sessions, users, type Db } from '@omnivo/db';
 
 import { createAccessTokens, type AccessClaims, type AccessTokenConfig } from './access-token.js';
 import { AuthError } from './errors.js';
@@ -31,6 +31,14 @@ export interface Identity {
   sessionExpiresAt: Date;
 }
 
+// A transaction of the API's database. Step 30's reset saves the new password inside its own
+// transaction (the link's row locked), so the facade takes the caller's transaction, not the pool
+export type DbTransaction = Parameters<Parameters<Db['transaction']>[0]>[0];
+
+// Better Auth's name for the email-and-password sign-in, in accounts.provider_id. Only this package
+// knows it: a Google sign-in later would be a second row with its own provider and no password
+const CREDENTIAL_PROVIDER = 'credential';
+
 export interface IssuedTokens {
   accessToken: string;
   accessTokenExpiresAt: Date;
@@ -105,6 +113,28 @@ export function createAuth(options: AuthOptions) {
       await db.delete(users).where(eq(users.id, userId));
     },
 
+    // Step 30: the reset's new password, hashed exactly as sign-up hashes one (Better Auth's scrypt),
+    // so the next signIn checks it. Slow on purpose (about 100 ms of CPU), so the API calls it
+    // BEFORE its transaction: no row stays locked while it runs. Better Auth's own reset
+    // (emailAndPassword.sendResetPassword) is never turned on: it keeps the plain token in the
+    // verifications table, and ours keeps only a hash (password_resets)
+    async hashPassword(password: string): Promise<string> {
+      const context = await identity.$context;
+      return context.password.hash(password);
+    },
+
+    // Step 30: writes a hash from hashPassword into the person's password sign-in, inside the
+    // caller's transaction. false = the person has no password sign-in to change (every account
+    // today is made by signUp, so it has one; a Google-only account later would not)
+    async savePasswordHash(tx: DbTransaction, userId: string, hash: string): Promise<boolean> {
+      const rows = await tx
+        .update(accounts)
+        .set({ password: hash })
+        .where(and(eq(accounts.userId, userId), eq(accounts.providerId, CREDENTIAL_PROVIDER)))
+        .returning({ id: accounts.id });
+      return rows.length > 0;
+    },
+
     async revokeSession(sessionId: string): Promise<void> {
       await db.delete(sessions).where(eq(sessions.id, sessionId));
     },
```

- **Two methods, not one `setPassword(userId, password)`.** Hashing is slow on purpose (Better Auth's scrypt, about
  100 ms of CPU). The reset saves the password inside a transaction that holds the link's row locked (below). If the
  hashing ran inside that transaction, the lock would be held for the whole time, and a second click would wait
  for it. So `hashPassword` runs first, outside, and `savePasswordHash` runs inside, with the caller's
  transaction.
- **`DbTransaction`.** The type of the `tx` that `db.transaction()` hands to its callback, worked out from `Db`
  itself, so it can never drift from the real type. The API's own `Transaction` (in `with-tenant.ts`) is the same
  type; the auth package can't import from the API, so it has its own name for it.
- **`identity.$context`.** Better Auth's internal context, a promise. `context.password.hash` is exactly the function
  its sign-up uses, so a password set here is checked by the normal sign-in with no special case.
- **`CREDENTIAL_PROVIDER`.** Better Auth keeps the password in the `accounts` row whose `provider_id` is
  `'credential'`. Only this file knows that name. A Google sign-in later would be another row of the same person,
  with no password, and the `where` leaves it alone.
- **`false` when nothing was updated.** Every account today is made by sign-up, so it always has that row. The
  caller turns `false` into a 500, because it would be a bug, not a person's mistake.

```diff
@@ -35,6 +35,9 @@ export function createIdentityProvider(options: IdentityOptions) {
       minPasswordLength: 8,
       maxPasswordLength: 128,
       autoSignIn: true,
+      // Step 30: no sendResetPassword here. Better Auth's reset keeps the plain token in the
+      // verifications table; ours keeps only its hash (password_resets) and lives in the API
+      // (auth.service.ts), with createAuth's hashPassword and savePasswordHash
     },
     advanced: {
       // ডিফল্ট random string id আমাদের uuid কলামে ঢুকবে না; বাকি টেবিলের মতো UUIDv7
```

A comment only. Better Auth has its own reset (`sendResetPassword`). It is never turned on: it stores the plain
token in its `verifications` table, so a copy of the database would hold working links. Ours stores only the
token's hash.

```diff
@@ -1,4 +1,10 @@
-export { createAuth, type Auth, type Identity, type IssuedTokens } from './auth.js';
+export {
+  createAuth,
+  type Auth,
+  type DbTransaction,
+  type Identity,
+  type IssuedTokens,
+} from './auth.js';
 export {
   createAccessTokens,
   type AccessClaims,
```

Rebuild the package after this (`pnpm --filter @omnivo/auth build`): the API reads it from `dist/`.

### The queue for account emails

A reset email is not an outbox event. An outbox row belongs to a workspace (`outbox_events.tenant_id` is `NOT
NULL`), and a password belongs to a person, who may be in three workspaces or none. Step 23c met the same problem for
the website's purge, and solved it with a BullMQ queue of its own that the API fills after its commit. This step
does the same, with a queue named `account-mail`.

```ts
import { z } from 'zod';

// Step 30: the emails of a person's account that belong to no workspace: the "Forgot password?"
// link and the "Your password was changed" notice. Not outbox events: an outbox row belongs to a
// workspace (outbox_events.tenant_id is NOT NULL), and a password is the person's, not a
// workspace's. So the API puts the job on its own BullMQ queue right after its transaction commits
// (account-mail-queue.ts), like the website's purge (website/website-purge-job.ts).
//
// The job carries only the person's id, never the link's token: the worker makes the token right
// before it sends the email (password-reset-mail.ts), so the token is never in Redis.

export const ACCOUNT_MAIL_QUEUE = 'account-mail';

// The job's name says which email
export const ACCOUNT_MAIL_KINDS = ['password_reset', 'password_changed'] as const;
export type AccountMailKind = (typeof ACCOUNT_MAIL_KINDS)[number];

export function isAccountMailKind(value: string): value is AccountMailKind {
  return ACCOUNT_MAIL_KINDS.some((kind) => kind === value);
}

export const accountMailJobSchema = z.object({
  userId: z.uuid(),
});

export type AccountMailJob = z.infer<typeof accountMailJobSchema>;
```

- **Two kinds of job, by the job's name:** `password_reset` (the link) and `password_changed` (the notice after a
  reset, decision H5). `isAccountMailKind` turns the job's `string` name into that union with a type guard, never
  with a cast.
- **Only the person's id.** Never the token: the worker makes it, right before the email goes out. So the token is
  never in Redis, where anyone who reads a dump would have a working link.

```ts
import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import {
  ACCOUNT_MAIL_QUEUE,
  type AccountMailKind,
  accountMailJobSchema,
} from './account-mail-job.js';

// How long one hand-over to Redis may take, as in sms-queue.ts: BullMQ waits for its connection
// before it adds a job, and the person on the "Forgot password?" page is waiting too
const ADD_TIMEOUT_MS = 3_000;

const DAY_S = 24 * 60 * 60;

// Step 30: the API's side of the account-mail queue. AuthService calls it after its transaction has
// committed: a job added before the commit could reach the worker before the row it reads exists.
@Injectable()
export class AccountMailQueue implements OnApplicationShutdown {
  private readonly logger = new Logger(AccountMailQueue.name);
  private queue: Queue | null = null;

  constructor(@Inject(CONFIG) private readonly config: Pick<Config, 'redisUrl'>) {}

  // Made on the first email, not when the API starts, like the website's queue: a queue made at
  // start would hold a Redis connection open (and try it in tests that have no Redis)
  private get mail(): Queue {
    if (this.queue === null) {
      this.queue = new Queue(ACCOUNT_MAIL_QUEUE, {
        connection: { url: this.config.redisUrl, enableOfflineQueue: false },
      });
      // As in worker/queues.ts: without a listener, every failed reconnect is an unhandled error
      this.queue.on('error', (error) => {
        this.logger.warn(`queue ${ACCOUNT_MAIL_QUEUE}: ${error.message}`);
      });
    }
    return this.queue;
  }

  // Never throws. The answer is 204 whatever happens (the page must not tell who has an account),
  // and the reset itself is saved by now. A lost link costs one more click on "Send the link
  // again"; a lost "password changed" email costs nothing the person can act on. Both are logged.
  async add(kind: AccountMailKind, userId: string): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        // No job id: two requests a minute apart are two jobs, and the row's sent_at stops the
        // second one from sending a second email for the same link (password-reset-mail.ts)
        this.mail.add(kind, accountMailJobSchema.parse({ userId }), {
          // 5 tries over about 2.5 minutes (10, 20, 40 and 80 seconds apart): a mail server that
          // is down longer than that is noticed in the logs, and the person asks again
          attempts: 5,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: { age: DAY_S },
          removeOnFail: { age: 7 * DAY_S },
        }),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`no answer from Redis in ${String(ADD_TIMEOUT_MS)} ms`));
          }, ADD_TIMEOUT_MS);
        }),
      ]);
      return true;
    } catch (error) {
      this.logger.error(
        `The ${kind} email for user ${userId} was not queued: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.queue?.close();
  }
}
```

The website queue's file with a new name, and the same reasons:

- **The queue is made on first use**, so an API process that never sends one (and every test with no Redis) never
  opens a Redis connection for it.
- **`ADD_TIMEOUT_MS`.** BullMQ waits for its connection before it adds a job. With Redis away, the person on the
  page would wait as long as that; the race ends the wait after 3 seconds.
- **It never throws.** The answer to "Forgot password?" is 204 whatever happens (below), and after a reset the
  password is already changed. A lost link costs the person one more click; it is logged with the user's id (never
  the email).
- **No job id.** Two requests a minute apart are two jobs. The row's `sent_at` (below) makes sure only one email per
  link goes out.

```diff
@@ -74,6 +74,9 @@ module.exports = {
           // write (outbox_events.tenant_id is NOT NULL); WebsitePurgeQueue adds its job only after
           // the release's transaction has committed
           '^apps/api/src/website/website-purge-queue\\.ts$',
+          // Step 30: the third. A password belongs to a person, not a workspace, so its emails have
+          // no outbox row either; AccountMailQueue adds a job only after the reset's row is saved
+          '^apps/api/src/auth/account-mail-queue\\.ts$',
         ],
       },
       to: { path: 'node_modules/bullmq/' },
```

The rule `no-direct-queue-in-api` lets only `worker/` use BullMQ, so a job can't be added inside a transaction that
may still roll back. The two existing exceptions (the SMS queue and the website queue) add their jobs after a
commit; this third one does too. Without this line, `pnpm boundaries` fails on `account-mail-queue.ts`.

### The limits

```ts
import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { addressKey } from '@omnivo/contracts';
import type { Redis } from 'ioredis';

import { REDIS } from '../infra/tokens.js';

// Step 30 (decision H6): how often "Forgot password?" sends an email. It needs only an address, so
// without a limit a script could fill a stranger's inbox with reset emails. Per email: one a
// minute and five an hour, like "Send the link again" (verification-limits.ts). Per client address
// (an IPv6 /64, like the shop's /track): twenty an hour, so one place can't walk through a list of
// addresses.
const LIMITS = {
  emailMinute: { max: 1, seconds: 60 },
  emailHour: { max: 5, seconds: 60 * 60 },
  addressHour: { max: 20, seconds: 60 * 60 },
} as const;

type Counter = keyof typeof LIMITS;

// Hashed, like every limit's key: Redis has to tell two emails apart, not to read them, and a dump
// of it should not list who asked for a new password
function keyOf(counter: Counter, value: string): string {
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 32);
  return `password-reset:${counter}:${digest}`;
}

// The count a MULTI reply holds at this position, narrowed instead of cast (as in
// verification-limits.ts)
function countAt(replies: [Error | null, unknown][] | null, index: number): number {
  const reply = replies?.[index];
  if (reply?.[0] !== null || typeof reply[1] !== 'number') {
    throw new Error('Redis did not count the password reset');
  }
  return reply[1];
}

@Injectable()
export class PasswordResetLimits {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  // true = send now. Counts every request, for an email with an account or not: the counting must
  // look the same either way, so a limit reached tells nobody whether the address has an account.
  // A request with no client address (never on a real HTTP request) is counted under one key,
  // never "no limit".
  //
  // The email's counters can be used up by a stranger who types someone's address five times; that
  // person then waits up to an hour for a link. The same is true of every per-email limit, and the
  // other way (no per-email limit) lets anyone fill the inbox.
  //
  // Redis down is an error (500), as for "Send the link again": letting emails through without a
  // limit would let a script through too.
  async take(email: string, address: string | null): Promise<boolean> {
    const keys: Record<Counter, string> = {
      emailMinute: keyOf('emailMinute', email),
      emailHour: keyOf('emailHour', email),
      addressHour: keyOf('addressHour', address === null ? 'unknown' : addressKey(address)),
    };
    // INCR first, so two requests at the same moment cannot both see "0 so far". EXPIRE … NX
    // starts each window at its first count, and later counts do not move its end
    const replies = await this.redis
      .multi()
      .incr(keys.emailMinute)
      .expire(keys.emailMinute, LIMITS.emailMinute.seconds, 'NX')
      .incr(keys.emailHour)
      .expire(keys.emailHour, LIMITS.emailHour.seconds, 'NX')
      .incr(keys.addressHour)
      .expire(keys.addressHour, LIMITS.addressHour.seconds, 'NX')
      .exec();
    return (
      countAt(replies, 0) <= LIMITS.emailMinute.max &&
      countAt(replies, 2) <= LIMITS.emailHour.max &&
      countAt(replies, 4) <= LIMITS.addressHour.max
    );
  }
}
```

- **Three counters (decision H6).** Per email: one a minute and five an hour, the same as "Send the link again" for
  the confirmation email. Per client address: twenty an hour. The per-email ones stop someone filling a stranger's
  inbox; the per-address one stops one place from walking through a list of addresses.
- **Counted for every email typed, with an account or not.** The service asks the limits before it looks for the
  account. If only real accounts were counted, a "limit reached" could hint which addresses have one. The answer is
  204 either way.
- **`addressKey`.** The shop's rule from `@omnivo/contracts`: an IPv4 address as it is, an IPv6 address cut to its
  /64. A home connection gets a whole /64 of IPv6 addresses, so counting single addresses would count nothing.
- **One `MULTI` round trip, `INCR` before the check.** Two requests at the same moment both increase the count
  first, so they can't both see "nothing yet". `EXPIRE … NX` starts a window at its first count and never moves its
  end.
- **Keys are hashes.** Redis needs to tell two emails apart, not to read them. A dump of Redis should not list who
  asked for a new password.
- **Redis down is a 500, not "no limit".** The same choice as the other limits: without Redis there is nothing that
  stops a script.
- **The cost:** a stranger who types someone's address five times uses up that person's hour. Every per-email limit
  has this; dropping the per-email limit would let anyone fill the inbox instead.

### The emails

```ts
import { type LanguageCode, PASSWORD_RESET_TTL_MINUTES } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

interface PasswordResetEmailInput {
  to: string;
  fullName: string;
  // {APP_ORIGIN}/reset-password#<token> (resetPasswordLink in @omnivo/contracts)
  link: string;
  language: LanguageCode;
}

interface Copy {
  subject: string;
  intro: string;
  button: string;
  expiry: string;
  reason: string;
}

// Step 30. Same shape as verification-email.ts: one language per email, both written side by side
// so satisfies keeps them equal. No workspace's name: a password belongs to the person, and they
// may be in several workspaces.
function copy(input: PasswordResetEmailInput): Record<LanguageCode, Copy> {
  const name = input.fullName;
  const minutes = String(PASSWORD_RESET_TTL_MINUTES);
  return {
    en: {
      subject: 'Set a new password for Omnivo',
      intro: `Hi ${name}, someone asked to set a new password for the Omnivo account of this email address. Open the link to choose one.`,
      button: 'Set a new password',
      expiry: `The link works for ${minutes} minutes, once. Setting the new password signs you out on every device.`,
      reason: 'If you did not ask for this, ignore this email. Your password stays as it is.',
    },
    bn: {
      subject: 'Omnivo-র জন্য নতুন পাসওয়ার্ড দিন',
      intro: `${name}, এই ইমেইল ঠিকানার Omnivo অ্যাকাউন্টের জন্য কেউ নতুন পাসওয়ার্ড চেয়েছে। নতুন পাসওয়ার্ড বেছে নিতে লিংকটা খুলুন।`,
      button: 'নতুন পাসওয়ার্ড দিন',
      expiry: `লিংকটা ${minutes} মিনিট কাজ করে, একবারই। নতুন পাসওয়ার্ড দিলে সব ডিভাইস থেকে সাইন আউট হয়ে যাবে।`,
      reason: 'আপনি না চাইলে এই ইমেইল উপেক্ষা করুন। আপনার পাসওয়ার্ড যেমন আছে তেমনই থাকবে।',
    },
  } satisfies Record<LanguageCode, Copy>;
}

export function passwordResetEmail(input: PasswordResetEmailInput): MailMessage {
  const text = copy(input)[input.language];
  const body = {
    language: input.language,
    intro: text.intro,
    button: { label: text.button, href: input.link },
    footer: [text.expiry, text.reason],
  };
  return { to: input.to, subject: text.subject, text: emailText(body), html: emailHtml(body) };
}
```

Built like `verification-email.ts`: both languages side by side under `satisfies Record<LanguageCode, Copy>`, so a
sentence missing in one language fails the type check. One language per email, the person's own (`users.language`,
English when it is still empty). There is no workspace's name in it: the password is the person's, for every
workspace. The minutes come from `PASSWORD_RESET_TTL_MINUTES`, so the email can't say a different number than the
API enforces. The person's name goes through the layout's `escapeHtml` (the layout escapes every text), so a name
typed as HTML stays text.

```ts
import type { LanguageCode } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

interface PasswordChangedEmailInput {
  to: string;
  fullName: string;
  // {APP_ORIGIN}/login: the person signs in with the new password (decision H3)
  signInLink: string;
  language: LanguageCode;
}

interface Copy {
  subject: string;
  intro: string;
  button: string;
  warning: string;
}

// Step 30 (decision H5): sent after a reset link set a new password. If someone else got into the
// inbox and used the link, this is how the owner of the address finds out. No time in it: a person
// has no time zone of their own (each workspace has one), and the email arrives within a minute.
function copy(input: PasswordChangedEmailInput): Record<LanguageCode, Copy> {
  const name = input.fullName;
  return {
    en: {
      subject: 'Your Omnivo password was changed',
      intro: `Hi ${name}, the password of your Omnivo account was changed with a "Forgot password?" link, and every device was signed out.`,
      button: 'Sign in',
      warning:
        'If you did not change it, set a new password now with "Forgot password?" on the sign-in page, and tell your workspace owner.',
    },
    bn: {
      subject: 'আপনার Omnivo পাসওয়ার্ড বদলানো হয়েছে',
      intro: `${name}, "পাসওয়ার্ড ভুলে গেছেন?" লিংক দিয়ে আপনার Omnivo অ্যাকাউন্টের পাসওয়ার্ড বদলানো হয়েছে, আর সব ডিভাইস থেকে সাইন আউট হয়েছে।`,
      button: 'সাইন ইন',
      warning:
        'আপনি না বদলে থাকলে এখনই সাইন ইন পেজের "পাসওয়ার্ড ভুলে গেছেন?" দিয়ে নতুন পাসওয়ার্ড দিন, আর আপনার workspace owner-কে জানান।',
    },
  } satisfies Record<LanguageCode, Copy>;
}

export function passwordChangedEmail(input: PasswordChangedEmailInput): MailMessage {
  const text = copy(input)[input.language];
  const body = {
    language: input.language,
    intro: text.intro,
    button: { label: text.button, href: input.signInLink },
    footer: [text.warning],
  };
  return { to: input.to, subject: text.subject, text: emailText(body), html: emailHtml(body) };
}
```

The notice after a reset (decision H5). If someone else read the inbox and used the link, this email is how the
owner of the address finds out, and the button and the last line say what to do. It has no time in it: a person
has no time zone of their own (each workspace has one), and the email arrives within a minute of the change. The
Bangla words for "Forgot password?" here must be the sign-in page's own (30.5 adds them as
`পাসওয়ার্ড ভুলে গেছেন?`).

```ts
import { describe, expect, it } from 'vitest';

import { passwordResetEmail } from './password-reset-email.js';

const input = {
  to: 'farhana@rahmangarments.com',
  fullName: 'Farhana Rahman',
  link: 'http://localhost:5173/reset-password#abc',
} as const;

describe('passwordResetEmail', () => {
  it('has the link as its button, and says how long it works', () => {
    const mail = passwordResetEmail({ ...input, language: 'en' });
    expect(mail.to).toBe('farhana@rahmangarments.com');
    expect(mail.subject).toBe('Set a new password for Omnivo');
    expect(mail.text).toContain('Set a new password: http://localhost:5173/reset-password#abc');
    expect(mail.html).toContain('href="http://localhost:5173/reset-password#abc"');
    expect(mail.text).toContain('The link works for 60 minutes, once.');
    expect(mail.text).toContain('Your password stays as it is.');
  });

  it('is written in the person’s language', () => {
    const mail = passwordResetEmail({ ...input, language: 'bn' });
    expect(mail.subject).toBe('Omnivo-র জন্য নতুন পাসওয়ার্ড দিন');
    expect(mail.html).toContain('<html lang="bn">');
    expect(mail.text).toContain('লিংকটা 60 মিনিট কাজ করে');
  });

  it('escapes a name that looks like HTML', () => {
    const mail = passwordResetEmail({
      ...input,
      fullName: '<a href="https://evil.example">Farhana</a>',
      language: 'en',
    });
    expect(mail.html).not.toContain('<a href="https://evil.example">');
  });
});
```

```ts
import { describe, expect, it } from 'vitest';

import { passwordChangedEmail } from './password-changed-email.js';

const input = {
  to: 'farhana@rahmangarments.com',
  fullName: 'Farhana Rahman',
  signInLink: 'http://localhost:5173/login',
} as const;

describe('passwordChangedEmail', () => {
  it('says the password changed, and what to do if it was not them', () => {
    const mail = passwordChangedEmail({ ...input, language: 'en' });
    expect(mail.subject).toBe('Your Omnivo password was changed');
    expect(mail.text).toContain('every device was signed out');
    expect(mail.text).toContain('Sign in: http://localhost:5173/login');
    expect(mail.text).toContain('If you did not change it');
  });

  it('is written in the person’s language', () => {
    const mail = passwordChangedEmail({ ...input, language: 'bn' });
    expect(mail.subject).toBe('আপনার Omnivo পাসওয়ার্ড বদলানো হয়েছে');
    expect(mail.html).toContain('<html lang="bn">');
  });
});
```

The tests check the link is the button (in the HTML and in the plain text), the number of minutes, the language,
and that a name that looks like HTML is escaped.

### The worker's side

```ts
import { Inject, Injectable } from '@nestjs/common';
import { PASSWORD_RESET_TTL_MINUTES, resetPasswordLink } from '@omnivo/contracts';
import { type Db, passwordResets, users } from '@omnivo/db';
import { and, eq } from 'drizzle-orm';

import type { WorkerConfig } from '../config.js';
import { CONFIG, DB } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { passwordChangedEmail } from '../mail/password-changed-email.js';
import { passwordResetEmail } from '../mail/password-reset-email.js';
import { newVerificationToken } from './verification-token.js';

// Step 30: the worker's two account emails (account-mail-job.ts). password_resets and users are
// global tables with no RLS, so the plain pool (omnivo_app) reads them, with no tenant context.
@Injectable()
export class PasswordResetMail {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  // The "Forgot password?" link, in VerificationEmailHandler's three steps. The token is made here,
  // right before sending, so it never sits in Redis, in the API's memory or in a backup. The same
  // kind of token as the confirmation link's: 32 random bytes, only the SHA-256 stored.
  async sendResetLink(userId: string): Promise<void> {
    const { token, hash } = newVerificationToken();

    // Step 1 (own transaction): check there is still something to send, and store the new hash.
    // It commits BEFORE the email goes out: a link in someone's inbox has to work already.
    const context = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          sentAt: passwordResets.sentAt,
          usedAt: passwordResets.usedAt,
          email: users.email,
          fullName: users.fullName,
          language: users.language,
        })
        .from(passwordResets)
        .innerJoin(users, eq(users.id, passwordResets.userId))
        .where(eq(passwordResets.userId, userId))
        // Only the link's row: a new request at the same moment waits for us
        .for('update', { of: passwordResets });
      // Nothing to send: no row (the account was deleted), a link already out (sent_at set: this
      // job ran before and crashed after the send, or a newer request's job sent first; a second
      // email would only kill the first link), or the link was used already. No row: undefined,
      // which is not null, so it ends here too
      if (row?.sentAt !== null || row.usedAt !== null) return null;

      // A fresh hour from now, not from the request: the hour counts from the email it is in
      await tx
        .update(passwordResets)
        .set({
          tokenHash: hash,
          expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
        })
        .where(eq(passwordResets.userId, userId));
      return row;
    });
    if (!context) return;

    // Step 2: the email, outside any transaction, so a slow mail server holds no lock. If this
    // throws, the job is retried: step 1 runs again with a new token, and this unsent link simply
    // never works.
    await this.mail.send(
      passwordResetEmail({
        to: context.email,
        fullName: context.fullName,
        link: resetPasswordLink(this.config.appOrigin, token),
        language: context.language ?? 'en',
      }),
    );

    // Step 3: mark it sent, only if the hash is still ours. A newer request while we were sending
    // set it back to NULL, and its row waits for its own email: it must not look sent.
    await this.db
      .update(passwordResets)
      .set({ sentAt: new Date() })
      .where(and(eq(passwordResets.userId, userId), eq(passwordResets.tokenHash, hash)));
  }

  // "Your password was changed" (decision H5). No token and no state: a retry after a crash can
  // send it twice, which is harmless. An account deleted meanwhile gets nothing.
  async sendPasswordChanged(userId: string): Promise<void> {
    const [user] = await this.db
      .select({ email: users.email, fullName: users.fullName, language: users.language })
      .from(users)
      .where(eq(users.id, userId));
    if (!user) return;
    await this.mail.send(
      passwordChangedEmail({
        to: user.email,
        fullName: user.fullName,
        signInLink: `${this.config.appOrigin}/login`,
        language: user.language ?? 'en',
      }),
    );
  }
}
```

`sendResetLink` is the confirmation email's handler (`verification-email.handler.ts`) in three steps, with the same
reasons for each:

1. **In its own transaction, decide and store.** The row is read `FOR UPDATE`, so a new request at the same moment
   waits. Nothing is sent when there is no row (the account was deleted), when `sent_at` is set (a retry after a
   crash, or a newer job sent its link first; a second email would kill the first link) or when the link was used.
   Otherwise the new token's hash is stored, and `expires_at` is written again: the hour counts from the email, not
   from the click. This commits before the email goes out, so the link in the inbox works the moment it arrives.
2. **Send, outside any transaction.** A slow mail server holds no lock. If it fails, the job is tried again, step 1
   makes a new token, and the link that was never sent simply never works.
3. **Mark it sent, only if the hash is still ours.** If the person asked again while this email was going out, the
   row now waits for the newer link and must not look sent.

The token is made with the confirmation link's `newVerificationToken` (32 random bytes, SHA-256 in the database).
The name says "verification", but the rule is the same for any link that proves you can read an inbox; a second
copy of the function would only be a second place to get it wrong.

`password_resets` and `users` are global tables with no RLS, so the worker uses its plain pool (`DB`, which is
`omnivo_app`) with no tenant context. `sendPasswordChanged` has no state: a retry can send the notice twice, which
does no harm.

```ts
import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import {
  ACCOUNT_MAIL_QUEUE,
  accountMailJobSchema,
  isAccountMailKind,
} from '../auth/account-mail-job.js';
import { PasswordResetMail } from '../auth/password-reset-mail.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG } from '../infra/tokens.js';

// Step 30: the worker's side of the account-mail queue (auth/account-mail-queue.ts). Its own BullMQ
// worker, like the website's purge (website-purge-runner.ts): the jobs are not outbox events, and
// only worker/ may run a BullMQ Worker (.dependency-cruiser.cjs).
@Injectable()
export class AccountMailRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(AccountMailRunner.name);
  private worker: Worker | null = null;

  constructor(
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: PasswordResetMail,
  ) {}

  onApplicationBootstrap(): void {
    this.worker = new Worker(ACCOUNT_MAIL_QUEUE, (job) => this.process(job), {
      connection: { url: this.config.redisUrl },
      // Two at a time: each is one quick read and one email, and a person who asked for a link
      // should not wait behind a burst of "password changed" emails
      concurrency: 2,
    });
    this.worker.on('error', (error) => {
      this.logger.warn(`queue ${ACCOUNT_MAIL_QUEUE}: ${error.message}`);
    });
    this.worker.on('failed', (job, error) => {
      this.logger.warn(`account email ${String(job?.id)} failed: ${error.message}`);
    });
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }

  private async process(job: Job): Promise<void> {
    const data = accountMailJobSchema.safeParse(job.data);
    // A job we cannot read will never become readable: no retries
    if (!data.success || !isAccountMailKind(job.name)) {
      throw new UnrecoverableError(`Job ${String(job.id)} has broken data`);
    }
    const { userId } = data.data;
    switch (job.name) {
      case 'password_reset':
        await this.mail.sendResetLink(userId);
        return;
      case 'password_changed':
        await this.mail.sendPasswordChanged(userId);
        return;
      default: {
        // A kind added to ACCOUNT_MAIL_KINDS without a case here fails the type check
        const unknownKind: never = job.name;
        throw new UnrecoverableError(
          `Job ${String(job.id)} has an unknown kind ${String(unknownKind)}`,
        );
      }
    }
  }
}
```

The website purge runner's shape: a BullMQ `Worker` on the `account-mail` queue, started when the worker process
starts and closed before it stops. A job whose data or name can't be read throws `UnrecoverableError`, so BullMQ
does not try it five more times. The `switch` covers both kinds. Its `default` assigns `job.name` to a `never`: the
guard narrowed the name to the union, and both cases took it, so nothing is left. A third kind added to
`ACCOUNT_MAIL_KINDS` without a `case` would reach that line as a string, and the type check fails there. (Without
the `default`, a function that returns `Promise<void>` would just fall through, and the new kind would silently send
nothing.)

```diff
@@ -65,6 +65,7 @@ import { ProvisioningHandler } from '../setup/provisioning.handler.js';
 import { StockAccountsHandler } from '../setup/stock-accounts.handler.js';
 import { TaxRatesHandler } from '../setup/tax-rates.handler.js';
 import { WelcomeEmailHandler } from '../setup/welcome-email.handler.js';
+import { PasswordResetMail } from '../auth/password-reset-mail.js';
 import { VerificationEmailHandler } from '../auth/verification-email.handler.js';
 import { StorageService } from '../storage/storage.service.js';
 import { createCouriers } from '../shipping/create-couriers.js';
@@ -89,6 +90,7 @@ import { DomainRequestHandler } from '../storefront/domains/domain-request.handl
 import { DomainWork } from '../storefront/domains/domain-work.js';
 import { SyncLogCleanup } from '../sync/sync-log-cleanup.js';
 import { CloudflarePurger } from '../website/cloudflare-purge.js';
+import { AccountMailRunner } from './account-mail-runner.js';
 import { EventHandlers } from './handlers.js';
 import { JobRunner } from './job-runner.js';
 import { OutboxRelay } from './outbox-relay.js';
@@ -253,6 +255,10 @@ export class WorkerModule implements OnApplicationShutdown {
         // and queues each one in its tenant transaction; the email handler reads the team
         SubscriptionReminders,
         BillingReminderEmailHandler,
+        // Step 30: the account emails' own queue (the reset link, "password changed"). On the
+        // jobs' pool: password_resets and users are global tables omnivo_app reads
+        PasswordResetMail,
+        AccountMailRunner,
       ],
     };
   }
```

### The service

```diff
@@ -11,6 +11,7 @@ import {
 import {
   EMAIL_VERIFICATION_TTL_HOURS,
   type LoginInput,
+  PASSWORD_RESET_TTL_MINUTES,
   type MeResponse,
   type Preferences,
   type SignUpInput,
@@ -24,6 +25,7 @@ import {
   emailVerifications,
   membershipRoles,
   memberships,
+  passwordResets,
   roles,
   sessions,
   tenantSettings,
@@ -36,6 +38,7 @@ import { audit, created } from '../common/audit/audit.js';
 import { isUniqueViolation } from '../common/db/pg-errors.js';
 import { accessRevoked, AppError } from '../common/http/app-error.js';
 import { emit } from '../common/outbox/outbox.js';
+import { currentRequest } from '../common/request/request-context.js';
 import { runWithTenant } from '../common/tenant/tenant-context.js';
 import {
   setTenantContext,
@@ -45,6 +48,8 @@ import {
 import type { WithUser } from '../common/tenant/with-user.js';
 import { AUTH, DB, WITH_TENANT, WITH_USER } from '../infra/tokens.js';
 import { PermissionService } from '../rbac/permission.service.js';
+import { AccountMailQueue } from './account-mail-queue.js';
+import { PasswordResetLimits } from './password-reset-limits.js';
 import { pickWorkspace, type WorkspaceOption } from './pick-workspace.js';
 import { VerificationLimits } from './verification-limits.js';
 import { hashVerificationToken } from './verification-token.js';
@@ -83,6 +88,11 @@ function verificationLinkInvalid(): AppError {
   return new AppError(400, 'verification_link_invalid', 'This link no longer works.');
 }
 
+// Step 30: the same for a password reset link. One answer for unknown, used, ended and replaced
+function passwordResetLinkInvalid(): AppError {
+  return new AppError(400, 'password_reset_link_invalid', 'This link no longer works.');
+}
+
 function linkExpiresAt(): Date {
   return new Date(Date.now() + EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000);
 }
@@ -96,6 +106,8 @@ export class AuthService {
     @Inject(WITH_USER) private readonly withUser: WithUser,
     private readonly permissionService: PermissionService,
     private readonly verificationLimits: VerificationLimits,
+    private readonly passwordResetLimits: PasswordResetLimits,
+    private readonly accountMail: AccountMailQueue,
   ) {}
 
   // The workspace is made now, but no token is given out: the session Better Auth made waits in
@@ -257,6 +269,97 @@ export class AuthService {
     );
   }
 
+  // Step 30: "Forgot password?". Says nothing about the address, like resendVerification: no
+  // account and a limit reached end quietly, and the controller answers 204 to every request.
+  async forgotPassword(email: string): Promise<void> {
+    // The limits first, for every address typed, with an account or not (password-reset-limits.ts)
+    const address = currentRequest()?.ipAddress ?? null;
+    if (!(await this.passwordResetLimits.take(email, address))) return;
+
+    // users has no RLS (a global table). email went through emailSchema, so it is the address
+    // exactly as users.email has it
+    const [user] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email));
+    if (!user) return;
+
+    // One row per person. A new request kills the old link at once (token_hash NULL), and sent_at
+    // NULL tells the worker this row waits for an email. used_at NULL: a used link's row is
+    // reused for the next request. expires_at is only a placeholder until the worker writes the
+    // real one when it sends (the hour counts from the email). An unconfirmed address gets a link
+    // too: whoever reads the inbox may reset the password, and the address stays unconfirmed
+    // (decision H4; resetPassword never touches email_verified)
+    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
+    await this.db
+      .insert(passwordResets)
+      .values({ userId: user.id, expiresAt })
+      .onConflictDoUpdate({
+        target: passwordResets.userId,
+        set: { tokenHash: null, sentAt: null, usedAt: null, expiresAt },
+      });
+    // After the commit (the insert above is its own statement), so the worker finds the row. A
+    // queue that fails is logged; the answer stays 204 and the person can ask again in a minute
+    await this.accountMail.add('password_reset', user.id);
+  }
+
+  // Step 30: the link's page asks this when it opens. Reads only: the link still works once
+  async checkPasswordReset(token: string): Promise<void> {
+    if (!(await this.findWorkingReset(this.db, hashVerificationToken(token)))) {
+      throw passwordResetLinkInvalid();
+    }
+  }
+
+  // Step 30: the new password. It ends every sign-in of the person (decision H2): each session
+  // goes, and its refresh tokens with it (ON DELETE CASCADE), so every open tab and device is
+  // signed out at its next refresh, within the access token's 15 minutes. Devices are not revoked
+  // and their copy stays: the person signs in again on them. No session is given here (H3).
+  async resetPassword(token: string, password: string): Promise<void> {
+    const hash = hashVerificationToken(token);
+    // A quick look first, without a lock: a wrong or ended link costs no password hashing, so
+    // nobody can make the API burn CPU with made-up tokens
+    if (!(await this.findWorkingReset(this.db, hash))) throw passwordResetLinkInvalid();
+
+    // Hashed before the transaction: it is slow on purpose, and no row is locked meanwhile
+    const passwordHash = await this.auth.hashPassword(password);
+
+    const now = new Date();
+    const userId = await this.db.transaction(async (tx) => {
+      // FOR UPDATE and every rule again: the same link sent twice at once (a double click, two
+      // tabs). The second waits, then finds token_hash NULL and gets "no longer works".
+      const row = await this.findWorkingReset(tx, hash, { lock: true });
+      if (!row) return null;
+
+      if (!(await this.auth.savePasswordHash(tx, row.userId, passwordHash))) {
+        // Every account today has a password sign-in (sign-up makes it). One without would be a
+        // bug, not a person's mistake, so it is a 500 and the link stays unused
+        throw new Error(`User ${row.userId} has no password sign-in to change`);
+      }
+      // token_hash NULL: a link works once. used_at is kept for support ("did they reset it?")
+      await tx
+        .update(passwordResets)
+        .set({ tokenHash: null, usedAt: now })
+        .where(eq(passwordResets.userId, row.userId));
+      // Every sign-in of the person, the staff console's too (it signs in with the same password).
+      // The cascade takes refresh_tokens and the console's refresh tokens; a confirmation link
+      // waiting for its email keeps working (email_verifications.session_id is SET NULL: the link
+      // confirms the address, then the person signs in with the new password)
+      await tx.delete(sessions).where(eq(sessions.userId, row.userId));
+      return row.userId;
+    });
+    if (userId === null) throw passwordResetLinkInvalid();
+
+    // After the commit. Each workspace's owner sees it in their own audit log, because the
+    // person's password opens all of them. A crash between the commit and here loses only these
+    // rows and the email; the password is changed either way.
+    for (const workspace of await this.listWorkspaces(userId)) {
+      await this.recordInTenant(workspace.tenantId, {
+        action: 'auth.password_reset',
+        entityType: 'user',
+        entityId: userId,
+        actorUserId: userId,
+      });
+    }
+    await this.accountMail.add('password_changed', userId);
+  }
+
   async login(input: LoginInput): Promise<IssuedTokens> {
     // Step 3b: the password first. Until the person has proved who they are, nothing about
     // workspaces is read, so a stranger cannot learn which addresses exist.
@@ -469,6 +572,28 @@ export class AuthService {
     return row;
   }
 
+  // Step 30: the reset row of a link that works now: this hash, not used, not ended. With lock, the
+  // row is held until the caller's transaction ends (resetPassword). The hash is unique, so there
+  // is at most one row
+  private async findWorkingReset(
+    executor: Db | Transaction,
+    hash: string,
+    options: { lock: boolean } = { lock: false },
+  ): Promise<{ userId: string } | undefined> {
+    const query = executor
+      .select({ userId: passwordResets.userId })
+      .from(passwordResets)
+      .where(
+        and(
+          eq(passwordResets.tokenHash, hash),
+          isNull(passwordResets.usedAt),
+          gt(passwordResets.expiresAt, new Date()),
+        ),
+      );
+    const [row] = options.lock ? await query.for('update') : await query;
+    return row;
+  }
+
   // public রুট (লগইন) বা অন্য টেন্যান্টে (switch) — তখনো ALS-এ ঠিক টেন্যান্ট বসিয়ে audit
   private recordInTenant(tenantId: string, event: Parameters<typeof audit>[1]): Promise<void> {
     return runWithTenant(tenantId, () => this.withTenant((tx) => audit(tx, event)));
```

**`forgotPassword(email)`**

- **The limits first, then the account.** See "The limits". The client address comes from the request context
  (`currentRequest()?.ipAddress`), the same place the staff sign-in reads it, so `TRUST_PROXY` on the servers gives
  the real address behind Cloudflare and Caddy.
- **No account: return.** The controller answers 204 either way. Someone typing addresses can't learn which ones
  have an account. (A request for a real account does one more database write and one Redis call, a few
  milliseconds. That timing difference is much smaller than the network's own noise.)
- **An upsert on the person's row.** `token_hash: null` kills the old link at once, `sent_at: null` tells the worker
  an email is waiting, and `used_at: null` lets a used row be reused. `expires_at` is a placeholder until the worker
  writes the real one.
- **An unconfirmed address gets a link too (decision H4).** Whoever reads the inbox may set a password. The reset
  never touches `email_verified`, so the person still has to open the confirmation link, and the sign-in still
  refuses until they do.
- **The job is added after the row is saved.** The insert is its own statement, committed before `add` runs, so the
  worker always finds the row.

**`checkPasswordReset(token)`**

The link's page asks this when it opens (30.5), so nobody types a new password into a link that has already
ended. It only reads: the link still works once, for the reset.

**`resetPassword(token, password)`**

- **A look without a lock first.** A wrong or ended token gets its 400 before any password is hashed. Otherwise
  anyone could make the API spend 100 ms of CPU per made-up token.
- **Hash, then the transaction.** See "The password in the auth package".
- **Every rule again, `FOR UPDATE`.** Two clicks on "Set password" at once: the second one waits for the first
  transaction, then finds `token_hash` `NULL` and gets "This link no longer works". So a link works exactly once.
- **`token_hash` to `NULL`, `used_at` to now.** The link is dead, and support can still see when it was used.
- **Every session of the person goes (decision H2).** `DELETE FROM sessions WHERE user_id = …`. The cascade takes
  the refresh tokens with them, so every tab and device fails its next refresh (within the 15 minutes an access
  token lives) and shows the sign-in page. The Admin console's sign-ins go too: a staff member signs in with the
  same password. Devices are not revoked and their sealed copy stays: after the person signs in again, the device
  works as before. A confirmation link that is still waiting keeps working: `email_verifications.session_id` is `ON
  DELETE SET NULL`, so opening it confirms the address and then says to sign in.
- **No sign-in in the answer (decision H3).** The person signs in with the new password, which picks the workspace
  and checks the email like any other sign-in.
- **After the commit: one audit row per workspace, and the notice.** Each workspace's owner sees "password reset"
  in their own audit log, because the password opens every one of them. `recordInTenant` writes each in its own
  tenant transaction (the audit table has RLS). These come after the commit, like the sign-in's own audit row: a
  crash just then loses these rows and the email, never the new password.

`findWorkingReset` is the one place that says what a working link is (this hash, not used, not ended). The check,
the quick look and the locked read all use it, so they can never disagree. It takes `Db | Transaction`, because the
first two run on the pool and the last inside the transaction.

### The routes

```diff
@@ -48,6 +48,33 @@ export class AuthController {
     await this.authService.resendVerification(body.email);
   }
 
+  // Step 30: always 204 (the service ends quietly for an unknown address)
+  @Endpoint(routes.auth.forgotPassword)
+  async forgotPassword({ body }: RouteInput<typeof routes.auth.forgotPassword>): Promise<void> {
+    await this.authService.forgotPassword(body.email);
+  }
+
+  // no-store: the answer says whether a link works now, so no cache may keep it
+  @Endpoint(routes.auth.checkPasswordReset)
+  @Header('Cache-Control', 'no-store')
+  async checkPasswordReset({
+    body,
+  }: RouteInput<typeof routes.auth.checkPasswordReset>): Promise<void> {
+    await this.authService.checkPasswordReset(body.token);
+  }
+
+  // The refresh cookie goes too: the reset ended every session, so a cookie this browser still
+  // holds renews nothing, and the sign-in page should not try it
+  @Endpoint(routes.auth.resetPassword)
+  @Header('Cache-Control', 'no-store')
+  async resetPassword(
+    { body }: RouteInput<typeof routes.auth.resetPassword>,
+    @Res({ passthrough: true }) reply: FastifyReply,
+  ): Promise<void> {
+    await this.authService.resetPassword(body.token, body.password);
+    clearRefreshCookie(reply, this.config.secureCookies);
+  }
+
   @Endpoint(routes.auth.login)
   @Header('Cache-Control', 'no-store')
   async login(
```

- **`forgotPassword` has no `Cache-Control`.** It answers 204 with no body, the same as `resendVerification`.
- **`no-store` on the other two.** The check's answer says whether a link works right now, and no proxy or browser
  may keep it.
- **The reset clears the refresh cookie.** Every session ended, so the cookie this browser may still hold renews
  nothing. Without clearing it, the sign-in page would first try a refresh that can only fail.

```diff
@@ -1,15 +1,18 @@
 import { Module } from '@nestjs/common';
 
 import { RbacModule } from '../rbac/rbac.module.js';
+import { AccountMailQueue } from './account-mail-queue.js';
 import { AuthController } from './auth.controller.js';
 import { AuthService } from './auth.service.js';
 import { MeController } from './me.controller.js';
+import { PasswordResetLimits } from './password-reset-limits.js';
 import { VerificationLimits } from './verification-limits.js';
 
 @Module({
   imports: [RbacModule],
   controllers: [AuthController, MeController],
-  providers: [AuthService, VerificationLimits],
+  // Step 30: the reset's limits and the account emails' queue
+  providers: [AuthService, VerificationLimits, PasswordResetLimits, AccountMailQueue],
   exports: [AuthService],
 })
 export class AuthModule {}
```

The API's side only: the limits and the queue. The worker's side (`PasswordResetMail`, `AccountMailRunner`) is in
`worker.module.ts`, because the API process must never run a queue worker.

### The OpenAPI file

Run `pnpm gen:openapi`. It adds the three routes to `packages/contracts/openapi.json`; `pnpm test:openapi` (in CI)
fails while the file is behind the contracts. The file is generated, so it is not shown here.

**Checks run for 30.3:** the API type check (`NODE_OPTIONS=--max-old-space-size=4096`), the `@omnivo/auth` type
check and build, ESLint on `apps/api/src/auth`, `mail`, `worker` and `packages/auth/src`, Prettier, the API's unit
tests (47 files, 388 tests, `src/contract.spec.ts` green again), `pnpm boundaries` (no violations) and
`pnpm test:openapi`. The routes are tested against a real database, Redis and Mailpit in 30.4.

## 30.4 The API tests

One new file, `apps/api/src/auth/password-reset.int.spec.ts`. It runs the real API, the real worker, Postgres, Redis
and Mailpit (testcontainers, like `invitations.int.spec.ts`), so every test reads the email a person would get and
clicks the link in it. Nothing in the code under test changed in this part.

### Setup and helpers

```ts
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { problemSchema, type SignUpInput } from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REDIS } from '../infra/tokens.js';
import {
  createTestApp,
  createTestWorker,
  eventually,
  lockWaitsOfApi,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  type TestMail,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import {
  type SignedIn,
  sessionOf,
  signUp,
  verificationTokenFor,
  verifyEmail,
} from '../testing/http.js';
import { lastMailTo } from '../testing/mailpit.js';

// Step 30: "Forgot password?" end to end: the API's three routes, the worker's emails through
// Mailpit, the limits in Redis. Every test has its own person and its own client address, because
// the limits count per email and per address across the whole file.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

const RESET_SUBJECT = 'Set a new password for Omnivo';
const CHANGED_SUBJECT = 'Your Omnivo password was changed';

let pg: TestPostgres;
let redis: TestRedis;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
// Reads the global tables and the audit log from outside the API
let superuser: postgres.Sql;

beforeAll(async () => {
  [pg, redis, mail] = await Promise.all([startPostgres(), startRedis(), startMail()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  // The real worker: the link is made there (account-mail-runner.ts), so a test that reads the
  // email reads the link a person would get
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
    }),
  );
  superuser = postgres(pg.superuserUrl, { max: 1 });
}, 120_000);

afterAll(async () => {
  await superuser.end();
  await worker.close();
  await app.close();
  await Promise.all([pg.container.stop(), redis.container.stop(), mail.container.stop()]);
});
```

- **The worker runs in the test (`createTestWorker` with Mailpit).** The link is made in the worker, right before the
  email goes out (30.3). A test that wrote its own token into the table, like `verificationTokenFor` does for the
  confirmation link, would skip the part most likely to break: the link in the email must match the hash in the row.
- **`superuser`** reads `password_resets`, `sessions`, `refresh_tokens` and `audit_logs` from outside the API. The
  first three have no RLS, but the audit log has, and the test reads rows of two workspaces at once.

```ts
// One owner per test, in their own workspace
function person(slug: string): SignUpInput {
  return {
    companyName: `${slug} Ltd.`,
    workspaceSlug: slug,
    fullName: 'Sumi Akter',
    email: `sumi@${slug}.com`,
    password: 'Depot-Rangpur-2026',
  };
}

const NEW_PASSWORD = 'Lc-opened-Chattogram-2027';

// light-my-request takes remoteAddress as the socket's address, which is what the API counts with
// no proxy in front (trustProxy off), as in testing/staff.ts
function forgot(email: string, address: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/forgot-password',
    remoteAddress: address,
    payload: { email },
  });
}

function check(token: string): Promise<InjectResponse> {
  return app.inject({ method: 'POST', url: '/auth/reset-password/check', payload: { token } });
}

function reset(token: string, password = NEW_PASSWORD): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/reset-password',
    payload: { token, password },
  });
}

function login(email: string, password: string): Promise<InjectResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password, keepSignedIn: true },
  });
}

function refresh(refreshToken: string): Promise<InjectResponse> {
  return app.inject({ method: 'POST', url: '/auth/refresh', cookies: { omnivo_rt: refreshToken } });
}

function codeOf(response: InjectResponse): string {
  return problemSchema.parse(response.json()).code;
}

// The link in the newest reset email to this address, read the way a person would click it.
// other: wait for an email whose link is not this one (a second request's email)
async function resetTokenFor(email: string, other?: string): Promise<string> {
  return eventually(async () => {
    const message = await lastMailTo(mail.apiUrl, email, RESET_SUBJECT);
    const token = /http:\/\/localhost:5173\/reset-password#([\w-]+)/.exec(message.text)?.[1];
    if (!token) throw new Error('no reset link in the email');
    if (token === other) throw new Error('still the first email');
    return token;
  });
}

async function resetRowOf(
  email: string,
): Promise<{ tokenHash: string | null; sentAt: Date | null; usedAt: Date | null } | undefined> {
  const [row] = await superuser<
    { tokenHash: string | null; sentAt: Date | null; usedAt: Date | null }[]
  >`
    SELECT r.token_hash AS "tokenHash", r.sent_at AS "sentAt", r.used_at AS "usedAt"
    FROM password_resets r JOIN users u ON u.id = r.user_id
    WHERE u.email = ${email}`;
  return row;
}

// The per-minute counters only, as if a minute had passed: a test that needs a second request for
// one email does not wait 60 seconds. The hour's counters stay, so they are still tested
async function aMinuteLater(): Promise<void> {
  const client = app.get<symbol, Redis>(REDIS);
  const keys = await client.keys('password-reset:emailMinute:*');
  if (keys.length > 0) await client.del(...keys);
}
```

- **Every test has its own person and its own client address.** The limits count per email and per address in
  Redis, and Redis lives as long as the file. Two tests that shared an address could reach the 20 an hour together
  and fail in an order that depends on which test ran first.
- **`remoteAddress` on `forgot`.** light-my-request uses it as the socket's address. The API runs with `trustProxy`
  off in the tests, so this is the address the limits count. The other routes have no limit, so they use the
  default address.
- **`resetTokenFor` reads the link out of the email text** with the app's real address
  (`http://localhost:5173/reset-password#…`), so a wrong path or a token in the query string instead of the hash
  would fail here. `other` waits for a newer email: Mailpit lists the newest first, but the second email can take a
  moment, and without `other` the test would read the first email again.
- **`aMinuteLater` deletes only the per-minute counters.** Waiting 60 seconds in a test is too slow, and changing the
  limits for the tests would test other numbers than production's. The hour's counters and the address's are kept,
  so the limits test below still meets them. The key prefix (`password-reset:emailMinute:`) is the one thing this
  test knows about the inside of `password-reset-limits.ts`.

### Asking for a link

```ts
describe('asking for a link', () => {
  it('answers 204 for an address with no account, and keeps nothing for it', async () => {
    // Tests in a file run one after another, so the count can't move under this one
    const count = async (): Promise<number | undefined> =>
      (await superuser<{ n: number }[]>`SELECT count(*)::int AS n FROM password_resets`)[0]?.n;
    const before = await count();
    const response = await forgot('nobody@sylhet-pharmacy.com', '203.0.113.10');
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(await count()).toBe(before);
  });

  it('emails a link to the address, and the link’s page can check it without using it', async () => {
    const sumi = person('rangpur-depot');
    await signUp(app, sumi);

    expect((await forgot(sumi.email, '203.0.113.11')).statusCode).toBe(204);
    const token = await resetTokenFor(sumi.email);

    // Checked twice: a check reads only, so the link still works after it
    for (let i = 0; i < 2; i += 1) {
      const checked = await check(token);
      expect(checked.statusCode).toBe(204);
      expect(checked.headers['cache-control']).toBe('no-store');
    }
    // The worker marked it sent, and the row holds only a hash, never the token
    const row = await resetRowOf(sumi.email);
    expect(row?.sentAt).not.toBeNull();
    expect(row?.tokenHash).not.toBe(token);
  });
});
```

- **No account: 204 with no body, and no row.** The answer must look the same as for a real account (decision H6),
  and nothing may be kept for an address nobody owns. The count is safe to compare because the tests in one file
  run one after another.
- **The check is called twice.** It only reads, so a page that is opened again (a reload, a second tab) still finds
  the link working. `no-store` is checked on its answer, as the route promises.
- **The row holds a hash, never the token.** A copy of the database must not give anyone a working link.

### Setting the new password

```ts
describe('setting the new password', () => {
  it('changes the password once: the old one stops, the new one works, the link dies', async () => {
    const sumi = person('bogura-mills');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.20');
    const token = await resetTokenFor(sumi.email);

    const done = await reset(token);
    expect(done.statusCode).toBe(204);
    expect(done.headers['cache-control']).toBe('no-store');
    // The refresh cookie is cleared (an empty value that has already ended)
    const cleared = done.cookies.find((c) => c.name === 'omnivo_rt');
    expect(cleared?.value).toBe('');

    // A link works once: the check, and a second reset, get the one "no longer works" answer
    expect(codeOf(await check(token))).toBe('password_reset_link_invalid');
    const again = await reset(token, 'Another-password-2027');
    expect(again.statusCode).toBe(400);
    expect(codeOf(again)).toBe('password_reset_link_invalid');

    expect((await login(sumi.email, sumi.password)).statusCode).toBe(401);
    expect((await login(sumi.email, NEW_PASSWORD)).statusCode).toBe(200);
    expect((await resetRowOf(sumi.email))?.usedAt).not.toBeNull();
  });

  it('emails "your password was changed", with a link to the sign-in page', async () => {
    const sumi = person('jessore-traders');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.21');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    const changed = await eventually(() => lastMailTo(mail.apiUrl, sumi.email, CHANGED_SUBJECT));
    expect(changed.text).toContain('http://localhost:5173/login');
    // No reset link in it: the notice can't be used to change the password again
    expect(changed.text).not.toContain('/reset-password');
  });

  it('refuses a password that is too short as a field error, and keeps the link', async () => {
    const sumi = person('comilla-feeds');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.22');
    const token = await resetTokenFor(sumi.email);

    const refused = await reset(token, 'short');
    expect(refused.statusCode).toBe(400);
    expect(problemSchema.parse(refused.json()).fieldErrors).toEqual({
      password: ['password_too_short'],
    });
    expect((await check(token)).statusCode).toBe(204);
  });

  it('lets only one of two resets with the same link through, and never fails with a 5xx', async () => {
    const sumi = person('khulna-fish');
    await signUp(app, sumi);
    await forgot(sumi.email, '203.0.113.23');
    const token = await resetTokenFor(sumi.email);

    // A double click, or two tabs, at the same moment for sure: the test holds the link's row, sends
    // both, and lets go only once both wait for it. Sent plainly, one request hashes its password
    // while the other commits, so the test would pass without the row lock too (tried on purpose)
    let sent: Promise<InjectResponse>[] = [];
    await superuser.begin(async (tx) => {
      await tx`
        SELECT 1 FROM password_resets
        WHERE user_id = (SELECT id FROM users WHERE email = ${sumi.email}) FOR UPDATE`;
      sent = [reset(token, 'First-tab-password-2027'), reset(token, 'Second-tab-password-2027')];
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
    });
    const answers = await Promise.all(sent);
    expect(answers.map((a) => a.statusCode).sort()).toEqual([204, 400]);
    const winner = answers[0]?.statusCode === 204 ? 'First' : 'Second';
    expect((await login(sumi.email, `${winner}-tab-password-2027`)).statusCode).toBe(200);
  });
});
```

- **The first test is the whole happy path:** 204, the refresh cookie cleared (an empty value), the link dead for the
  check and for a second reset, the old password refused, the new one working, and `used_at` set for support.
- **"Your password was changed" has a sign-in link and no reset link.** The notice goes to the same inbox; it must
  not be a second way to change the password.
- **A short password is a field error and costs nothing.** The schema refuses it before the service runs, so the
  link still works and the person tries again on the same page.
- **The race is forced, not hoped for.** Two resets sent with `Promise.all` do not really overlap: each one hashes
  the new password first, which takes long enough that one transaction commits before the other starts. A test
  written that way passed even with the row lock (`FOR UPDATE`) taken out of `resetPassword`; this was tried on
  purpose. So the test holds the link's row itself, sends both resets, waits until both API connections wait for
  that lock (`lockWaitsOfApi`, as in `cod.int.spec.ts`), and only then lets go. With the lock, the second request
  waits, then finds `token_hash` NULL and gets 400. Without it, both get 204 and the test fails with
  `[204, 204]`. The password that works afterwards is the winner's, so the loser's password was never saved.

### A link that no longer works

```ts
describe('a link that no longer works', () => {
  it('gives an unknown link, an ended one and a replaced one the same answer', async () => {
    const sumi = person('narsingdi-textiles');
    await signUp(app, sumi);

    // Unknown: well formed, never sent
    expect(codeOf(await check('a'.repeat(43)))).toBe('password_reset_link_invalid');

    // Replaced: a new request kills the old link at once, before its own email is sent
    await forgot(sumi.email, '203.0.113.30');
    const first = await resetTokenFor(sumi.email);
    await aMinuteLater();
    await forgot(sumi.email, '203.0.113.30');
    expect(codeOf(await check(first))).toBe('password_reset_link_invalid');
    const second = await resetTokenFor(sumi.email, first);
    expect((await check(second)).statusCode).toBe(204);

    // Ended: an hour after its email
    await superuser`
      UPDATE password_resets SET expires_at = now() - interval '1 minute'
      WHERE user_id = (SELECT id FROM users WHERE email = ${sumi.email})`;
    expect(codeOf(await check(second))).toBe('password_reset_link_invalid');
    expect(codeOf(await reset(second))).toBe('password_reset_link_invalid');
    // Nothing changed: the old password still works
    expect((await login(sumi.email, sumi.password)).statusCode).toBe(200);
  });
});
```

Unknown, replaced and ended links get one answer, `password_reset_link_invalid`, so the page can't tell a stranger
which of the three it was. The replaced link is checked right after the second request, before its email is sent:
the request itself sets `token_hash` to NULL, so the old link stops at once, not when the new email arrives. The
ended link is made by moving `expires_at` back a minute, and the old password still working at the end shows that a
refused reset changed nothing.

### What the reset ends

```ts
describe('what the reset ends', () => {
  it('ends every session of the person, and nobody else’s', async () => {
    const sumi = person('gazipur-knit');
    const rafiq = person('savar-leather');
    rafiq.email = 'rafiq@savar-leather.com';
    const first = await signUp(app, sumi);
    const second: SignedIn = sessionOf(await login(sumi.email, sumi.password));
    const other = await signUp(app, rafiq);

    await forgot(sumi.email, '203.0.113.40');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    // Both of Sumi's sign-ins (two devices) end at their next refresh: the sessions are gone, and
    // their refresh tokens with them (ON DELETE CASCADE)
    expect((await refresh(first.refreshToken)).statusCode).toBe(401);
    expect((await refresh(second.refreshToken)).statusCode).toBe(401);
    const [left] = await superuser<{ sessions: number; tokens: number }[]>`
      SELECT
        (SELECT count(*)::int FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE u.email = ${sumi.email}) AS sessions,
        (SELECT count(*)::int FROM refresh_tokens t JOIN sessions s ON s.id = t.session_id
          JOIN users u ON u.id = s.user_id WHERE u.email = ${sumi.email}) AS tokens`;
    expect(left).toEqual({ sessions: 0, tokens: 0 });

    // Rafiq is signed in as before
    expect((await refresh(other.refreshToken)).statusCode).toBe(200);
  });

  it('writes auth.password_reset in every workspace the person is in', async () => {
    const sumi = person('dinajpur-rice');
    const neighbour = person('rajshahi-mango');
    neighbour.email = 'owner@rajshahi-mango.com';
    await signUp(app, sumi);
    await signUp(app, neighbour);
    // Sumi in the second workspace too (an invitation's result, made with SQL)
    await superuser`
      INSERT INTO memberships (id, tenant_id, user_id)
      SELECT gen_random_uuid(), t.id, u.id FROM tenants t, users u
      WHERE t.slug = ${neighbour.workspaceSlug} AND u.email = ${sumi.email}`;

    await forgot(sumi.email, '203.0.113.41');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);

    const rows = await superuser<{ slug: string; actor: boolean }[]>`
      SELECT t.slug, (a.actor_user_id = u.id) AS actor
      FROM audit_logs a
      JOIN tenants t ON t.id = a.tenant_id
      JOIN users u ON u.email = ${sumi.email}
      WHERE a.action = 'auth.password_reset' AND a.entity_id = u.id
      ORDER BY t.slug`;
    expect(rows).toEqual([
      { slug: sumi.workspaceSlug, actor: true },
      { slug: neighbour.workspaceSlug, actor: true },
    ]);
  });

  it('keeps an unconfirmed address unconfirmed', async () => {
    const sumi = person('feni-poultry');
    // Signed up, but the confirmation link was never opened
    const signedUp = await app.inject({ method: 'POST', url: '/auth/sign-up', payload: sumi });
    expect(signedUp.statusCode).toBe(201);

    // Whoever reads the inbox may set a password. That proves the inbox, but the address stays
    // unconfirmed until its own link (decision H4): the reset never sets email_verified
    await forgot(sumi.email, '203.0.113.42');
    expect((await reset(await resetTokenFor(sumi.email))).statusCode).toBe(204);
    const verifiedNow = async (): Promise<boolean | undefined> =>
      (
        await superuser<{ verified: boolean }[]>`
          SELECT email_verified AS verified FROM users WHERE email = ${sumi.email}`
      )[0]?.verified;
    expect(await verifiedNow()).toBe(false);

    // The new password is right, so the sign-in asks for the address, as before the reset; its
    // email's link then lets the person in
    const refused = await login(sumi.email, NEW_PASSWORD);
    expect(refused.statusCode).toBe(403);
    expect(codeOf(refused)).toBe('email_not_verified');
    const opened = await verifyEmail(app, await verificationTokenFor(app, sumi.email));
    expect(opened.statusCode).toBe(200);
    expect(await verifiedNow()).toBe(true);
  });
});
```

- **Sessions (decision H2).** Sumi is signed in twice (two devices). After the reset both refresh tokens get 401,
  and the database has no session and no refresh token left for her. Rafiq, signed in at the same time, still
  refreshes: the delete is by the person, never wider.
- **The audit row in every workspace.** Sumi is made a member of a second workspace with SQL (what an accepted
  invitation leaves behind). The reset writes `auth.password_reset` in both, with her as the actor. The owner of
  either workspace sees it in their own audit log.
- **An unconfirmed address stays unconfirmed (decision H4).** The reset proves only that someone reads the inbox.
  After it, `email_verified` is still false, and the sign-in with the new password is refused with
  `email_not_verified`, exactly as before the reset. That refused sign-in sends a new confirmation link (the test
  makes it with `verificationTokenFor`, as the email would carry it), and the link lets the person in. So a reset
  never skips the welcome email that confirming the address sends.

### Limits

```ts
describe('limits', () => {
  it('sends one email a minute and five an hour for one address', async () => {
    const sumi = person('mymensingh-dairy');
    await signUp(app, sumi);

    // Five requests, a minute apart, each from another place: each one is taken (a new link)
    let token: string | undefined;
    for (let i = 1; i <= 5; i += 1) {
      await aMinuteLater();
      expect((await forgot(sumi.email, `198.51.100.${String(i)}`)).statusCode).toBe(204);
      token = await resetTokenFor(sumi.email, token);
    }
    const kept = (await resetRowOf(sumi.email))?.tokenHash;
    expect(kept).not.toBeNull();

    // A second request in the same minute: still 204, and nothing changes. A request that was
    // taken would have set the hash to NULL before it answered, so "the same hash" is certain
    const sameMinute = await forgot(sumi.email, '198.51.100.6');
    expect(sameMinute.statusCode).toBe(204);
    expect((await resetRowOf(sumi.email))?.tokenHash).toBe(kept);

    // The sixth in the hour, even a minute later: refused the same quiet way
    await aMinuteLater();
    expect((await forgot(sumi.email, '198.51.100.7')).statusCode).toBe(204);
    expect((await resetRowOf(sumi.email))?.tokenHash).toBe(kept);
    expect((await check(token ?? '')).statusCode).toBe(204);
  });

  it('takes twenty requests an hour from one network, counting addresses with no account', async () => {
    const sumi = person('bhola-boats');
    await signUp(app, sumi);

    // Twenty addresses with no account, from one IPv6 /64 (each device of a network has its own
    // address in it, so the limit counts the /64)
    for (let i = 1; i <= 20; i += 1) {
      const response = await forgot(
        `nobody${String(i)}@bhola-boats.com`,
        `2001:db8:7::${String(i)}`,
      );
      expect(response.statusCode).toBe(204);
    }
    // The 21st, for a real account: 204 and no row, as for an address with no account
    expect((await forgot(sumi.email, '2001:db8:7::99')).statusCode).toBe(204);
    expect(await resetRowOf(sumi.email)).toBeUndefined();

    // Another network is not held up by this one. A minute later, though: the refused request
    // still counted for Sumi's email, as every request does (password-reset-limits.ts)
    await aMinuteLater();
    expect((await forgot(sumi.email, '2001:db8:8::1')).statusCode).toBe(204);
    expect(await resetRowOf(sumi.email)).toBeDefined();
    await resetTokenFor(sumi.email);
  });
});
```

- **Five an hour, one a minute, per email.** Five requests, "a minute apart" (`aMinuteLater`) and each from another
  address, each give a new link. Then a sixth in the same minute and one more after the minute are both 204 and
  change nothing. "Nothing changed" is read from the row: a request that is taken sets `token_hash` to NULL before
  it answers, so finding the same hash right after the 204 is proof, with no waiting for an email that should not
  come. The last link still works.
- **Twenty an hour per network.** Twenty requests for addresses with no account, from addresses in one IPv6 /64,
  use up the network's hour. The 21st, for a real account, answers 204 and makes no row: a refused request looks
  the same as an unknown address, and unknown addresses count, so nobody can learn which addresses exist by
  watching the limit. Another network still gets its link, but only a minute later: the refused request counted for
  Sumi's email too. Every request counts for its email, taken or not (`password-reset-limits.ts` says why). The
  first version of this test asked at once, and failed for that reason; the code was right.

**Checks run for 30.4:** `password-reset.int.spec.ts` (12 tests) together with `auth.int.spec.ts` (26 tests; 38 in
all, green), the API type check, ESLint and Prettier on the new file. Broken on purpose, then put back: without the row
lock in `resetPassword` the race test fails (`[204, 204]`); without the `DELETE FROM sessions` the sessions test fails
(a refresh answers 200). The full integration suite is left to CI (rule 8).

<!-- PART 30.5 -->

## 30.5 The app's screens

Three screens: the sign-in page gets a "Forgot password?" link, `/forgot-password` asks for the address, and
`/reset-password#<token>` (the email's link) sets the new password. The mock answers the three routes, and one
Playwright file walks through them on a computer and a phone.

### One new error code

```diff
@@ -609,6 +609,9 @@ export const ERROR_CODES = [
   'pin_format',
   'pin_too_easy',
   'pin_mismatch',
+  // Step 30: the new password's "Type it again" box. Only the reset page checks it: the second box
+  // never reaches the API
+  'password_mismatch',
   // Step 26c: the shop's checkout. The form's own rules (a coupon with other characters, a phone
   // that is not a Bangladeshi mobile, an address too short for a courier, the terms not ticked, a
   // code that is not six digits) and what a coupon can answer in the quote
```

`password_mismatch` is the "Type it again" box's error. It sits next to `pin_mismatch`, which does the same for the
device PIN. Only the reset page makes it: the second box never goes to the API, so the API's schema has no such
rule. It still has to be in `ERROR_CODES`, because a form's message is a code and `errorText()` looks the code up.
The code list is part of the OpenAPI file, so `pnpm --filter @omnivo/contracts gen:openapi` was run again (two lines
added to `openapi.json`); without it `pnpm test:openapi` fails with "openapi.json is out of date".

### The words

```diff
@@ -245,6 +245,13 @@ export const en = {
       // offlineNotice, because it also says why the copy did not open
       noPinNotice:
         'This device has no PIN, so its data opens only with a connection. Connect to the internet to sign in.',
+      // Step 30. The same words as the "Your password was changed" email, which tells the person to
+      // use this link
+      forgotPassword: 'Forgot password?',
+      // Step 30 (decision H3): after a reset, here and not signed in. Every sign-in of the person
+      // ended (H2), this browser's too
+      passwordResetNotice:
+        'Your password was changed, and every device was signed out. Sign in with your new password.',
       panelLabel: 'What Omnivo does',
       panelTitle: 'Production, stock and accounts. One system.',
       panelBody:
@@ -290,6 +297,42 @@ export const en = {
       failedTitle: 'Your email could not be confirmed yet',
       retry: 'Retry',
     },
+    // Step 30: "Forgot password?" (/forgot-password). The answer never says whether the address
+    // has an account, so the sentence after it says "if"
+    forgotPassword: {
+      title: 'Forgot your password?',
+      subtitle: 'Type the email you sign in with. We email you a link to set a new password.',
+      submit: 'Email me a link',
+      submitting: 'Sending the link…',
+      backToSignIn: 'Back to sign in',
+      offlineNotice: "You're offline. Sending the link needs a connection.",
+      checkTitle: 'Check your email',
+      checkBody:
+        'If {{email}} has an Omnivo account, we sent it a link to set a new password. The link works for one hour.',
+      checkHint: 'Can’t find it? Look in the spam folder. A new link stops the old one working.',
+      resend: 'Send the link again',
+      resendIn: 'Send the link again in {{seconds}} s',
+      resent: 'If the address has an account, a new link is on its way.',
+    },
+    // Step 30: the email's link (/reset-password#<token>)
+    resetPassword: {
+      checking: 'Checking the link…',
+      title: 'Set a new password',
+      subtitle:
+        'Choose a new password for your Omnivo account. Every device you are signed in on is signed out.',
+      newPassword: 'New password',
+      repeat: 'Type it again',
+      placeholder: 'At least 8 characters',
+      submit: 'Set new password',
+      submitting: 'Setting the password…',
+      invalidTitle: 'This link no longer works',
+      invalidBody:
+        'A link works for one hour and only once, and a newer link stops it. Ask for a new one.',
+      askAgain: 'Ask for a new link',
+      // No connection, or the server failing: the link may still be good
+      failedTitle: 'The link could not be checked yet',
+      retry: 'Retry',
+    },
   },
   dashboard: {
     title: 'Overview',
@@ -9738,6 +9781,7 @@ export const en = {
     pin_format: 'Use exactly 6 digits.',
     pin_too_easy: 'Pick a PIN that is harder to guess than 123456 or 000000.',
     pin_mismatch: 'The two PINs are different. Type the same 6 digits in both boxes.',
+    password_mismatch: 'The two passwords are different. Type the same password in both boxes.',
     // Step 26c: the shop's checkout and phone code
     shop_coupon_format: 'A code has only letters, digits and dashes, up to 20.',
     shop_coupon_unknown: 'This code does not exist. Check how it is spelled.',
```

```diff
@@ -206,6 +206,9 @@ export const bn: Messages = {
         'এই ডিভাইসে আপনার কাজ খুলতে পাসওয়ার্ড দিয়ে সাইন ইন করুন। তারপর নতুন PIN সেট করবেন।',
       noPinNotice:
         'এই ডিভাইসে কোনো PIN নেই, তাই এর ডেটা শুধু ইন্টারনেট সংযোগ থাকলে খোলে। সাইন ইন করতে ইন্টারনেটে যুক্ত হন।',
+      forgotPassword: 'পাসওয়ার্ড ভুলে গেছেন?',
+      passwordResetNotice:
+        'আপনার পাসওয়ার্ড বদলানো হয়েছে, আর সব ডিভাইস থেকে সাইন আউট হয়েছে। নতুন পাসওয়ার্ড দিয়ে সাইন ইন করুন।',
       panelLabel: 'Omnivo কী করে',
       panelTitle: 'উৎপাদন, স্টক আর হিসাব। এক সিস্টেমে।',
       panelBody:
@@ -248,6 +251,39 @@ export const bn: Messages = {
       failedTitle: 'আপনার ইমেইল এখনো নিশ্চিত করা যায়নি',
       retry: 'আবার চেষ্টা করুন',
     },
+    forgotPassword: {
+      title: 'পাসওয়ার্ড ভুলে গেছেন?',
+      subtitle:
+        'যে ইমেইল দিয়ে সাইন ইন করেন সেটা লিখুন। নতুন পাসওয়ার্ড দেওয়ার একটা লিংক আমরা ইমেইলে পাঠাব।',
+      submit: 'ইমেইলে লিংক পাঠান',
+      submitting: 'লিংক পাঠানো হচ্ছে…',
+      backToSignIn: 'সাইন ইনে ফিরে যান',
+      offlineNotice: 'আপনি অফলাইনে আছেন। লিংক পাঠাতে ইন্টারনেট সংযোগ লাগে।',
+      checkTitle: 'আপনার ইমেইল দেখুন',
+      checkBody:
+        '{{email}}-এ Omnivo অ্যাকাউন্ট থাকলে নতুন পাসওয়ার্ড দেওয়ার একটা লিংক সেখানে পাঠিয়েছি। লিংকটা এক ঘণ্টা কাজ করে।',
+      checkHint: 'খুঁজে পাচ্ছেন না? spam ফোল্ডারে দেখুন। নতুন লিংক এলে পুরনোটা আর কাজ করে না।',
+      resend: 'লিংকটা আবার পাঠান',
+      resendIn: '{{seconds}} সেকেন্ড পরে লিংকটা আবার পাঠাতে পারবেন',
+      resent: 'ঠিকানাটায় অ্যাকাউন্ট থাকলে নতুন লিংক যাচ্ছে।',
+    },
+    resetPassword: {
+      checking: 'লিংকটা দেখা হচ্ছে…',
+      title: 'নতুন পাসওয়ার্ড দিন',
+      subtitle:
+        'আপনার Omnivo অ্যাকাউন্টের জন্য নতুন পাসওয়ার্ড বেছে নিন। যত ডিভাইসে সাইন ইন করা আছে, সবখান থেকে সাইন আউট হবে।',
+      newPassword: 'নতুন পাসওয়ার্ড',
+      repeat: 'আবার লিখুন',
+      placeholder: 'অন্তত ৮ অক্ষর',
+      submit: 'নতুন পাসওয়ার্ড দিন',
+      submitting: 'পাসওয়ার্ড বসানো হচ্ছে…',
+      invalidTitle: 'এই লিংক আর কাজ করে না',
+      invalidBody:
+        'একটা লিংক এক ঘণ্টা আর একবারই কাজ করে, আর নতুন লিংক এলে পুরনোটা থেমে যায়। নতুন লিংক চান।',
+      askAgain: 'নতুন লিংক চান',
+      failedTitle: 'লিংকটা এখনো দেখা যায়নি',
+      retry: 'আবার চেষ্টা করুন',
+    },
   },
   dashboard: {
     title: 'সারসংক্ষেপ',
@@ -8957,6 +8993,7 @@ export const bn: Messages = {
     pin_format: 'ঠিক ৬টা অঙ্ক লিখুন।',
     pin_too_easy: '123456 বা 000000-এর মতো সহজে আন্দাজ করা যায়, এমন PIN না দিয়ে অন্য একটা বাছুন।',
     pin_mismatch: 'দুটো PIN আলাদা হয়েছে। দুই ঘরেই একই ৬টা অঙ্ক লিখুন।',
+    password_mismatch: 'দুটো পাসওয়ার্ড আলাদা হয়েছে। দুই ঘরেই একই পাসওয়ার্ড লিখুন।',
     shop_coupon_format: 'কোডে শুধু অক্ষর, অঙ্ক আর ড্যাশ থাকে, সর্বোচ্চ ২০টি।',
     shop_coupon_unknown: 'এই কোডটি নেই। বানান ঠিক আছে কিনা দেখুন।',
     shop_coupon_expired: 'এই কোডের মেয়াদ শেষ।',
```

- **"Forgot password?" and "পাসওয়ার্ড ভুলে গেছেন?" are the exact words of the "Your password was changed" email**
  (30.3). That email tells someone who did not change the password to use this link, so the link must be easy to find
  by those words.
- **Every sentence after a request says "if".** "If farhana@… has an Omnivo account, we sent it a link." The API
  answers 204 whether the address has an account or not (decision H6), so the page does not know either. Writing "We
  sent you a link" would be a lie for an unknown address, and a different sentence for it would tell a stranger which
  addresses have accounts.
- **The hint says a new link stops the old one.** A person who clicks "Send the link again" and then opens the first
  email would otherwise not understand why it says "no longer works".
- **The forgot page has its own offline sentence.** The sign-in page's one says "Signing in needs a connection",
  which is wrong here.

### Signed out with a reason

```diff
@@ -10,7 +10,10 @@ import { forgetMe, rememberMe, rememberWorkspace } from './remembered-session';
 // Step 19b: 'pin_reset' = "Forgot PIN?", or a PIN that stopped working, on the lock screen: the
 // password opens the copy again (the data stays). 'no_pin' = a reload with no connection on a
 // device without a PIN: its copy opens only online (decision 5).
-export type SignOutNotice = 'device_revoked' | 'session_ended' | 'pin_reset' | 'no_pin';
+// Step 30: 'password_reset' = a new password was set with an email's link. Every sign-in of the
+// person ended, and the sign-in page says to use the new password (decision H3). The copy stays (H2).
+export type SignOutNotice =
+  'device_revoked' | 'session_ended' | 'pin_reset' | 'no_pin' | 'password_reset';
 
 interface SessionState {
   // unknown = অ্যাপ সবে খুলেছে, refresh cookie দিয়ে session ফেরানো এখনো শেষ হয়নি
```

`password_reset` joins the reasons the sign-in page can show (`SignOutNotice`). It works like `session_ended`: the
notice stays on the sign-in page until the next sign-in clears it (`signIn` sets `notice: null`). A plain `signOut()`
without a reason keeps it, which matters here: right after the reset, the sign-in page's `redirectIfSignedIn` asks
the server for a session, gets 401 (the cookie is gone) and calls `signOut()` again. With no reason given, the
notice survives that.

### The three calls

```diff
@@ -6,6 +6,7 @@ import {
   authRoutes,
   invitationRoutes,
   type LoginInput,
+  type ResetPasswordInput,
   type SignUpInput,
   type SignUpResult,
 } from '@omnivo/contracts';
@@ -127,6 +128,27 @@ export function resendVerification(email: string): Promise<void> {
   return call(authRoutes.resendVerification, { body: { email } });
 }
 
+// Step 30: "Forgot password?". Always 204, whether the address has an account or not
+export function forgotPassword(email: string): Promise<void> {
+  return call(authRoutes.forgotPassword, { body: { email } });
+}
+
+// Step 30: does the email's link still work? It changes nothing, so a page may ask more than once
+export function checkPasswordReset(token: string): Promise<void> {
+  return call(authRoutes.checkPasswordReset, { body: { token } });
+}
+
+// Step 30: the new password. The server ended every sign-in of the person and cleared this
+// browser's cookie, so this tab is signed out too, whoever was signed in here: a token still in
+// memory would keep the old sign-in on screen until it ran out. No logout call (the session is gone
+// on the server already) and no deleteLocalData (decision H2: the copy stays, and the new password
+// opens it). queryClient.clear: the next person's pages never show this one's cached data
+export async function resetPassword(input: ResetPasswordInput): Promise<void> {
+  await call(authRoutes.resetPassword, { body: input });
+  queryClient.clear();
+  sessionStore.getState().signOut('password_reset');
+}
+
 // invitation গ্রহণ = লগইন: উত্তরে একই session, আর সেই workspace-এ। আগে অন্য অ্যাকাউন্টে লগইন থাকলে
 // startSession সেটার ক্যাশ মুছে নতুনটা বসায়
 export function acceptInvitation(input: AcceptInvitationInput): Promise<void> {
```

- **`forgotPassword` and `checkPasswordReset` are thin calls.** They sit in `session.ts` next to
  `resendVerification`, so the auth pages import all their calls from one place. They add nothing to the first page
  load: `authRoutes` is imported there already.
- **`resetPassword` signs this tab out.** The API ended every session of the person and cleared this browser's
  refresh cookie (30.3). But the access token is still in memory, so without the local sign-out the tab would still
  look signed in for up to its lifetime. Worse, the sign-in page's `redirectIfSignedIn` would see "signed in" and
  send the person back into the app, past the notice. This is true whoever was signed in here, even another person:
  the cookie is gone for them too.
- **It does not call `logout()`.** `logout()` sends `POST /auth/logout` (there is no session left to end) and deletes
  the device's copy. Decision H2 keeps the copy: the person signs in with the new password, and the server's key
  opens the same copy, so changes waiting on the device are not lost.
- **`queryClient.clear()`** is the same rule as every sign-out: the next person who signs in here must never see this
  person's cached pages, not even for a moment.

### The routes

```diff
@@ -7,8 +7,10 @@ import {
   redirect,
 } from '@tanstack/react-router';
 import {
+  FORGOT_PASSWORD_PATH,
   INVITE_PATH,
   type PayoutStatus,
+  RESET_PASSWORD_PATH,
   type StorefrontOrderView,
   VERIFY_EMAIL_PATH,
 } from '@omnivo/contracts';
@@ -52,6 +54,24 @@ const verifyEmailRoute = createRoute({
   component: lazyRouteComponent(() => import('./routes/verify-email'), 'VerifyEmailPage'),
 });
 
+// Step 30: "Forgot password?" asks for the address. Someone signed in has nothing to reset here
+// (Setup has no "change password" yet), so it goes to the app like the sign-in page
+const forgotPasswordRoute = createRoute({
+  getParentRoute: () => rootRoute,
+  path: FORGOT_PASSWORD_PATH,
+  beforeLoad: redirectIfSignedIn,
+  component: lazyRouteComponent(() => import('./routes/forgot-password'), 'ForgotPasswordPage'),
+});
+
+// Step 30: the email's link (/reset-password#<token>). No redirect for someone who is signed in,
+// like the confirmation link: the link may belong to another person than the one on screen, and
+// the reset signs this browser out anyway (lib/session.ts, resetPassword)
+const resetPasswordRoute = createRoute({
+  getParentRoute: () => rootRoute,
+  path: RESET_PASSWORD_PATH,
+  component: lazyRouteComponent(() => import('./routes/reset-password'), 'ResetPasswordPage'),
+});
+
 // Step 16: a share link (/d/<token>, sent on WhatsApp). No login, and no redirect for someone who
 // is signed in: the sender may open it to check what the customer sees. Outside the AppShell:
 // the customer is not a user of the app.
@@ -1313,6 +1333,8 @@ const routeTree = rootRoute.addChildren([
   billingTestPaymentRoute,
   inviteRoute,
   verifyEmailRoute,
+  forgotPasswordRoute,
+  resetPasswordRoute,
   publicDocumentRoute,
   onboardingRoute,
   appRoute.addChildren([
@@ -1478,4 +1500,10 @@ declare module '@tanstack/react-router' {
   interface Register {
     router: typeof router;
   }
+  // Step 30: the sign-in page's "Forgot password?" carries the address typed there. In the
+  // history's state, not in the address (?email=): an address is kept in the browser's history and
+  // the web server's log, and an email is personal
+  interface HistoryState {
+    forgotEmail?: string;
+  }
 }
```

- **`/forgot-password` has `redirectIfSignedIn`,** like the sign-in page: a signed-in person has nothing to ask for
  here.
- **`/reset-password` has no redirect,** like `/verify-email`. The link may belong to someone else than the person
  signed in on this browser (a shared office PC), and the reset signs this browser out in any case.
- **`HistoryState.forgotEmail`** carries the address the person typed on the sign-in page. The router's history keeps
  a `state` object for each entry; declaring the field here types it everywhere (`useLocation(...).state.forgotEmail`
  is `string | undefined`, no cast). It is not put in the address as `?email=`: an address is kept in the browser's
  history, sent to the web server on a reload and written to its log, and an email address is personal data.
- Both pages are lazy chunks (`lazyRouteComponent`), so the first page load only grows by the two route objects.

### The sign-in page

```diff
@@ -7,12 +7,12 @@ import {
 } from '@hugeicons/core-free-icons';
 import { HugeiconsIcon } from '@hugeicons/react';
 import { zodResolver } from '@hookform/resolvers/zod';
-import { contractErrorMap, loginInputSchema } from '@omnivo/contracts';
+import { contractErrorMap, FORGOT_PASSWORD_PATH, loginInputSchema } from '@omnivo/contracts';
 import { useLocale } from '@omnivo/i18n';
 import { Button, Checkbox, FormAlert, TextField } from '@omnivo/ui';
 import { Link, useNavigate } from '@tanstack/react-router';
 import { useState } from 'react';
-import { Controller, useForm } from 'react-hook-form';
+import { Controller, useForm, useWatch } from 'react-hook-form';
 
 import { AuthLayout } from '../components/auth-layout';
 import { DocumentNotice } from '../components/document-notice';
@@ -47,6 +47,9 @@ export function LoginPage() {
     resolver: zodResolver(loginFormSchema, { error: contractErrorMap }),
     defaultValues: { email: '', password: '', keepSignedIn: true },
   });
+  // Step 30: what the email box holds now, for "Forgot password?" to carry on (router.tsx,
+  // HistoryState). useWatch and not getValues: the link's state is read when it renders
+  const typedEmail = useWatch({ control, name: 'email' });
 
   // handleSubmit: আগে Zod যাচাই, পাস করলে তবেই এই ফাংশন — values-এর টাইপ LoginInput
   // (trim/lowercase হয়ে গেছে)। চলার সময় isSubmitting নিজে থেকেই true
@@ -81,6 +84,11 @@ export function LoginPage() {
         {notice === 'pin_reset' && (
           <DocumentNotice tone="neutral">{t('auth.login.pinNotice')}</DocumentNotice>
         )}
+        {/* Step 30 (decision H3): a new password was set with the email's link. Neutral: it is
+            what the person asked for, not an error */}
+        {notice === 'password_reset' && (
+          <DocumentNotice tone="neutral">{t('auth.login.passwordResetNotice')}</DocumentNotice>
+        )}
         {/* Step 19b (decision 5): a device without a PIN says why its copy did not open offline,
             in the offline notice's place (it says to connect too) */}
         {!online && (
@@ -126,22 +134,34 @@ export function LoginPage() {
             </button>
           }
         />
-        {/* Radix Checkbox আসল <input> না, তাই register চলে না — Controller মান আর onChange জোড়ে */}
-        <Controller
-          control={control}
-          name="keepSignedIn"
-          render={({ field }) => (
-            <Checkbox
-              id="keepSignedIn"
-              label={t('auth.login.keepSignedIn')}
-              checked={field.value}
-              // Radix-এর মান true | false | 'indeterminate' — আমাদের schema শুধু boolean
-              onCheckedChange={(checked) => {
-                field.onChange(checked === true);
-              }}
-            />
-          )}
-        />
+        {/* Step 30: "Forgot password?" on the checkbox's row, on the right. flex-wrap: on a narrow
+            phone the link goes under the checkbox instead of squeezing its label */}
+        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
+          {/* Radix Checkbox আসল <input> না, তাই register চলে না — Controller মান আর onChange জোড়ে */}
+          <Controller
+            control={control}
+            name="keepSignedIn"
+            render={({ field }) => (
+              <Checkbox
+                id="keepSignedIn"
+                label={t('auth.login.keepSignedIn')}
+                checked={field.value}
+                // Radix-এর মান true | false | 'indeterminate' — আমাদের schema শুধু boolean
+                onCheckedChange={(checked) => {
+                  field.onChange(checked === true);
+                }}
+              />
+            )}
+          />
+          <Link
+            to={FORGOT_PASSWORD_PATH}
+            // Empty = no state, so the next page starts with an empty box, not ''
+            state={typedEmail.trim() === '' ? {} : { forgotEmail: typedEmail.trim() }}
+            className="text-body-sm font-medium text-brand underline-offset-[3px] hover:underline"
+          >
+            {t('auth.login.forgotPassword')}
+          </Link>
+        </div>
         <Button type="submit" disabled={isSubmitting} className="w-full">
           {isSubmitting ? t('auth.login.submitting') : t('auth.login.submit')}
         </Button>
```

- **The link sits on the checkbox's row, on the right.** That is where people look for it. `flex-wrap` puts it under
  the checkbox on a narrow phone instead of squeezing the label to two lines.
- **`useWatch`, not `getValues`.** The link's `state` is computed while the page renders. `getValues()` would read the
  box once and never render again, so the link would carry an empty address. `useWatch` renders the page again on
  every key, which is cheap for one small form.
- **An empty box sends no state** (`{}`), so the next page starts empty, not with a stray `''` that would count as
  "something was carried".
- **The notice is neutral.** The person asked for the change, so it is information, not a warning.

### Forgot password

```tsx
import { Mail01Icon, WifiDisconnected02Icon } from '@hugeicons/core-free-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { contractErrorMap, type ErrorCode, forgotPasswordInputSchema } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, EmptyState, FormAlert, TextField, toast } from '@omnivo/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthLayout } from '../components/auth-layout';
import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { forgotPassword } from '../lib/session';
import { useOnline } from '../lib/use-online';

// The API sends at most one link a minute to an address (auth/password-reset-limits.ts, decision
// H6), and answers 204 either way. The button waits as long, so a click never asks for a link the
// server would quietly not send
const RESEND_WAIT_SECONDS = 60;

function BackToSignIn() {
  const { t } = useLocale();
  return (
    <p className="mt-7 text-center text-body-sm text-ink-2">
      <Link to="/login" className="font-medium text-brand underline-offset-[3px] hover:underline">
        {t('auth.forgotPassword.backToSignIn')}
      </Link>
    </p>
  );
}

// After the request: the sign-up's "Check your email", with words that never say whether the
// address has an account (the API's answer does not know either way). The address is the one typed,
// after the schema's trim and lower case
function CheckEmail({ email }: { email: string }) {
  const { t } = useLocale();
  // The first email just went, so the first resend waits too
  const [wait, setWait] = useState(RESEND_WAIT_SECONDS);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  // One tick a second while there is a wait; a new timer per tick, as on the sign-up page, so the
  // countdown stops by itself at 0 and nothing keeps running after the page goes
  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => {
      setWait((seconds) => seconds - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);

  const resend = async () => {
    setSending(true);
    setError(null);
    try {
      await forgotPassword(email);
      toast(t('auth.forgotPassword.resent'));
      setWait(RESEND_WAIT_SECONDS);
    } catch (caught) {
      // Only a failure to reach the server lands here: the API answers 204 to everything else
      setError(caught instanceof ApiRequestError ? caught.code : 'unknown_error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-4">
      {error && <FormAlert message={error} />}
      <EmptyState
        icon={Mail01Icon}
        title={t('auth.forgotPassword.checkTitle')}
        description={t('auth.forgotPassword.checkBody', { email })}
        action={
          <div className="grid justify-items-center gap-3">
            <Button
              variant="secondary"
              disabled={wait > 0 || sending}
              onClick={() => void resend()}
            >
              {wait > 0
                ? t('auth.forgotPassword.resendIn', { seconds: wait })
                : t('auth.forgotPassword.resend')}
            </Button>
            <p className="text-label text-ink-3">{t('auth.forgotPassword.checkHint')}</p>
          </div>
        }
      />
    </div>
  );
}

export function ForgotPasswordPage() {
  const { t } = useLocale();
  const online = useOnline();
  // What the sign-in page's email box held (router.tsx, HistoryState); undefined when the page was
  // opened any other way, or after a reload in a new tab
  const carried = useLocation({ select: (location) => location.state.forgotEmail });
  // The address the link went to; null = the form
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordInputSchema, { error: contractErrorMap }),
    defaultValues: { email: carried ?? '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await forgotPassword(values.email);
      setSentTo(values.email);
    } catch (error) {
      applyApiError(error, forgotPasswordInputSchema.keyof().options, setError);
    }
  });

  if (sentTo !== null) {
    return (
      <AuthLayout>
        <CheckEmail email={sentTo} />
        <BackToSignIn />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="text-[28px] leading-[1.2]">{t('auth.forgotPassword.title')}</h1>
      <p className="mt-2 text-ink-2">{t('auth.forgotPassword.subtitle')}</p>

      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {/* Like the sign-in page's: the request needs the server, so say it before the click */}
        {!online && (
          <DocumentNotice tone="neutral" icon={WifiDisconnected02Icon}>
            {t('auth.forgotPassword.offlineNotice')}
          </DocumentNotice>
        )}
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('auth.email')}
          icon={Mail01Icon}
          type="email"
          autoComplete="email"
          placeholder="name@company.com"
          {...register('email')}
          error={errors.email?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('auth.forgotPassword.submitting') : t('auth.forgotPassword.submit')}
        </Button>
      </form>

      <BackToSignIn />
    </AuthLayout>
  );
}
```

- **The form uses the contract's schema** (`forgotPasswordInputSchema`) through `zodResolver`, so the page refuses
  exactly what the API would refuse, with the same codes ("Enter an email like name@company.com.").
- **The carried address is only a start value.** After a reload in a new tab there is no history state, and the box
  is empty: nothing breaks.
- **"Check your email" shows the address after the schema** (trimmed, lower case), the one the API was given. It is
  the sign-up page's `CheckEmail` with other words, and with the same 60-second wait on "Send the link again": the
  API sends at most one link a minute per address (H6) and answers 204 to the second one anyway, so a click before the
  minute would look like it worked and do nothing.
- **A failed resend shows the error above the card.** It can only be a network failure: the API answers 204 to
  everything else. The wait does not start again then, so the person can retry at once.
- **No timer runs after the page goes.** The countdown makes one `setTimeout` per second and clears it in the
  effect's cleanup, as on the sign-up page.

### Reset password

```tsx
import {
  Alert02Icon,
  LinkBackwardIcon,
  LockPasswordIcon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type ErrorCode,
  errorCode,
  FORGOT_PASSWORD_PATH,
  RESET_PASSWORD_PATH,
  resetPasswordInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, EmptyState, FormAlert, TextField } from '@omnivo/ui';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { AuthLayout } from '../components/auth-layout';
import { ApiRequestError } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { checkPasswordReset, resetPassword } from '../lib/session';

// The form's boxes: the contract's password rule (newPasswordSchema, the sign-up's) plus "Type it
// again", which only this page checks. The token is not a box: it is added at submit
const resetFormSchema = resetPasswordInputSchema
  .omit({ token: true })
  .extend({ repeat: z.string() })
  .refine((values) => values.password === values.repeat, {
    error: errorCode('password_mismatch'),
    path: ['repeat'],
  });

// checking = the link is being asked about; form = it works; failed = it does not, or the server
// could not be reached (the code says which)
type State = { kind: 'checking' } | { kind: 'form' } | { kind: 'failed'; code: ErrorCode };

const LINK_CLASS = 'font-medium text-brand underline-offset-[3px] hover:underline';

// The email's link: /reset-password#<token>. The token sits after the #, so the browser never
// sends it to a server (contracts: resetPasswordLink)
export function ResetPasswordPage() {
  const { t, errorText } = useLocale();
  const navigate = useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  // Kept from the first render: the address loses the token right after (below), and Retry and the
  // submit need it
  const [token] = useState(hash);
  const [state, setState] = useState<State>(
    token.length === 0
      ? { kind: 'failed', code: 'password_reset_link_invalid' }
      : { kind: 'checking' },
  );
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetFormSchema, { error: contractErrorMap }),
    defaultValues: { password: '', repeat: '' },
  });

  // Asked before the form shows, so nobody types a new password twice into a link that ended. The
  // check uses nothing up: the link still works once, for the submit
  const check = useCallback(async () => {
    setState({ kind: 'checking' });
    try {
      await checkPasswordReset(token);
      setState({ kind: 'form' });
    } catch (error) {
      setState({
        kind: 'failed',
        code: error instanceof ApiRequestError ? error.code : 'unknown_error',
      });
    }
  }, [token]);

  // Once per page, also under StrictMode's double effect (verify-email.tsx does the same). The
  // check changes nothing, so a second one would be harmless, but the address is cleaned only once
  const started = useRef(false);
  useEffect(() => {
    if (started.current || token.length === 0) return;
    started.current = true;
    // The token out of the address, so a copied address or the browser's history never holds it
    window.history.replaceState(window.history.state, '', RESET_PASSWORD_PATH);
    void check();
  }, [check, token]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await resetPassword({ token, password: values.password });
      // Decision H3: no sign-in here. The sign-in page shows the notice that resetPassword set.
      // replace: Back must not come to a link that worked once
      await navigate({ to: '/login', replace: true });
    } catch (error) {
      // Ended, used or replaced while the page was open (or another tab used it first)
      if (error instanceof ApiRequestError && error.code === 'password_reset_link_invalid') {
        setState({ kind: 'failed', code: error.code });
        return;
      }
      // A password the server refused lands under its box; anything else above the form
      applyApiError(error, ['password'] as const, setError);
    }
  });

  if (state.kind === 'checking') {
    return (
      <AuthLayout>
        <p role="status" className="py-8 text-center text-body-sm text-ink-3">
          {t('auth.resetPassword.checking')}
        </p>
      </AuthLayout>
    );
  }

  // A used, ended, replaced or unknown link: the only way on is a new one
  if (state.kind === 'failed' && state.code === 'password_reset_link_invalid') {
    return (
      <AuthLayout>
        <EmptyState
          icon={LinkBackwardIcon}
          tone="crit"
          title={t('auth.resetPassword.invalidTitle')}
          description={t('auth.resetPassword.invalidBody')}
          action={
            <Link to={FORGOT_PASSWORD_PATH} className={LINK_CLASS}>
              {t('auth.resetPassword.askAgain')}
            </Link>
          }
        />
      </AuthLayout>
    );
  }

  // Anything else (no connection, the server failing): the link may still be good, so Retry
  if (state.kind === 'failed') {
    return (
      <AuthLayout>
        <EmptyState
          icon={Alert02Icon}
          tone="crit"
          title={t('auth.resetPassword.failedTitle')}
          description={errorText(state.code)}
          action={
            <Button variant="secondary" onClick={() => void check()}>
              {t('auth.resetPassword.retry')}
            </Button>
          }
        />
      </AuthLayout>
    );
  }

  // One show/hide button for both boxes: the person compares what they typed
  const passwordType = showPassword ? 'text' : 'password';
  return (
    <AuthLayout>
      <h1 className="text-[28px] leading-[1.2]">{t('auth.resetPassword.title')}</h1>
      <p className="mt-2 text-ink-2">{t('auth.resetPassword.subtitle')}</p>

      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('auth.resetPassword.newPassword')}
          icon={LockPasswordIcon}
          type={passwordType}
          // new-password: a password manager offers to make one, and saves it after the submit
          autoComplete="new-password"
          placeholder={t('auth.resetPassword.placeholder')}
          {...register('password')}
          error={errors.password?.message}
          trailing={
            <button
              type="button"
              aria-label={
                showPassword ? t('auth.login.hidePassword') : t('auth.login.showPassword')
              }
              onClick={() => {
                setShowPassword(!showPassword);
              }}
              className="-mr-1.5 grid place-items-center rounded-md p-1.5 text-ink-3 transition-colors duration-150 hover:bg-subtle hover:text-ink"
            >
              <HugeiconsIcon
                icon={showPassword ? ViewOffIcon : ViewIcon}
                size={17}
                strokeWidth={1.5}
              />
            </button>
          }
        />
        <TextField
          label={t('auth.resetPassword.repeat')}
          icon={LockPasswordIcon}
          type={passwordType}
          autoComplete="new-password"
          {...register('repeat')}
          error={errors.repeat?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('auth.resetPassword.submitting') : t('auth.resetPassword.submit')}
        </Button>
      </form>

      <p className="mt-7 text-center text-body-sm text-ink-2">
        <Link to="/login" className={LINK_CLASS}>
          {t('auth.forgotPassword.backToSignIn')}
        </Link>
      </p>
    </AuthLayout>
  );
}
```

- **`resetFormSchema` takes the contract's password rule and adds "Type it again".** `.omit({ token: true })`
  because the token is not a box; it is added at submit. The `refine` puts `password_mismatch` under the second box
  (`path: ['repeat']`), where the person has to fix it. The new password therefore has exactly the sign-up's rules
  (`newPasswordSchema`), so the page never accepts a password the API would refuse.
- **The token is read once, then removed from the address.** `useState(hash)` keeps the first render's value;
  `history.replaceState` then puts plain `/reset-password` in the address bar, so a copied address, a screenshot or
  the browser's history never holds a working link. The `useRef` guard runs this once, also under React's
  StrictMode, which runs an effect twice in development.
- **The link is checked before the form shows** (`checkPasswordReset`). Without the check, a person would type a new
  password twice into a link that ended an hour ago and only then learn it. The check uses nothing up, so Retry may
  ask again.
- **Three outcomes of the check.** 204 shows the form. `password_reset_link_invalid` (used, ended, replaced or
  unknown: the API gives one answer for all, on purpose) shows "This link no longer works" with "Ask for a new link",
  the only way on. Anything else (no connection, a server error) shows Retry: the link may still be good, so the page
  must not say it is dead.
- **The same answer on submit switches to "no longer works".** The link can end while the page is open, or another
  tab can use it first; the form then has nothing left to do.
- **`applyApiError(error, ['password'] as const, setError)`** puts a field error the API sends for `password` under
  its box. `repeat` is not in the list: the API never names it.
- **After success, `replace: true`.** Back must not return to a page whose link worked once; it would only show "no
  longer works".
- **One show/hide button shows both boxes.** The person compares what they typed in the two.
- **`autoComplete="new-password"` on both.** A password manager then offers a strong password and saves it after the
  submit, instead of filling in the old one.

### The mock

```diff
@@ -960,6 +960,9 @@ function paymentSnapshot(payment: MockSupplierPayment) {
 // "unverified-password" → email_not_verified, সাইনআপে ঠিকানা "rahman-garments" → slug_taken.
 // The email check: the mock sends no email, so any token opens /verify-email#<token> (the e2e test
 // and a developer use /verify-email#mock), and "not-a-real-token" shows the "no longer works" page
+// Step 30: the reset links used in this page load (the mock's state lives in memory)
+const usedResetTokens = new Set<string>();
+
 export const handlers = [
   // Step 18a: an offline browser (Playwright's context.setOffline, DevTools' "Offline") gets what a
   // dead network gives, a failed fetch. MSW runs these handlers inside the page, so without this
@@ -1027,6 +1030,36 @@ export const handlers = [
     return reply(routes.auth.resendVerification, undefined);
   }),
 
+  // Step 30. The mock sends no email: /reset-password#<any token> opens the form (the e2e test and a
+  // developer use /reset-password#mock), "not-a-real-token" shows "This link no longer works", and
+  // "offline-check" answers like a dead network, for Retry. A token works once, like the real one
+  mock(routes.auth.forgotPassword, async () => {
+    await delay();
+    return reply(routes.auth.forgotPassword, undefined);
+  }),
+
+  mock(routes.auth.checkPasswordReset, async ({ request }) => {
+    const { token } = await readBody(routes.auth.checkPasswordReset.body, request);
+    await delay();
+    if (token === 'offline-check') return HttpResponse.error();
+    if (token === 'not-a-real-token' || usedResetTokens.has(token)) {
+      return problem(400, 'password_reset_link_invalid');
+    }
+    return reply(routes.auth.checkPasswordReset, undefined);
+  }),
+
+  mock(routes.auth.resetPassword, async ({ request }) => {
+    const { token } = await readBody(routes.auth.resetPassword.body, request);
+    await delay();
+    if (token === 'not-a-real-token' || usedResetTokens.has(token)) {
+      return problem(400, 'password_reset_link_invalid');
+    }
+    usedResetTokens.add(token);
+    // Every sign-in of the person ends (decision H2): the next refresh is refused
+    signedIn = false;
+    return reply(routes.auth.resetPassword, undefined);
+  }),
+
   mock(routes.auth.switchTenant, async ({ request }) => {
     const { tenantId } = await readBody(routes.auth.switchTenant.body, request);
     const target = WORKSPACES.find((candidate) => candidate.tenantId === tenantId);
```

The mock sends no email, so any token opens the form (`/reset-password#mock-link`), as `/verify-email` does.
`not-a-real-token` answers like a dead link, and `offline-check` answers like a dead network (`HttpResponse.error()`),
so a developer can see all three states by hand. A token works once (`usedResetTokens`), like the real one. The reset
sets `signedIn = false`, so the next refresh is refused, as on the server after decision H2.

### The browser tests

```ts
import { expect, expectNoSideScroll, test, waitForCopy } from './helpers.js';

// Step 30: "Forgot password?". The mock sends no email: any token opens the reset form
// (/reset-password#mock-link), "not-a-real-token" is a link that no longer works, and
// "offline-check" answers like a dead network (mocks/handlers.ts).

test('"Forgot password?" carries the typed email and never says whether it has an account', async ({
  page,
}) => {
  // The mock starts signed in, and /forgot-password sends a signed-in person to the app: sign out
  // through the menu first (client-side, so the mock keeps its state)
  await page.goto('/');
  await waitForCopy(page);
  await page
    .getByRole('button', { name: /Farhana Rahman/ })
    .or(page.getByRole('button', { name: 'Account' }))
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

  await page.getByLabel('Email').fill('farhana@rahmangarments.com');
  await page.getByRole('link', { name: 'Forgot password?' }).click();

  // The address came along in the history's state, never in the address bar
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Forgot your password?' }),
  ).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('farhana@rahmangarments.com');
  await expectNoSideScroll(page);

  // The schema's own check first
  await page.getByLabel('Email').fill('farhana');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText('Enter an email like name@company.com.')).toBeVisible();

  await page.getByLabel('Email').fill('Farhana@RahmanGarments.com ');
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  // The address after the schema's trim and lower case, and an "if": the page can't know
  await expect(
    page.getByText(
      'If farhana@rahmangarments.com has an Omnivo account, we sent it a link to set a new password.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Send the link again in \d+ s/ })).toBeDisabled();
  await expectNoSideScroll(page);

  await page.getByRole('link', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
});

test('the email’s link sets a new password, then the sign-in page says to use it', async ({
  page,
}) => {
  // Signed in when the link opens (the mock starts so): the reset signs this browser out too
  await page.goto('/reset-password#mock-link');
  await expect(page.getByRole('heading', { level: 1, name: 'Set a new password' })).toBeVisible();
  // The token left the address at once
  await expect(page).toHaveURL(/\/reset-password$/);
  await expectNoSideScroll(page);

  // The page's own checks: the sign-up's length rule, and the two boxes must agree
  await page.getByLabel('New password').fill('short');
  await page.getByLabel('Type it again').fill('short');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();

  await page.getByLabel('New password').fill('Ashulia-knit-2027');
  await page.getByLabel('Type it again').fill('Ashulia-knit-2028');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByText('The two passwords are different.')).toBeVisible();

  // One show button shows both boxes, so the two can be compared
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Type it again')).toHaveAttribute('type', 'text');

  await page.getByLabel('Type it again').fill('Ashulia-knit-2027');
  await page.getByRole('button', { name: 'Set new password' }).click();

  // Decision H3: no sign-in, the sign-in page with the notice
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByText('Your password was changed, and every device was signed out.'),
  ).toBeVisible();

  // Back does not return to the form: the link worked once and the entry was replaced
  await page.getByLabel('Email').fill('farhana@rahmangarments.com');
  await page.getByLabel('Password', { exact: true }).fill('Ashulia-knit-2027');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
  // A new sign-in clears the notice (session-store.ts)
  await expect(page.getByText('Your password was changed')).toHaveCount(0);
});

test('a link that no longer works offers a new one, and a failed check offers Retry', async ({
  page,
}) => {
  await page.goto('/reset-password#not-a-real-token');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('link', { name: 'Ask for a new link' }).click();
  // Signed in (the mock starts so), so the forgot page sends the person to the app
  await expect(page).toHaveURL(/\/$/);

  // No token at all is the same page, without asking the server
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();

  // No answer: the link may still be good, so Retry, never "no longer works". about:blank first: a
  // change of the # alone is no new page load, and an email's link always is one
  await page.goto('about:blank');
  await page.goto('/reset-password#offline-check');
  await expect(
    page.getByRole('heading', { name: 'The link could not be checked yet' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});
```

- **The first test signs out through the menu**, because the mock starts signed in and `/forgot-password` sends a
  signed-in person to the app. It checks that the typed address arrives in the box and that the URL is plain
  `/forgot-password`, then that the "Check your email" sentence shows the cleaned address and says "if".
- **The second test opens the link while signed in.** That is the harder case: the reset must sign this browser out,
  or the sign-in page would send the person straight back into the app and the notice would never show. It also
  checks that the token left the address, both form errors, the notice, and that a sign-in afterwards clears it.
- **The third test goes to `about:blank` before the last link.** Changing only the part after `#` is not a new page
  load, so the page would keep its first token. A link opened from an email is always a new page load.
- Every test runs at 1440px and at 390px (the `phone` project), with `expectNoSideScroll` on each new screen.

**Checks run for 30.5:** the app's type check (with `e2e/`, `scripts/` and `sw/`), the app's unit tests (314), the
i18n and contracts unit tests, ESLint on every changed file, Prettier on the app, i18n and contracts, `test:openapi`
after `gen:openapi`, and the Playwright files `auth-password-reset`, `onboarding` and `invite` on both projects
(all green; `onboarding` and `invite` because they use the sign-in page and the auth mocks). Broken
on purpose, then put back: without `signOut('password_reset')` in `resetPassword`, the second test fails (the sign-in
page never shows the notice: the router sends the still "signed-in" tab back to the app). The full e2e suite is left
to CI (rule 8). The bundle-size check runs in 30.6.

<!-- PART 30.6 -->

## 30.6 Checks, and the notes in `CLAUDE.md`

30.1–30.5 each came with their own tests: the contracts' unit tests (30.1), the throwaway database check (30.2), the
API's unit tests and the OpenAPI file (30.3), the API's integration spec (30.4) and the app's browser tests (30.5).
This part changes one line of code, the first load's budget (below). It runs the checks once more, on top of all
five parts, and writes the notes.

### Which checks run where

As in step 29, the suites GitHub CI runs on every push are left to CI (`CLAUDE.md` rule 8). Run here:

```sh
pnpm install --frozen-lockfile
pnpm format
pnpm build
pnpm typecheck
pnpm test
pnpm test:bundle-size
pnpm test:openapi
pnpm boundaries
cd apps/api && npx vitest run password-reset auth.int && cd ../..
pnpm --filter @omnivo/app test:e2e auth-password-reset onboarding invite
```

Why these: `password-reset` is this step's own integration spec, and `auth.int` is the sign-in's, which shares the
service, the controller and the refresh cookie with the reset. `auth-password-reset` is this step's browser test;
`onboarding` and `invite` use the sign-in page and the same mock handlers. The bundle-size check matters here: the
two new pages are their own chunks, and the sign-in page (in the first load) got a link and a notice. The Classic
guard is not run: this step changes nothing in `apps/shop` and none of the shop's words.

- **All of them passed,** on 2026-12-10, after the budget change below: install, format, build, type check, the unit
  tests (contracts 922, API 388, app 314, shop 426, auth 44, admin 42, sync 128 and the rest), bundle size (the
  first load at 265.3 KB of 270 KB, the precache at 1,792.8 KB of 2,048 KB, Forgot password at 35.8 KB and Reset
  password at 35.7 KB of 170 KB), OpenAPI, boundaries, the two integration specs (62 tests in 4 files) and the three
  browser test files (14 tests at 1440px and 390px).

- **Left to CI:** lint, the whole integration and tenant-leak suites, the app's whole e2e suite, the PWA e2e, and the
  shop's, admin's and website's e2e. The new table has no tenant, so there is no tenant-leak spec for it.
- **Broken on purpose,** in each part and caught each time: a third job kind the runner does not handle (30.3, a
  type error), the reset without `FOR UPDATE` (the race test gets two 204s) and without the session delete (the old
  refresh still works) (30.4), and the reset without the local sign-out (the notice never shows) (30.5).

### The first load's budget

```diff
@@ -29,8 +29,10 @@ import { z } from 'zod';
 // link page's words took it to 255.5 KB; the email link page is a lazy chunk. Step 24c: 265 KB (you
 // chose this). The billing screens' words and the plan's rules took it to 259.9 KB; the two billing
 // pages, the test payment page and the plan's query are lazy chunks, and the rules the shell needs
-// are in billing-status.ts, without the billing schemas.
-const INITIAL_BUDGET = 265 * 1024;
+// are in billing-status.ts, without the billing schemas. Step 30: 270 KB (you chose this). The
+// password reset's words and contracts, and the sign-in page's link, took it to 265.3 KB; the two
+// new pages are lazy chunks.
+const INITIAL_BUDGET = 270 * 1024;
 // Step 17d: a lazy chunk is 105 KB for now. Almost every page loads the contracts' whole route
 // table (about 28 KB gz) to call the API, and 17d's three documents grew it enough to push pages
 // that 17d never touched (team, units) over 100 KB. Loading each module's routes with its own
```

The bundle-size check failed at first: the first load was 265.3 KB of its 265 KB. The two new pages are lazy chunks
(about 36 KB each with what they load), so they are not the cause. The app loads every English word in its first
load, and this step's words, the new contracts and the sign-in page's link added the last 0.3 KB. The budget goes to
270 KB (you chose this, as in the steps before). Making the words shorter would win back 0.3 KB once, and the next step
would hit the same wall; the real fix is loading each module's words with its pages, a step of its own.

### The notes in `CLAUDE.md`

- A new section, "Password reset", after "Platform routes and plans": the rules a later change must keep (never Better
  Auth's own reset, only the hash, the routes and limits, what the reset ends and what it does not, the queue).
- Three entries in the App UI design system, after "Email link page": "Forgot password", "Reset password page" and the
  sign-in page's link.
- The Pending work item "Forgot password" is removed: it is built.
- `docs/build-plan.bn.md`: step 30 is ticked in the progress list (section ৯).

### After you apply step 30

1. `pnpm db:migrate` on your dev database: migration `0111`.
2. Restart the API and the worker (the worker has the new `account-mail` runner).
3. In development: sign out, click "Forgot password?", and open the email in Mailpit. The link works once; a second
   request stops the first link. After the reset, the sign-in page shows the notice, and Mailpit has the "Your
   password was changed" email.
4. On the demo, after the push to `dev`: the same, with Mailpit at `demo-mail`.
5. On production (after the merge into `main`): the emails go through Resend. Try it once with your own account.

### What is not covered

- **Resend.** Every test sends to Mailpit. Production sends the two emails through the same mailer as the
  confirmation link, so they should arrive, but no real reset email has been sent yet.
- **A "change password" form** for a person who is signed in, and the staff console's passwords (the `staff` command
  resets them). Both are later work.
