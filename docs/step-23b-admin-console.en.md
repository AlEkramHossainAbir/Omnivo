# Step 23b: The platform's plans, part 2 — the Admin console and the team's sign-in

> The implementation guide for "Phase 8 → Step 23", the second part, of [build-plan.bn.md](build-plan.bn.md).
> Step 23 has three parts:
>
> - **23a ([step-23a-plans.en.md](step-23a-plans.en.md)):** the plans, their prices and releases, in the database
>   and the API.
> - **23b (this guide):** the Admin console (`apps/admin`): the Omnivo team's sign-in with a second step (an
>   authenticator app), the first super admin from a command on the server, the plan screens, the preview link and
>   Publish, the team page and the platform's audit log.
> - **23c:** the website's pricing section from the API, rendered on the server, cached at the CDN and cleared on
>   Publish; the Admin console and the website on the two stacks.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `6501ad7`, "catalog done",
> which is 23a) and checked on 2026-11-30: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint runs,
> `pnpm typecheck`, `pnpm test` (1,820, of them 737 in `packages/contracts`, 292 in `apps/api`, 281 in `apps/app`,
> 274 in `apps/shop`, 119 in `packages/sync`, 44 in `packages/auth`, 30 in `apps/admin`, 22 in `packages/ui` and 21 in
> `packages/i18n`), `pnpm test:integration` on Testcontainers (57 files; 49 passed on the first run, and 8 failed
> while the machine was busy: setups that timed out after 120 seconds, tests that ran past their time limit, and
> sign-ins that had ended before a slow file reached its tests; none of the 8 is 23b's, and they then passed alone,
> 110 of 110), `pnpm test:tenant-leak` (209 in 29 files), `pnpm boundaries`, `pnpm test:openapi` (after generating it
> again, part 9), `pnpm test:bundle-size` (first load 256.4 KB gz of 260), the app's Playwright suite on a computer
> and on a phone (513 passed, 3 skipped on purpose), the PWA tests (4), the shop's Playwright suite (50 passed, 2
> skipped) and the Admin console's (44, 22 on each size). The console was also run in a browser against the real API
> after parts 5, 6 and 7 (each part's "Smoke run"), and the bugs those runs found are fixed in the code shown.

## Goal

🔐 **The team signs in, and changes prices without a deploy.** After 23a the plans live in the database, but nobody
can sign in to change them: only the tests make a staff token. 23b builds the door and the rooms behind it. A member
of the Omnivo team signs in to the Admin console with their password and then a 6-digit code from an authenticator
app on their phone. Once in, they edit the plans, look at the change list, make a preview link and press Publish. A
super admin sees the team, changes roles, resets a lost phone and reads who changed what.

The console is the most sensitive screen of the product: from step 24 it sees every workspace and its payments. So
the sign-in is strict on purpose. A password alone is never enough, a sign-in lasts one working day, and a guessed
password or code is stopped after a few tries.

## Decisions

These were agreed before the code was written (2026-11-29):

1. The second step is our own TOTP (the 6-digit codes of an authenticator app, RFC 6238), written with
   `node:crypto`, not Better Auth's `twoFactor` plugin. The plugin hooks every email sign-in: a staff member who is
   also a member of a workspace (most of the team) would get "two-factor required" from the ERP's own sign-in,
   which our sign-in code does not expect, and the ERP would stop letting them in. It also keeps its state in
   cookies between the two steps, and it needs a new column on `users`. Our own code touches only staff, and RFC
   6238's test values check it. The secret is sealed with `CREDENTIALS_KEY`, like a payment gateway's password.
2. Two steps on the server. The password step checks the password and that the person is on the team, and answers
   with a short-lived challenge (a random token; only its hash is kept; 5 minutes; 5 tries). The code step takes
   the challenge and the code, and only then gives out a token. A wrong password and a right password of someone
   who is not on the team get the same answer, so the console never says whether an ERP account's password was
   right.
3. The first sign-in sets the app up: the console shows a QR code (and the secret as text), the person types the
   app's first code, and gets 10 recovery codes once. Only the codes' hashes are kept, and each works once. A lost
   phone: a recovery code, or a super admin's reset.
4. A staff token lasts 15 minutes (as in 23a) and is renewed by an httpOnly refresh cookie (`omnivo_admin_rt`,
   path `/staff-auth`, `SameSite=Strict`). A sign-in lasts at most 12 hours, with no "keep me signed in" and no
   trusted device. Staff refresh tokens have their own table: a member's table requires a workspace.
5. The sign-in routes answer only the console's own address (`ADMIN_ORIGIN`): the shops of other tenants are the
   same site as the API, so the cookie's `SameSite` alone can't tell them apart. Wrong passwords and codes are
   counted in Redis: 5 per email and 20 per address in 15 minutes. Without `ADMIN_ORIGIN` (or without
   `CREDENTIALS_KEY`) the console's sign-in is off, so the API runs on a stack whose `.env` has neither yet.
6. People are added to the team only by a command on the server (`staff add`), which also makes the first super
   admin. The team page (super admins only) lists the team, changes roles, takes people off and resets their
   second step. Nobody can change their own account there, and the last super admin can't go.
7. `apps/admin` is its own app: Vite, React, TanStack Router and Query, react-hook-form, `@omnivo/ui` and the app's
   design system. No service worker and nothing kept on the device: the console works only online. English only,
   through its own `@omnivo/i18n/admin` entry. A sidebar of five links, no module rail. The sign-in pages are one
   centered card, without the ERP's side panel.
8. The screens: the plans list, a plan's page (new and edit), Publish (the change list, the preview link and
   Publish), the releases and one release, the team and the audit log.
9. Publish's dialog lists every change, and that is the check before a release. The preview link is made in 23b but
   the website reads it only from 23c, so its button is hidden while the console has no website address. Making a
   preview a must before Publish, and a second person's approval, wait.
10. An audit page reads `platform_audit_logs` (super admins and Finance). New actions for the team: signed in, two-step
    set up, two-step reset, recovery code used, added, role changed, removed. Wrong tries are not rows.
11. Tests: TOTP against RFC 6238's values; the API's integration tests for both steps, the setup, recovery codes,
    refresh, the limits, the origin and a role taken away; the grants' leak test; the console's Playwright tests on
    mock data, on a computer and on a phone.
12. No deploy in 23b. The admin image, Caddy and Cloudflare Access come with 23c.

My own decisions while writing the code are numbered from 36 (23a used 15–35) and named where they apply.

<!-- PART 23b.1 -->

## Part 1: The contracts

As in 23a, everything starts in `packages/contracts`. This part gives the staff two new permissions and the audit
log its new actions, lets a staff route be open to the whole team, and adds one new file with the sign-in, the team
and the audit routes. The error codes get their words in English and Bangla. One line of the API changes too,
because the new route shape no longer type-checks there.

### Two new staff permissions and the team's audit actions

```diff
@@ -6,10 +6,11 @@
 // review, never a click in the console.
 
 // The four roles of system-design §13.3 (decision 8):
-// - super_admin: everything, and the only one who may grant staff roles (from step 23b)
+// - super_admin: everything, and the only one who manages the team (step 23b)
 // - catalog_manager: the plans, their prices and what each gives, and publishing them
 // - support: reads the plans now, the workspaces from step 24; never changes a price
-// - finance: reads the plans now, the payments and refunds from step 24
+// - finance: reads the plans and the platform's audit log now, the payments and refunds from
+//   step 24
 export const STAFF_ROLES = ['super_admin', 'catalog_manager', 'support', 'finance'] as const;
 export type StaffRole = (typeof STAFF_ROLES)[number];
 
@@ -22,16 +23,28 @@ export const STAFF_PERMISSIONS = [
   'platform.plans.manage',
   // Put the draft on the website, or put an earlier release back
   'platform.plans.publish',
+  // Step 23b: the team: change a staff member's role, take them off the team, reset their
+  // two-step sign-in. Adding someone is the server's command only (decision 6)
+  'platform.staff.manage',
+  // Step 23b: read platform_audit_logs, who on the team did what and when
+  'platform.audit.read',
 ] as const;
 export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];
 
 // Who may do what. `satisfies` checks that every role is here and every value is a real key, and
 // keeps each role's own list as its type
 export const STAFF_ROLE_PERMISSIONS = {
-  super_admin: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
+  super_admin: [
+    'platform.plans.read',
+    'platform.plans.manage',
+    'platform.plans.publish',
+    'platform.staff.manage',
+    'platform.audit.read',
+  ],
   catalog_manager: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
   support: ['platform.plans.read'],
-  finance: ['platform.plans.read'],
+  // The audit log says who changed a price and when: what Finance asks first about a payment
+  finance: ['platform.plans.read', 'platform.audit.read'],
 } as const satisfies Record<StaffRole, readonly StaffPermission[]>;
 
 export function staffRoleCan(role: StaffRole, permission: StaffPermission): boolean {
@@ -48,7 +61,7 @@ export function staffRoleCan(role: StaffRole, permission: StaffPermission): bool
 // change must never land in a workspace's log. The same shape as a workspace's entry (audit.ts):
 // an action, the thing it was done to, and the changed fields' old and new values.
 
-// Only what step 23a writes. 23b adds the staff's own (sign-in, a role given)
+// What step 23a writes about the plans, and (23b) about the team's own accounts
 export const PLATFORM_AUDIT_ACTIONS = [
   'plan.created',
   'plan.updated',
@@ -59,8 +72,27 @@ export const PLATFORM_AUDIT_ACTIONS = [
   'plan_release.restored',
   // Who could see the draft before it was published, and until when
   'plan_preview.created',
+  // Step 23b. A sign-in that passed both steps. A wrong password or code is not a row: those are
+  // counted in Redis (staff-sign-in limits), so a stranger's guesses can't fill the log
+  'staff.signed_in',
+  // The authenticator app set up, at the first sign-in or after a reset
+  'staff.two_step_enabled',
+  // A super admin (or the server's command) cleared someone's authenticator and recovery codes
+  'staff.two_step_reset',
+  // A recovery code was used in place of the app's code: the person may have lost the phone
+  'staff.recovery_code_used',
+  // The server's command (actor NULL) put someone on the team, or took them off
+  'staff.added',
+  'staff.role_changed',
+  'staff.removed',
 ] as const;
 export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];
 
-export const PLATFORM_AUDIT_ENTITY_TYPES = ['plan', 'plan_release', 'plan_preview'] as const;
+// 'staff': the entity id is the person's user id (platform_staff has no id of its own)
+export const PLATFORM_AUDIT_ENTITY_TYPES = [
+  'plan',
+  'plan_release',
+  'plan_preview',
+  'staff',
+] as const;
 export type PlatformAuditEntityType = (typeof PLATFORM_AUDIT_ENTITY_TYPES)[number];
```

`platform.staff.manage` is the team page. Only super admins have it. If a catalog manager could change roles, they
could make themselves a super admin, and the four roles would mean nothing.

`platform.audit.read` goes to super admins and to Finance. The audit log answers "who changed this price, and
when?", which is the first thing Finance asks when a payment looks wrong.

The new audit actions all start with `staff.`, and the new entity type is `staff`. A staff row has no id of its
own (its key is the user's id), so the entity id of a `staff.*` row is the person's user id. A wrong password or a
wrong code is **not** an audit row. Those are counted in Redis (part 3) instead. Otherwise a stranger guessing
passwords could fill the log with rows, and the real changes would be hard to find.

### A staff route open to the whole team

```diff
@@ -37,10 +37,13 @@ interface WorkspaceRouteDef extends RouteBase {
 // Step 23: a route of the Admin console. 'staff' = a staff token (the admin audience, platform.ts),
 // never a workspace member's: a member's token is refused there, and a staff token everywhere else.
 // The permission is required, because every staff route guards something of the whole platform,
-// and it is a staff key, never a workspace one: a workspace role can never grant it
+// and it is a staff key, never a workspace one: a workspace role can never grant it.
+// Step 23b: null = any member of the team, written out instead of left out, so a route with no
+// permission is a choice someone made, never one they forgot. Only the console's own routes
+// (who am I) take it; a spec keeps it there
 interface StaffRouteDef extends RouteBase {
   auth: 'staff';
-  staffPermission: StaffPermission;
+  staffPermission: StaffPermission | null;
   permission?: never;
 }
 
```

In 23a every staff route had to name a permission. One route in 23b has none to name: `GET /admin/me`, which is how
the console learns the person's role in the first place. Leaving `staffPermission` out would make it optional for
every route, so a forgotten permission would type-check. Instead the field stays required, and `null` means "any
member of the team". A route without a permission is now always something someone wrote on purpose. A test (below)
allows `null` only on `/admin/me`.

```diff
@@ -63,10 +63,14 @@ function operation(tag: string, name: string, route: RouteDef) {
     }),
     // Step 23: a staff route's permission is a staff key (platform.ts), named apart so nobody reads
     // it as a workspace role's
-    ...(route.staffPermission !== undefined && {
-      description: `Requires a staff role with \`${route.staffPermission}\`.`,
-      'x-staff-permission': route.staffPermission,
-    }),
+    ...(route.staffPermission !== undefined &&
+      route.staffPermission !== null && {
+        description: `Requires a staff role with \`${route.staffPermission}\`.`,
+        'x-staff-permission': route.staffPermission,
+      }),
+    // Step 23b: null = any member of the team (http.ts). Said in words, with no extension: a tool
+    // that reads x-staff-permission must not take a missing one for "nobody may"
+    ...(route.staffPermission === null && { description: 'Any member of the Omnivo team.' }),
     parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
     ...(route.body && {
       requestBody: {
```

The OpenAPI document writes `x-staff-permission` only for a real key. For `null` it writes a sentence in the
description and no extension at all. A tool that reads `x-staff-permission` could take the string `"null"` for a key,
or a missing key for "nobody may".

```diff
@@ -38,12 +38,14 @@ export class StaffGuard implements CanActivate {
     if (!staff) {
       throw new AppError(403, 'staff_only', 'This account is not on the Omnivo team.');
     }
-    if (!staffRoleCan(staff.role, route.staffPermission)) {
+    // Step 23b: null = any member of the team (http.ts), so being on the team was the whole check
+    const permission = route.staffPermission;
+    if (permission !== null && !staffRoleCan(staff.role, permission)) {
       throw new AppError(
         403,
         'staff_permission_missing',
-        `Missing staff permission: ${route.staffPermission}.`,
-        { params: { permission: route.staffPermission } },
+        `Missing staff permission: ${permission}.`,
+        { params: { permission } },
       );
     }
     return true;
```

This is the one API line that has to change now. `staffRoleCan` takes a real key, so the guard first checks for
`null`. Being on the team was already checked a few lines above (the 403 `staff_only`), so for `null` there is
nothing more to check. The permission is copied into a `const` first: TypeScript narrows a local variable after
the `!== null` test, and the error's `params` then get a `string`, never `null`.

### The sign-in, the team and the audit log

```ts
import { z } from 'zod';

import { auditChangesSchema } from './audit.js';
import { authSessionSchema, emailSchema } from './auth.js';
import { errorCode } from './errors.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { PLATFORM_AUDIT_ENTITY_TYPES, STAFF_PERMISSIONS, STAFF_ROLES } from './platform.js';

// Step 23b: how the Omnivo team signs in to the Admin console, the team page and the platform's
// audit log. The plans' own routes are in plans.ts.

// ---------------------------------------------------------------------------------------------
// Two-step sign-in (decisions 1–3)
//
// A staff sign-in is the password, then a 6-digit code from an authenticator app (TOTP, RFC 6238).
// The numbers below are the ones every authenticator app uses by default (Google Authenticator,
// Microsoft Authenticator, 1Password): another period or length would make some apps show codes
// that never match, with no error in the app.
export const TWO_STEP_CODE_DIGITS = 6;
export const TWO_STEP_PERIOD_SECONDS = 30;

// The time between the password and the code. Long enough to find the phone and open the app,
// short enough that a password seen over someone's shoulder is no use an hour later
export const STAFF_CHALLENGE_MINUTES = 5;
// Wrong codes for one password. A 6-digit code is one in a million, so 5 tries is a 1 in 200,000
// chance; then the password is asked again (and the Redis limit below counts that too)
export const STAFF_CHALLENGE_TRIES = 5;

// How long one sign-in lasts, whatever the person does (decision 4). A working day plus a little:
// no "keep me signed in" and no trusted device, so every new day starts with the code again
export const STAFF_SESSION_HOURS = 12;

// Wrong passwords and codes, counted in Redis (decision 5). Per email, so one account can't be
// guessed at slowly from many places; per address (an IPv6 /64), so one place can't try many
// accounts. Both over the same window
export const STAFF_SIGN_IN_LIMITS = { perEmail: 5, perAddress: 20, windowMinutes: 15 } as const;

// Recovery codes: the way in when the phone is lost (decision 3). Ten, each works once. Twelve
// characters from an alphabet of 30 with no 0/O, 1/I/L or U, so a code read off paper is typed
// right; 30^12 is about 2^59, too many to guess even with the password. Shown as three groups of
// four
export const STAFF_RECOVERY_CODE_COUNT = 10;
export const RECOVERY_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const RECOVERY_CODE_LENGTH = 12;

// The 6 digits as the app shows them. Spaces are taken out first: some apps show "123 456", and a
// person types what they see. ASCII digits only: the console is English only (decision 7)
export const twoStepCodeSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(
    z
      .string()
      .regex(
        new RegExp(`^\\d{${String(TWO_STEP_CODE_DIGITS)}}$`),
        errorCode('two_step_code_format'),
      ),
  );

// A recovery code typed with or without its dashes, in any case. The value the server gets is
// the 12 characters alone, upper case, so "7kq2-m9xd-4prt" and "7KQ2M9XD4PRT" are the same code
export const recoveryCodeSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]+/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .regex(
        new RegExp(`^[${RECOVERY_CODE_ALPHABET}]{${String(RECOVERY_CODE_LENGTH)}}$`),
        errorCode('recovery_code_format'),
      ),
  );

// "7KQ2M9XD4PRT" → "7KQ2-M9XD-4PRT", how the console shows a code and the paper keeps it
export function formatRecoveryCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

// What the password step hands back: a random token that names this half-done sign-in. Only its
// hash is kept (like a share link), it ends after STAFF_CHALLENGE_MINUTES, and it is never a
// session: nothing but the two-step routes takes it
export const staffChallengeSchema = z.string().min(20).max(128);

export const staffSignInInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, errorCode('password_required')).max(128),
});
export type StaffSignInInput = z.infer<typeof staffSignInInputSchema>;

// The password was right and the person is on the team. Either they have the app set up, so the
// console asks for its code, or (the first sign-in, or after a reset) they set it up now. The
// secret comes only in the second shape, and only once per sign-in: the server keeps it sealed
// with the challenge until a code proves the app has it
export const staffSignInResultSchema = z.discriminatedUnion('step', [
  z.object({
    step: z.literal('code'),
    challenge: staffChallengeSchema,
    expiresAt: z.iso.datetime(),
  }),
  z.object({
    step: z.literal('setup'),
    challenge: staffChallengeSchema,
    expiresAt: z.iso.datetime(),
    // Base32 (RFC 4648, no padding), for an app that can't scan: typed by hand
    secret: z.string().regex(/^[A-Z2-7]+$/),
    // otpauth://totp/Omnivo%20Admin:… for the QR code the console draws
    otpauthUri: z.string().startsWith('otpauth://totp/'),
  }),
]);
export type StaffSignInResult = z.infer<typeof staffSignInResultSchema>;

// The second step, with the app's code or a recovery code. One route, two shapes: the console's
// "Use a recovery code" link only changes which box it shows
export const staffTwoStepInputSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('code'), challenge: staffChallengeSchema, code: twoStepCodeSchema }),
  z.object({
    method: z.literal('recovery'),
    challenge: staffChallengeSchema,
    code: recoveryCodeSchema,
  }),
]);
export type StaffTwoStepInput = z.infer<typeof staffTwoStepInputSchema>;

// The first code from a new app turns two-step on. No recovery code here: there are none yet
export const staffTwoStepSetupInputSchema = z.object({
  challenge: staffChallengeSchema,
  code: twoStepCodeSchema,
});
export type StaffTwoStepSetupInput = z.infer<typeof staffTwoStepSetupInputSchema>;

// The new recovery codes come once, here, formatted; the server keeps only their hashes. The
// console shows them before it opens, and a reload loses them for good (a reset makes new ones)
export const staffTwoStepSetupResultSchema = z.object({
  session: authSessionSchema,
  recoveryCodes: z.array(z.string()).length(STAFF_RECOVERY_CODE_COUNT),
});
export type StaffTwoStepSetupResult = z.infer<typeof staffTwoStepSetupResultSchema>;

// Who is signed in to the console. The role and the permissions are read now, not from the
// token (which has neither): the console hides what the person can't do, and the API refuses it
// anyway
export const staffMeSchema = z.object({
  user: z.object({ id: z.uuid(), email: z.string(), fullName: z.string() }),
  role: z.enum(STAFF_ROLES),
  permissions: z.array(z.enum(STAFF_PERMISSIONS)),
  // Few left means the person should ask for a reset while they still have a way in
  recoveryCodesLeft: z.number().int().min(0).max(STAFF_RECOVERY_CODE_COUNT),
  // When this sign-in ends (STAFF_SESSION_HOURS after the code), whatever the person does
  sessionExpiresAt: z.iso.datetime(),
});
export type StaffMe = z.infer<typeof staffMeSchema>;

// Under /staff-auth, not /admin: these are public (there is no staff token yet, or it ended), and
// every /admin route is a staff route (plans.spec.ts). The refresh cookie's path is /staff-auth
// too, so it goes with these requests and no other, and never with a member's /auth requests
export const staffAuthRoutes = {
  signIn: defineRoute({
    method: 'POST',
    path: '/staff-auth/sign-in',
    summary: 'Check a staff member’s password, and start the two-step check',
    auth: 'public',
    status: 200,
    body: staffSignInInputSchema,
    response: staffSignInResultSchema,
  }),
  twoStep: defineRoute({
    method: 'POST',
    path: '/staff-auth/two-step',
    summary: 'Finish a staff sign-in with the authenticator’s code or a recovery code',
    auth: 'public',
    status: 200,
    body: staffTwoStepInputSchema,
    response: authSessionSchema,
  }),
  setUpTwoStep: defineRoute({
    method: 'POST',
    path: '/staff-auth/two-step/setup',
    summary: 'Turn two-step on with the new authenticator’s first code, and finish the sign-in',
    auth: 'public',
    status: 200,
    body: staffTwoStepSetupInputSchema,
    response: staffTwoStepSetupResultSchema,
  }),
  // Like a member's: public, because the access token may have ended; the proof is the httpOnly
  // cookie alone
  refresh: defineRoute({
    method: 'POST',
    path: '/staff-auth/refresh',
    summary: 'Rotate the staff refresh cookie and issue a new staff access token',
    auth: 'public',
    status: 200,
    response: authSessionSchema,
  }),
  signOut: defineRoute({
    method: 'POST',
    path: '/staff-auth/sign-out',
    summary: 'End the staff sign-in behind the refresh cookie',
    auth: 'public',
    status: 204,
    response: z.void(),
  }),
};

export const staffMeRoutes = {
  me: defineRoute({
    method: 'GET',
    path: '/admin/me',
    summary: 'The signed-in staff member, their role and what it allows',
    auth: 'staff',
    // Any member of the team: it is how the console learns the role at all
    staffPermission: null,
    status: 200,
    response: staffMeSchema,
  }),
};

// ---------------------------------------------------------------------------------------------
// The team (decision 6): super admins change roles, take people off and reset two-step. Nobody
// is added here: the server's command adds people (a new account needs a password, and the
// console has no way yet to let someone set their own)

export const staffMemberSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  role: z.enum(STAFF_ROLES),
  // 'not_set_up': added, or reset, and not signed in since; the next sign-in sets the app up
  twoStep: z.enum(['on', 'not_set_up']),
  recoveryCodesLeft: z.number().int().min(0).max(STAFF_RECOVERY_CODE_COUNT),
  lastSignedInAt: z.iso.datetime().nullable(),
  addedAt: z.iso.datetime(),
  version: z.number().int(),
});
export type StaffMember = z.infer<typeof staffMemberSchema>;

export const staffListSchema = z.object({ items: z.array(staffMemberSchema) });
export type StaffList = z.infer<typeof staffListSchema>;

const staffParamsSchema = z.object({ userId: z.uuid() });
const staffVersionInputSchema = z.object({ version: z.number().int().min(1) });

export const changeStaffRoleInputSchema = staffVersionInputSchema.extend({
  role: z.enum(STAFF_ROLES),
});
export type ChangeStaffRoleInput = z.infer<typeof changeStaffRoleInputSchema>;

export const staffTeamRoutes = {
  // No paging: the team is a handful of people, oldest first
  list: defineRoute({
    method: 'GET',
    path: '/admin/staff',
    summary: 'The Omnivo team: each person’s role and two-step state',
    auth: 'staff',
    staffPermission: 'platform.staff.manage',
    status: 200,
    response: staffListSchema,
  }),
  changeRole: defineRoute({
    method: 'PUT',
    path: '/admin/staff/:userId/role',
    summary: 'Give a staff member another role',
    auth: 'staff',
    staffPermission: 'platform.staff.manage',
    status: 200,
    params: staffParamsSchema,
    body: changeStaffRoleInputSchema,
    response: staffMemberSchema,
  }),
  // The person sets up a new app at their next sign-in; their sign-ins now end at once
  resetTwoStep: defineRoute({
    method: 'POST',
    path: '/admin/staff/:userId/reset-two-step',
    summary: 'Clear a staff member’s authenticator and recovery codes, and sign them out',
    auth: 'staff',
    staffPermission: 'platform.staff.manage',
    status: 200,
    params: staffParamsSchema,
    body: staffVersionInputSchema,
    response: staffMemberSchema,
  }),
  // Off the team, not deleted: the account stays, with its workspaces. A POST with a body, not a
  // DELETE, because it carries the version and a DELETE's body is dropped by some proxies
  remove: defineRoute({
    method: 'POST',
    path: '/admin/staff/:userId/remove',
    summary: 'Take someone off the Omnivo team, and sign them out of the console',
    auth: 'staff',
    staffPermission: 'platform.staff.manage',
    status: 204,
    params: staffParamsSchema,
    body: staffVersionInputSchema,
    response: z.void(),
  }),
};

// ---------------------------------------------------------------------------------------------
// The platform's audit log (decision 10): platform_audit_logs, newest first. The same shape as a
// workspace's entry (audit.ts) without the device: the console works only online

export const platformAuditEntrySchema = z.object({
  id: z.uuid(),
  // z.string(), like a workspace's entry: a newer API's action does not break an older console
  action: z.string(),
  entityType: z.string(),
  entityId: z.uuid(),
  // null = the server's command (decision 6)
  actor: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  changes: auditChangesSchema,
  ipAddress: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type PlatformAuditEntry = z.infer<typeof platformAuditEntrySchema>;

export const platformAuditQuerySchema = pageQuerySchema.extend({
  entityType: z.enum(PLATFORM_AUDIT_ENTITY_TYPES).optional(),
  // One thing's history ("who changed Growth?"), with entityType
  entityId: z.uuid().optional(),
});

export const platformAuditPageSchema = pageOf(platformAuditEntrySchema);
export type PlatformAuditPage = z.infer<typeof platformAuditPageSchema>;

export const platformAuditRoutes = {
  list: defineRoute({
    method: 'GET',
    path: '/admin/audit-logs',
    summary: 'What the Omnivo team changed on the platform, newest first',
    auth: 'staff',
    staffPermission: 'platform.audit.read',
    status: 200,
    query: platformAuditQuerySchema,
    response: platformAuditPageSchema,
  }),
};
```

The numbers at the top are the ones every authenticator app uses by default: 6 digits, a new code every 30
seconds. The RFC allows 8 digits or a 60-second period, but some apps ignore the settings in the QR code. They would
show codes that never match, with no error in the app, and the person would be locked out.

`STAFF_CHALLENGE_TRIES` is 5. A 6-digit code is one in a million, so 5 tries give a guesser a 1 in 200,000 chance
per password. After 5 wrong codes the person types the password again, and the Redis limit (part 3) counts each
wrong try as well. So nobody can keep guessing by asking for a new challenge again and again.

`twoStepCodeSchema` removes spaces before it checks the 6 digits. Several apps show the code as "123 456", and
people type what they see. It takes ASCII digits only. The console is English only, so Bangla digits would mean a
mistake, not a keyboard.

The recovery codes use an alphabet of 30 characters with no `0`/`O`, `1`/`I`/`L` or `U`. These codes are printed or
written on paper and typed back months later, and those are the letters people mix up. Twelve characters from 30
is about 2^59 codes, far too many to guess, even for someone who has the password. `recoveryCodeSchema` takes the
code in any case, with or without its dashes, and gives the server the same 12 upper-case characters every time.
The server can then compare one hash and never has to think about how the person typed it.

`staffSignInResultSchema` is a discriminated union on `step`. `'code'` means the app is set up, so the console asks
for its code. `'setup'` means it is not set up yet: the first sign-in, or the first after a reset. Only the setup
answer carries the secret and the `otpauth://` address for the QR code. The secret is the key to every future code,
so it is sent only to someone who just typed the right password, and only while the app is being set up. The
schema checks that the secret is Base32 in upper case with no padding: that is what the server makes and what
authenticator apps expect.

The second step is one route with two shapes (`method: 'code' | 'recovery'`). The console's "Use a recovery code"
link only changes which box is shown. Because the method is in the body, a recovery code sent as an app code fails
the schema instead of being tried against the app and costing a try.

`staffTwoStepSetupResultSchema` returns the new recovery codes together with the session. This is the only time
they exist in readable form. The server keeps only their hashes, so a reload of that page loses them for good. That
is acceptable: a super admin's reset makes new ones.

`staffMeSchema` reads the role and the permissions from the database at the time of the request. The token has
neither (23a's decision 27). The console uses them only to hide buttons the person can't use, and the API still
refuses those actions on its own.

The sign-in routes live under `/staff-auth`, not `/admin`, for two reasons:

- Every `/admin` route is a staff route that needs a token (23a's spec), and these routes are used before there is a
  token, or after it has run out.
- The refresh cookie's path is `/staff-auth` (part 3). The browser sends the cookie only with these five requests:
  never with a plan request, and never with a member's `/auth` requests, whose cookie has its own path.

All five are `POST`, so a password, a code or a challenge never ends up in an address, a proxy's log or the
browser's history.

The team's routes carry the row's `version`. If two super admins change the same person at the same time, the
second one gets `version_conflict` instead of silently undoing the first change. "Remove" is a `POST` with a body,
not a `DELETE`: it needs the version, and some proxies drop the body of a `DELETE`. Removing someone takes them off
the team only. Their account and their workspaces stay.

The team list has no paging. The team is a handful of people, and paging it would only add code. The audit log does
page, with the same keyset paging as a workspace's log, newest first.

### The registry and the exports

```diff
@@ -16,6 +16,7 @@ import { memberRoutes } from './members.js';
 import { notificationRoutes } from './notifications.js';
 import { numberSeriesRoutes } from './numbering.js';
 import { adminPlanReleaseRoutes, adminPlanRoutes, publicPlanRoutes } from './plans.js';
+import { platformAuditRoutes, staffAuthRoutes, staffMeRoutes, staffTeamRoutes } from './staff.js';
 import { meRoutes } from './preferences.js';
 import { reportScheduleRoutes } from './report-schedules.js';
 import { fiscalYearRoutes, reportExportRoutes, reportRoutes } from './reports.js';
@@ -180,6 +181,11 @@ type Routes = Readonly<{
   adminPlans: typeof adminPlanRoutes;
   adminPlanReleases: typeof adminPlanReleaseRoutes;
   publicPlans: typeof publicPlanRoutes;
+  // Step 23b: the staff sign-in, who is signed in, the team and the platform's audit log
+  staffAuth: typeof staffAuthRoutes;
+  staffMe: typeof staffMeRoutes;
+  staffTeam: typeof staffTeamRoutes;
+  platformAudit: typeof platformAuditRoutes;
 }>;
 
 // API-র প্রতিটা endpoint এখানে। নতুন মডিউল = এখানে এক লাইন; API-র টেস্ট দেখে যে Nest-এর রুট আর
@@ -271,4 +277,8 @@ export const routes: Routes = {
   adminPlans: adminPlanRoutes,
   adminPlanReleases: adminPlanReleaseRoutes,
   publicPlans: publicPlanRoutes,
+  staffAuth: staffAuthRoutes,
+  staffMe: staffMeRoutes,
+  staffTeam: staffTeamRoutes,
+  platformAudit: platformAuditRoutes,
 };
```
```diff
@@ -33,6 +33,7 @@ export * from './pos-shifts.js';
 export * from './permissions.js';
 export * from './plans.js';
 export * from './platform.js';
+export * from './staff.js';
 export * from './preferences.js';
 export * from './price-lists.js';
 export * from './product-categories.js';
```

Four new groups go into the route registry. Each one needs its line in the `Routes` type and in the object; leaving
one out of either is a type error (step 27d's note in that file).

### The error codes and their words

```diff
@@ -889,6 +889,28 @@ export const ERROR_CODES = [
   // workspace's owner, and no workspace owner grants a staff role
   'staff_only',
   'staff_permission_missing',
+  // Step 23b: the staff sign-in (staff.ts). A wrong password, or a right one of someone not on the
+  // team, is invalid_credentials like a member's: the console never says that an ERP account's
+  // password was right. A code that is not 6 digits, a recovery code that is not 12 characters
+  'two_step_code_format',
+  'recovery_code_format',
+  // A wrong code for this sign-in (params.triesLeft); at 0 the sign-in ends (the next one below)
+  'two_step_code_wrong',
+  'recovery_code_wrong',
+  // The half-done sign-in is gone: its minutes ran out, its tries ran out, or it was used
+  'staff_challenge_ended',
+  // Too many wrong passwords or codes for this email or from this address (params.minutes)
+  'staff_sign_in_too_many',
+  // The server has no ADMIN_ORIGIN or no CREDENTIALS_KEY, so nobody can sign in to the console
+  'admin_console_off',
+  // A staff sign-in route called from another page than the console (another tenant's shop is
+  // the same site, so the cookie's SameSite alone can't tell)
+  'staff_origin_refused',
+  // The team page: a super admin changes, resets or removes their own account; the last super
+  // admin would go; the person is not on the team (any more)
+  'staff_self',
+  'staff_last_super_admin',
+  'staff_not_found',
 ] as const;
 
 export type ErrorCode = (typeof ERROR_CODES)[number];
```
```diff
@@ -9358,6 +9358,20 @@ export const en = {
     staff_only: 'Only the Omnivo team signs in here. Sign in with your staff account.',
     staff_permission_missing:
       'Your staff role can’t do this. Ask a super admin to change your role.',
+    two_step_code_format: 'Type the 6 digits the authenticator app shows.',
+    recovery_code_format: 'Type a recovery code of 12 letters and digits, like 7KQ2-M9XD-4PRT.',
+    two_step_code_wrong:
+      'This code is not right. Type the newest code the app shows. Tries left: {{triesLeft}}.',
+    recovery_code_wrong:
+      'This recovery code does not work. Each code works once. Tries left: {{triesLeft}}.',
+    staff_challenge_ended: 'This sign-in has ended. Sign in again with your password.',
+    staff_sign_in_too_many: 'Too many tries. Wait {{minutes}} minutes, then sign in again.',
+    admin_console_off:
+      'The Admin console is not set up on this server yet. Ask whoever runs the server.',
+    staff_origin_refused: 'Sign in from the Admin console’s own address.',
+    staff_self: 'You can’t change your own staff account here. Ask another super admin.',
+    staff_last_super_admin: 'The team needs at least one super admin. Make someone else one first.',
+    staff_not_found: 'This person is not on the Omnivo team any more. Reload the list.',
   } satisfies Record<ErrorCode, string>,
   ui: {
     dataTable: {
```
```diff
@@ -8655,6 +8655,19 @@ export const bn: Messages = {
     staff_only: 'এখানে শুধু Omnivo টিম লগইন করে। আপনার staff অ্যাকাউন্ট দিয়ে লগইন করুন।',
     staff_permission_missing:
       'আপনার staff role দিয়ে এটা করা যায় না। একজন super admin-কে আপনার role বদলাতে বলুন।',
+    two_step_code_format: 'Authenticator app-এ যে ৬টা সংখ্যা দেখাচ্ছে সেটা লিখুন।',
+    recovery_code_format: '১২ অক্ষর আর সংখ্যার একটা recovery code লিখুন, যেমন 7KQ2-M9XD-4PRT।',
+    two_step_code_wrong:
+      'এই code ঠিক না। App-এ সবশেষ যে code দেখাচ্ছে সেটা লিখুন। আর {{triesLeft}} বার চেষ্টা করা যাবে।',
+    recovery_code_wrong:
+      'এই recovery code কাজ করছে না। প্রতিটা code একবারই চলে। আর {{triesLeft}} বার চেষ্টা করা যাবে।',
+    staff_challenge_ended: 'এই সাইন ইন শেষ হয়ে গেছে। পাসওয়ার্ড দিয়ে আবার সাইন ইন করুন।',
+    staff_sign_in_too_many: 'অনেকবার চেষ্টা হয়েছে। {{minutes}} মিনিট পর আবার সাইন ইন করুন।',
+    admin_console_off: 'এই সার্ভারে Admin console এখনো চালু হয়নি। যিনি সার্ভার চালান তাঁকে বলুন।',
+    staff_origin_refused: 'Admin console-এর নিজের ঠিকানা থেকে সাইন ইন করুন।',
+    staff_self: 'নিজের staff অ্যাকাউন্ট এখান থেকে বদলানো যায় না। আরেকজন super admin-কে বলুন।',
+    staff_last_super_admin: 'টিমে অন্তত একজন super admin লাগবে। আগে আরেকজনকে super admin করুন।',
+    staff_not_found: 'এই মানুষটা আর Omnivo টিমে নেই। তালিকা রিলোড করুন।',
   },
   ui: {
     dataTable: {
```

There is no new code for a wrong password. The staff sign-in uses `invalid_credentials`, the ERP's own code, for a
wrong password and for a right password of someone who is not on the team. A separate "not on the team" answer
would tell a stranger that the password they guessed for an ERP account was right.

A refresh that fails uses the existing `session_ended`, and a change to someone who was changed meanwhile uses the
existing `version_conflict`.

`two_step_code_wrong` and `recovery_code_wrong` carry `params.triesLeft`, so the person knows how close they are to
typing the password again. The console is English only, but `bn.ts` still needs every code: the type check fails
otherwise, and an error code has one list for the whole product.

### Tests

```diff
@@ -194,6 +194,22 @@ describe('staff', () => {
     expect(staffRoleCan('support', 'platform.plans.read')).toBe(true);
     expect(staffRoleCan('finance', 'platform.plans.manage')).toBe(false);
   });
+
+  it('lets only super admins manage the team, and super admins and Finance read the audit log', () => {
+    // Step 23b. The team is the key to everything else: a catalog manager who could give
+    // themselves super_admin would make the roles mean nothing
+    expect(STAFF_ROLES.filter((role) => staffRoleCan(role, 'platform.staff.manage'))).toEqual([
+      'super_admin',
+    ]);
+    expect(STAFF_ROLES.filter((role) => staffRoleCan(role, 'platform.audit.read'))).toEqual([
+      'super_admin',
+      'finance',
+    ]);
+  });
+
+  it('gives super admins every staff permission', () => {
+    for (const key of STAFF_PERMISSIONS) expect(staffRoleCan('super_admin', key)).toBe(true);
+  });
 });
 
 describe('routes', () => {
@@ -213,7 +229,13 @@ describe('routes', () => {
   it('gives every staff route a staff permission and never a workspace one', () => {
     for (const route of all) {
       if (route.auth !== 'staff') continue;
-      expect(STAFF_PERMISSIONS).toContain(route.staffPermission);
+      // Step 23b: null (any member of the team) only where the console asks who is signed in;
+      // anywhere else it would open a route to Support that nobody chose to open
+      if (route.staffPermission === null) {
+        expect(`${route.method} ${route.path}`).toBe('GET /admin/me');
+      } else {
+        expect(STAFF_PERMISSIONS).toContain(route.staffPermission);
+      }
       expect('permission' in route).toBe(false);
     }
   });
```
```diff
@@ -47,6 +47,15 @@ describe('OpenAPI document', () => {
     expect(document.paths['/public/v1/plans']?.get?.security).toEqual([]);
   });
 
+  it('says in words that a staff route with no permission is open to the whole team', () => {
+    // Step 23b: no x-staff-permission at all, so no tool reads "null" as a key
+    const me = document.paths['/admin/me']?.get;
+    expect(me?.security).toEqual([{ staffBearer: [] }]);
+    expect(me).not.toHaveProperty('x-staff-permission');
+    expect(me?.description).toBe('Any member of the Omnivo team.');
+    expect(document.paths['/staff-auth/sign-in']?.post?.security).toEqual([]);
+  });
+
   it("marks the shop server's routes with its key, and names the key's header", () => {
     expect(document.paths['/public/v1/orders']?.post?.security).toEqual([{ shopKey: [] }]);
     expect(document.paths['/public/v1/shop']?.get?.security).toEqual([]);
```
```ts
import { describe, expect, it } from 'vitest';

import type { RouteDef } from './http.js';
import { PLATFORM_AUDIT_ACTIONS, PLATFORM_AUDIT_ENTITY_TYPES } from './platform.js';
import { routes } from './routes.js';
import {
  formatRecoveryCode,
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  recoveryCodeSchema,
  staffSignInResultSchema,
  staffTwoStepInputSchema,
  twoStepCodeSchema,
} from './staff.js';

const CHALLENGE = 'c'.repeat(43);

describe('two-step codes', () => {
  it('takes the 6 digits with the spaces some apps show', () => {
    expect(twoStepCodeSchema.parse('123 456')).toBe('123456');
    expect(twoStepCodeSchema.parse(' 012345 ')).toBe('012345');
  });

  it('refuses anything but 6 ASCII digits, with the code the box shows', () => {
    for (const value of ['12345', '1234567', '12a456', '১২৩৪৫৬', '']) {
      const result = twoStepCodeSchema.safeParse(value);
      expect(result.success, value).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('two_step_code_format');
    }
  });

  it('takes a recovery code in any case, with or without dashes, as 12 upper-case characters', () => {
    expect(recoveryCodeSchema.parse('7kq2-m9xd-4prt')).toBe('7KQ2M9XD4PRT');
    expect(recoveryCodeSchema.parse('7KQ2 M9XD 4PRT')).toBe('7KQ2M9XD4PRT');
  });

  it('refuses a recovery code with a character the alphabet leaves out', () => {
    // 0, O, 1, I, L and U are not in the alphabet: a person reading paper mixes them up
    for (const look of ['0', 'O', '1', 'I', 'L', 'U']) {
      expect(RECOVERY_CODE_ALPHABET).not.toContain(look);
      const result = recoveryCodeSchema.safeParse(`${look}KQ2M9XD4PRT`);
      expect(result.error?.issues[0]?.message, look).toBe('recovery_code_format');
    }
    expect(RECOVERY_CODE_ALPHABET).toHaveLength(30);
    expect(new Set(RECOVERY_CODE_ALPHABET).size).toBe(30);
  });

  it('shows a recovery code in three groups of four', () => {
    expect(formatRecoveryCode('7KQ2M9XD4PRT')).toBe('7KQ2-M9XD-4PRT');
    expect(formatRecoveryCode('7KQ2M9XD4PRT').replace(/-/g, '')).toHaveLength(RECOVERY_CODE_LENGTH);
  });
});

describe('the sign-in steps', () => {
  it('sends the secret only in the setup step', () => {
    const code = staffSignInResultSchema.parse({
      step: 'code',
      challenge: CHALLENGE,
      expiresAt: '2026-11-29T10:05:00.000Z',
    });
    expect(code).not.toHaveProperty('secret');
    const setup = {
      step: 'setup',
      challenge: CHALLENGE,
      expiresAt: '2026-11-29T10:05:00.000Z',
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri: 'otpauth://totp/Omnivo%20Admin:farhana%40omnivosoft.com?secret=JBSWY3DPEHPK3PXP',
    };
    expect(staffSignInResultSchema.safeParse(setup).success).toBe(true);
    // A secret in lower case or with padding is not what the server makes, so it is refused
    expect(
      staffSignInResultSchema.safeParse({ ...setup, secret: 'jbswy3dpehpk3pxp=' }).success,
    ).toBe(false);
  });

  it('checks the second step by its method', () => {
    expect(
      staffTwoStepInputSchema.parse({ method: 'code', challenge: CHALLENGE, code: '123 456' }),
    ).toEqual({ method: 'code', challenge: CHALLENGE, code: '123456' });
    expect(
      staffTwoStepInputSchema.parse({
        method: 'recovery',
        challenge: CHALLENGE,
        code: '7kq2-m9xd-4prt',
      }),
    ).toEqual({ method: 'recovery', challenge: CHALLENGE, code: '7KQ2M9XD4PRT' });
    // A recovery code sent as the app's code is refused, not tried against the app
    expect(
      staffTwoStepInputSchema.safeParse({
        method: 'code',
        challenge: CHALLENGE,
        code: '7KQ2M9XD4PRT',
      }).success,
    ).toBe(false);
  });
});

describe('staff routes', () => {
  it('keeps the sign-in routes public and under /staff-auth, every other one a staff route', () => {
    // The refresh cookie's path is /staff-auth: a route of the sign-in outside it would not get
    // the cookie, and a staff route under it would get the cookie it never needs
    for (const route of Object.values(routes.staffAuth)) {
      expect(route.auth).toBe('public');
      expect(route.path.startsWith('/staff-auth/')).toBe(true);
    }
    const staffGroups: Record<string, RouteDef>[] = [
      routes.staffMe,
      routes.staffTeam,
      routes.platformAudit,
    ];
    for (const group of staffGroups) {
      for (const route of Object.values(group)) expect(route.auth).toBe('staff');
    }
  });

  it('sends every secret of the sign-in in a POST body, never in an address', () => {
    for (const route of Object.values(routes.staffAuth)) {
      expect(route.method).toBe('POST');
      expect('query' in route).toBe(false);
    }
  });

  it('names each audit action after an entity type the log has', () => {
    for (const action of PLATFORM_AUDIT_ACTIONS) {
      const [type] = action.split('.');
      expect(PLATFORM_AUDIT_ENTITY_TYPES, action).toContain(type);
    }
  });
});
```

The new role tests pin who may manage the team and who may read the audit log, and check that a super admin has
every key, including any key added later. The route test now allows `null` only on `GET /admin/me`. If someone
puts `null` on a plan route "for now", Support could publish prices, and this test fails.

`staff.spec.ts` checks:

- the spaces in a code are removed;
- Bangla digits are refused;
- the alphabet of the recovery codes really leaves out the look-alike letters;
- only the setup step carries the secret;
- a recovery code sent as an app code is refused;
- every sign-in route is a public `POST` under `/staff-auth`;
- every staff audit action is named after a real entity type.

### Check

- [ ] `pnpm --filter @omnivo/contracts build` and `pnpm --filter @omnivo/i18n typecheck` pass.
- [ ] `cd packages/contracts && npx vitest run`: 737 tests pass.
- [ ] `pnpm turbo typecheck` passes for all 16 packages (build the packages first:
      `pnpm turbo build --filter='./packages/*'`).
- [ ] `cd apps/api && pnpm test`: one test fails, and only that one: "serves exactly the routes in
      @omnivo/contracts". The API has no handlers for the new routes until part 3.
- [ ] Break it on purpose: delete one new key (`staff_origin_refused`) from `bn.ts`, and the i18n type check
      fails; put `staffPermission: null` on `GET /admin/audit-logs`, and the route test fails. Put both back.

<!-- END PART 23b.1 -->

<!-- PART 23b.2 -->

## Part 2: The database

The sign-in needs four things the database doesn't have yet: a place for each person's authenticator app, the time
between the password and the code, the recovery codes, and refresh tokens for a sign-in that has no workspace. This
part adds them to `platform_staff` and in three new tables, closes the new tables to the ERP, and gives
`omnivo_platform` exactly what part 3's routes need. Three triggers hold the rules a `CHECK` can't hold.

Four more of my own decisions are made here:

- **43.** `omnivo_platform` gets no right on `sessions`. Ending a staff sign-in means deleting its refresh tokens, in
  the same transaction as the change that ends it (a sign-out, a reset, a role taken away, a removal). Without a
  refresh token a sign-in can't go on, so that alone ends it. The API deletes the session row afterwards, as
  `omnivo_app`. That second step can fail without harm: the session is only a row that nothing points at any more. A
  `DELETE` on `sessions` for the console's role would let it sign anyone out of the ERP.
- **44.** The refresh token table keeps the user's id too. `omnivo_platform` can't read `sessions` to find a
  person's sign-ins, and a reset must end all of them in one `DELETE`.
- **45.** A sign-in lasts 12 hours from the code, and a refresh never moves that end. Every new refresh token copies
  the end of the one it replaces.
- **46.** The team always keeps at least one super admin, held by a trigger, not only by the API. Without one, nobody
  could change a role or reset a lost phone without a command on the server.

### The schema

```diff
@@ -1,18 +1,49 @@
 import {
+  STAFF_CHALLENGE_MINUTES,
+  STAFF_CHALLENGE_TRIES,
   STAFF_ROLES,
+  STAFF_SESSION_HOURS,
   type AuditChanges,
   type PlatformAuditAction,
   type PlatformAuditEntityType,
 } from '@omnivo/contracts';
 import { sql } from 'drizzle-orm';
-import { check, index, inet, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
+import {
+  check,
+  customType,
+  index,
+  inet,
+  integer,
+  jsonb,
+  pgTable,
+  smallint,
+  text,
+  timestamp,
+  uniqueIndex,
+  uuid,
+} from 'drizzle-orm/pg-core';
 import { baseColumns } from '../base-columns.js';
+import { sessions } from './sessions.js';
 import { users } from './users.js';
 
 // Step 23: the Omnivo team's own people (staff) and what they did. Like plans.ts, no tenant_id
 // and no row-level security: migration 0091 closes both tables to omnivo_app and opens them to
 // omnivo_platform only.
 
+// Raw bytes, as in storefront-payments.ts: drizzle 0.45 has no bytea column, and the postgres
+// driver reads and writes one as a Buffer
+const bytea = customType<{ data: Buffer; driverData: Buffer }>({
+  dataType: () => 'bytea',
+});
+
+// AES-256-GCM's nonce and tag are 12 and 16 bytes. The sealed text is the secret in Base32: 32
+// characters for the 20 bytes the API makes, so 64 leaves room and still refuses junk
+const SEALED_MIN_BYTES = 12 + 16 + 1;
+const SEALED_MAX_BYTES = 12 + 16 + 64;
+
+// A SHA-256 (or an HMAC-SHA-256) in lower-case hex, like a refresh token's hash
+const HASH_PATTERN = '^[0-9a-f]{64}$';
+
 // A staff member is a user like everyone else (one email, one password, one sign-in) plus this
 // row (decision 8). No row = not staff, whatever the person's workspaces say. One role each
 // (decision 15). Step 23a only reads it; 23b's server command adds the first super admin
@@ -24,6 +55,20 @@ export const platformStaff = pgTable(
       .primaryKey()
       .references(() => users.id, { onDelete: 'cascade' }),
     role: text('role', { enum: STAFF_ROLES }).notNull(),
+    // The app's secret, sealed by the API with AES-256-GCM under CREDENTIALS_KEY, like a payment
+    // gateway's password. The secret makes every future code, so the database never holds it open
+    totpSealed: bytea('totp_sealed'),
+    // Which CREDENTIALS_KEY sealed it, so the keys can be changed one row at a time
+    totpKeyVersion: smallint('totp_key_version'),
+    // When the app was set up: the first right code after the QR code
+    totpEnabledAt: timestamp('totp_enabled_at', { withTimezone: true }),
+    // The 30-second step of the last code accepted (Unix time / 30). A code is accepted only for a
+    // later step, so a code someone saw over a shoulder, or one sent twice, never works again.
+    // Set with the secret: the first code typed after the QR code is the first one accepted.
+    // An integer is enough: today is about step 59 million, and 2^31 steps is 2,000 years
+    totpLastStep: integer('totp_last_step'),
+    // For the team page ("Last signed in 2 hours ago"): set when the second step succeeds
+    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }),
     createdAt: baseColumns().createdAt,
     createdBy: baseColumns().createdBy,
     updatedAt: baseColumns().updatedAt,
@@ -36,6 +81,23 @@ export const platformStaff = pgTable(
       'platform_staff_role_check',
       sql`${table.role} IN (${sql.raw(STAFF_ROLES.map((role) => `'${role}'`).join(', '))})`,
     ),
+    // Set up means all four, not set up means none. A secret without a key version could never be
+    // opened, and an enabled_at without a secret would say "on" on the team page while every code
+    // fails. Each "IS NULL" is true or false, never NULL, so this check can't let a row through by
+    // giving NULL (23a.2's trap)
+    check(
+      'platform_staff_two_step_check',
+      sql`(${table.totpSealed} IS NULL) = (${table.totpKeyVersion} IS NULL)
+        AND (${table.totpSealed} IS NULL) = (${table.totpEnabledAt} IS NULL)
+        AND (${table.totpSealed} IS NULL) = (${table.totpLastStep} IS NULL)`,
+    ),
+    check(
+      'platform_staff_totp_sealed_check',
+      sql`${table.totpSealed} IS NULL
+        OR (octet_length(${table.totpSealed}) BETWEEN ${sql.raw(String(SEALED_MIN_BYTES))} AND ${sql.raw(String(SEALED_MAX_BYTES))}
+          AND ${table.totpKeyVersion} >= 1
+          AND ${table.totpLastStep} >= 0)`,
+    ),
   ],
 );
 
@@ -70,3 +132,137 @@ export const platformAuditLogs = pgTable(
     ),
   ],
 );
+
+// Step 23b: the time between the two steps of a sign-in (decision 2). The password step makes a
+// Better Auth session and this row, and answers with a random token; only the token's hash is kept.
+// The code step finds the row by that hash, and only then gives out a staff token for the session.
+// A challenge is deleted when it is used, after its last wrong try, or once it has ended.
+export const platformStaffChallenges = pgTable(
+  'platform_staff_challenges',
+  {
+    id: baseColumns().id,
+    userId: uuid('user_id')
+      .notNull()
+      .references(() => users.id, { onDelete: 'cascade' }),
+    // The session the password step made. It goes, the challenge goes: a sign-out of that session
+    // (or the account's deletion) also ends a sign-in that is halfway
+    sessionId: uuid('session_id')
+      .notNull()
+      .references(() => sessions.id, { onDelete: 'cascade' }),
+    tokenHash: text('token_hash').notNull(),
+    // What the second step is: 'code' (the app is set up, type its code) or 'setup' (the first
+    // sign-in, or the first after a reset: scan the QR code, then type the first code). The same
+    // words as the sign-in answer's `step` in @omnivo/contracts
+    kind: text('kind', { enum: ['code', 'setup'] }).notNull(),
+    // The new secret while it is being set up, sealed like platform_staff.totp_sealed. It moves to
+    // platform_staff only when the first code is right, so a QR code that was never scanned (a
+    // closed tab) leaves the person's row as it was
+    secretSealed: bytea('secret_sealed'),
+    secretKeyVersion: smallint('secret_key_version'),
+    // Wrong codes so far. The API deletes the challenge at the last one
+    tries: smallint('tries').notNull().default(0),
+    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
+    createdAt: baseColumns().createdAt,
+  },
+  (table) => [
+    uniqueIndex('platform_staff_challenges_token_hash_idx').on(table.tokenHash),
+    // One challenge per sign-in: a second one for the same session would be a second set of tries
+    uniqueIndex('platform_staff_challenges_session_idx').on(table.sessionId),
+    // A new sign-in deletes the person's old challenges first
+    index('platform_staff_challenges_user_idx').on(table.userId),
+    check(
+      'platform_staff_challenges_token_hash_check',
+      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}'`,
+    ),
+    // A setup challenge has its sealed secret and a code challenge has none. A code challenge
+    // with a secret would look like a setup to a bug that reads only the secret
+    check(
+      'platform_staff_challenges_kind_check',
+      sql`${table.kind} IN ('code', 'setup')
+        AND (${table.secretSealed} IS NULL) = (${table.kind} = 'code')
+        AND (${table.secretSealed} IS NULL) = (${table.secretKeyVersion} IS NULL)
+        AND (${table.secretSealed} IS NULL
+          OR (octet_length(${table.secretSealed}) BETWEEN ${sql.raw(String(SEALED_MIN_BYTES))} AND ${sql.raw(String(SEALED_MAX_BYTES))}
+            AND ${table.secretKeyVersion} >= 1))`,
+    ),
+    check(
+      'platform_staff_challenges_tries_check',
+      sql`${table.tries} BETWEEN 0 AND ${sql.raw(String(STAFF_CHALLENGE_TRIES))}`,
+    ),
+    // At most 5 minutes (STAFF_CHALLENGE_MINUTES). A bug that wrote a day would give a stolen
+    // password a day of guesses
+    check(
+      'platform_staff_challenges_expiry_check',
+      sql`${table.expiresAt} > ${table.createdAt}
+        AND ${table.expiresAt} <= ${table.createdAt} + interval '${sql.raw(String(STAFF_CHALLENGE_MINUTES))} minutes'`,
+    ),
+  ],
+);
+
+// Step 23b: the 10 recovery codes of decision 3, for a lost phone. Only each code's hash is kept, so
+// the codes exist in readable form once, on the page that shows them. Setting the app up again
+// deletes the old ones and makes 10 new ones
+export const platformStaffRecoveryCodes = pgTable(
+  'platform_staff_recovery_codes',
+  {
+    id: baseColumns().id,
+    userId: uuid('user_id')
+      .notNull()
+      .references(() => users.id, { onDelete: 'cascade' }),
+    codeHash: text('code_hash').notNull(),
+    // Each code works once. NULL: not used yet. The API sets it in one UPDATE with "used_at IS
+    // NULL" in its WHERE, so two requests with the same code can't both get in
+    usedAt: timestamp('used_at', { withTimezone: true }),
+    createdAt: baseColumns().createdAt,
+  },
+  (table) => [
+    // The lookup ("this person, this code"), and no code twice for one person
+    uniqueIndex('platform_staff_recovery_codes_user_hash_idx').on(table.userId, table.codeHash),
+    check(
+      'platform_staff_recovery_codes_hash_check',
+      sql`${table.codeHash} ~ '${sql.raw(HASH_PATTERN)}'`,
+    ),
+  ],
+);
+
+// Step 23b: a staff sign-in's refresh tokens (decision 4), like refresh_tokens (step 7) but without
+// active_tenant_id, which is NOT NULL there: a staff sign-in has no workspace. Each refresh adds a
+// row and marks the old one used; all the rows of one session are one "family", and an old token
+// that comes back ends the whole family (someone copied it)
+export const platformStaffRefreshTokens = pgTable(
+  'platform_staff_refresh_tokens',
+  {
+    id: baseColumns().id,
+    sessionId: uuid('session_id')
+      .notNull()
+      .references(() => sessions.id, { onDelete: 'cascade' }),
+    // The session's user, kept here too: omnivo_platform can't read sessions (0093), and a reset,
+    // a role change or a removal must end every staff sign-in of one person in one DELETE
+    userId: uuid('user_id')
+      .notNull()
+      .references(() => users.id, { onDelete: 'cascade' }),
+    tokenHash: text('token_hash').notNull(),
+    // When the whole sign-in ends: 12 hours after the code, copied unchanged to every new row of the
+    // family. A refresh renews the token, never the sign-in (decision 4)
+    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
+    usedAt: timestamp('used_at', { withTimezone: true }),
+    createdAt: baseColumns().createdAt,
+  },
+  (table) => [
+    uniqueIndex('platform_staff_refresh_tokens_token_hash_idx').on(table.tokenHash),
+    index('platform_staff_refresh_tokens_session_idx').on(table.sessionId),
+    index('platform_staff_refresh_tokens_user_idx').on(table.userId),
+    check(
+      'platform_staff_refresh_tokens_token_hash_check',
+      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}'`,
+    ),
+    // Never more than 12 hours (STAFF_SESSION_HOURS) after the row was made. A rotated row is made
+    // later with the same end, so it passes too; a bug that renewed the end on every refresh would
+    // pass only for the first 12 hours of the sign-in, and is caught by the API's tests. No lower
+    // bound: a refresh in the sign-in's last second makes a row that ends a moment later
+    check(
+      'platform_staff_refresh_tokens_expiry_check',
+      sql`${table.expiresAt} <= ${table.createdAt} + interval '${sql.raw(String(STAFF_SESSION_HOURS))} hours'`,
+    ),
+  ],
+);
```

**The five new columns on `platform_staff`.** They are all `NULL` until the first sign-in sets the app up, and again
after a super admin's reset. The secret is sealed with `CREDENTIALS_KEY`, like a payment gateway's password (step
27d). It is the key to every future code, so a leaked backup must not give it away. `totp_key_version` says which key
sealed it, so the key can be changed one row at a time, as for the gateways.

`totp_last_step` is the heart of "each code works once". A TOTP code belongs to one 30-second step (the Unix time
divided by 30). Part 3 accepts a code only for a step later than this one, and writes the new step in the same
`UPDATE`. So a code someone read over a shoulder, or a request sent twice, never gets in a second time, even within
its 30 seconds. It is an `integer`: today is about step 59 million, and an integer holds 2,000 years of steps.

`platform_staff_two_step_check` says "all four or none". Each `x IS NULL` is `true` or `false`, never `NULL`, so the
check can't let a row through by giving `NULL`. That was 23a.2's trap: a `CHECK` that gives `NULL` passes. A secret
without its key version could never be opened, and an `enabled_at` without a secret would show "On" on the team page
while every code fails. `platform_staff_totp_sealed_check` then checks the size of the sealed value: at least the
12-byte nonce, the 16-byte tag and one byte of text, and at most a 64-character Base32 secret. The API makes a
20-byte secret, which is 32 characters in Base32 (RFC 4226's size for SHA-1).

**`platform_staff_challenges`.** One row is the time between the two steps of decision 2. The password step makes a
Better Auth session (as the ERP's sign-in does), then this row, and answers with a random token. Only the token's
hash is kept, as for every token in the product. The code step finds the row by that hash.

- `session_id` is unique. One sign-in gets one set of 5 tries. A second challenge for the same session would be 5
  more.
- The session's foreign key cascades. If the session goes (a sign-out, the account's deletion), a sign-in that was
  halfway goes with it.
- A setup challenge carries the new secret. The secret moves to `platform_staff` only when the first code is right.
  So a QR code that was never scanned (the tab was closed) leaves the person's row as it was, and an app that is
  already set up keeps working.
- `platform_staff_challenges_kind_check` ties the kind to the secret: a code challenge has none, a setup challenge
  has one with its key version. A code challenge with a secret would look like a setup to any code that reads only
  the secret.
- `tries` is between 0 and 5 (`STAFF_CHALLENGE_TRIES`). The API deletes the row at the fifth wrong code, so the row
  never holds more than that.
- The expiry check allows at most 5 minutes (`STAFF_CHALLENGE_MINUTES`). A bug that wrote a day would give a stolen
  password a whole day of guesses.

The numbers in these checks come from `@omnivo/contracts` through `sql.raw`. Code writes them, never a person, so
`sql.raw` is safe. A change of the limit in the contracts then shows up in the next migration that drizzle-kit
writes, instead of a check that quietly disagrees with the API.

**`platform_staff_recovery_codes`.** The 10 codes of decision 3, kept only as hashes. The unique index on `(user_id,
code_hash)` is both the lookup ("this person, this code") and the rule that one person never has the same code twice.
Two people may share a code; that only means the random generator repeated itself, and each code is checked with the
person's own id. `used_at` is set by one `UPDATE … WHERE used_at IS NULL`, so two requests with the same code can't
both get in: the second finds no row.

**`platform_staff_refresh_tokens`.** Like the ERP's `refresh_tokens` (step 7), with one difference: no
`active_tenant_id`. That column is `NOT NULL` there, and a staff sign-in has no workspace, so the staff can't use that
table (decision 4). Everything else works the same way. Each refresh adds a row and marks the old one used; all the
rows of one session are one "family"; an old token that comes back means someone copied it, and the whole family
ends.

- `user_id` is here too (mine 44). The session already names the user, but `omnivo_platform` can't read `sessions`,
  and a reset, a role change or a removal must end every staff sign-in of one person in one `DELETE`.
- The expiry check allows at most 12 hours (`STAFF_SESSION_HOURS`) after the row was made. A rotated row is made later
  with the same end (mine 45), so it passes too. A bug that moved the end on every refresh would still pass for the
  first 12 hours. The API's tests (part 4) catch that one. The check has no lower bound: a refresh in the sign-in's
  last second makes a row that ends a moment later, and that is fine.
- The hash checks (`^[0-9a-f]{64}$`) refuse a token saved by mistake instead of its hash. That would be the one
  mistake that turns a database backup into a way in.

### The migrations

```sql
CREATE TABLE "platform_staff_challenges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"kind" text NOT NULL,
	"secret_sealed" "bytea",
	"secret_key_version" smallint,
	"tries" smallint DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_challenges_token_hash_check" CHECK ("platform_staff_challenges"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "platform_staff_challenges_kind_check" CHECK ("platform_staff_challenges"."kind" IN ('code', 'setup')
        AND ("platform_staff_challenges"."secret_sealed" IS NULL) = ("platform_staff_challenges"."kind" = 'code')
        AND ("platform_staff_challenges"."secret_sealed" IS NULL) = ("platform_staff_challenges"."secret_key_version" IS NULL)
        AND ("platform_staff_challenges"."secret_sealed" IS NULL
          OR (octet_length("platform_staff_challenges"."secret_sealed") BETWEEN 29 AND 92
            AND "platform_staff_challenges"."secret_key_version" >= 1))),
	CONSTRAINT "platform_staff_challenges_tries_check" CHECK ("platform_staff_challenges"."tries" BETWEEN 0 AND 5),
	CONSTRAINT "platform_staff_challenges_expiry_check" CHECK ("platform_staff_challenges"."expires_at" > "platform_staff_challenges"."created_at"
        AND "platform_staff_challenges"."expires_at" <= "platform_staff_challenges"."created_at" + interval '5 minutes')
);
--> statement-breakpoint
CREATE TABLE "platform_staff_recovery_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_recovery_codes_hash_check" CHECK ("platform_staff_recovery_codes"."code_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "platform_staff_refresh_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_staff_refresh_tokens_token_hash_check" CHECK ("platform_staff_refresh_tokens"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "platform_staff_refresh_tokens_expiry_check" CHECK ("platform_staff_refresh_tokens"."expires_at" <= "platform_staff_refresh_tokens"."created_at" + interval '12 hours')
);
--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_sealed" "bytea";--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_key_version" smallint;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "totp_last_step" integer;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD COLUMN "last_signed_in_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_staff_challenges" ADD CONSTRAINT "platform_staff_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_challenges" ADD CONSTRAINT "platform_staff_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_recovery_codes" ADD CONSTRAINT "platform_staff_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_refresh_tokens" ADD CONSTRAINT "platform_staff_refresh_tokens_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff_refresh_tokens" ADD CONSTRAINT "platform_staff_refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_challenges_token_hash_idx" ON "platform_staff_challenges" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_challenges_session_idx" ON "platform_staff_challenges" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "platform_staff_challenges_user_idx" ON "platform_staff_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_recovery_codes_user_hash_idx" ON "platform_staff_recovery_codes" USING btree ("user_id","code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_staff_refresh_tokens_token_hash_idx" ON "platform_staff_refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "platform_staff_refresh_tokens_session_idx" ON "platform_staff_refresh_tokens" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "platform_staff_refresh_tokens_user_idx" ON "platform_staff_refresh_tokens" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_two_step_check" CHECK (("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_key_version" IS NULL)
        AND ("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_enabled_at" IS NULL)
        AND ("platform_staff"."totp_sealed" IS NULL) = ("platform_staff"."totp_last_step" IS NULL));--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_totp_sealed_check" CHECK ("platform_staff"."totp_sealed" IS NULL
        OR (octet_length("platform_staff"."totp_sealed") BETWEEN 29 AND 92
          AND "platform_staff"."totp_key_version" >= 1
          AND "platform_staff"."totp_last_step" >= 0));
```

Made by `drizzle-kit generate --name=staff-sign-in`, not edited. It adds three tables and five nullable columns, so
it is safe while the old API still runs during the deploy. The old staff guard names the columns it reads (`role`),
and it never reads the new tables.

```sql
-- Custom SQL migration file, put your code below! --
-- Step 23b: who may touch the staff sign-in's tables, and the rules a CHECK cannot hold. 0092 made
-- three tables and gave platform_staff the authenticator app's columns; this file closes the new
-- tables to the ERP and opens to omnivo_platform exactly what the sign-in and the team page need.
--
-- Safe while the old API still runs: it never reads the new tables, and its one read of
-- platform_staff (the staff guard's role) names its columns, so the new ones change nothing for it.

-- 1) Closed to omnivo_app, as 0091 did for the first seven. The init script's default privileges
--    gave it every right on every new table. A refresh token or a challenge it could read would be a
--    way into the console for any bug in a workspace's route
REVOKE ALL ON platform_staff_challenges, platform_staff_recovery_codes,
  platform_staff_refresh_tokens FROM omnivo_app;

-- 2) What omnivo_platform may do, by table. Still no INSERT on platform_staff: a person joins the
--    team only by the command on the server, which runs as the migrator (decision 6)
--
-- The team page changes a role and takes a person off; the sign-in sets the app up, records each
-- accepted code's step and the time of the sign-in; a super admin's reset empties the app's
-- columns. Never the user id (the key) and never who made the row
GRANT UPDATE (role, totp_sealed, totp_key_version, totp_enabled_at, totp_last_step,
  last_signed_in_at, updated_at, updated_by, version) ON platform_staff TO omnivo_platform;
GRANT DELETE ON platform_staff TO omnivo_platform;
-- A challenge is made, read, counts its wrong tries, and is deleted
GRANT SELECT, INSERT, DELETE ON platform_staff_challenges TO omnivo_platform;
GRANT UPDATE (tries) ON platform_staff_challenges TO omnivo_platform;
-- A recovery code is made, used once, and deleted with the rest at a new setup
GRANT SELECT, INSERT, DELETE ON platform_staff_recovery_codes TO omnivo_platform;
GRANT UPDATE (used_at) ON platform_staff_recovery_codes TO omnivo_platform;
-- A refresh token is made, used once, and deleted with its family at a sign-out
GRANT SELECT, INSERT, DELETE ON platform_staff_refresh_tokens TO omnivo_platform;
GRANT UPDATE (used_at) ON platform_staff_refresh_tokens TO omnivo_platform;
--
-- Nothing on sessions (mine 43). The foreign keys need no grant to check a session or to follow it
-- when it is deleted: Postgres runs those checks as the table's owner. Ending a staff sign-in
-- means deleting its refresh tokens here, in the same transaction as the change that ends it, and
-- that is already enough: without a refresh token the sign-in can't go on. The API deletes the
-- session itself afterwards, as omnivo_app. A DELETE on sessions here would let the console's role
-- sign anyone out of the ERP

-- 3) A code is never accepted twice (decision 1). The API accepts a code only with
--    "totp_last_step < the code's step" in the UPDATE's WHERE; this is the guard for a bug that
--    writes an older step and so opens the door to a code that was already used. A new setup (a new
--    totp_enabled_at) or a reset (NULL) starts again; a new CREDENTIALS_KEY (the same enabled_at, a
--    new sealed value) does not
CREATE FUNCTION platform_staff_totp_step() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.totp_last_step IS NOT NULL
     AND NEW.totp_enabled_at IS NOT DISTINCT FROM OLD.totp_enabled_at
     AND (NEW.totp_last_step IS NULL OR NEW.totp_last_step < OLD.totp_last_step) THEN
    RAISE EXCEPTION 'staff % cannot go back to an earlier two-step code', OLD.user_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_staff_totp_step_back';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER platform_staff_totp_step
  BEFORE UPDATE OF totp_last_step ON platform_staff
  FOR EACH ROW EXECUTE FUNCTION platform_staff_totp_step();

-- 4) Used means used, for a recovery code and for a refresh token. A code whose used_at went back
--    to NULL would work a second time; a refresh token that did would no longer show as copied
--    when it comes back. One function for both tables, named by the table it fires on
CREATE FUNCTION platform_staff_used_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.used_at IS NOT NULL AND NEW.used_at IS DISTINCT FROM OLD.used_at THEN
    RAISE EXCEPTION '% % was already used', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = TG_TABLE_NAME || '_used_once';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER platform_staff_recovery_codes_used_once
  BEFORE UPDATE OF used_at ON platform_staff_recovery_codes
  FOR EACH ROW EXECUTE FUNCTION platform_staff_used_once();

CREATE TRIGGER platform_staff_refresh_tokens_used_once
  BEFORE UPDATE OF used_at ON platform_staff_refresh_tokens
  FOR EACH ROW EXECUTE FUNCTION platform_staff_used_once();

-- 5) The team always keeps a super admin (decision 6): without one, nobody could change a role or
--    reset a lost phone again, short of a command on the server. The API checks first, to answer
--    staff_last_super_admin; this holds it for a bug, for the command line, and for two super
--    admins who take each other off at the same moment.
--
--    That last case is why the trigger takes a lock first. Without it, each of the two
--    transactions would still see the other's super admin (not committed yet), and both would
--    pass. With it, the second waits until the first commits; its next query then sees the first
--    one's change (in READ COMMITTED each statement reads the database anew), finds no super admin
--    left, and is refused. Only a change that takes a super admin away takes the lock, so a sign-in
--    never waits for it. Deleting the account (the foreign key's cascade) counts too: the last super
--    admin's account can't be deleted until someone else is one.
--
--    SECURITY DEFINER: the check runs as its owner, the migrator. A trigger's queries run as the
--    role that made the change, and that may be omnivo_app, whose DELETE on users cascades here:
--    omnivo_app can't read platform_staff (0091), so without this the ERP could never delete the
--    account of anyone who was ever a super admin ("permission denied", found by the checks).
--    search_path is fixed for 0064's reason: a caller can't slip in a table of its own named
--    platform_staff
CREATE FUNCTION platform_staff_last_super_admin() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.role = 'super_admin' AND (TG_OP = 'DELETE' OR NEW.role <> 'super_admin') THEN
    -- One fixed key for every such change, made like the plan draft's lock (plan-draft-lock.ts)
    PERFORM pg_advisory_xact_lock(hashtextextended('platform_staff_super_admins', 0));
    IF NOT EXISTS (SELECT 1 FROM platform_staff WHERE role = 'super_admin') THEN
      RAISE EXCEPTION 'the team must keep at least one super admin'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'platform_staff_last_super_admin';
    END IF;
  END IF;
  RETURN NULL;
END $$;

-- AFTER, so the row's own change is already made when the check looks for the others
CREATE TRIGGER platform_staff_last_super_admin
  AFTER UPDATE OF role OR DELETE ON platform_staff
  FOR EACH ROW EXECUTE FUNCTION platform_staff_last_super_admin();
```

Made empty with `drizzle-kit generate --custom --name=staff-sign-in-rules`, then written by hand. Step by step:

1. **`REVOKE ALL … FROM omnivo_app`.** As in 0091: the init script gives `omnivo_app` every right on every new table.
   A refresh token or a challenge that the ERP's role could read would be a way into the console for any bug in any
   workspace's route.
2. **The grants.** `omnivo_platform` still has no `INSERT` on `platform_staff`: a person joins the team only by the
   command on the server (decision 6), which runs as the migrator. It may update the role, the app's columns, the
   time of the last sign-in and the usual `updated_*` and `version`, and it may delete a row (the team page's
   Remove). Never the user id, and never who made the row. On the three new tables it gets `SELECT`, `INSERT`,
   `DELETE`, and `UPDATE` of one column each: the tries of a challenge, and `used_at` of a code or a token. A
   column it can't update is a mistake it can't make. A challenge's end can't be moved to give a guesser more time,
   and a refresh token can't be moved to another session.
3. **No grant on `sessions`** (mine 43). The foreign keys don't need one: Postgres checks a foreign key, and follows
   its `ON DELETE CASCADE`, as the table's owner, not as the role that wrote the row. The checks below prove both.
4. **`platform_staff_totp_step`.** Part 3 accepts a code only with "the stored step is older than this code's" in its
   `UPDATE`. This trigger is the guard for a bug that writes an older step, and so lets a used code work again. It
   compares only within one setup. A reset (everything `NULL`) or a new setup (a new `totp_enabled_at`) may start
   anywhere. A new `CREDENTIALS_KEY` re-seals the secret but keeps `totp_enabled_at`, so the guard still holds while
   keys are changed. A step equal to the stored one is not refused here: an `UPDATE` of another column sends the
   same step again, and the `OF totp_last_step` trigger still fires for it if the column is in the `SET` list.
5. **`platform_staff_used_once`.** Used means used. A recovery code whose `used_at` went back to `NULL` would work
   again; a refresh token whose `used_at` did would no longer show as copied when it came back. One function serves
   both tables and names its constraint after the table it fires on (`TG_TABLE_NAME || '_used_once'`), so each
   refusal still has its own name for the API.
6. **`platform_staff_last_super_admin`** (mine 46). An `AFTER` trigger, so the row's own change is already made
   when it looks for the others. Two things in it need a word:
   - **The lock.** Two super admins who take each other off at the same moment would both pass a plain check: each
     transaction still sees the other super admin, whose removal is not committed yet. So a change that takes a
     super admin away first takes one advisory lock. The second transaction waits until the first commits. Its next
     query then reads the database anew (each statement does, under `READ COMMITTED`), finds no super admin left, and
     is refused. A sign-in never takes this lock: only a change that takes a super admin away does.
   - **`SECURITY DEFINER`.** A trigger's queries run as the role that made the change. Deleting a user cascades
     here, and the ERP deletes users as `omnivo_app`, which can't read `platform_staff`. The first version of this
     trigger therefore failed with "permission denied" whenever the ERP deleted the account of someone who was ever
     a super admin. The database checks found it. Now the function runs as its owner, with a fixed `search_path`
     for 0064's reason: a caller can't slip in a table of its own named `platform_staff`. The account of the last
     super admin can't be deleted until someone else is one, which is what decision 6 wants.

The API checks "the last super admin" and "not yourself" first, so the person sees `staff_last_super_admin` or
`staff_self` on the screen (part 3). The database knows nothing of "yourself": it doesn't know who is asking.

### Check

```sh
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/db build
pnpm --filter @omnivo/db generate   # says "No schema changes": 0092 matches the schema
pnpm turbo typecheck
```

All pass (typecheck 16 of 16 packages). As in part 1, the API's `contract.spec.ts` still fails until part 3; the
other 288 API unit tests pass. The integration tests that run every migration on a fresh database pass:
`platform-grants.tenant-leak.int.spec.ts` (23a's grants still hold), `rls-coverage.tenant-leak.int.spec.ts` (the new
tables have no `tenant_id`, so they need no policy), and 23a's `plans.int.spec.ts` (17 tests; it adds and removes
staff rows, and the new trigger leaves a catalog manager's removal alone).

The rules were also checked on a throwaway Postgres 17 (every migration from 0000, then a script of about 120
statements as each role). It confirmed:

- `omnivo_app` can read and change none of the three new tables, nor the app's columns on `platform_staff`.
- `omnivo_platform` can make a challenge, count its tries, use a recovery code and rotate a refresh token, all
  without any right on `sessions`. It gets "permission denied" for everything else: a challenge's end, kind, token or
  secret; a code's hash; a token's end, session or user; a staff row's user id or who made it; a new staff row;
  `sessions`, `accounts` and `users.last_tenant_id`.
- Every check and trigger refuses with its own name: 61 refusals, each with the expected error. Among them: a half
  set-up app, a sealed value too short or too long, key version 0, a code challenge with a secret, a sixth try, a
  challenge of 10 minutes, a token that is not a hash, a refresh token of 12 hours and one second, an older code
  step, a used code made new again, and the last super admin taken off by a role change, a removal, a `DELETE` of
  the whole team, or the account's deletion (as `omnivo_app` and as the superuser).
- Deleting a session as `omnivo_app` deletes its challenge and its refresh tokens.
- Two super admins taking each other off at once: the second waits for the first, then fails on
  `platform_staff_last_super_admin`.

The test found one real mistake in the first version: the super admin trigger without `SECURITY DEFINER`
(described above). Broken on purpose, and caught: without the `REVOKE`, the very first check fails (`omnivo_app`
reads `platform_staff_challenges`); without the advisory lock, both super admins of the race are taken off and the
team is left with none.

<!-- END PART 23b.2 -->

<!-- PART 23b.3 -->

## Part 3: The API

This part makes the contracts of part 1 real. A member of the team can now sign in with a password and a code,
keep the sign-in alive with a cookie, sign out, see who they are, and (as a super admin) run the team page and read
the platform's audit log. A command on the server adds people to the team. Nothing here draws a screen: the console
itself comes in part 5. The tests that prove each rule come in part 4; this part ends with a short check.

The work is in three places:

- `packages/auth` gets the TOTP code itself (no database, no Nest), with the RFCs' own test values.
- `apps/api/src/staff/` is a new module: the sign-in, the team, the audit log and the command's logic.
- A few existing files learn about the console: the config (`ADMIN_ORIGIN`), CORS, the sealing of secrets and the
  platform's audit helper.

### The six-digit codes

```ts
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Step 23b (decision 1): the 6-digit codes of an authenticator app, written here instead of
// taken from a library or Better Auth's twoFactor plugin. Two small RFCs: HOTP (RFC 4226) turns a
// secret and a counter into a code, and TOTP (RFC 6238) uses the time as the counter. totp.spec.ts
// checks this file against the RFCs' own test values.

// RFC 4648's Base32 alphabet: what every authenticator app reads from a QR code or a typed key
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// 20 bytes (160 bits): RFC 4226 asks for at least 128 and recommends 160, the size of a SHA-1
// output. In Base32 it is 32 characters, a key short enough to type from the screen
const SECRET_BYTES = 20;

export interface TotpOptions {
  digits: number;
  periodSeconds: number;
}

// Bytes → Base32 without padding ("=" at the end). Google's key URI format leaves the padding
// out, and some apps refuse a key that has it
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32.charAt((value << (5 - bits)) & 31);
  return output;
}

// Base32 → bytes, or null when a character is not in the alphabet. Only our own secrets come in
// here (opened from the database), so a null is a bug the caller throws on, never a person's typo
export function base32Decode(text: string): Buffer | null {
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of text.replace(/=+$/, '')) {
    const index = BASE32.indexOf(char);
    if (index === -1) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

// A new secret, in Base32, the form it is sealed, shown and put in the QR code
export function newTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

// RFC 4226 section 5.3: HMAC-SHA-1 of the 8-byte counter, then "dynamic truncation": the last
// nibble picks 4 bytes of the HMAC, the top bit is dropped (so the number is the same signed or
// unsigned), and the last `digits` digits are the code. SHA-1 is what the apps use by default; it
// is safe here, because HMAC needs no collision resistance
export function hotp(secret: Buffer, counter: number, digits: number): string {
  const message = Buffer.alloc(8);
  // A BigInt, because a JavaScript number has no 64-bit integer write. The counter is a time step
  // (about 59 million today), so it always fits
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secret).update(message).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const number = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, '0');
}

// RFC 6238: the counter is the number of whole periods since 1970
export function totpStep(atMs: number, periodSeconds: number): number {
  return Math.floor(atMs / 1000 / periodSeconds);
}

// The step a typed code belongs to, or null when it matches none. One step either side of now:
// a phone's clock a few seconds off, or a code typed in the last second of its 30, still works
// (RFC 6238 section 5.2 suggests at most one step of drift). The caller still checks that the
// step is newer than the last one accepted, so a code never works twice.
//
// Every candidate is compared, and with timingSafeEqual: a comparison that stops at the first
// wrong digit, or a loop that stops at the first match, would let the answer's timing tell a
// guesser something. Both strings have `digits` characters (the contracts' schema checks the
// typed one), so timingSafeEqual never throws on a length difference
export function verifyTotp(
  secret: Buffer,
  code: string,
  atMs: number,
  options: TotpOptions,
): number | null {
  const now = totpStep(atMs, options.periodSeconds);
  const typed = Buffer.from(code);
  let matched: number | null = null;
  for (const step of [now - 1, now, now + 1]) {
    const expected = Buffer.from(hotp(secret, step, options.digits));
    if (expected.length === typed.length && timingSafeEqual(expected, typed)) {
      // The newest match wins: if one code matched two steps (one in a million), the later step is
      // the one the app showed last, and accepting it never lets an older code in again
      matched = step;
    }
  }
  return matched;
}

// The QR code's text (Google's "Key Uri Format", which every app reads). The label is the issuer
// and the email, so the app's list says "Omnivo Admin (farhana@omnivo.app)" and is never mixed
// up with an ERP account of the same email in the same app. The digits and the period are
// written even though they are the defaults: an app that reads them shows the same codes, and one
// that ignores them uses the same defaults anyway
export function otpauthUri(input: {
  issuer: string;
  accountName: string;
  secret: string;
  options: TotpOptions;
}): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.accountName)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: String(input.options.digits),
    period: String(input.options.periodSeconds),
  });
  // URLSearchParams writes a space as "+", which some apps show as a "+" in the issuer. %20 is
  // read right by all of them
  return `otpauth://totp/${label}?${params.toString().replace(/\+/g, '%20')}`;
}
```

Decision 1 chose our own code over a library, so this file is the whole of it. It is short because the two RFCs are
short:

- **`hotp`** is RFC 4226. It takes an HMAC-SHA-1 of an 8-byte counter, picks 4 bytes of the result by the value of
  its last 4 bits ("dynamic truncation"), drops the top bit and keeps the last 6 digits. Every step matters: a
  different byte order, or keeping the top bit, gives codes that look fine and never match an app. The counter is
  written with `writeBigUInt64BE`, because JavaScript has no other way to write a 64-bit integer. SHA-1 is what the
  apps use by default, and it is safe here: an HMAC does not depend on SHA-1's broken collision resistance.
- **`totpStep`** is RFC 6238: the counter is the number of whole 30-second periods since 1970.
- **`verifyTotp`** accepts the code of the current step and of one step on either side. A phone whose clock is a few
  seconds off, or a code typed in the last second of its 30, still works. It returns *which* step matched, not just
  true or false. The API needs the step to refuse a code that was used before (below). All three candidates are
  compared, each with `timingSafeEqual`. A comparison that stopped at the first wrong digit, or a loop that stopped at
  the first match, would make a wrong code answer a little faster than an almost-right one, and a patient guesser can
  measure that.
- **`base32Encode` / `base32Decode`** are RFC 4648's Base32, the form in which an app takes a secret. No padding:
  Google's key format leaves it out, and some apps refuse a key that has it. The decoder returns `null` for a
  character outside the alphabet instead of throwing. Only our own sealed secrets are decoded, so a `null` is a bug
  the caller reports.
- **`newTotpSecret`** makes 20 random bytes (160 bits), RFC 4226's advice and the size of a SHA-1 output: 32
  characters of Base32.
- **`otpauthUri`** is the text of the QR code. The label is `Omnivo Admin:<email>`, so the person's app shows which
  account the code is for. The digits and the period are written even though they are the defaults: an app that reads
  them shows the same codes, and one that ignores them uses the same defaults anyway. `URLSearchParams` writes a space
  as `+`, which some apps show as a real `+` in the issuer's name, so it becomes `%20`.

The file knows nothing of the contracts (the package does not depend on them). The API passes the digits and the
period in, from `TWO_STEP_CODE_DIGITS` and `TWO_STEP_PERIOD_SECONDS`.

```ts
import { describe, expect, it } from 'vitest';

import {
  base32Decode,
  base32Encode,
  hotp,
  newTotpSecret,
  otpauthUri,
  totpStep,
  verifyTotp,
} from './totp.js';

// The RFCs' own test values. If one of these fails, the codes would not match any real app's
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const APP = { digits: 6, periodSeconds: 30 };

describe('base32 (RFC 4648 section 10, without padding)', () => {
  const vectors: [string, string][] = [
    ['', ''],
    ['f', 'MY'],
    ['fo', 'MZXQ'],
    ['foo', 'MZXW6'],
    ['foob', 'MZXW6YQ'],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI'],
  ];

  it.each(vectors)('writes %j as %j and reads it back', (text, encoded) => {
    expect(base32Encode(Buffer.from(text))).toBe(encoded);
    expect(base32Decode(encoded)?.toString()).toBe(text);
  });

  it('reads a key with its padding too, and refuses a character outside the alphabet', () => {
    expect(base32Decode('MZXW6YQ=')?.toString()).toBe('foob');
    expect(base32Decode('MZXW1')).toBeNull();
  });
});

describe('hotp (RFC 4226 appendix D)', () => {
  const codes = [
    '755224',
    '287082',
    '359152',
    '969429',
    '338314',
    '254676',
    '287922',
    '162583',
    '399871',
    '520489',
  ];

  it.each(codes.map((code, counter) => [counter, code] as const))(
    'counter %i gives %s',
    (counter, code) => {
      expect(hotp(RFC_SECRET, counter, 6)).toBe(code);
    },
  );
});

describe('totp (RFC 6238 appendix B, SHA-1)', () => {
  const vectors: [number, string][] = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];

  it.each(vectors)('at %i s the 8-digit code is %s', (seconds, code) => {
    expect(hotp(RFC_SECRET, totpStep(seconds * 1000, 30), 8)).toBe(code);
  });
});

describe('verifyTotp', () => {
  const at = 1_111_111_111_000;
  const step = totpStep(at, 30);

  it('accepts the code of now and of one step either side, and says which step', () => {
    for (const offset of [-1, 0, 1]) {
      const code = hotp(RFC_SECRET, step + offset, 6);
      expect(verifyTotp(RFC_SECRET, code, at, APP)).toBe(step + offset);
    }
  });

  it('refuses a code two steps away, and a wrong code', () => {
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2, 6), at, APP)).toBeNull();
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 2, 6), at, APP)).toBeNull();
    const wrong = hotp(RFC_SECRET, step, 6) === '000000' ? '000001' : '000000';
    expect(verifyTotp(RFC_SECRET, wrong, at, APP)).toBeNull();
  });

  it('refuses a code of another length instead of throwing', () => {
    expect(verifyTotp(RFC_SECRET, '12345', at, APP)).toBeNull();
  });
});

describe('newTotpSecret and otpauthUri', () => {
  it('makes a 160-bit Base32 secret, a new one every time', () => {
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
    expect(newTotpSecret()).not.toBe(secret);
  });

  it('writes the label, the issuer and the settings the apps read', () => {
    const uri = otpauthUri({
      issuer: 'Omnivo Admin',
      accountName: 'farhana@omnivo.app',
      secret: 'JBSWY3DPEHPK3PXP',
      options: APP,
    });
    expect(uri).toBe(
      'otpauth://totp/Omnivo%20Admin:farhana%40omnivo.app?secret=JBSWY3DPEHPK3PXP&issuer=Omnivo%20Admin&algorithm=SHA1&digits=6&period=30',
    );
  });
});
```

The test values come from the RFCs themselves: RFC 4648's Base32 examples, RFC 4226's ten HOTP codes for the
secret `12345678901234567890`, and RFC 6238's SHA-1 codes at six moments (8 digits there, as the RFC prints them).
If any of these fails, the codes would match no real app, whatever our own round trips say. The `verifyTotp` tests
pin the window: one step either side works, two steps do not. A code of the wrong length is refused without an error.

### A staff token never outlives its sign-in

```diff
@@ -39,9 +39,16 @@ export function createStaffTokens(config: AccessTokenConfig) {
     );
   }
 
-  async function sign(claims: StaffClaims): Promise<{ token: string; expiresAt: Date }> {
+  // Step 23b: notAfter is when the whole sign-in ends (12 hours after the code). A token made in
+  // the sign-in's last minutes ends with it, not up to 15 minutes later
+  async function sign(
+    claims: StaffClaims,
+    { notAfter }: { notAfter?: Date } = {},
+  ): Promise<{ token: string; expiresAt: Date }> {
     const issuedAt = Math.floor(Date.now() / 1000);
-    const expiresAt = issuedAt + config.ttlSeconds;
+    const ttlEnd = issuedAt + config.ttlSeconds;
+    const expiresAt =
+      notAfter === undefined ? ttlEnd : Math.min(ttlEnd, Math.floor(notAfter.getTime() / 1000));
     const token = await new SignJWT({ sid: claims.sessionId })
       .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
       .setSubject(claims.userId)
```

A sign-in lasts 12 hours (decision 4). An access token lasts 15 minutes. A token made 5 minutes before the end of
the sign-in would still work 10 minutes after it, so `sign` takes an optional `notAfter` and ends the token at the
earlier of the two. Without it the 12 hours would really be "12 hours and up to 15 minutes".

```diff
@@ -34,6 +34,17 @@ describe('staff tokens', () => {
     expect(principal?.expiresAt.getTime()).toBe(expiresAt.getTime());
   });
 
+  // Step 23b: a token never outlives the sign-in it belongs to
+  it('ends with the sign-in when that comes before the 15 minutes', async () => {
+    const tokens = createStaffTokens(staff);
+    const notAfter = new Date(Math.floor(Date.now() / 1000) * 1000 + 60_000);
+    const { expiresAt } = await tokens.sign(staffClaims, { notAfter });
+    expect(expiresAt.getTime()).toBe(notAfter.getTime());
+    const later = new Date(Date.now() + 60 * 60_000);
+    const { expiresAt: usual } = await tokens.sign(staffClaims, { notAfter: later });
+    expect(usual.getTime()).toBeLessThanOrEqual(Date.now() + staff.ttlSeconds * 1000);
+  });
+
   // The wall between the two (decision 8), both ways, with the same secret
   it("refuses a member's token", async () => {
     const { token } = await createAccessTokens(member).sign(memberClaims);
```

```diff
@@ -140,10 +140,15 @@ export function createAuth(options: AuthOptions) {
 
     getPrincipal: accessTokens.verify,
 
-    // Step 23a: only the tests sign one in 23a; 23b's staff sign-in (with its second step) does
-    // after that. No refresh token here: 23b decides how a staff sign-in lasts
-    signStaffToken(claims: StaffClaims): Promise<{ token: string; expiresAt: Date }> {
-      return staffTokens.sign(claims);
+    // Step 23a: only the tests signed one in 23a. Step 23b: the staff sign-in (apps/api/src/staff)
+    // signs one after the second step and on every refresh, capped at the sign-in's end. Its
+    // refresh tokens are not made here: they live in platform_staff_refresh_tokens, which only
+    // omnivo_platform may touch, and this package's database is omnivo_app's
+    signStaffToken(
+      claims: StaffClaims,
+      options?: { notAfter?: Date },
+    ): Promise<{ token: string; expiresAt: Date }> {
+      return staffTokens.sign(claims, options);
     },
 
     getStaffPrincipal: staffTokens.verify,
```

`signStaffToken` passes `notAfter` through. The staff refresh tokens are **not** made here, unlike a member's
(`issueTokens`). This package's database is `omnivo_app`'s, and part 2 closed the staff tables to that role. The API
makes them through `PlatformDb`, as `omnivo_platform`.

```diff
@@ -14,3 +14,12 @@ export {
   type StaffTokens,
 } from './staff-token.js';
 export type { RefreshGrant } from './refresh-token.js';
+export {
+  base32Decode,
+  hotp,
+  newTotpSecret,
+  otpauthUri,
+  totpStep,
+  verifyTotp,
+  type TotpOptions,
+} from './totp.js';
```

### The console's address, and the server without one

```diff
@@ -87,6 +87,11 @@ const envSchema = sharedEnvSchema
     // (openssl rand -base64 32). Left out: the order routes answer 401 to everyone, so a shop with
     // no key set can show its pages but take no orders, and nothing else in the API changes
     STOREFRONT_SHOP_KEY: z.string().min(32).optional(),
+    // Step 23b: the Admin console's own address (apps/admin), e.g. https://admin.omnivosoft.com.
+    // CORS lets it call the API, and the staff sign-in routes answer only a request from it
+    // (decision 5). Left out: the console's sign-in answers admin_console_off, and nothing else
+    // in the API changes, so a stack whose .env has no console yet runs as before
+    ADMIN_ORIGIN: z.url().optional(),
   });
 
 const workerEnvSchema = sharedEnvSchema
@@ -238,6 +243,14 @@ export function loadConfig(env: Record<string, string | undefined>) {
     payments,
     // Step 28a: the couriers (fake or live) and the same key, for the courier accounts' keys
     shipping: shippingConfig(e, payments),
+    // Step 23b: the Admin console. origin is what a browser sends in Origin: scheme, host and
+    // port, never a path or a "/" at the end, so a .env that writes "https://admin.x.com/" still
+    // matches. The key seals each staff member's authenticator secret, like a gateway password;
+    // the console's sign-in needs both, so either null turns it off
+    admin: {
+      origin: e.ADMIN_ORIGIN === undefined ? null : new URL(e.ADMIN_ORIGIN).origin,
+      credentialsKey: payments.credentialsKey,
+    },
     // Step 26f: the public shop API (storefront/)
     storefront: {
       baseDomain: e.SHOP_BASE_DOMAIN,
```

`ADMIN_ORIGIN` is optional. A stack whose `.env` has no console yet (the two stacks today, until 23c) keeps running
as before; only the console's sign-in answers `admin_console_off`. The config keeps `new URL(…).origin`, the scheme,
host and port alone. A browser's `Origin` header never has a path or a `/` at the end, so an `.env` that writes
`https://admin.omnivosoft.com/` would otherwise never match and every sign-in would be refused. The sealing key is the
payment gateway's `CREDENTIALS_KEY` (decision 1): no new secret to set on the servers.

```diff
@@ -152,6 +152,29 @@ describe('shipping config', () => {
   });
 });
 
+// Step 23b: the Admin console is off until its address is set, and its address is an origin
+describe('admin config', () => {
+  const key = Buffer.alloc(32, 7).toString('base64');
+
+  it('has no console until ADMIN_ORIGIN is set', () => {
+    expect(loadConfig(env({})).admin.origin).toBeNull();
+  });
+
+  it('keeps only the origin, so a "/" at the end still matches the browser’s Origin', () => {
+    expect(loadConfig(env({ ADMIN_ORIGIN: 'https://admin.omnivosoft.com/' })).admin.origin).toBe(
+      'https://admin.omnivosoft.com',
+    );
+    expect(loadConfig(env({ ADMIN_ORIGIN: 'http://localhost:5174' })).admin.origin).toBe(
+      'http://localhost:5174',
+    );
+  });
+
+  it("seals the authenticator secrets with the gateway's key", () => {
+    const config = loadConfig(env({ CREDENTIALS_KEY: key }));
+    expect(config.admin.credentialsKey).toBe(config.payments.credentialsKey);
+  });
+});
+
 // Real email: the emails may go to the real email service (Resend), the SMS never do
 describe('mail config', () => {
   // The worker's own values; the rest come from env() above
```

```diff
@@ -25,7 +25,11 @@ export function createAdapter(trustProxy = false): FastifyAdapter {
 export async function configureApp(app: NestFastifyApplication, config: Config): Promise<void> {
   await app.register(fastifyCookie);
   app.enableCors({
-    origin: config.appOrigin,
+    // Step 23b: the Admin console is a second page on another address that calls the API with
+    // its cookie. A list, so @fastify/cors answers each with its own origin, never "*" (which a
+    // browser refuses with credentials anyway). No console set up: the ERP's address alone
+    origin:
+      config.admin.origin === null ? config.appOrigin : [config.appOrigin, config.admin.origin],
     methods: CORS_METHODS,
     // cross-origin fetch-এ cookie পাঠাতে/নিতে দুই দিকেই credentials লাগে
     credentials: true,
```

The console is a second page, on another address, that calls the API with a cookie. CORS must name it. With a list,
`@fastify/cors` answers each request with that request's own origin when it is on the list. It never answers `*`,
which a browser refuses for a request with credentials anyway.

```diff
@@ -15,6 +15,9 @@ REDIS_URL=redis://localhost:6379
 API_BASE_URL=http://localhost:3000
 # CORS: শুধু এই origin থেকে cookie সহ request চলবে
 APP_ORIGIN=http://localhost:5173
+# Step 23b: the Admin console (apps/admin). CORS lets it in too, and the staff sign-in answers only
+# requests from it. Without it (or without CREDENTIALS_KEY below) the console's sign-in is off
+ADMIN_ORIGIN=http://localhost:5174
 
 # শুধু dev-এর জন্য। production-এ প্রতিটা আলাদা করে বানান: openssl rand -base64 32
 BETTER_AUTH_SECRET=dev-only-better-auth-secret-change-me-0123456789
```

```diff
@@ -14,6 +14,8 @@ export const TEST_SHOP_KEY = 'test-shop-key-that-is-at-least-32-bytes';
 // Step 27d: the key that seals gateway passwords in the tests (32 bytes, base64). The gateway is
 // the fake one (PAYMENT_GATEWAY's default outside production)
 export const TEST_CREDENTIALS_KEY = Buffer.alloc(32, 27).toString('base64');
+// Step 23b: the Admin console's address in the tests. A staff sign-in request sends it as Origin
+export const TEST_ADMIN_ORIGIN = 'http://localhost:5174';
 
 // The API's and the worker's jobs' connections in the tests carry these application_names, so a
 // test can tell them apart in pg_stat_activity (lockWaitsOfApi)
@@ -60,6 +62,7 @@ export function testConfig(urls: {
     S3_SECRET_ACCESS_KEY: 'omnivo-dev-secret',
     STOREFRONT_SHOP_KEY: TEST_SHOP_KEY,
     CREDENTIALS_KEY: TEST_CREDENTIALS_KEY,
+    ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
   });
 }
 
```

Port 5174 is the console's in development (mine 48): the ERP's app has 5173, and part 5 runs `apps/admin` on the
next one. The tests use the same address and send it as `Origin`.

```diff
@@ -1,7 +1,9 @@
 import type { ErrorCode } from '@omnivo/contracts';
 
-// যে status গুলো আমরা ইচ্ছা করে পাঠাই — 500 এখানে নেই, সেটা শুধু অপ্রত্যাশিত error থেকে আসে
-export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429;
+// যে status গুলো আমরা ইচ্ছা করে পাঠাই — 500 এখানে নেই, সেটা শুধু অপ্রত্যাশিত error থেকে আসে।
+// Step 23b: 503 = a part of the API this server is not set up for (admin_console_off): nothing is
+// wrong with the request, and it works once the server's .env has what it needs
+export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 503;
 
 export interface AppErrorOptions {
   // অনুবাদের ভেতরে বসানোর মান: "You need the {{permissions}} permission"
```

`admin_console_off` is a 503, Service Unavailable (mine 49). Nothing is wrong with the request: this server is not set
up for it yet, and the same request works once the `.env` has what it needs. A 404 would say the route does not
exist, and a 403 would say the person may not. The error filter logs every 5xx with its stack, so a server with a
half-done setup shows up in the logs too.

### Sealing a staff member's secret

```diff
@@ -15,16 +15,20 @@ const NONCE_BYTES = 12;
 const TAG_BYTES = 16;
 
 // Step 28a: the tables that keep a sealed secret: the gateway's password (27d) and a courier
-// account's keys. The key is the same; the table is part of each seal's context
-export type SealedTable = 'storefront_payment_gateways' | 'courier_accounts';
+// account's keys. The key is the same; the table is part of each seal's context. Step 23b: a staff
+// member's authenticator secret (platform_staff, and platform_staff_challenges while it is set up:
+// sealed once with platform_staff's context, so its bytes move from the challenge as they are)
+export type SealedTable = 'storefront_payment_gateways' | 'courier_accounts' | 'platform_staff';
 
 // What the seal is tied to, besides the key: the table and the workspace. GCM checks this
 // "additional data" on opening without storing it, so a sealed password copied into another
 // workspace's row (a bug, or someone with database access) fails to open there, and (28a) a
 // courier's keys copied into the gateway's row do not open as a password. The gateway's text is
-// the one 27d wrote, so the passwords sealed before 28a still open
-function contextOf(table: SealedTable, tenantId: string): Buffer {
-  return Buffer.from(`omnivo ${table} ${tenantId}`, 'utf8');
+// the one 27d wrote, so the passwords sealed before 28a still open. Step 23b: the owner is the
+// workspace for a tenant's secret and the person (users.id) for a staff member's; the text is the
+// same, so nothing sealed before opens differently
+function contextOf(table: SealedTable, ownerId: string): Buffer {
+  return Buffer.from(`omnivo ${table} ${ownerId}`, 'utf8');
 }
 
 // One bytea: nonce ‖ tag ‖ ciphertext (27d.2's storefront_payment_gateways_sealed_check counts on
@@ -32,12 +36,12 @@ function contextOf(table: SealedTable, tenantId: string): Buffer {
 export function sealSecret(
   key: CredentialsKey,
   table: SealedTable,
-  tenantId: string,
+  ownerId: string,
   secret: string,
 ): { sealed: Buffer; keyVersion: number } {
   const nonce = randomBytes(NONCE_BYTES);
   const cipher = createCipheriv('aes-256-gcm', key.key, nonce);
-  cipher.setAAD(contextOf(table, tenantId));
+  cipher.setAAD(contextOf(table, ownerId));
   const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
   return { sealed: Buffer.concat([nonce, cipher.getAuthTag(), body]), keyVersion: key.version };
 }
@@ -49,14 +53,14 @@ export function sealSecret(
 export function openSecret(
   key: CredentialsKey,
   table: SealedTable,
-  tenantId: string,
+  ownerId: string,
   sealed: Buffer,
   keyVersion: number,
 ): string | null {
   if (keyVersion !== key.version || sealed.length <= NONCE_BYTES + TAG_BYTES) return null;
   try {
     const decipher = createDecipheriv('aes-256-gcm', key.key, sealed.subarray(0, NONCE_BYTES));
-    decipher.setAAD(contextOf(table, tenantId));
+    decipher.setAAD(contextOf(table, ownerId));
     decipher.setAuthTag(sealed.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
     return Buffer.concat([
       decipher.update(sealed.subarray(NONCE_BYTES + TAG_BYTES)),
```

The authenticator's secret makes every future code, so the database never holds it open (part 2). It is sealed like a
gateway's password: AES-256-GCM, with the table and the owner as GCM's "additional data". For a tenant's secret the
owner is the workspace; for a staff member's it is the person's user id. The parameter is renamed to `ownerId`, but
the text (`omnivo <table> <owner>`) stays byte for byte the same, so every password sealed since 27d still opens.

A setup challenge seals the new secret with **`platform_staff`**'s context, not the challenge table's. When the first
code is right, the sealed bytes are copied into the person's row as they are, with no open and no second seal. If
the challenge used its own table's name, the copied bytes would not open in `platform_staff`.

### Who did it, when no staff token says so

```diff
@@ -10,6 +10,10 @@ export interface PlatformAuditEvent {
   entityType: PlatformAuditEntityType;
   entityId: string;
   changes?: AuditChanges;
+  // Step 23b: who did it, when the request has no staff token to say so: the person signing in
+  // (a public route), or null for the server's command (no person at all). Left out: the staff
+  // member behind the request, as in 23a
+  actorUserId?: string | null;
 }
 
 // Step 23a: a staff member's change, in the platform's own log (decision 11), in the same
@@ -20,7 +24,7 @@ export interface PlatformAuditEvent {
 export async function platformAudit(tx: Transaction, event: PlatformAuditEvent): Promise<void> {
   const request = currentRequest();
   await tx.insert(platformAuditLogs).values({
-    actorUserId: currentStaffId(),
+    actorUserId: event.actorUserId === undefined ? currentStaffId() : event.actorUserId,
     action: event.action,
     entityType: event.entityType,
     entityId: event.entityId,
```

In 23a every platform audit row came from a staff request, so the actor was always the token's person. Two writers in
23b have no staff token: the sign-in itself (a public route; the actor is the person signing in) and the command on
the server (no person at all: `null`). `actorUserId` tells them apart: left out, the request's staff member as
before; given, that value, `null` included. The check is `=== undefined`, not `??`, because `??` would treat the
command's `null` as "left out" and then throw for the missing staff member.

### The small pieces

```ts
import { createHash, randomBytes, randomInt } from 'node:crypto';

import {
  RECOVERY_CODE_ALPHABET,
  RECOVERY_CODE_LENGTH,
  STAFF_RECOVERY_CODE_COUNT,
} from '@omnivo/contracts';

// Step 23b: the random values of a staff sign-in, and how the database keeps them.

// A challenge (decision 2) or a refresh token (decision 4): 32 random bytes, 43 characters of
// base64url. Far too many to guess, so a plain hash is enough to keep: nobody can try every
// token, with or without the database
export function newStaffToken(): string {
  return randomBytes(32).toString('base64url');
}

// SHA-256 in hex: the 64 characters the tables' checks ask for (^[0-9a-f]{64}$). Only the hash is
// kept, so a copy of the database (a backup, a dump) holds no token that opens a sign-in.
//
// Recovery codes are hashed the same way (mine 47). A code is about 2^59 guesses, and it is only
// the second step: someone who reads the hashes from a dump still needs the person's password,
// which Better Auth keeps with scrypt. An HMAC under a server key would add a key to keep for good
// (a changed key would make every code fail), for a code that is useless alone
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// Ten new recovery codes, as the contracts' schema reads them back: 12 characters of the
// 30-character alphabet, no dashes. randomInt is uniform (crypto.randomInt draws again instead of
// taking a remainder), so no character comes up more often than another. Ten different codes:
// the table's unique index would refuse a second copy, and a repeat would be one code less
export function newRecoveryCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < STAFF_RECOVERY_CODE_COUNT) {
    let code = '';
    for (let index = 0; index < RECOVERY_CODE_LENGTH; index += 1) {
      code += RECOVERY_CODE_ALPHABET.charAt(randomInt(RECOVERY_CODE_ALPHABET.length));
    }
    codes.add(code);
  }
  return [...codes];
}
```

- **`newStaffToken`** makes a challenge or a refresh token: 32 random bytes, 43 characters of base64url. That fits
  `staffChallengeSchema` (20 to 128 characters).
- **`sha256Hex`** is how all three tables keep a secret: the 64 hex characters their checks ask for. A token is far
  too random to guess, so a plain hash is enough: nobody can try every token, with or without a copy of the database.
- **Recovery codes use the same hash** (mine 47). The 23b.2 handoff left open whether to use an HMAC under a server
  key instead. A code is about 2^59 guesses, and it is only the *second* step: whoever reads the hashes from a
  database dump still needs the person's password, which Better Auth keeps with scrypt. An HMAC would add one more
  key to keep forever, because a changed key would make every code fail, and all of that to protect a code that is
  useless on its own.
- **`newRecoveryCodes`** draws each character with `randomInt`, which is uniform: it draws again rather than taking
  a remainder, so no letter comes up more often than another. The `Set` makes ten *different* codes. A repeat would
  break the table's unique index, and it would also mean one code fewer.

```ts
import type { IssuedTokens } from '@omnivo/auth';
import type { AuthSession } from '@omnivo/contracts';
import type { FastifyReply } from 'fastify';

// Step 23b (decision 4): the Admin console's refresh cookie. Its own name, so it never replaces a
// member's omnivo_rt in a browser that has both apps open, and its own path, so it goes only with
// the /staff-auth requests (refresh and sign-out), never with an ERP or /admin request.
export const STAFF_REFRESH_COOKIE = 'omnivo_admin_rt';

const COOKIE_PATH = '/staff-auth';

// httpOnly: the console's scripts never see it, so a script injected into a page can't take it
// away. SameSite=Strict: the browser sends it only from a page on the API's own site. That is not
// enough on its own (another tenant's shop is the same site), which is why the routes also check
// the request's Origin (staff-origin.guard.ts)
export function setStaffRefreshCookie(
  reply: FastifyReply,
  token: string,
  expiresAt: Date,
  secure: boolean,
): void {
  reply.setCookie(STAFF_REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
    // The sign-in's end (12 hours after the code), the same on every refresh: the cookie ends
    // with the sign-in, and the browser drops it by itself after that
    expires: expiresAt,
  });
}

export function clearStaffRefreshCookie(reply: FastifyReply, secure: boolean): void {
  reply.clearCookie(STAFF_REFRESH_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
  });
}

// Like a member's sessionResponse (auth/refresh-cookie.ts): the refresh token goes only into the
// cookie, the access token only into the JSON
export function staffSessionResponse(
  reply: FastifyReply,
  tokens: IssuedTokens,
  secure: boolean,
): AuthSession {
  setStaffRefreshCookie(reply, tokens.refreshToken, tokens.refreshTokenExpiresAt, secure);
  return {
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: tokens.accessTokenExpiresAt.toISOString(),
  };
}
```

The console's cookie is `omnivo_admin_rt`, not the ERP's `omnivo_rt`. A browser with both apps open keeps both, and
signing in to one never replaces the other. Its path is `/staff-auth`, so it travels with the refresh and the sign-out
and with nothing else. `httpOnly` keeps it away from the page's scripts, and `SameSite=Strict` keeps it away from
other sites. The comment says why that is not enough, which is the reason for the next file. The cookie ends when the
sign-in ends, the same moment on every refresh.

```ts
import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { AppError } from '../common/http/app-error.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';

// Step 23b (decision 5): the staff sign-in routes answer the Admin console and nothing else. On
// StaffAuthController only (the /staff-auth routes). The /admin routes need no such check: they
// take a bearer token, which a page on another address can't send by itself, the way a browser
// sends a cookie.
//
// Why the Origin and not only SameSite=Strict: SameSite is about the *site* (omnivosoft.com), and
// every tenant's shop is a subdomain of it (sunanshop.omnivosoft.com). A script on a shop page
// would count as same-site, so its POST to /staff-auth/refresh would carry the console's cookie.
// The browser writes the Origin header itself and a page's script can't change it, so it tells the
// console's page from a shop's.
@Injectable()
export class StaffOriginGuard implements CanActivate {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const { origin, credentialsKey } = this.config.admin;
    // No console on this server: say so plainly, before anything is read or counted
    if (origin === null || credentialsKey === null) {
      throw new AppError(
        503,
        'admin_console_off',
        'The Admin console is not set up on this server (ADMIN_ORIGIN and CREDENTIALS_KEY).',
      );
    }
    // No Origin at all is refused too. A browser always sends one with a POST from a page, and
    // the console is the only client of these routes, so a missing one is a script or a tool. An
    // exact match: the config keeps the origin alone (config.ts), as the browser writes it
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (request.headers.origin !== origin) {
      throw new AppError(
        403,
        'staff_origin_refused',
        'The staff sign-in answers only the Admin console.',
      );
    }
    return true;
  }
}
```

Decision 5 in code. `SameSite` is about the *site*, here `omnivosoft.com`, and every tenant's shop is a subdomain of
it. A script on a shop page counts as same-site, so without this guard its `POST /staff-auth/refresh` would carry the
console's cookie and get a fresh staff token back. The browser writes the `Origin` header itself, and no page's
script can change it. So the guard compares it with `ADMIN_ORIGIN`, exactly.

- A request with **no** `Origin` is refused as well. A browser always sends one with a `POST` from a page, and the
  console is the only client of these routes. A missing one means a script or a tool, and such a client could write
  any `Origin` it liked anyway. Refusing it costs nothing.
- The console being off is checked first, and both answers come before anything is read or counted.
- It sits on `StaffAuthController` only. The `/admin` routes take a bearer token, which a page on another address
  can't send by itself, the way a browser adds a cookie. CORS already keeps such a page from reading their answers.

```ts
import { createHash } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { addressKey, STAFF_SIGN_IN_LIMITS } from '@omnivo/contracts';
import type { Redis } from 'ioredis';

import { REDIS } from '../infra/tokens.js';

type Counter = 'email' | 'address';

const MAX: Record<Counter, number> = {
  email: STAFF_SIGN_IN_LIMITS.perEmail,
  address: STAFF_SIGN_IN_LIMITS.perAddress,
};

// Hashed, like the shop's limits (storefront/orders/shop-limits.ts): Redis has to tell two emails
// apart, not to read them, and a dump of it should not list who tried to sign in to the console
function keyOf(counter: Counter, value: string): string {
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 32);
  return `staff-sign-in:${counter}:${digest}`;
}

// A request with no address (no socket address at all, which a real HTTP request always has) is
// counted under one key: never "no limit"
function addressOf(address: string | null): string {
  return address === null ? 'unknown' : addressKey(address);
}

// Step 23b (decision 5): wrong passwords and wrong codes for the Admin console, in Redis so every
// API process counts together. Only the misses count: a person who signs in five times a day is
// never stopped. Both counters together: per email, so one account can't be guessed at slowly from
// many places; per address (an IPv6 /64, like the shop's /track), so one place can't try many
// accounts. Each window starts at its first miss and ends STAFF_SIGN_IN_LIMITS.windowMinutes later.
//
// Redis down is an error (500), like the shop's limits: a sign-in that skipped its limit would let
// a guesser through, and the console is the door to every workspace's billing.
@Injectable()
export class StaffLimits {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  // The minutes to wait, 0 when there is none: the problem's params.minutes. Asked before the
  // password or the code is checked, so a guesser over the limit learns nothing from the answer,
  // not even a right password
  async wait(email: string, address: string | null): Promise<number> {
    const waits = await Promise.all([
      this.waitOf('email', email),
      this.waitOf('address', addressOf(address)),
    ]);
    return Math.max(...waits);
  }

  async miss(email: string, address: string | null): Promise<void> {
    await Promise.all([this.count('email', email), this.count('address', addressOf(address))]);
  }

  private async waitOf(counter: Counter, value: string): Promise<number> {
    const key = keyOf(counter, value);
    const count = Number((await this.redis.get(key)) ?? 0);
    if (count < MAX[counter]) return 0;
    // -1 or -2 (no expiry, or the key went since the get) wait one minute: never "wait 0 minutes"
    const seconds = await this.redis.ttl(key);
    return Math.max(1, Math.ceil(seconds / 60));
  }

  // INCR then EXPIRE … NX in one round trip, like ShopLimits: the first miss starts the window,
  // and later misses do not move its end
  private async count(counter: Counter, value: string): Promise<void> {
    const key = keyOf(counter, value);
    await this.redis
      .multi()
      .incr(key)
      .expire(key, STAFF_SIGN_IN_LIMITS.windowMinutes * 60, 'NX')
      .exec();
  }
}
```

Built like the shop's limits (`shop-limits.ts`), with two counters for every miss: one per email and one per
address (an IPv6 address counts by its `/64`, as on the shop's `/track` page). Only misses count, so someone who
signs in five times a day is never stopped. `wait` is asked *before* the password or the code is checked. A guesser
over the limit then learns nothing from the answer, not even that a password was right.

A wrong code counts against the same per-email counter as a wrong password (mine 51). Otherwise a guesser who knew
the password could ask for challenge after challenge and get 5 tries at the code each time. With one counter, the
whole sign-in has 5 misses per 15 minutes, whichever step they come from. Redis down is a 500, as in the shop: a
sign-in that skipped its limit would let a guesser through.

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Auth } from '@omnivo/auth';
import { platformStaffChallenges, platformStaffRefreshTokens } from '@omnivo/db';
import { eq, lte, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';
import { AUTH } from '../infra/tokens.js';

// Step 23b: how a staff sign-in ends. Two halves, because two database roles own them (mine 43):
//
// 1. Inside the platform transaction (omnivo_platform): delete the sign-in's refresh tokens and
//    its challenge. This alone ends it: the cookie no longer renews anything, and a half-done
//    sign-in has no challenge to finish. It commits with the change that caused it (a reset, a
//    removal), or not at all.
// 2. After the commit (omnivo_app): delete the Better Auth session the password step made.
//    omnivo_platform has no right on sessions (0093), and the console needs none: the session only
//    named the sign-in. Best effort: a failure here leaves a session that nothing can use, which
//    Better Auth's own end (a day) removes anyway.
//
// Only the sessions a staff sign-in made, never all of the person's sessions: most of the team
// are members of a workspace too, and a reset in the console must not sign them out of the ERP.

// The session ids, once each: a sign-in has many refresh rows (one per refresh) and one session
function sessionIdsOf(rows: { sessionId: string }[]): string[] {
  return [...new Set(rows.map((row) => row.sessionId))];
}

// Every staff sign-in of one person, done or halfway: a reset, a removal
export async function endStaffSignInsOf(tx: Transaction, userId: string): Promise<string[]> {
  const tokens = await tx
    .delete(platformStaffRefreshTokens)
    .where(eq(platformStaffRefreshTokens.userId, userId))
    .returning({ sessionId: platformStaffRefreshTokens.sessionId });
  const challenges = await tx
    .delete(platformStaffChallenges)
    .where(eq(platformStaffChallenges.userId, userId))
    .returning({ sessionId: platformStaffChallenges.sessionId });
  return sessionIdsOf([...tokens, ...challenges]);
}

// One sign-in: a sign-out, or a refresh token that came back after it was used
export async function endStaffSignIn(tx: Transaction, sessionId: string): Promise<void> {
  await tx
    .delete(platformStaffRefreshTokens)
    .where(eq(platformStaffRefreshTokens.sessionId, sessionId));
  await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.sessionId, sessionId));
}

// The rows whose time is up, everyone's. Run at each sign-in, so the two tables stay small with
// no job to schedule: an ended challenge or refresh token can never be used again, and its
// session is dropped with it
export async function endEndedStaffSignIns(tx: Transaction): Promise<string[]> {
  const tokens = await tx
    .delete(platformStaffRefreshTokens)
    .where(lte(platformStaffRefreshTokens.expiresAt, sql`now()`))
    .returning({ sessionId: platformStaffRefreshTokens.sessionId });
  const challenges = await tx
    .delete(platformStaffChallenges)
    .where(lte(platformStaffChallenges.expiresAt, sql`now()`))
    .returning({ sessionId: platformStaffChallenges.sessionId });
  return sessionIdsOf([...tokens, ...challenges]);
}

@Injectable()
export class StaffSessions {
  private readonly logger = new Logger('StaffSessions');

  constructor(@Inject(AUTH) private readonly auth: Pick<Auth, 'revokeSession'>) {}

  // Half 2 above. Never throws: the sign-in is already over (half 1 committed), so a failure here
  // must not turn a sign-out or a reset into a 500 that tells the person it did not happen
  async revoke(sessionIds: readonly string[]): Promise<void> {
    for (const sessionId of new Set(sessionIds)) {
      try {
        await this.auth.revokeSession(sessionId);
      } catch (error) {
        this.logger.warn(
          `Could not delete the session ${sessionId} of an ended staff sign-in`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
```

Ending a staff sign-in has two halves, because two roles own the rows (mine 43):

1. **In the platform transaction**, delete the sign-in's refresh tokens and its challenge. That alone ends it: the
   cookie renews nothing any more. It commits with the change that caused it, such as a reset or a removal, or not
   at all.
2. **After the commit**, as `omnivo_app`, delete the Better Auth session that the password step made. This half is
   best effort and never throws. The sign-in is already over, and a 500 here would tell a super admin that a reset
   failed when it did not. A session left behind can't be used for anything, and Better Auth removes it after a day.

Only the sessions that a staff sign-in made are deleted, never all of the person's sessions. Most of the team are
members of a workspace too, and a reset in the console must not sign them out of the ERP.

`endEndedStaffSignIns` deletes everyone's ended challenges and refresh tokens. The sign-in runs it each time (mine
50), so both tables stay a few rows long with no scheduled job: an ended row can never be used again anyway.

```ts
import type { StaffMember } from '@omnivo/contracts';
import { platformStaff, platformStaffRecoveryCodes, users } from '@omnivo/db';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23b: the team as the console shows it (the team page and /admin/me), one reader for both.
// Only the columns omnivo_platform may read: users' id, email, full_name and deleted_at (0091),
// never the password or anything else of the account. A deleted account is not on the team, as
// StaffGuard says (its row may stay until the cascade's hard delete)
export async function readStaffMembers(tx: Transaction, userId?: string): Promise<StaffMember[]> {
  const rows = await tx
    .select({
      userId: platformStaff.userId,
      email: users.email,
      fullName: users.fullName,
      role: platformStaff.role,
      totpEnabledAt: platformStaff.totpEnabledAt,
      lastSignedInAt: platformStaff.lastSignedInAt,
      createdAt: platformStaff.createdAt,
      version: platformStaff.version,
      // The codes not used yet, counted in the database: a handful of rows per person, and one
      // query for the whole list instead of one per person
      recoveryCodesLeft: sql<number>`(
        SELECT count(*)::int FROM ${platformStaffRecoveryCodes}
        WHERE ${platformStaffRecoveryCodes.userId} = ${platformStaff.userId}
          AND ${platformStaffRecoveryCodes.usedAt} IS NULL)`,
    })
    .from(platformStaff)
    .innerJoin(users, eq(users.id, platformStaff.userId))
    .where(
      and(
        isNull(users.deletedAt),
        userId === undefined ? undefined : eq(platformStaff.userId, userId),
      ),
    )
    // Oldest first: the first super admin at the top, and a stable order between reloads
    .orderBy(asc(platformStaff.createdAt), asc(platformStaff.userId));

  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    twoStep: row.totpEnabledAt === null ? 'not_set_up' : 'on',
    recoveryCodesLeft: row.recoveryCodesLeft,
    lastSignedInAt: row.lastSignedInAt?.toISOString() ?? null,
    addedAt: row.createdAt.toISOString(),
    version: row.version,
  }));
}
```

One reader for the team page and for `/admin/me`. It names only the four columns of `users` that `omnivo_platform`
may read (0091). A `select()` of the whole `users` table would fail with "permission denied", which is the grant
doing its job. The recovery codes left are counted by a subquery, so the whole list is one query. A deleted account
is left out, as `StaffGuard` already refuses it.

### The sign-in

```ts
import { Inject, Injectable } from '@nestjs/common';
import {
  type Auth,
  AuthError,
  type Identity,
  type IssuedTokens,
  base32Decode,
  newTotpSecret,
  otpauthUri,
  type TotpOptions,
  verifyTotp,
} from '@omnivo/auth';
import {
  type ErrorCode,
  formatRecoveryCode,
  STAFF_CHALLENGE_MINUTES,
  STAFF_CHALLENGE_TRIES,
  STAFF_SESSION_HOURS,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  TWO_STEP_CODE_DIGITS,
  TWO_STEP_PERIOD_SECONDS,
} from '@omnivo/contracts';
import {
  platformStaff,
  platformStaffChallenges,
  platformStaffRecoveryCodes,
  platformStaffRefreshTokens,
  users,
} from '@omnivo/db';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';

import { isForeignKeyViolation } from '../common/db/pg-errors.js';
import { AppError } from '../common/http/app-error.js';
import { currentRequest } from '../common/request/request-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { AUTH, CONFIG } from '../infra/tokens.js';
import { type CredentialsKey, openSecret, sealSecret } from '../payments/credentials.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { StaffLimits } from './staff-limits.js';
import { newRecoveryCodes, newStaffToken, sha256Hex } from './staff-secrets.js';
import { endEndedStaffSignIns, endStaffSignIn, StaffSessions } from './staff-sessions.js';

// What every authenticator app shows by default (staff.ts in the contracts)
const TOTP: TotpOptions = { digits: TWO_STEP_CODE_DIGITS, periodSeconds: TWO_STEP_PERIOD_SECONDS };

// The name in the person's app, before their email: "Omnivo Admin (farhana@omnivo.app)". Not
// "Omnivo": an ERP account with the same email may be in the same app one day
const TOTP_ISSUER = 'Omnivo Admin';

function invalidCredentials(): AppError {
  return new AppError(401, 'invalid_credentials', 'Email or password is incorrect.');
}

function challengeEnded(): AppError {
  return new AppError(
    401,
    'staff_challenge_ended',
    'This sign-in has ended. Sign in again with your password.',
  );
}

function sessionEnded(): AppError {
  return new AppError(401, 'session_ended', 'The session has ended. Sign in again.');
}

function tooMany(minutes: number): AppError {
  return new AppError(
    429,
    'staff_sign_in_too_many',
    `Too many tries. Wait ${String(minutes)} minutes.`,
    { params: { minutes } },
  );
}

// The client's address for the limits. null only outside a request, which these routes never are
function clientAddress(): string | null {
  return currentRequest()?.ipAddress ?? null;
}

// A challenge found by its token, with the person's email for the limits
interface Challenge {
  id: string;
  userId: string;
  sessionId: string;
  kind: 'code' | 'setup';
  secretSealed: Buffer | null;
  secretKeyVersion: number | null;
  tries: number;
  expired: boolean;
  email: string;
}

// What the second step does to the refresh table, once the code is right
interface Grant {
  userId: string;
  sessionId: string;
  refreshToken: string;
  // When the sign-in ends: STAFF_SESSION_HOURS after the code
  expiresAt: Date;
}

// A step's answer, decided inside the transaction and acted on after it commits. A refusal is
// returned, not thrown: a throw would roll back what the refusal itself must keep (a wrong try's
// count, a used-up challenge's deletion)
type Outcome<T> =
  | {
      ok: false;
      error: AppError;
      // A wrong password or code counts against the limits; an ended challenge does not (nothing
      // was guessed)
      miss: { email: string } | null;
      // The Better Auth sessions to drop once the transaction committed
      endSessions: string[];
    }
  | { ok: true; value: T };

function refused<T>(
  error: AppError,
  {
    miss = null,
    endSessions = [],
  }: { miss?: { email: string } | null; endSessions?: string[] } = {},
): Outcome<T> {
  return { ok: false, error, miss, endSessions };
}

// Step 23b (decisions 2–5): the Admin console's two-step sign-in, its refresh and its sign-out.
// Every write goes through PlatformDb.staff (omnivo_platform), which alone may touch the staff
// tables; the password itself is Better Auth's, through Auth (omnivo_app), like a member's.
@Injectable()
export class StaffAuthService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly limits: StaffLimits,
    private readonly sessions: StaffSessions,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  // The password step. Answers with a challenge for the code, or for the app's setup
  async signIn(input: StaffSignInInput): Promise<StaffSignInResult> {
    const address = clientAddress();
    // Before the password, so a guesser over the limit learns nothing, not even a right password
    const wait = await this.limits.wait(input.email, address);
    if (wait > 0) throw tooMany(wait);

    let identity: Identity;
    try {
      // keepSignedIn false: the session Better Auth makes ends in a day. The staff sign-in itself
      // ends sooner (12 hours, the refresh rows), and the session only names it
      identity = await this.auth.signIn({
        email: input.email,
        password: input.password,
        keepSignedIn: false,
      });
    } catch (error) {
      if (error instanceof AuthError && error.code === 'INVALID_CREDENTIALS') {
        await this.limits.miss(input.email, address);
        throw invalidCredentials();
      }
      throw error;
    }

    // From here the password was right and a session exists. Whatever goes wrong next, nothing may
    // use that session, so every way out of this block that is not a challenge drops it
    try {
      const outcome = await this.platformDb.staff((tx) => this.startChallenge(tx, identity));
      await this.sessions.revoke(outcome.endSessions);
      if (outcome.result === null) {
        // A right password of someone who is not on the team: the same answer and the same count
        // as a wrong one, so the console never says that an ERP account's password was right
        await this.limits.miss(input.email, address);
        throw invalidCredentials();
      }
      return outcome.result;
    } catch (error) {
      await this.sessions.revoke([identity.sessionId]);
      throw error;
    }
  }

  // The second step with the app's code or a recovery code
  async twoStep(input: StaffTwoStepInput): Promise<IssuedTokens> {
    const outcome = await this.platformDb.staff((tx) =>
      this.withChallenge(
        tx,
        input.challenge,
        'code',
        async (challenge): Promise<Outcome<Grant>> => {
          const accepted =
            input.method === 'code'
              ? await this.acceptCode(tx, challenge.userId, input.code)
              : await this.acceptRecoveryCode(tx, challenge.userId, input.code);
          if (!accepted) {
            return this.wrongTry(
              tx,
              challenge,
              input.method === 'code' ? 'two_step_code_wrong' : 'recovery_code_wrong',
            );
          }
          if (input.method === 'recovery') {
            await platformAudit(tx, {
              action: 'staff.recovery_code_used',
              entityType: 'staff',
              entityId: challenge.userId,
              actorUserId: challenge.userId,
            });
          }
          return { ok: true, value: await this.grant(tx, challenge) };
        },
      ),
    );
    return this.issue(await this.settle(outcome));
  }

  // The first code from a new app: turns two-step on, makes the recovery codes, and signs in
  async setUpTwoStep(
    input: StaffTwoStepSetupInput,
  ): Promise<{ tokens: IssuedTokens; recoveryCodes: string[] }> {
    const outcome = await this.platformDb.staff((tx) =>
      this.withChallenge(
        tx,
        input.challenge,
        'setup',
        async (challenge): Promise<Outcome<{ grant: Grant; recoveryCodes: string[] }>> => {
          // The kind check (setup ⇒ a sealed secret) is the table's too, so both are set here
          if (challenge.secretSealed === null || challenge.secretKeyVersion === null) {
            throw new Error(`Setup challenge ${challenge.id} has no secret`);
          }
          const secret = this.open(challenge.secretSealed, challenge.secretKeyVersion, challenge);
          const step = verifyTotp(secret, input.code, Date.now(), TOTP);
          if (step === null) return this.wrongTry(tx, challenge, 'two_step_code_wrong');

          // The sealed bytes move as they are: the challenge sealed them with platform_staff's
          // context and the person's id (startChallenge). "totp_sealed IS NULL": a second tab
          // that set the app up a moment ago wins, and this older QR code is not put over it
          const [turnedOn] = await tx
            .update(platformStaff)
            .set({
              totpSealed: challenge.secretSealed,
              totpKeyVersion: challenge.secretKeyVersion,
              totpEnabledAt: sql`now()`,
              // The code just typed is the first one accepted: it never works a second time
              totpLastStep: step,
              updatedBy: challenge.userId,
              version: sql`${platformStaff.version} + 1`,
            })
            .where(
              and(eq(platformStaff.userId, challenge.userId), isNull(platformStaff.totpSealed)),
            )
            .returning({ userId: platformStaff.userId });
          if (!turnedOn) {
            await tx
              .delete(platformStaffChallenges)
              .where(eq(platformStaffChallenges.id, challenge.id));
            return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
          }

          // New codes replace any old ones: after a reset the old paper must stop working
          await tx
            .delete(platformStaffRecoveryCodes)
            .where(eq(platformStaffRecoveryCodes.userId, challenge.userId));
          const recoveryCodes = newRecoveryCodes();
          await tx.insert(platformStaffRecoveryCodes).values(
            recoveryCodes.map((code) => ({
              userId: challenge.userId,
              codeHash: sha256Hex(code),
            })),
          );
          await platformAudit(tx, {
            action: 'staff.two_step_enabled',
            entityType: 'staff',
            entityId: challenge.userId,
            actorUserId: challenge.userId,
          });
          return {
            ok: true,
            value: {
              grant: await this.grant(tx, challenge),
              recoveryCodes: recoveryCodes.map(formatRecoveryCode),
            },
          };
        },
      ),
    );
    const { grant, recoveryCodes } = await this.settle(outcome);
    return { tokens: await this.issue(grant), recoveryCodes };
  }

  // A new access token for the cookie, and a new cookie: the old one works once (decision 4)
  async refresh(refreshToken: string | undefined): Promise<IssuedTokens> {
    if (refreshToken === undefined || refreshToken === '') throw sessionEnded();
    const outcome = await this.platformDb.staff(async (tx): Promise<Outcome<Grant>> => {
      const tokenHash = sha256Hex(refreshToken);
      // One UPDATE: two requests with the same cookie (two tabs at once) can't both see
      // "used_at IS NULL"; the second gets no row and is taken for a copied cookie below
      const [used] = await tx
        .update(platformStaffRefreshTokens)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(platformStaffRefreshTokens.tokenHash, tokenHash),
            isNull(platformStaffRefreshTokens.usedAt),
            gt(platformStaffRefreshTokens.expiresAt, sql`now()`),
          ),
        )
        .returning({
          sessionId: platformStaffRefreshTokens.sessionId,
          userId: platformStaffRefreshTokens.userId,
          expiresAt: platformStaffRefreshTokens.expiresAt,
        });

      if (!used) {
        const [seen] = await tx
          .select({
            sessionId: platformStaffRefreshTokens.sessionId,
            usedAt: platformStaffRefreshTokens.usedAt,
          })
          .from(platformStaffRefreshTokens)
          .where(eq(platformStaffRefreshTokens.tokenHash, tokenHash));
        // A used token back again: someone kept a copy. Nobody can tell the real one from the
        // copy, so the whole sign-in ends for both, as a member's does (refresh-token.ts)
        if (seen?.usedAt) {
          await endStaffSignIn(tx, seen.sessionId);
          return refused(sessionEnded(), { endSessions: [seen.sessionId] });
        }
        return refused(sessionEnded());
      }

      // Still on the team? The guard checks this on every /admin request too; here it also ends
      // the sign-in of someone taken off between two refreshes, instead of renewing it
      if (!(await this.isStaff(tx, used.userId))) {
        await endStaffSignIn(tx, used.sessionId);
        return refused(sessionEnded(), { endSessions: [used.sessionId] });
      }

      const token = newStaffToken();
      try {
        // The same end as the old row (mine 45): a refresh renews the token, never the sign-in.
        // In a savepoint (a nested transaction), so a refused INSERT leaves the outer transaction
        // usable and the refusal below can still commit
        await tx.transaction((savepoint) =>
          savepoint.insert(platformStaffRefreshTokens).values({
            sessionId: used.sessionId,
            userId: used.userId,
            tokenHash: sha256Hex(token),
            expiresAt: used.expiresAt,
          }),
        );
      } catch (error) {
        // The session went between the UPDATE and this INSERT (its Better Auth session was
        // deleted): the sign-in is over, which is a 401, not a 500
        if (
          isForeignKeyViolation(error, 'platform_staff_refresh_tokens_session_id_sessions_id_fk')
        ) {
          return refused(sessionEnded());
        }
        throw error;
      }
      return {
        ok: true,
        value: {
          userId: used.userId,
          sessionId: used.sessionId,
          refreshToken: token,
          expiresAt: used.expiresAt,
        },
      };
    });
    return this.issue(await this.settle(outcome));
  }

  // The cookie's sign-in ends, whatever state it is in. Always quiet: signing out twice, or with
  // an old cookie, is still "signed out"
  async signOut(refreshToken: string | undefined): Promise<void> {
    if (refreshToken === undefined || refreshToken === '') return;
    const sessionId = await this.platformDb.staff(async (tx) => {
      const [row] = await tx
        .select({ sessionId: platformStaffRefreshTokens.sessionId })
        .from(platformStaffRefreshTokens)
        .where(eq(platformStaffRefreshTokens.tokenHash, sha256Hex(refreshToken)));
      if (!row) return null;
      await endStaffSignIn(tx, row.sessionId);
      return row.sessionId;
    });
    if (sessionId !== null) await this.sessions.revoke([sessionId]);
  }

  // ------------------------------------------------------------------------------------------

  // The password step's database half: the person must be on the team; their earlier half-done
  // sign-ins go, and a new challenge names this one
  private async startChallenge(
    tx: Transaction,
    identity: Identity,
  ): Promise<{ result: StaffSignInResult | null; endSessions: string[] }> {
    // Everyone's ended rows first, so the tables stay small (staff-sessions.ts)
    const endSessions = await endEndedStaffSignIns(tx);

    const [staff] = await tx
      .select({ email: users.email, totpSealed: platformStaff.totpSealed })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, identity.userId), isNull(users.deletedAt)));
    if (!staff) return { result: null, endSessions };

    // One challenge at a time per person: a new sign-in (a second tab, or after a closed one)
    // replaces the old challenge, so its tries can't add up with this one's. Its session goes too
    const earlier = await tx
      .delete(platformStaffChallenges)
      .where(eq(platformStaffChallenges.userId, identity.userId))
      .returning({ sessionId: platformStaffChallenges.sessionId });

    const token = newStaffToken();
    // Not set up (the first sign-in, or the first after a reset): a new secret, sealed at once.
    // Sealed with platform_staff's context, not the challenge's, so setUpTwoStep can move the
    // bytes to the person's row without opening and sealing them again
    const secret = staff.totpSealed === null ? newTotpSecret() : null;
    const sealed =
      secret === null ? null : sealSecret(this.key(), 'platform_staff', identity.userId, secret);
    const [challenge] = await tx
      .insert(platformStaffChallenges)
      .values({
        userId: identity.userId,
        sessionId: identity.sessionId,
        tokenHash: sha256Hex(token),
        kind: secret === null ? 'code' : 'setup',
        secretSealed: sealed?.sealed ?? null,
        secretKeyVersion: sealed?.keyVersion ?? null,
        // The database's clock, as created_at's: the table's check (at most 5 minutes after
        // created_at) holds whatever the API's own clock says
        expiresAt: sql`now() + make_interval(mins => ${STAFF_CHALLENGE_MINUTES}::int)`,
      })
      .returning({ expiresAt: platformStaffChallenges.expiresAt });
    if (!challenge) throw new Error('The staff challenge was not saved');

    const allEnded = [...endSessions, ...earlier.map((row) => row.sessionId)];
    const expiresAt = challenge.expiresAt.toISOString();
    if (secret === null) {
      return { result: { step: 'code', challenge: token, expiresAt }, endSessions: allEnded };
    }
    return {
      result: {
        step: 'setup',
        challenge: token,
        expiresAt,
        secret,
        otpauthUri: otpauthUri({
          issuer: TOTP_ISSUER,
          accountName: staff.email,
          secret,
          options: TOTP,
        }),
      },
      endSessions: allEnded,
    };
  }

  // The checks both second steps share, then the step's own work. The challenge's row is locked
  // (FOR UPDATE) until the transaction ends: two codes sent at once are checked one after the
  // other, so they can't both get a try that only one of them had left
  private async withChallenge<T>(
    tx: Transaction,
    token: string,
    kind: Challenge['kind'],
    step: (challenge: Challenge) => Promise<Outcome<T>>,
  ): Promise<Outcome<T>> {
    const [challenge] = await tx
      .select({
        id: platformStaffChallenges.id,
        userId: platformStaffChallenges.userId,
        sessionId: platformStaffChallenges.sessionId,
        kind: platformStaffChallenges.kind,
        secretSealed: platformStaffChallenges.secretSealed,
        secretKeyVersion: platformStaffChallenges.secretKeyVersion,
        tries: platformStaffChallenges.tries,
        expired: sql<boolean>`${platformStaffChallenges.expiresAt} <= now()`,
        email: users.email,
      })
      .from(platformStaffChallenges)
      .innerJoin(users, eq(users.id, platformStaffChallenges.userId))
      .where(eq(platformStaffChallenges.tokenHash, sha256Hex(token)))
      // Only the challenge's row: locking users would need UPDATE on it, which omnivo_platform
      // has not (and must not have)
      .for('update', { of: platformStaffChallenges });

    if (!challenge) return refused(challengeEnded());
    if (challenge.expired) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
      return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
    }
    // A code sent to the setup route or the other way round is a bug in the console, not a
    // guess: refused without spending a try
    if (challenge.kind !== kind) return refused(challengeEnded());

    const wait = await this.limits.wait(challenge.email, clientAddress());
    if (wait > 0) return refused(tooMany(wait));

    // Taken off the team, or reset, between the two steps: this half-done sign-in is over
    const [staff] = await tx
      .select({ totpSealed: platformStaff.totpSealed })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, challenge.userId), isNull(users.deletedAt)));
    if (!staff || (kind === 'code' && staff.totpSealed === null)) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
      return refused(challengeEnded(), { endSessions: [challenge.sessionId] });
    }
    return step(challenge);
  }

  // The app's code: right for now (±30 seconds), and newer than the last code accepted. Both in
  // one UPDATE: "totp_last_step < step" is checked and moved under the row's lock, so the same
  // code sent twice at once, or seen over a shoulder and typed a minute later, works only once
  private async acceptCode(tx: Transaction, userId: string, code: string): Promise<boolean> {
    const [staff] = await tx
      .select({
        totpSealed: platformStaff.totpSealed,
        totpKeyVersion: platformStaff.totpKeyVersion,
      })
      .from(platformStaff)
      .where(eq(platformStaff.userId, userId));
    if (!staff?.totpSealed || staff.totpKeyVersion === null) return false;
    const secret = this.open(staff.totpSealed, staff.totpKeyVersion, { userId });
    const step = verifyTotp(secret, code, Date.now(), TOTP);
    if (step === null) return false;
    const moved = await tx
      .update(platformStaff)
      .set({ totpLastStep: step })
      .where(and(eq(platformStaff.userId, userId), lt(platformStaff.totpLastStep, step)))
      .returning({ userId: platformStaff.userId });
    return moved.length > 0;
  }

  // A recovery code: one of the person's, not used yet. Used up in the same UPDATE that finds it
  private async acceptRecoveryCode(
    tx: Transaction,
    userId: string,
    code: string,
  ): Promise<boolean> {
    const used = await tx
      .update(platformStaffRecoveryCodes)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(platformStaffRecoveryCodes.userId, userId),
          eq(platformStaffRecoveryCodes.codeHash, sha256Hex(code)),
          isNull(platformStaffRecoveryCodes.usedAt),
        ),
      )
      .returning({ id: platformStaffRecoveryCodes.id });
    return used.length > 0;
  }

  // A wrong code costs a try. The last one deletes the challenge (and its session), so the person
  // types the password again, and the limits count that as well
  private async wrongTry<T>(
    tx: Transaction,
    challenge: Challenge,
    code: Extract<ErrorCode, 'two_step_code_wrong' | 'recovery_code_wrong'>,
  ): Promise<Outcome<T>> {
    const tries = challenge.tries + 1;
    const triesLeft = Math.max(0, STAFF_CHALLENGE_TRIES - tries);
    const miss = { email: challenge.email };
    if (triesLeft === 0) {
      await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
    } else {
      await tx
        .update(platformStaffChallenges)
        .set({ tries })
        .where(eq(platformStaffChallenges.id, challenge.id));
    }
    return refused(new AppError(401, code, 'The code is not right.', { params: { triesLeft } }), {
      miss,
      endSessions: triesLeft === 0 ? [challenge.sessionId] : [],
    });
  }

  // The second step succeeded: the challenge is spent, the sign-in's first refresh token is made,
  // and the team page learns when the person last signed in
  private async grant(tx: Transaction, challenge: Challenge): Promise<Grant> {
    await tx.delete(platformStaffChallenges).where(eq(platformStaffChallenges.id, challenge.id));
    const token = newStaffToken();
    const [row] = await tx
      .insert(platformStaffRefreshTokens)
      .values({
        sessionId: challenge.sessionId,
        userId: challenge.userId,
        tokenHash: sha256Hex(token),
        // 12 hours from now, on the database's clock (the check compares with created_at)
        expiresAt: sql`now() + make_interval(hours => ${STAFF_SESSION_HOURS}::int)`,
      })
      .returning({ expiresAt: platformStaffRefreshTokens.expiresAt });
    if (!row) throw new Error('The staff refresh token was not saved');
    // Not the version: signing in is not a change to the person's staff account, and a super
    // admin's open team page must not get a version conflict because someone signed in
    await tx
      .update(platformStaff)
      .set({ lastSignedInAt: sql`now()` })
      .where(eq(platformStaff.userId, challenge.userId));
    await platformAudit(tx, {
      action: 'staff.signed_in',
      entityType: 'staff',
      entityId: challenge.userId,
      actorUserId: challenge.userId,
    });
    return {
      userId: challenge.userId,
      sessionId: challenge.sessionId,
      refreshToken: token,
      expiresAt: row.expiresAt,
    };
  }

  // After the commit: a refusal drops its sessions, counts its miss and is thrown; a success goes
  // on. The order matters: the count is in Redis, so it is written only once the transaction's
  // own writes (a try spent) are kept
  private async settle<T>(outcome: Outcome<T>): Promise<T> {
    if (outcome.ok) return outcome.value;
    await this.sessions.revoke(outcome.endSessions);
    if (outcome.miss) await this.limits.miss(outcome.miss.email, clientAddress());
    throw outcome.error;
  }

  // A staff access token for the grant, never longer than the sign-in itself
  private async issue(grant: Grant): Promise<IssuedTokens> {
    const access = await this.auth.signStaffToken(
      { userId: grant.userId, sessionId: grant.sessionId },
      { notAfter: grant.expiresAt },
    );
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: grant.refreshToken,
      refreshTokenExpiresAt: grant.expiresAt,
    };
  }

  private async isStaff(tx: Transaction, userId: string): Promise<boolean> {
    const [row] = await tx
      .select({ userId: platformStaff.userId })
      .from(platformStaff)
      .innerJoin(users, eq(users.id, platformStaff.userId))
      .where(and(eq(platformStaff.userId, userId), isNull(users.deletedAt)));
    return row !== undefined;
  }

  // StaffOriginGuard refused the request already when there is no key, so null here is a bug
  private key(): CredentialsKey {
    const key = this.config.admin.credentialsKey;
    if (key === null) throw new Error('The staff sign-in ran without CREDENTIALS_KEY');
    return key;
  }

  // A sealed secret that does not open (sealed by another key, or changed in the database) is the
  // server's problem, not the person's: a 500 with the person's id in the log, never the secret.
  // Telling them "wrong code" would make them try every code their app shows, for nothing
  private open(sealed: Buffer, keyVersion: number, owner: { userId: string }): Buffer {
    const text = openSecret(this.key(), 'platform_staff', owner.userId, sealed, keyVersion);
    const secret = text === null ? null : base32Decode(text);
    if (secret === null) {
      throw new Error(`The authenticator secret of staff ${owner.userId} does not open`);
    }
    return secret;
  }
}
```

The largest file of the part. Its shape first, then its steps.

**Refusals are returned, not thrown.** Every second step runs in one platform transaction, and some refusals must
*keep* a write: a wrong code spends a try, and the fifth wrong code deletes the challenge. A `throw` inside the
transaction would roll those back, so a guesser would never run out of tries. So the work inside returns an
`Outcome`, either `ok` or a refusal with the error, the miss to count and the sessions to drop. `settle` acts on it
after the commit: it drops the sessions, counts the miss in Redis and throws the error. Redis comes last on purpose:
it is not part of the transaction, so it is written only once the database has kept the try.

**`signIn` (the password step).**

1. The limit, before anything else.
2. The password, through Better Auth's `signInEmail` (`auth.signIn`), like a member's sign-in. `keepSignedIn: false`
   makes a session of one day. The staff sign-in itself is the 12 hours of the refresh rows; the session only names
   it.
3. From here the password was right and a session exists. The `try`/`catch` drops that session on *every* way out
   that is not a challenge, including a bug.
4. `startChallenge`, in a platform transaction: it sweeps ended rows, checks that the person is on the team, deletes
   their earlier challenges (and their sessions), and makes the new challenge. The person's not being on the team
   is not an error inside the transaction (the sweep should still commit), so `result: null` comes back instead.
5. Not on the team: the same `invalid_credentials` and the same count as a wrong password (decision 2).

`startChallenge` details:

- **One challenge per person.** A new sign-in (a second tab, or after a closed one) deletes the old challenge, so two
  challenges can't give a guesser twice the tries. Two sign-ins at the very same moment could each make one; the
  per-email limit still counts both, so it gains nothing.
- **A setup gets a new secret every time.** Someone who reloads the QR page signs in again and scans a new code; the
  old one is gone with its challenge. The secret is sealed at once, with `platform_staff`'s context (see "Sealing").
- **The end comes from the database's clock:** `now() + make_interval(mins => 5)`. The table's check compares
  `expires_at` with `created_at`, which the database sets. A value from the API's clock would fail that check
  whenever the API's clock runs ahead of the database's. `::int` names the parameter's type, so Postgres doesn't
  have to guess what `make_interval` gets.
- The secret and the `otpauthUri` are in this answer only. The server keeps only the sealed copy until a code proves
  that the app has it.

**`withChallenge` (what both second steps check first).**

- It finds the challenge by its hash and locks its row (`FOR UPDATE`) until the transaction ends. Two codes sent at
  once are then checked one after the other, and they can't both use a try that only one of them had. The lock names
  only the challenge table (`of`): locking `users` too would need `UPDATE` on it, which `omnivo_platform` does not
  have and must not have.
- An ended challenge is deleted (with its session) and refused. Its time is checked in SQL (`expires_at <= now()`),
  on the same clock that set it.
- A challenge of the wrong kind (a code sent to the setup route) is refused without spending a try. Only a bug in the
  console does that; it is not a guess.
- The limit again, now by the person's email. The challenge knows the email, and the request does not send it.
- The person is still on the team, and for a code, still has an app. A super admin's reset or removal between the two
  steps ends this half-done sign-in.

**`acceptCode`.** The code must be right for now (±30 seconds) **and** newer than the last code accepted. Both are
in one `UPDATE … SET totp_last_step = step WHERE totp_last_step < step`. Under the row's lock, two requests with the
same code can't both pass. A code seen over someone's shoulder and typed a minute later fails too: its step is no
longer newer. One `UPDATE` that changes no row is a wrong try, like a wrong code. Telling the person "this code was
used" would only help a guesser.

**`acceptRecoveryCode`.** One `UPDATE … SET used_at = now() WHERE … used_at IS NULL`: the code is found and used up in
the same statement. The code arrives already normalised by the contracts' schema (12 upper-case characters), so
`7kq2-m9xd-4prt` and `7KQ2M9XD4PRT` give the same hash.

**`wrongTry`.** It counts a try. The fifth deletes the challenge and drops its session, and the answer says
`triesLeft: 0`, so the console goes back to the password.

**`grant`.** The second step worked. It deletes the challenge, makes the sign-in's first refresh token (12 hours, on
the database's clock), sets `last_signed_in_at` and writes `staff.signed_in`. It does **not** bump the row's
version. Signing in is not a change to the staff account, and a super admin who has the team page open must not get
a version conflict because someone else signed in.

**`setUpTwoStep`.** It opens the challenge's secret, checks the code and then moves the sealed bytes into
`platform_staff` with `WHERE totp_sealed IS NULL`. If a second tab set the app up a moment earlier, that tab wins:
this older QR code is not put over the app that already works, and this challenge ends. The accepted code's step
becomes `totp_last_step`, so the code typed during setup can't be used again for the next sign-in. Old recovery
codes are deleted before the ten new ones are saved: after a reset, the old paper must stop working. This *does*
bump the version, because the team page shows the change ("two-step on").

**`refresh`.** The member's refresh (`refresh-token.ts`) in the platform's tables:

- One `UPDATE … WHERE used_at IS NULL AND expires_at > now()` uses up the cookie. Two tabs that refresh at the same
  moment can't both get a new token: the second finds no row.
- A token that was already used and comes back means someone kept a copy. The real person and the copy can't be told
  apart, so the whole sign-in ends for both.
- Someone taken off the team since the last refresh has the sign-in ended instead of renewed.
- The new row copies the old row's `expires_at` (mine 45). A refresh renews the token, never the sign-in.
- The `INSERT` runs in a savepoint (`tx.transaction`, a nested transaction). If the session was deleted between the
  `UPDATE` and the `INSERT`, the foreign key refuses the row. Without the savepoint, that error would leave the whole
  transaction broken, so the refusal could not commit. With it, the `INSERT` alone is undone and the answer is a 401,
  not a 500.

**`signOut`** ends the cookie's sign-in, whatever its state: used, ended or current. It is always quiet. Signing out
twice, or with an old cookie, is still "signed out".

**`issue`** signs the staff access token with `notAfter` set to the sign-in's end.

**`open`.** A sealed secret that does not open (sealed under another key, or changed in the database) is a server
problem, not the person's. It becomes a 500 with the person's id in the log, never the secret. Answering "wrong
code" would send the person through every code their app shows, for nothing.

```ts
import { Controller, Header, Inject, Req, Res, UseGuards } from '@nestjs/common';
import type { IssuedTokens } from '@omnivo/auth';
import { type AuthSession, type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { AppError } from '../common/http/app-error.js';
import { Endpoint } from '../common/http/endpoint.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import { StaffAuthService } from './staff-auth.service.js';
import {
  clearStaffRefreshCookie,
  STAFF_REFRESH_COOKIE,
  staffSessionResponse,
} from './staff-cookie.js';
import { StaffOriginGuard } from './staff-origin.guard.js';

type Routes = typeof routes.staffAuth;

// Step 23b: the Admin console's sign-in (routes.staffAuth). Every route here is public (there is
// no staff token yet, or it ended) and answers only the console's own page (StaffOriginGuard).
// no-store on each: an answer with a token or a challenge must never sit in a cache
@Controller()
@UseGuards(StaffOriginGuard)
export class StaffAuthController {
  constructor(
    private readonly staffAuth: StaffAuthService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Endpoint(routes.staffAuth.signIn)
  @Header('Cache-Control', 'no-store')
  signIn({ body }: RouteInput<Routes['signIn']>): Promise<RouteResponse<Routes['signIn']>> {
    return this.staffAuth.signIn(body);
  }

  @Endpoint(routes.staffAuth.twoStep)
  @Header('Cache-Control', 'no-store')
  async twoStep(
    { body }: RouteInput<Routes['twoStep']>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSession> {
    return this.start(reply, await this.staffAuth.twoStep(body));
  }

  @Endpoint(routes.staffAuth.setUpTwoStep)
  @Header('Cache-Control', 'no-store')
  async setUpTwoStep(
    { body }: RouteInput<Routes['setUpTwoStep']>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<RouteResponse<Routes['setUpTwoStep']>> {
    const { tokens, recoveryCodes } = await this.staffAuth.setUpTwoStep(body);
    return { session: this.start(reply, tokens), recoveryCodes };
  }

  @Endpoint(routes.staffAuth.refresh)
  @Header('Cache-Control', 'no-store')
  async refresh(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSession> {
    try {
      return this.start(reply, await this.staffAuth.refresh(request.cookies[STAFF_REFRESH_COOKIE]));
    } catch (error) {
      // A cookie that renews nothing is dropped, like a member's; a 5xx keeps it (the database
      // may be back in a minute, and the sign-in with it)
      if (error instanceof AppError && error.status === 401) {
        clearStaffRefreshCookie(reply, this.config.secureCookies);
      }
      throw error;
    }
  }

  @Endpoint(routes.staffAuth.signOut)
  async signOut(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.staffAuth.signOut(request.cookies[STAFF_REFRESH_COOKIE]);
    clearStaffRefreshCookie(reply, this.config.secureCookies);
  }

  private start(reply: FastifyReply, tokens: IssuedTokens): AuthSession {
    return staffSessionResponse(reply, tokens, this.config.secureCookies);
  }
}
```

The routes' paths, statuses and schemas come from the contract (`@Endpoint`), as everywhere in the API.
`StaffOriginGuard` is on the class, so no route of the five can be added without it. Every answer has
`Cache-Control: no-store`: a token or a challenge must never sit in a cache. A refused refresh (any 401) clears the
cookie, like a member's; a 5xx keeps it, because the database may be back in a minute, and the sign-in with it.

### Who is signed in, the team, and the audit log

```ts
import { Injectable } from '@nestjs/common';
import {
  type ChangeStaffRoleInput,
  STAFF_ROLE_PERMISSIONS,
  type StaffList,
  type StaffMe,
  type StaffMember,
  type StaffRole,
} from '@omnivo/contracts';
import { platformStaff, platformStaffRecoveryCodes, platformStaffRefreshTokens } from '@omnivo/db';
import { and, desc, eq, ne, sql } from 'drizzle-orm';

import { diff } from '../common/audit/audit.js';
import { isCheckViolation } from '../common/db/pg-errors.js';
import { AppError, versionConflict } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId, staffPrincipal } from '../platform/staff-context.js';
import { readStaffMembers } from './staff-read.js';
import { endStaffSignInsOf, StaffSessions } from './staff-sessions.js';

function staffNotFound(): AppError {
  return new AppError(404, 'staff_not_found', 'This person is not on the Omnivo team.');
}

// Nobody changes their own staff account here (decision 6): a super admin who took their own
// role away by mistake could not give it back, and one who reset their own app would lock
// themselves out of the page that fixes it
function staffSelf(): AppError {
  return new AppError(409, 'staff_self', 'You can’t change your own staff account here.');
}

function lastSuperAdmin(): AppError {
  return new AppError(409, 'staff_last_super_admin', 'The team needs at least one super admin.');
}

// The trigger's refusal (0093) in the person's words. The API checks first (lockedRow's caller),
// so this is the net for two super admins who take each other's role at the same moment: each
// check passes, and the trigger's lock lets only the first one through
function mapped(error: unknown): unknown {
  return isCheckViolation(error, 'platform_staff_last_super_admin') ? lastSuperAdmin() : error;
}

// Step 23b: who is signed in (/admin/me) and the team page (decision 6). The team routes need
// platform.staff.manage, which only super admins have; /admin/me is any member of the team.
@Injectable()
export class StaffTeamService {
  constructor(
    private readonly platformDb: PlatformDb,
    private readonly sessions: StaffSessions,
  ) {}

  me(): Promise<StaffMe> {
    const principal = staffPrincipal();
    if (!principal) throw new Error('No staff member — is this route auth: staff?');
    return this.platformDb.staff(
      async (tx) => {
        const [member] = await readStaffMembers(tx, principal.userId);
        // StaffGuard read the row a moment ago; taken off since, it is the guard's own answer
        if (!member) {
          throw new AppError(403, 'staff_only', 'This account is not on the Omnivo team.');
        }
        // The end of this sign-in, from its refresh rows (all of one sign-in end together). A
        // token signed with no sign-in behind it (the API's own tests) ends when the token does
        const [signIn] = await tx
          .select({ expiresAt: platformStaffRefreshTokens.expiresAt })
          .from(platformStaffRefreshTokens)
          .where(eq(platformStaffRefreshTokens.sessionId, principal.sessionId))
          .orderBy(desc(platformStaffRefreshTokens.expiresAt))
          .limit(1);
        return {
          user: { id: member.userId, email: member.email, fullName: member.fullName },
          role: member.role,
          // A copy: the contracts' list is read only, the answer's array is not
          permissions: [...STAFF_ROLE_PERMISSIONS[member.role]],
          recoveryCodesLeft: member.recoveryCodesLeft,
          sessionExpiresAt: (signIn?.expiresAt ?? principal.expiresAt).toISOString(),
        };
      },
      { readOnly: true },
    );
  }

  list(): Promise<StaffList> {
    return this.platformDb.staff(async (tx) => ({ items: await readStaffMembers(tx) }), {
      readOnly: true,
    });
  }

  async changeRole(userId: string, input: ChangeStaffRoleInput): Promise<StaffMember> {
    this.notSelf(userId);
    try {
      return await this.platformDb.staff(async (tx) => {
        const before = await this.lockedRow(tx, userId, input.version);
        // The same role again changes nothing: no new version, no audit row
        if (before.role !== input.role) {
          if (before.role === 'super_admin') await this.keepASuperAdmin(tx, userId);
          await tx
            .update(platformStaff)
            .set({
              role: input.role,
              updatedBy: currentStaffId(),
              version: sql`${platformStaff.version} + 1`,
            })
            .where(eq(platformStaff.userId, userId));
          await platformAudit(tx, {
            action: 'staff.role_changed',
            entityType: 'staff',
            entityId: userId,
            changes: diff({ role: before.role }, { role: input.role }),
          });
        }
        // No sign-out: StaffGuard reads the role on every request, so the new role counts from
        // the person's next click
        return this.memberAfter(tx, userId);
      });
    } catch (error) {
      throw mapped(error);
    }
  }

  // A lost phone: the app's secret and every recovery code go, and the person's console sign-ins
  // end now. Their next sign-in sets up a new app (startChallenge sees no secret)
  async resetTwoStep(userId: string, version: number): Promise<StaffMember> {
    this.notSelf(userId);
    const { member, endSessions } = await this.platformDb.staff(async (tx) => {
      await this.lockedRow(tx, userId, version);
      await tx
        .update(platformStaff)
        .set({
          totpSealed: null,
          totpKeyVersion: null,
          totpEnabledAt: null,
          totpLastStep: null,
          updatedBy: currentStaffId(),
          version: sql`${platformStaff.version} + 1`,
        })
        .where(eq(platformStaff.userId, userId));
      await tx
        .delete(platformStaffRecoveryCodes)
        .where(eq(platformStaffRecoveryCodes.userId, userId));
      const ended = await endStaffSignInsOf(tx, userId);
      await platformAudit(tx, {
        action: 'staff.two_step_reset',
        entityType: 'staff',
        entityId: userId,
      });
      return { member: await this.memberAfter(tx, userId), endSessions: ended };
    });
    await this.sessions.revoke(endSessions);
    return member;
  }

  // Off the team. The account stays, with its workspaces: only the staff row, its recovery codes
  // and its console sign-ins go (they hang on users, not on platform_staff, so nothing cascades)
  async remove(userId: string, version: number): Promise<void> {
    this.notSelf(userId);
    const endSessions = await this.platformDb
      .staff(async (tx) => {
        const before = await this.lockedRow(tx, userId, version);
        if (before.role === 'super_admin') await this.keepASuperAdmin(tx, userId);
        await tx.delete(platformStaff).where(eq(platformStaff.userId, userId));
        await tx
          .delete(platformStaffRecoveryCodes)
          .where(eq(platformStaffRecoveryCodes.userId, userId));
        const ended = await endStaffSignInsOf(tx, userId);
        await platformAudit(tx, {
          action: 'staff.removed',
          entityType: 'staff',
          entityId: userId,
          changes: diff({ role: before.role }, { role: null }),
        });
        return ended;
      })
      .catch((error: unknown) => {
        throw mapped(error);
      });
    await this.sessions.revoke(endSessions);
  }

  // ------------------------------------------------------------------------------------------

  private notSelf(userId: string): void {
    if (userId === currentStaffId()) throw staffSelf();
  }

  // The row, locked until the transaction ends, at the version the page had. FOR UPDATE: a
  // second change to the same person waits here and then sees the first one's new version
  private async lockedRow(
    tx: Transaction,
    userId: string,
    version: number,
  ): Promise<{ role: StaffRole }> {
    const [row] = await tx
      .select({ role: platformStaff.role, version: platformStaff.version })
      .from(platformStaff)
      .where(eq(platformStaff.userId, userId))
      .for('update');
    if (!row) throw staffNotFound();
    if (row.version !== version) throw versionConflict();
    return row;
  }

  // The API's own check before the trigger's, for the answer's words. With the caller a super
  // admin who can't change themselves, it fails only in the race the trigger is there for
  private async keepASuperAdmin(tx: Transaction, userId: string): Promise<void> {
    const [other] = await tx
      .select({ userId: platformStaff.userId })
      .from(platformStaff)
      .where(and(eq(platformStaff.role, 'super_admin'), ne(platformStaff.userId, userId)))
      .limit(1);
    if (!other) throw lastSuperAdmin();
  }

  private async memberAfter(tx: Transaction, userId: string): Promise<StaffMember> {
    const [member] = await readStaffMembers(tx, userId);
    // The row was locked and changed in this transaction, so it is there; its account was
    // deleted meanwhile only if the cascade raced the lock, which the lock prevents
    if (!member) throw staffNotFound();
    return member;
  }
}
```

- **`me`** reads the person's row, the role's permissions (a copy of the contracts' read-only list) and the end of
  the sign-in from its refresh rows. A staff token with no sign-in behind it ends when the token does. Only the API's
  own tests make such a token (23a's `plans.int.spec.ts`), and they keep working unchanged.
- **`changeRole`** refuses the person's own account, locks the row at the page's version, and changes nothing when
  the role is the same (no new version, no audit row). There is no sign-out: `StaffGuard` reads the role on every
  request, so the new role counts from the person's next click.
- **`resetTwoStep`** clears the app's four columns together (the table's check wants all or none), deletes the
  recovery codes and ends every console sign-in of the person. The next sign-in sees no secret and sets up a new app.
- **`remove`** deletes the staff row, the recovery codes and the console sign-ins. The account itself stays, with its
  workspaces. The codes and the sign-ins belong to `users`, not to `platform_staff`, so nothing cascades from the
  staff row: each `DELETE` is written out.
- **"Not yourself"** (`staff_self`, a 409) comes first. A super admin who took their own role away by mistake could
  not give it back, and one who reset their own app would be locked out of the page that fixes it.
- **"Keep a super admin"** is checked before the change. Because the caller is a super admin and can't change
  themselves, the check fails only in the race of two super admins that part 2's trigger is there for. `mapped`
  turns the trigger's refusal into the same `staff_last_super_admin`, so both paths give the person the same words.
- `lockedRow` reads the row `FOR UPDATE`. A second change to the same person waits for the first one and then sees
  its new version, so it gets `version_conflict` instead of quietly overwriting.
- The statuses (mine 53): `staff_not_found` is a 404; `staff_self`, `staff_last_super_admin` and `version_conflict`
  are 409s (the request is right, the state of the team refuses it).

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { StaffTeamService } from './staff-team.service.js';

type Team = typeof routes.staffTeam;

// Step 23b: who is signed in (any member of the team) and the team page (platform.staff.manage,
// super admins only). The contract names each route's staff permission; StaffGuard reads it
@Controller()
export class StaffTeamController {
  constructor(private readonly team: StaffTeamService) {}

  @Endpoint(routes.staffMe.me)
  me(): Promise<RouteResponse<typeof routes.staffMe.me>> {
    return this.team.me();
  }

  @Endpoint(routes.staffTeam.list)
  list(): Promise<RouteResponse<Team['list']>> {
    return this.team.list();
  }

  @Endpoint(routes.staffTeam.changeRole)
  changeRole({
    params,
    body,
  }: RouteInput<Team['changeRole']>): Promise<RouteResponse<Team['changeRole']>> {
    return this.team.changeRole(params.userId, body);
  }

  @Endpoint(routes.staffTeam.resetTwoStep)
  resetTwoStep({
    params,
    body,
  }: RouteInput<Team['resetTwoStep']>): Promise<RouteResponse<Team['resetTwoStep']>> {
    return this.team.resetTwoStep(params.userId, body.version);
  }

  @Endpoint(routes.staffTeam.remove)
  remove({ params, body }: RouteInput<Team['remove']>): Promise<void> {
    return this.team.remove(params.userId, body.version);
  }
}
```

`GET /admin/me` lives here, with the team routes. It is the only staff route with `staffPermission: null` (part 1),
and `StaffGuard` lets any member of the team through.

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
import { platformAuditLogs, users } from '@omnivo/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { Endpoint } from '../common/http/endpoint.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { PlatformDb } from '../platform/platform-db.js';

type ListRoute = typeof routes.platformAudit.list;

// Step 23b (decision 10): the platform's audit log, newest first, for super admins and Finance
// (platform.audit.read). Like a workspace's audit list (audit/audit.controller.ts), the same
// keyset and the same text cursor, without the tenant and the device, as omnivo_platform
@Controller()
export class PlatformAuditController {
  constructor(private readonly platformDb: PlatformDb) {}

  @Endpoint(routes.platformAudit.list)
  list({ query }: RouteInput<ListRoute>): Promise<RouteResponse<ListRoute>> {
    // [the last row's created_at as text, its id]: text keeps Postgres' microseconds, which a JS
    // Date would round to milliseconds and so skip rows of the same millisecond (audit.controller)
    const after = decodeCursor(query.cursor, z.tuple([z.string().max(64), z.uuid()]));

    return this.platformDb.staff(
      async (tx) => {
        const rows = await tx
          .select({
            id: platformAuditLogs.id,
            action: platformAuditLogs.action,
            entityType: platformAuditLogs.entityType,
            entityId: platformAuditLogs.entityId,
            payload: platformAuditLogs.payload,
            ipAddress: platformAuditLogs.ipAddress,
            createdAt: platformAuditLogs.createdAt,
            createdAtText: sql<string>`${platformAuditLogs.createdAt}::text`,
            // users' id and full_name are among the four columns omnivo_platform may read
            actorId: users.id,
            actorName: users.fullName,
          })
          .from(platformAuditLogs)
          // No foreign key on the actor (the row outlives the account), so a left join: a
          // deleted account's rows still show, with no name, and the server's command has none
          .leftJoin(users, eq(users.id, platformAuditLogs.actorUserId))
          .where(
            and(
              query.entityType === undefined
                ? undefined
                : eq(platformAuditLogs.entityType, query.entityType),
              query.entityId === undefined
                ? undefined
                : eq(platformAuditLogs.entityId, query.entityId),
              after &&
                sql`(${platformAuditLogs.createdAt}, ${platformAuditLogs.id}) < (${after[0]}::text::timestamptz, ${after[1]}::uuid)`,
            ),
          )
          .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
          .limit(query.limit + 1);

        const page = toPage(rows, query.limit, (last) => [last.createdAtText, last.id]);
        return {
          items: page.items.map((row) => ({
            id: row.id,
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            actor:
              row.actorId !== null && row.actorName !== null
                ? { id: row.actorId, fullName: row.actorName }
                : null,
            changes: row.payload?.changes ?? {},
            ipAddress: row.ipAddress,
            createdAt: row.createdAt.toISOString(),
          })),
          nextCursor: page.nextCursor,
        };
      },
      { readOnly: true },
    );
  }
}
```

The workspace's audit list (`audit/audit.controller.ts`) without the tenant and the device, as `omnivo_platform`,
read only. The cursor keeps `created_at` as text, for the same reason as there: a JavaScript `Date` would cut
Postgres' microseconds and skip rows that share a millisecond. The actor is a left join (the row has no foreign key
and outlives the account), so the command's rows come back with `actor: null`.

```ts
import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { PlatformAuditController } from './platform-audit.controller.js';
import { StaffAuthController } from './staff-auth.controller.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffLimits } from './staff-limits.js';
import { StaffOriginGuard } from './staff-origin.guard.js';
import { StaffSessions } from './staff-sessions.js';
import { StaffTeamController } from './staff-team.controller.js';
import { StaffTeamService } from './staff-team.service.js';

// Step 23b: the Omnivo team's side of the API: the console's sign-in (/staff-auth), who is signed
// in, the team page and the platform's audit log (/admin). The plans stay in PlansModule; both
// reach the database only through PlatformDb
@Module({
  imports: [PlatformModule],
  controllers: [StaffAuthController, StaffTeamController, PlatformAuditController],
  providers: [StaffAuthService, StaffTeamService, StaffLimits, StaffSessions, StaffOriginGuard],
})
export class StaffModule {}
```

```diff
@@ -42,6 +42,7 @@ import { RolesModule } from './roles/roles.module.js';
 import { SalesModule } from './sales/sales.module.js';
 import { SettingsModule } from './settings/settings.module.js';
 import { SetupModule } from './setup/setup.module.js';
+import { StaffModule } from './staff/staff.module.js';
 import { ShopKeyGuard } from './storefront/shop-key.guard.js';
 import { StorefrontModule } from './storefront/storefront.module.js';
 import { SyncModule } from './sync/sync.module.js';
@@ -84,6 +85,8 @@ export class AppModule implements NestModule {
         // Step 23a: the platform's own side: the Admin console's staff and the plans
         PlatformModule,
         PlansModule,
+        // Step 23b: the team's sign-in, the team page and the platform's audit log
+        StaffModule,
       ],
       controllers: [HealthController, ...(config.exposeDocs ? [DocsController] : [])],
       providers: [
```

### The command on the server

```ts
import type { Auth } from '@omnivo/auth';
import {
  emailSchema,
  fullNameSchema,
  newPasswordSchema,
  STAFF_ROLES,
  type StaffRole,
} from '@omnivo/contracts';
import {
  type Db,
  platformStaff,
  platformStaffChallenges,
  platformStaffRecoveryCodes,
  platformStaffRefreshTokens,
  sessions,
  users,
} from '@omnivo/db';
import { asc, eq, inArray, sql } from 'drizzle-orm';

import { created } from '../common/audit/audit.js';
import { platformAudit } from '../platform/platform-audit.js';

// Step 23b (decision 6): the server's command for the team (staff-cli.ts runs it). The only way
// onto the team: no route adds staff, so a stolen console sign-in can't add a second, hidden
// account. It connects as the migrator, the one role with INSERT on platform_staff (0091, 0093);
// a new account's password goes through Better Auth (Auth, as omnivo_app), like a sign-up.
//
// Every row it writes in the audit log has no actor (actorUserId null): no person was signed in.
// The server's own shell history says who ran it.

export interface StaffCommandDeps {
  migrator: Db;
  auth: Pick<Auth, 'signUp' | 'revokeSession' | 'deleteUser'>;
}

// A mistake the person who runs the command can fix (a typo, a missing --name): its message is
// printed without a stack trace
export class StaffCommandError extends Error {
  override name = 'StaffCommandError';
}

export function parseStaffRole(value: string | undefined): StaffRole {
  const role = STAFF_ROLES.find((candidate) => candidate === value);
  if (!role) {
    throw new StaffCommandError(`--role must be one of: ${STAFF_ROLES.join(', ')}.`);
  }
  return role;
}

function parseEmail(value: string | undefined): string {
  const parsed = emailSchema.safeParse(value ?? '');
  if (!parsed.success) throw new StaffCommandError('--email must be an email address.');
  return parsed.data;
}

// The account behind an email. A deleted account (users.deleted_at) is refused rather than
// brought back: whoever deleted it meant it, and the console must not undo that
async function findAccount(migrator: Db, email: string): Promise<{ id: string } | null> {
  const [account] = await migrator
    .select({ id: users.id, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.email, email));
  if (!account) return null;
  if (account.deletedAt !== null) {
    throw new StaffCommandError(`The account of ${email} was deleted.`);
  }
  return account;
}

// Adds someone to the team. An email with an account (an ERP member, most of the team) keeps its
// password; one without gets a new account, which needs a name and a password. The first sign-in
// to the console then sets up the authenticator app
export async function addStaff(
  deps: StaffCommandDeps,
  // The command line's values as parseArgs gives them: undefined for an option left out
  input: {
    email: string | undefined;
    role: string | undefined;
    fullName: string | undefined;
    password: string | undefined;
  },
): Promise<{ userId: string; createdAccount: boolean }> {
  const email = parseEmail(input.email);
  const role = parseStaffRole(input.role);

  let account = await findAccount(deps.migrator, email);
  let createdAccount = false;
  if (!account) {
    const fullName = fullNameSchema.safeParse(input.fullName ?? '');
    if (!fullName.success) {
      throw new StaffCommandError(`${email} has no account yet: give the person's --name.`);
    }
    if (input.password === undefined) {
      throw new StaffCommandError(
        `${email} has no account yet: pass --password-stdin and type the new password.`,
      );
    }
    const password = newPasswordSchema.safeParse(input.password);
    if (!password.success) {
      throw new StaffCommandError('The password needs 8 to 128 characters.');
    }
    const identity = await deps.auth.signUp({
      email,
      password: password.data,
      fullName: fullName.data,
    });
    // Better Auth signs a new account in at once (autoSignIn); nobody uses this session
    await deps.auth.revokeSession(identity.sessionId);
    account = { id: identity.userId };
    createdAccount = true;
  }

  const userId = account.id;
  try {
    const added = await deps.migrator.transaction(async (tx) => {
      const [row] = await tx
        .insert(platformStaff)
        .values({ userId, role })
        .onConflictDoNothing()
        .returning({ userId: platformStaff.userId });
      if (!row) return false;
      await platformAudit(tx, {
        action: 'staff.added',
        entityType: 'staff',
        entityId: userId,
        changes: created({ role }),
        actorUserId: null,
      });
      return true;
    });
    if (!added) {
      throw new StaffCommandError(`${email} is on the team already. Change roles in the console.`);
    }
  } catch (error) {
    // A new account that did not make it onto the team is taken back, so running the command
    // again starts clean (and does not ask for a password that nobody remembers)
    if (createdAccount) await deps.auth.deleteUser(userId);
    throw error;
  }
  return { userId, createdAccount };
}

export async function listStaff(
  deps: Pick<StaffCommandDeps, 'migrator'>,
): Promise<{ email: string; fullName: string; role: StaffRole; twoStep: boolean }[]> {
  const rows = await deps.migrator
    .select({
      email: users.email,
      fullName: users.fullName,
      role: platformStaff.role,
      totpEnabledAt: platformStaff.totpEnabledAt,
    })
    .from(platformStaff)
    .innerJoin(users, eq(users.id, platformStaff.userId))
    .orderBy(asc(platformStaff.createdAt));
  return rows.map((row) => ({
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    twoStep: row.totpEnabledAt !== null,
  }));
}

// The way back when the last super admin lost both the phone and the recovery codes: the team
// page can't help them (nobody may reset themselves, and nobody else may reset a super admin if
// there is no other). The same as the page's reset, with the sessions deleted here at once: the
// migrator may, and there is no second role to wait for
export async function resetStaffTwoStep(
  deps: Pick<StaffCommandDeps, 'migrator'>,
  input: { email: string | undefined },
): Promise<void> {
  const email = parseEmail(input.email);
  const account = await findAccount(deps.migrator, email);
  if (!account) throw new StaffCommandError(`${email} has no account.`);
  const userId = account.id;

  await deps.migrator.transaction(async (tx) => {
    const [row] = await tx
      .update(platformStaff)
      .set({
        totpSealed: null,
        totpKeyVersion: null,
        totpEnabledAt: null,
        totpLastStep: null,
        updatedBy: null,
        version: sql`${platformStaff.version} + 1`,
      })
      .where(eq(platformStaff.userId, userId))
      .returning({ userId: platformStaff.userId });
    if (!row) throw new StaffCommandError(`${email} is not on the team.`);
    await tx
      .delete(platformStaffRecoveryCodes)
      .where(eq(platformStaffRecoveryCodes.userId, userId));
    const tokens = await tx
      .delete(platformStaffRefreshTokens)
      .where(eq(platformStaffRefreshTokens.userId, userId))
      .returning({ sessionId: platformStaffRefreshTokens.sessionId });
    const challenges = await tx
      .delete(platformStaffChallenges)
      .where(eq(platformStaffChallenges.userId, userId))
      .returning({ sessionId: platformStaffChallenges.sessionId });
    // Only the console's sessions, never the person's ERP sign-ins (staff-sessions.ts)
    const sessionIds = [...new Set([...tokens, ...challenges].map((r) => r.sessionId))];
    if (sessionIds.length > 0) await tx.delete(sessions).where(inArray(sessions.id, sessionIds));
    await platformAudit(tx, {
      action: 'staff.two_step_reset',
      entityType: 'staff',
      entityId: userId,
      actorUserId: null,
    });
  });
}
```

Decision 6: no route adds staff, so a stolen console sign-in can't add a second, hidden account. The command
connects as the migrator, the only role with `INSERT` on `platform_staff`.

- **`addStaff`.** An email that already has an account (most of the team are ERP members) keeps its password. An
  email without one gets a new account through Better Auth (`signUp`, as `omnivo_app`), which needs a name and a
  password. Better Auth signs a new account in at once, and that session is deleted, because nobody uses it. If the
  staff row then fails, the new account is deleted again, so running the command a second time starts clean.
  `onConflictDoNothing` turns "already on the team" into a sentence instead of a unique-key error.
- **A deleted account is refused**, not brought back. Whoever deleted it meant it.
- **`resetStaffTwoStep`** is the way back for the one case the team page can't help: the last super admin lost both
  the phone and the codes. Nobody may reset themselves, and there is no other super admin. The migrator owns every
  table, so it deletes the console's sessions in the same transaction, and only those, never the person's ERP
  sign-ins.
- Every row this command writes to the audit log has `actorUserId: null`. No person was signed in; the server's
  shell history says who ran it.
- `StaffCommandError` marks a mistake the person can fix. The entry file prints its sentence without a stack trace.

```ts
import './env.js';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';

import { createAuth } from '@omnivo/auth';
import { createDb } from '@omnivo/db';
import { z } from 'zod';

import { loadConfig } from './config.js';
import {
  addStaff,
  listStaff,
  resetStaffTwoStep,
  StaffCommandError,
} from './staff/staff-commands.js';

// Step 23b (decision 6): the third entry point of the API's build, beside main.ts and worker.ts:
// `node dist/staff-cli.js <command>` (pnpm --filter @omnivo/api staff <command>, after a build).
// It needs the API's own .env (the password goes through Better Auth) plus MIGRATOR_DATABASE_URL,
// the only role that may add someone to the team.

const USAGE = `Usage:
  staff add --email <email> --role <role> [--name "<full name>"] [--password-stdin]
      Adds someone to the Omnivo team. An email with no account yet needs --name and
      --password-stdin (the password is read from standard input, so it stays out of the
      shell's history).
  staff list
      Lists the team.
  staff reset-two-step --email <email>
      Clears the person's authenticator app and recovery codes, and ends their console
      sign-ins. For a super admin who lost both, with no other super admin to reset them.

Roles: super_admin, catalog_manager, support, finance.`;

// Everything on standard input, without the line end a typed or echoed password ends with. A
// pipe (printf '%s' "$PW" | …) or a typed line followed by Ctrl-D both work
async function readStdin(): Promise<string> {
  return (await text(process.stdin)).replace(/\r?\n$/, '');
}

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      email: { type: 'string' },
      role: { type: 'string' },
      name: { type: 'string' },
      'password-stdin': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  const command = positionals[0];
  if (values.help || command === undefined) {
    console.log(USAGE);
    return command === undefined && !values.help ? 2 : 0;
  }

  const config = loadConfig(process.env);
  const migratorUrl = z.url().safeParse(process.env.MIGRATOR_DATABASE_URL);
  if (!migratorUrl.success) {
    throw new StaffCommandError('Set MIGRATOR_DATABASE_URL: only the migrator may add staff.');
  }
  // One connection each: a command is a few queries, then the process ends
  const migrator = createDb(migratorUrl.data, { max: 1 });
  const appDb = createDb(config.databaseUrl, { max: 1 });
  const auth = createAuth({ db: appDb, ...config.auth });

  try {
    if (command === 'add') {
      const password = values['password-stdin'] ? await readStdin() : undefined;
      const result = await addStaff(
        { migrator, auth },
        { email: values.email, role: values.role, fullName: values.name, password },
      );
      console.log(
        result.createdAccount
          ? 'Added, with a new account. The first sign-in to the console sets up the app.'
          : 'Added. The first sign-in to the console sets up the app.',
      );
      return 0;
    }
    if (command === 'list') {
      for (const member of await listStaff({ migrator })) {
        const twoStep = member.twoStep ? 'two-step on' : 'two-step not set up';
        console.log(`${member.email}\t${member.fullName}\t${member.role}\t${twoStep}`);
      }
      return 0;
    }
    if (command === 'reset-two-step') {
      await resetStaffTwoStep({ migrator }, { email: values.email });
      console.log('Reset. The next sign-in to the console sets up a new app.');
      return 0;
    }
    console.error(`Unknown command: ${command}\n\n${USAGE}`);
    return 2;
  } finally {
    await migrator.$client.end();
    await appDb.$client.end();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // A mistake the person can fix gets its sentence alone; anything else is a bug, with its stack
    console.error(error instanceof StaffCommandError ? error.message : error);
    process.exitCode = 1;
  },
);
```

The API's third entry file, next to `main.ts` and `worker.ts`. `nest build` compiles every file under `src`, so it
needs no build setting of its own: it becomes `dist/staff-cli.js`, in the same Docker image.

- **The password comes from standard input** (`--password-stdin`), never from an option. An option would stay in
  the shell's history and show in `ps` for every user on the server. `text()` from `node:stream/consumers` reads all
  of it and is typed `string`. A `for await` over `process.stdin` would hand out chunks typed `any`. The line end of
  a typed or echoed password is removed.
- It reads the API's own `.env` (`loadConfig`), because the password goes through Better Auth, plus
  `MIGRATOR_DATABASE_URL`. One connection to each database is enough, and both are closed in `finally`, or the
  process would wait for idle connections before it exits.
- Exit codes: 0 done, 1 an error, 2 a wrong command line (the usage text).

```diff
@@ -9,6 +9,7 @@
     "build": "nest build",
     "start": "node dist/main.js",
     "start:worker": "node dist/worker.js",
+    "staff": "node dist/staff-cli.js",
     "typecheck": "tsc --noEmit",
     "test": "vitest run --passWithNoTests --exclude \"**/*.int.spec.ts\"",
     "test:integration": "vitest run --passWithNoTests .int.spec --exclude \"**/*tenant-leak.int.spec.ts\"",
```

On a computer, after `pnpm --filter @omnivo/api build`:

```sh
read -s PW   # type the password; nothing shows
printf '%s' "$PW" | pnpm --filter @omnivo/api staff add \
  --email farhana@omnivosoft.com --role super_admin --name "Farhana Rahman" --password-stdin
pnpm --filter @omnivo/api staff list
```

On the servers it runs in the API's image with the migrator's URL added. 23c writes that into the runbook, with the
admin image (decision 12).

### My decisions in this part

- 47: recovery codes are kept as plain SHA-256 hashes, like the tokens (see "The small pieces").
- 48: the console's port in development is 5174, and `ADMIN_ORIGIN` is kept as an origin.
- 49: `admin_console_off` is a 503; `ErrorStatus` gets 503.
- 50: ended challenges and refresh tokens are deleted at each sign-in, with no scheduled job.
- 51: wrong codes count against the same per-email and per-address limits as wrong passwords, and the limit is
  asked again before every code.
- 52: a staff access token ends with its sign-in (`notAfter`), never up to 15 minutes later.
- 53: `staff_self`, `staff_last_super_admin` and `version_conflict` are 409s; `staff_not_found` is a 404; a wrong code
  or recovery code is a 401, like a wrong password.
- 54: a role change does not sign the person out (the role is read per request); a reset and a removal do.
- 55: the command has three subcommands (`add`, `list`, `reset-two-step`); a new account's password comes from
  standard input; a deleted account is refused.

### Check

```sh
pnpm turbo build --filter='./packages/*'
pnpm --filter @omnivo/auth test
pnpm --filter @omnivo/api typecheck
pnpm --filter @omnivo/api test
pnpm exec eslint apps/api/src/staff apps/api/src/staff-cli.ts packages/auth/src
```

All pass: `@omnivo/auth` has 44 tests (the RFC values among them), the API's 292 unit tests pass, and
`contract.spec.ts` passes again now that every route of part 1 has its endpoint. `pnpm turbo typecheck` passes for
all 16 packages.

A short draft integration test (part 4 writes the real ones) ran the whole path against a real database and Redis:
the command adds a super admin with a new account and a catalog manager with an ERP account; a sign-in from no
origin, and from a shop's origin, is refused; a right password of someone not on the team gets
`invalid_credentials`; the setup refuses a wrong code (`triesLeft: 4`) and takes the right one, with ten recovery
codes; `/admin/me` says `super_admin`; a refresh works once, and the old cookie sent again ends the new one too; the
code used for the setup is refused at the next sign-in, and the next code works; a recovery code works once; the team
page refuses a change to yourself, changes a role, refuses an old version and removes someone, whose ERP sign-in
still works; the audit log lists `staff.added` and `staff.removed`; and five misses (wrong codes and wrong passwords
together) give `429` with `minutes: 15`. 23a's `plans.int.spec.ts`, the grants' leak test and the ERP's
`auth.int.spec.ts` still pass (57 tests in the four files). `node dist/staff-cli.js` prints its usage and exits
with 2.

Broken on purpose, and caught by the draft test: an `acceptCode` that lets the same step in again (the second use of
a code got in), and an origin guard that compares nothing (the shop's origin got a challenge).

<!-- END PART 23b.3 -->

## Part 4: The API's tests

Part 3's sign-in, team page, audit log and command are tested end to end: Postgres 17 and Redis in containers, every
migration (0092 and 0093 too) and the real app. One helper file and two new test files run in
`pnpm test:integration`; 23a's grants test, which runs in `pnpm test:tenant-leak`, gets the three new tables. No
source file changes in this part.

### The console's side, for the tests

```ts
import { setTimeout as sleep } from 'node:timers/promises';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { base32Decode, hotp, totpStep } from '@omnivo/auth';
import {
  authSessionSchema,
  type StaffSignInResult,
  staffSignInResultSchema,
  staffTwoStepSetupResultSchema,
  TWO_STEP_CODE_DIGITS,
  TWO_STEP_PERIOD_SECONDS,
} from '@omnivo/contracts';
import { expect } from 'vitest';

import { TEST_ADMIN_ORIGIN } from './app.js';

// Step 23b: the Admin console's side of the staff sign-in, for the API's tests. The console sends
// these requests from a browser; here they are app.inject calls with the console's Origin.

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

export const STAFF_COOKIE = 'omnivo_admin_rt';

export function staffCookieOf(response: InjectResponse): string {
  const cookie = response.cookies.find((c) => c.name === STAFF_COOKIE);
  if (!cookie) {
    throw new Error(`no ${STAFF_COOKIE} cookie in ${String(response.statusCode)} ${response.body}`);
  }
  return cookie.value;
}

// An authenticator app on a phone. The API accepts each 30-second step once (totp_last_step), and
// a code of the step before or after the server's own, so a test that signs one person in twice
// within the same 30 seconds needs the next step's code. `code()` hands out each step once, newest
// last, and waits for the clock when it would have to go two steps ahead
export class TestAuthenticator {
  private readonly key: Buffer;
  private lastStep = -1;

  constructor(readonly secret: string) {
    const key = base32Decode(secret);
    if (!key) throw new Error(`Not a Base32 secret: ${secret}`);
    this.key = key;
  }

  async code(): Promise<string> {
    let now = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS);
    // Never the step before the server's: the clock may move on between here and the server's
    // check, and two steps back is outside the window. The next step is safe for the same reason
    while (this.lastStep + 1 > now + 1) {
      await sleep(1_000);
      now = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS);
    }
    const step = Math.max(now, this.lastStep + 1);
    this.lastStep = step;
    return hotp(this.key, step, TWO_STEP_CODE_DIGITS);
  }

  // A code the server refuses: five steps (2.5 minutes) ahead is far outside its window. It may
  // still equal a right one by chance, one time in about 300,000
  wrongCode(): string {
    const step = totpStep(Date.now(), TWO_STEP_PERIOD_SECONDS) + 5;
    return hotp(this.key, step, TWO_STEP_CODE_DIGITS);
  }
}

export interface StaffSignedIn {
  accessToken: string;
  // The refresh cookie's value
  cookie: string;
}

// The console's requests from one address. The sign-in limits count per address too (20 misses
// in 15 minutes), so each group of tests uses its own: light-my-request takes remoteAddress as
// the socket's address, which is what the API reads with no proxy in front (trustProxy off)
export class StaffConsole {
  constructor(
    private readonly app: NestFastifyApplication,
    readonly address: string,
  ) {}

  // A POST as the console's page sends it. origin null = no Origin header at all
  post(
    url: string,
    {
      body,
      cookie,
      origin = TEST_ADMIN_ORIGIN,
    }: { body?: object; cookie?: string; origin?: string | null } = {},
  ): Promise<InjectResponse> {
    return this.app.inject({
      method: 'POST',
      url,
      remoteAddress: this.address,
      headers: origin === null ? {} : { origin },
      ...(cookie !== undefined && { cookies: { [STAFF_COOKIE]: cookie } }),
      ...(body !== undefined && { payload: body }),
    });
  }

  // The password step, which must work (200)
  async signIn(email: string, password: string): Promise<StaffSignInResult> {
    const response = await this.post('/staff-auth/sign-in', { body: { email, password } });
    expect(response.statusCode, response.body).toBe(200);
    return staffSignInResultSchema.parse(response.json());
  }

  // A whole sign-in. Without an authenticator the person has none yet: the API asks for the
  // setup, and the new app (with its recovery codes) comes back to the test
  async signInFully(
    email: string,
    password: string,
    authenticator?: TestAuthenticator,
  ): Promise<{
    signedIn: StaffSignedIn;
    authenticator: TestAuthenticator;
    recoveryCodes: string[];
  }> {
    const result = await this.signIn(email, password);
    if (result.step === 'setup') {
      if (authenticator) throw new Error(`${email} has an app, but the API asked for a setup`);
      const app = new TestAuthenticator(result.secret);
      const response = await this.post('/staff-auth/two-step/setup', {
        body: { challenge: result.challenge, code: await app.code() },
      });
      expect(response.statusCode, response.body).toBe(200);
      const body = staffTwoStepSetupResultSchema.parse(response.json());
      return {
        signedIn: { accessToken: body.session.accessToken, cookie: staffCookieOf(response) },
        authenticator: app,
        recoveryCodes: body.recoveryCodes,
      };
    }
    if (!authenticator) throw new Error(`${email} has an app the test does not know`);
    const response = await this.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: result.challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(200);
    return {
      signedIn: {
        accessToken: authSessionSchema.parse(response.json()).accessToken,
        cookie: staffCookieOf(response),
      },
      authenticator,
      recoveryCodes: [],
    };
  }
}
```

Both test files sign people in the way the console will, so the steps live in one place.

- **`TestAuthenticator`** is the phone. It makes the six-digit codes from the secret with the API's own `hotp` and
  `totpStep`, so a test and the server can never disagree about how a code is made. The hard part is that the API
  takes each 30-second step only once (`totp_last_step`), and only a code of the server's step or the one before or
  after it. A test that signs one person in twice within 30 seconds would send the same code twice and be refused.
  So `code()` hands out each step once: the current step first, then the next one. It never hands out the step
  *before* the current one: the clock may move on between the test and the server's check, and two steps back is
  outside the window, so that code would fail at random. When a third code is needed inside one step, `code()` waits
  for the clock instead of guessing. A test that asks for three codes in a row is therefore slow (up to 30 seconds),
  which is how part 4 found one (see "Check").
- **`wrongCode()`** is a code five steps (2.5 minutes) ahead. It is a real code of that secret, made the same way as
  the right one, and it is refused only because it is far outside the window. So a wrong-code test also shows that
  the window is closed: a server that accepted any code of the secret, at any time, would let it in. A fixed string
  like `000000` would not show that. Either way a wrong code can match a right one by chance, about one time in
  300,000.
- **`StaffConsole`** sends the console's requests from one address. The sign-in limits count misses per address as
  well as per email (20 in 15 minutes), and every `app.inject` comes from `127.0.0.1` unless told otherwise. If all
  tests shared that address, the twentieth wrong code anywhere in the file would stop every later sign-in. So each
  group of tests makes its own `StaffConsole` with its own address. light-my-request takes `remoteAddress` as the
  socket's address, and that is what the API reads when no proxy is trusted (the tests run with `trustProxy` off).
- `post()` sends the console's `Origin` unless a test passes another, or `null` for none at all: the origin guard
  treats a missing header as refused, so "no header" must be a case of its own, not an empty string.
- The cookie goes in light-my-request's `cookies` option, not a hand-written `cookie` header, so a value with a `=`
  or a `;` can never break the header.
- `signInFully()` does both steps. Without an authenticator it expects the setup and returns the new phone and the
  ten recovery codes. With one it expects the code step. A mismatch throws at once, with the email in the message: a
  test that thinks a person has an app when the API thinks not has a bug in the test, and should say so plainly.
- `expect(response.statusCode, response.body)` everywhere: a failing test prints what the API answered, not only
  "expected 200, got 401".

### The sign-in

```ts
import { createHash } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  authSessionSchema,
  type Problem,
  problemSchema,
  STAFF_CHALLENGE_MINUTES,
  STAFF_SESSION_HOURS,
  staffMeSchema,
  type StaffRole,
  staffTwoStepSetupResultSchema,
} from '@omnivo/contracts';
import { createDb, type Db } from '@omnivo/db';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, refreshCookieOf, signUp } from '../testing/http.js';
import { STAFF_COOKIE, StaffConsole, staffCookieOf, TestAuthenticator } from '../testing/staff.js';
import { addStaff } from './staff-commands.js';

// Step 23b: the Admin console's sign-in end to end (decisions 2–5), against a real database
// (0092 and 0093) and a real Redis (the limits). Each describe signs in its own people from its
// own address: the limits count misses per email and per address across the whole file, so a
// group that shared either would stop the next group's sign-ins.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser, to look at rows no route shows (a challenge's tries, a session) and to move a
// row's time back, which no route does
let sql: postgres.Sql;
// The server's command adds the team (no route does), as the migrator, like staff-cli.ts
let migrator: Db;

const PASSWORD = 'correct horse battery';

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function problemOf(response: InjectResponse): Problem {
  return problemSchema.parse(response.json());
}

// A new account on the team, made by the command: no workspace, only the console
async function addToTeam(email: string, role: StaffRole = 'catalog_manager'): Promise<string> {
  const { userId } = await addStaff(
    { migrator, auth: app.get<Auth>(AUTH) },
    { email, role, fullName: 'Nusrat Jahan', password: PASSWORD },
  );
  return userId;
}

async function challengeOf(
  userId: string,
): Promise<{ sessionId: string; kind: string; tries: number; secretSealed: Buffer | null }[]> {
  return sql`
    SELECT session_id AS "sessionId", kind, tries, secret_sealed AS "secretSealed"
    FROM platform_staff_challenges WHERE user_id = ${userId}`;
}

async function refreshRowsOf(
  userId: string,
): Promise<{ sessionId: string; expiresAt: Date; usedAt: Date | null; tokenHash: string }[]> {
  return sql`
    SELECT session_id AS "sessionId", expires_at AS "expiresAt", used_at AS "usedAt",
           token_hash AS "tokenHash"
    FROM platform_staff_refresh_tokens WHERE user_id = ${userId} ORDER BY created_at`;
}

async function sessionExists(sessionId: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM sessions WHERE id = ${sessionId}`;
  return rows.length > 0;
}

async function onlyChallengeOf(userId: string) {
  const rows = await challengeOf(userId);
  expect(rows).toHaveLength(1);
  const [row] = rows;
  if (!row) throw new Error(`No challenge for ${userId}`);
  return row;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  const url = new URL(pg.superuserUrl);
  url.username = 'omnivo_migrator';
  url.password = 'migrator_dev_password';
  migrator = createDb(url.toString(), { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await migrator.$client.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may call the sign-in', () => {
  // Made in the test, not here: the app exists only once beforeAll ran
  const admin = () => new StaffConsole(app, '10.23.1.1');

  it('answers only the console’s own page', async () => {
    await addToTeam('origin@omnivo.test');
    const body = { email: 'origin@omnivo.test', password: PASSWORD };
    // No Origin at all (curl, a script) and the address of a shop, which is the same site
    for (const origin of [null, 'http://sunan.localhost:4321', 'http://localhost:5173']) {
      const response = await admin().post('/staff-auth/sign-in', { body, origin });
      expect(response.statusCode, `${String(origin)}: ${response.body}`).toBe(403);
      expect(problemOf(response).code).toBe('staff_origin_refused');
    }
    // The refresh and the sign-out too: they carry the cookie, which is what a shop's script
    // would be after
    for (const url of ['/staff-auth/refresh', '/staff-auth/sign-out']) {
      const response = await admin().post(url, { cookie: 'anything', origin: null });
      expect(problemOf(response).code, url).toBe('staff_origin_refused');
    }
    // The refusals were not sign-in tries: the right password still works at once
    expect((await admin().signIn('origin@omnivo.test', PASSWORD)).step).toBe('setup');
  });

  it('is off on a server without ADMIN_ORIGIN or CREDENTIALS_KEY', async () => {
    const config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
    for (const admin of [
      { ...config.admin, origin: null },
      { ...config.admin, credentialsKey: null },
    ]) {
      const off = await createTestApp({ ...config, admin });
      try {
        const response = await new StaffConsole(off, '10.23.1.2').post('/staff-auth/sign-in', {
          body: { email: 'origin@omnivo.test', password: PASSWORD },
        });
        expect(response.statusCode, response.body).toBe(503);
        expect(problemOf(response).code).toBe('admin_console_off');
      } finally {
        await off.close();
      }
    }
  });

  it('gives a member who is not on the team the answer of a wrong password', async () => {
    await signUp(app, {
      companyName: 'Karim Traders',
      workspaceSlug: 'karim',
      fullName: 'Karim Uddin',
      email: 'karim@karim.test',
      password: PASSWORD,
    });
    const [user] = await sql<
      { id: string }[]
    >`SELECT id FROM users WHERE email = 'karim@karim.test'`;
    if (!user) throw new Error('No Karim');
    const sessions = async () =>
      (await sql`SELECT 1 FROM sessions WHERE user_id = ${user.id}`).length;
    const before = await sessions();

    const right = await admin().post('/staff-auth/sign-in', {
      body: { email: 'karim@karim.test', password: PASSWORD },
    });
    const wrong = await admin().post('/staff-auth/sign-in', {
      body: { email: 'karim@karim.test', password: 'not his password' },
    });
    // The same status, code and words: the console never says an ERP password was right
    expect(right.statusCode, right.body).toBe(401);
    const shape = ({ status, code, title, detail }: Problem) => ({ status, code, title, detail });
    expect(shape(problemOf(right))).toEqual(shape(problemOf(wrong)));
    expect(problemOf(right).code).toBe('invalid_credentials');
    // Better Auth made a session for the right password; nothing may use it, so it is gone
    expect(await sessions()).toBe(before);
  });
});

describe('setting up the app', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.2.1');
  });
  let userId = '';
  let challenge = '';
  let secret = '';
  let firstCode = '';
  let authenticator: TestAuthenticator;

  it('asks a new member for the app, with a secret that is sealed in the database', async () => {
    userId = await addToTeam('setup@omnivo.test');
    const response = await admin.post('/staff-auth/sign-in', {
      body: { email: 'setup@omnivo.test', password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const result = await admin.signIn('setup@omnivo.test', PASSWORD);
    if (result.step !== 'setup') throw new Error('Expected the setup');
    // 20 random bytes, Base32: what every authenticator app takes
    expect(result.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(result.otpauthUri).toContain(`secret=${result.secret}`);
    expect(result.otpauthUri).toContain('issuer=Omnivo%20Admin');
    const minutes = (Date.parse(result.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(STAFF_CHALLENGE_MINUTES - 1);
    expect(minutes).toBeLessThanOrEqual(STAFF_CHALLENGE_MINUTES);

    // The second sign-in replaced the first one's challenge: one challenge, the newer one
    const row = await onlyChallengeOf(userId);
    expect(row.kind).toBe('setup');
    // Sealed, never the secret itself: a copy of the database does not give the codes
    expect(row.secretSealed).not.toBeNull();
    expect(row.secretSealed?.includes(Buffer.from(result.secret))).toBe(false);
    challenge = result.challenge;
    secret = result.secret;
    authenticator = new TestAuthenticator(secret);
  });

  it('ends the older challenge and its session when the person signs in again', async () => {
    const older = await onlyChallengeOf(userId);
    const newer = await admin.signIn('setup@omnivo.test', PASSWORD);
    if (newer.step !== 'setup') throw new Error('Expected the setup');
    expect(await sessionExists(older.sessionId)).toBe(false);
    // The older challenge's QR code no longer sets anything up
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    challenge = newer.challenge;
    secret = newer.secret;
    authenticator = new TestAuthenticator(secret);
  });

  it('refuses a setup sent to the code route, without spending a try', async () => {
    const response = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: '123456' },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
  });

  it('counts a wrong first code', async () => {
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: authenticator.wrongCode() },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response)).toMatchObject({
      code: 'two_step_code_wrong',
      params: { triesLeft: 4 },
    });
    expect((await onlyChallengeOf(userId)).tries).toBe(1);
  });

  it('turns two-step on with the first right code and signs the person in', async () => {
    const [before] = await sql<{ version: number }[]>`
      SELECT version FROM platform_staff WHERE user_id = ${userId}`;
    firstCode = await authenticator.code();
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: firstCode },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = staffTwoStepSetupResultSchema.parse(response.json());

    // Ten codes on paper, shown once, kept only as hashes of their 12 characters
    expect(body.recoveryCodes).toHaveLength(10);
    for (const code of body.recoveryCodes)
      expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const hashes = await sql<{ codeHash: string }[]>`
      SELECT code_hash AS "codeHash" FROM platform_staff_recovery_codes WHERE user_id = ${userId}`;
    const expected = body.recoveryCodes.map((code) =>
      createHash('sha256').update(code.replaceAll('-', '')).digest('hex'),
    );
    expect(hashes.map((row) => row.codeHash).sort()).toEqual(expected.sort());

    // The cookie: httpOnly, Strict, only for /staff-auth, ending with the sign-in
    const cookie = response.cookies.find((c) => c.name === STAFF_COOKIE);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/staff-auth' });
    const [refresh] = await refreshRowsOf(userId);
    if (!refresh || !cookie?.expires) throw new Error('No refresh row or cookie end');
    const hours = (refresh.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(STAFF_SESSION_HOURS - 0.1);
    expect(hours).toBeLessThanOrEqual(STAFF_SESSION_HOURS);
    expect(Math.abs(cookie.expires.getTime() - refresh.expiresAt.getTime())).toBeLessThan(1_000);
    // The cookie keeps only a hash in the database
    expect(refresh.tokenHash).toBe(createHash('sha256').update(cookie.value).digest('hex'));
    expect(Date.parse(body.session.accessTokenExpiresAt)).toBeLessThanOrEqual(
      refresh.expiresAt.getTime(),
    );

    // The challenge is spent; the person's row has the app, one version newer
    expect(await challengeOf(userId)).toEqual([]);
    const [after] = await sql<{ version: number; enabled: Date | null; signedIn: Date | null }[]>`
      SELECT version, totp_enabled_at AS enabled, last_signed_in_at AS "signedIn"
      FROM platform_staff WHERE user_id = ${userId}`;
    expect(after?.version).toBe((before?.version ?? 0) + 1);
    expect(after?.enabled).not.toBeNull();
    expect(after?.signedIn).not.toBeNull();
    const actions = await sql<{ action: string; actor: string | null }[]>`
      SELECT action, actor_user_id AS actor FROM platform_audit_logs
      WHERE entity_id = ${userId} ORDER BY created_at`;
    // Not by their order: the last two share one transaction, and so one created_at
    expect(actions).toHaveLength(3);
    expect(actions).toEqual(
      expect.arrayContaining([
        { action: 'staff.added', actor: null },
        { action: 'staff.two_step_enabled', actor: userId },
        { action: 'staff.signed_in', actor: userId },
      ]),
    );

    // /admin/me says who it is and when this sign-in ends
    const me = await app.inject({
      method: 'GET',
      url: '/admin/me',
      headers: bearer(body.session.accessToken),
    });
    expect(me.statusCode, me.body).toBe(200);
    expect(staffMeSchema.parse(me.json())).toMatchObject({
      user: { id: userId, email: 'setup@omnivo.test' },
      role: 'catalog_manager',
      recoveryCodesLeft: 10,
      sessionExpiresAt: refresh.expiresAt.toISOString(),
    });
  });

  it('asks for a code at the next sign-in, and never takes the same code twice', async () => {
    const next = await admin.signIn('setup@omnivo.test', PASSWORD);
    expect(next.step).toBe('code');
    const used = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code: firstCode },
    });
    expect(used.statusCode, used.body).toBe(401);
    expect(problemOf(used)).toMatchObject({
      code: 'two_step_code_wrong',
      params: { triesLeft: 4 },
    });
    const ok = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code: await authenticator.code() },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    authSessionSchema.parse(ok.json());
  });
});

describe('codes and recovery codes', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.3.1');
  });
  let userId = '';
  let authenticator: TestAuthenticator;
  let recoveryCodes: string[] = [];

  it('refuses a code sent to the setup route, without spending a try', async () => {
    userId = await addToTeam('codes@omnivo.test');
    ({ authenticator, recoveryCodes } = await admin.signInFully('codes@omnivo.test', PASSWORD));
    const next = await admin.signIn('codes@omnivo.test', PASSWORD);
    // One code for both requests: the refusal comes before the code is looked at, so the code is
    // not used up (and a third code inside 30 seconds would make the helper wait for the clock)
    const code = await authenticator.code();
    const refused = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge: next.challenge, code },
    });
    expect(refused.statusCode, refused.body).toBe(401);
    expect(problemOf(refused).code).toBe('staff_challenge_ended');
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
    // The same challenge and the same code still work where they belong
    const ok = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge: next.challenge, code },
    });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('takes a recovery code once, typed in any case and with its dashes', async () => {
    const code = (recoveryCodes[3] ?? '').toLowerCase();
    const first = await admin.signIn('codes@omnivo.test', PASSWORD);
    const used = await admin.post('/staff-auth/two-step', {
      body: { method: 'recovery', challenge: first.challenge, code },
    });
    expect(used.statusCode, used.body).toBe(200);
    const access = authSessionSchema.parse(used.json()).accessToken;
    const me = await app.inject({ method: 'GET', url: '/admin/me', headers: bearer(access) });
    expect(staffMeSchema.parse(me.json()).recoveryCodesLeft).toBe(9);
    const [audit] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM platform_audit_logs
      WHERE entity_id = ${userId} AND action = 'staff.recovery_code_used'`;
    expect(audit?.n).toBe(1);

    // The same code again, without its dashes this time: used up
    const second = await admin.signIn('codes@omnivo.test', PASSWORD);
    const again = await admin.post('/staff-auth/two-step', {
      body: { method: 'recovery', challenge: second.challenge, code: code.replaceAll('-', '') },
    });
    expect(again.statusCode, again.body).toBe(401);
    expect(problemOf(again)).toMatchObject({
      code: 'recovery_code_wrong',
      params: { triesLeft: 4 },
    });
  });
});

describe('the limits', () => {
  it('end a challenge at the fifth wrong code, and then stop the email', async () => {
    const userId = await addToTeam('guess@omnivo.test');
    const admin = new StaffConsole(app, '10.23.4.1');
    const { authenticator } = await admin.signInFully('guess@omnivo.test', PASSWORD);
    const { challenge } = await admin.signIn('guess@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    for (const triesLeft of [4, 3, 2, 1, 0]) {
      const response = await admin.post('/staff-auth/two-step', {
        body: { method: 'code', challenge, code: authenticator.wrongCode() },
      });
      expect(problemOf(response)).toMatchObject({
        code: 'two_step_code_wrong',
        params: { triesLeft },
      });
    }
    // The last try deleted the challenge and its session: even the right code is too late
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
    const late = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(problemOf(late).code).toBe('staff_challenge_ended');

    // Five misses for this email: the right password waits now, from any address
    for (const address of ['10.23.4.1', '10.23.4.2']) {
      const response = await new StaffConsole(app, address).post('/staff-auth/sign-in', {
        body: { email: 'guess@omnivo.test', password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(429);
      expect(problemOf(response)).toMatchObject({
        code: 'staff_sign_in_too_many',
        params: { minutes: 15 },
      });
    }
  });

  it('are asked before every code, not only before the password', async () => {
    const userId = await addToTeam('slow@omnivo.test');
    const here = new StaffConsole(app, '10.23.4.3');
    const { authenticator } = await here.signInFully('slow@omnivo.test', PASSWORD);
    const { challenge } = await here.signIn('slow@omnivo.test', PASSWORD);
    // Someone else guesses the password from another address meanwhile
    const there = new StaffConsole(app, '10.23.4.4');
    for (let i = 0; i < 5; i += 1) {
      const response = await there.post('/staff-auth/sign-in', {
        body: { email: 'slow@omnivo.test', password: `guess ${String(i)}` },
      });
      expect(response.statusCode).toBe(401);
    }
    const response = await here.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(response.statusCode, response.body).toBe(429);
    // Refused before the code was looked at: no try spent, the challenge waits
    expect((await onlyChallengeOf(userId)).tries).toBe(0);
  });

  it('stop one address, counted by its /64, after 20 misses on any accounts', async () => {
    await addToTeam('busy@omnivo.test');
    for (let i = 1; i <= 20; i += 1) {
      // Twenty addresses of one IPv6 network, and twenty emails nobody has
      const response = await new StaffConsole(app, `2001:db8:23:1::${i.toString(16)}`).post(
        '/staff-auth/sign-in',
        { body: { email: `nobody${String(i)}@omnivo.test`, password: PASSWORD } },
      );
      expect(response.statusCode).toBe(401);
    }
    const sameNetwork = await new StaffConsole(app, '2001:db8:23:1::ff').post(
      '/staff-auth/sign-in',
      { body: { email: 'busy@omnivo.test', password: PASSWORD } },
    );
    expect(sameNetwork.statusCode, sameNetwork.body).toBe(429);
    // The account itself is fine: from another network the same sign-in goes on
    const elsewhere = await new StaffConsole(app, '2001:db8:23:2::1').signIn(
      'busy@omnivo.test',
      PASSWORD,
    );
    expect(elsewhere.step).toBe('setup');
  });
});

describe('between the two steps', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.5.1');
  });

  it('ends a challenge after five minutes', async () => {
    const userId = await addToTeam('late@omnivo.test');
    const { challenge } = await admin.signIn('late@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    // Both times back, so the table's check (at most 5 minutes after created_at) still holds
    await sql`
      UPDATE platform_staff_challenges
      SET created_at = created_at - interval '10 minutes',
          expires_at = expires_at - interval '10 minutes'
      WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/two-step/setup', {
      body: { challenge, code: '123456' },
    });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
  });

  it('ends a challenge of someone taken off the team meanwhile', async () => {
    const userId = await addToTeam('leaver@omnivo.test');
    const { authenticator } = await admin.signInFully('leaver@omnivo.test', PASSWORD);
    const { challenge } = await admin.signIn('leaver@omnivo.test', PASSWORD);
    const { sessionId } = await onlyChallengeOf(userId);
    // As the server's own fix would: the challenge hangs on users, so it stays behind
    await sql`DELETE FROM platform_staff WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/two-step', {
      body: { method: 'code', challenge, code: await authenticator.code() },
    });
    expect(problemOf(response).code).toBe('staff_challenge_ended');
    expect(await challengeOf(userId)).toEqual([]);
    expect(await sessionExists(sessionId)).toBe(false);
  });
});

describe('refresh and sign-out', () => {
  let admin: StaffConsole;
  beforeAll(() => {
    admin = new StaffConsole(app, '10.23.6.1');
  });

  it('renews the token, never the sign-in’s end, and a copied cookie ends it all', async () => {
    const userId = await addToTeam('refresh@omnivo.test');
    const { signedIn } = await admin.signInFully('refresh@omnivo.test', PASSWORD);
    const [first] = await refreshRowsOf(userId);
    if (!first) throw new Error('No refresh row');

    const renewed = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(renewed.statusCode, renewed.body).toBe(200);
    expect(renewed.headers['cache-control']).toBe('no-store');
    authSessionSchema.parse(renewed.json());
    const next = staffCookieOf(renewed);
    expect(next).not.toBe(signedIn.cookie);
    const rows = await refreshRowsOf(userId);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.usedAt).not.toBeNull();
    // The new row ends when the first did: twelve hours after the code, however often it renews
    expect(rows[1]?.expiresAt.toISOString()).toBe(first.expiresAt.toISOString());

    // The first cookie again: someone kept a copy. Both copies stop, and the cookie is cleared
    const copied = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(copied.statusCode, copied.body).toBe(401);
    expect(problemOf(copied).code).toBe('session_ended');
    expect(copied.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(first.sessionId)).toBe(false);
    const dead = await admin.post('/staff-auth/refresh', { cookie: next });
    expect(problemOf(dead).code).toBe('session_ended');

    const none = await admin.post('/staff-auth/refresh');
    expect(none.statusCode, none.body).toBe(401);
    expect(problemOf(none).code).toBe('session_ended');
  });

  it('never gives an access token that outlives the sign-in', async () => {
    const userId = await addToTeam('ending@omnivo.test');
    const { signedIn } = await admin.signInFully('ending@omnivo.test', PASSWORD);
    // The sign-in's last two minutes, as if the code was typed 11 h 58 min ago. The access
    // token lives longer than that (15 minutes), so the end must cut it
    await sql`
      UPDATE platform_staff_refresh_tokens SET expires_at = now() + interval '2 minutes'
      WHERE user_id = ${userId}`;
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    const renewed = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(renewed.statusCode, renewed.body).toBe(200);
    const session = authSessionSchema.parse(renewed.json());
    expect(Date.parse(session.accessTokenExpiresAt)).toBeLessThanOrEqual(row.expiresAt.getTime());
    const cookie = renewed.cookies.find((c) => c.name === STAFF_COOKIE);
    if (!cookie?.expires) throw new Error('No cookie end');
    expect(Math.abs(cookie.expires.getTime() - row.expiresAt.getTime())).toBeLessThan(1_000);
  });

  it('signs out of the console only, and is quiet about a cookie that renews nothing', async () => {
    // A workspace owner on the team: the ERP sign-in and the console's are two sign-ins
    const erp = await signUp(app, {
      companyName: 'Rahman Garments',
      workspaceSlug: 'rahman',
      fullName: 'Farhana Rahman',
      email: 'farhana@rahman.test',
      password: PASSWORD,
    });
    const userId = await addStaff(
      { migrator, auth: app.get<Auth>(AUTH) },
      {
        email: 'farhana@rahman.test',
        role: 'finance',
        fullName: undefined,
        password: undefined,
      },
    ).then((added) => added.userId);
    const { signedIn } = await admin.signInFully('farhana@rahman.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');

    const out = await admin.post('/staff-auth/sign-out', { cookie: signedIn.cookie });
    expect(out.statusCode, out.body).toBe(204);
    expect(out.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
    const after = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(problemOf(after).code).toBe('session_ended');

    // The ERP sign-in goes on
    const erpRefresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { omnivo_rt: erp.refreshToken },
    });
    expect(erpRefresh.statusCode, erpRefresh.body).toBe(200);
    refreshCookieOf(erpRefresh);

    // Twice, and with no cookie at all: still "signed out"
    for (const again of [
      await admin.post('/staff-auth/sign-out', { cookie: signedIn.cookie }),
      await admin.post('/staff-auth/sign-out'),
    ]) {
      expect(again.statusCode, again.body).toBe(204);
    }
  });

  it('ends the sign-in of someone taken off the team at the next refresh', async () => {
    const userId = await addToTeam('gone@omnivo.test');
    const { signedIn } = await admin.signInFully('gone@omnivo.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    await sql`DELETE FROM platform_staff WHERE user_id = ${userId}`;
    const response = await admin.post('/staff-auth/refresh', { cookie: signedIn.cookie });
    expect(response.statusCode, response.body).toBe(401);
    expect(problemOf(response).code).toBe('session_ended');
    expect(response.cookies.find((c) => c.name === STAFF_COOKIE)?.value).toBe('');
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
  });

  it('sweeps everyone’s ended sign-ins at the next sign-in', async () => {
    const userId = await addToTeam('old@omnivo.test');
    await admin.signInFully('old@omnivo.test', PASSWORD);
    const [row] = await refreshRowsOf(userId);
    if (!row) throw new Error('No refresh row');
    // Signed in 13 hours ago: ended an hour ago, and nobody signed out
    await sql`
      UPDATE platform_staff_refresh_tokens
      SET created_at = now() - interval '13 hours', expires_at = now() - interval '1 hour'
      WHERE user_id = ${userId}`;
    await addToTeam('new@omnivo.test');
    await admin.signIn('new@omnivo.test', PASSWORD);
    expect(await refreshRowsOf(userId)).toEqual([]);
    expect(await sessionExists(row.sessionId)).toBe(false);
  });
});
```

The file starts its own Postgres, Redis and app. `sql` is the superuser, for what no route shows or does: reading a
challenge's tries, checking that a Better Auth session is gone, and moving a row's time back. `migrator` connects as
`omnivo_migrator`, the role the command uses on the server, because no route adds staff. `addToTeam()` adds a new
account with the command itself, so every person in this file got onto the team the only way a real person can.

Each `describe` uses its own people and its own address (`10.23.N.1`), for the reason given above. The groups inside
a `describe` run in order and build on each other; the groups do not depend on each other.

**Who may call the sign-in.**

- No `Origin`, a shop's address and the ERP's own address (`localhost:5173`) are all 403 `staff_origin_refused`, on
  the sign-in and on the two cookie routes. The ERP's address is in the list on purpose: it is in the CORS list too,
  so a guard that checked "an origin the API knows" instead of "the console's origin" would let it through.
- After all those refusals the right password still works at once. The guard runs before the limits, so a refused
  origin never counts as a miss; otherwise a shop's script could lock a staff member out by sending requests.
- "Is off" builds two more apps from the same config, one without `ADMIN_ORIGIN` and one without `CREDENTIALS_KEY`.
  Both answer 503 `admin_console_off`. The config is copied with a spread (`{ ...config, admin }`), so the test needs
  no second `.env` and no cast. Each app is closed in a `finally`, so a failing check does not leave it running.
- Karim is a workspace owner with no staff row. His right password and a wrong one get the same status, code, title
  and detail (only the `requestId` differs, so the test compares those four fields). The sessions count before and
  after proves the extra step: Better Auth made a session for the right password, and the API deleted it.

**Setting up the app.**

- The first sign-in is called twice on purpose: once to read the `Cache-Control: no-store` header, then through the
  helper. The second replaces the first one's challenge, which the next test relies on.
- The secret must be 32 Base32 characters (20 bytes, what every authenticator app takes), and the `otpauth://` link
  must carry it and the issuer "Omnivo Admin". The challenge's `secret_sealed` must not contain the secret's text:
  that is the check that it is sealed, not just stored.
- A second sign-in ends the first: the older challenge and its Better Auth session are gone, and its QR code no
  longer sets anything up. Without this, a person who opened the console in two tabs would have two sets of five
  tries.
- A setup challenge sent to `/two-step` is `staff_challenge_ended` and leaves `tries` at 0. A bug in the console is
  not a guess, so it must not cost the person a try.
- A wrong first code: `triesLeft: 4`, and the row says 1.
- The right code: ten recovery codes in the `XXXX-XXXX-XXXX` shape, and the database holds exactly the SHA-256 of
  each code's 12 characters, never the codes (mine 47). The cookie is `httpOnly`, `SameSite=Strict`, for
  `/staff-auth` only, and ends when the refresh row ends (to the second: a cookie's end has no milliseconds). The
  refresh row holds the hash of the cookie, not the cookie. The access token ends no later than the sign-in.
- The person's row is one version newer (the setup changed their account) and has `totp_enabled_at` and
  `last_signed_in_at`. The audit log has `staff.added` with no actor (the command), then `two_step_enabled` and
  `signed_in` by the person. The test does not check their order: both are written in one transaction, so they have
  the same `created_at`, and their order would be a coin toss.
- `/admin/me` says who it is, the role, 10 codes left, and `sessionExpiresAt` equal to the refresh row's end.
- The next sign-in asks for a code. The code typed at the setup is refused (`triesLeft: 4`), even though it may still
  be inside the 30-second window: the setup wrote its step as the last one used. The next code works.

**Codes and recovery codes.**

- A code challenge sent to the setup route is refused without a try. The test then sends the *same* code to the
  right route, and it works: the refusal came before the code was looked at, so the code was not used up.
- A recovery code typed in lower case with its dashes works, `/admin/me` then says 9 left, and the log has one
  `staff.recovery_code_used`. The same code again, without dashes this time, is `recovery_code_wrong`: the API
  normalises both spellings to the same 12 characters, so neither spelling gets a second use.

**The limits.**

- Five wrong codes count down `triesLeft` 4, 3, 2, 1, 0. The last one deletes the challenge and its session, so even
  the right code is too late (`staff_challenge_ended`). Those five wrong codes were five misses for this email, so
  the right password now gets 429 with `minutes: 15`, from this address and from another: the email's count is what
  stops it.
- "Asked before every code": the person has a challenge open from one address while someone guesses the password
  five times from another. The right code from the first address is now 429, and the challenge's `tries` is still 0:
  the limit is checked before the code is looked at, so a guesser over the limit learns nothing from a code either.
- The address limit: 20 misses from 20 addresses of one IPv6 /64 network, each for an email nobody has. A staff
  member's right password from a 21st address of the same network is 429. From another network the same sign-in
  goes on, which shows the account itself was never counted. The emails nobody has prove that a miss on an unknown
  email counts too; Better Auth's "User not found" warnings in the test output come from these 20 requests.

**Between the two steps.**

- A challenge after five minutes. The test moves `created_at` and `expires_at` back together, because the table's
  check says a challenge ends at most five minutes after it was made: moving only `expires_at` back would pass, but
  moving only `created_at` would break the check. The answer is `staff_challenge_ended`, and the row and its session
  are gone.
- Someone taken off the team between the two steps. The superuser deletes the staff row; the challenge stays,
  because it hangs on `users`, not on `platform_staff`. The next code is refused and the challenge and its session
  are deleted.

**Refresh and sign-out.**

- A refresh gives a new cookie. The old row is marked used, and the new row ends exactly when the first did: twelve
  hours after the code, however often the console refreshes. This is the test the table's comment points to (0092: a
  bug that renewed the end on every refresh would pass the table's check for the first 12 hours).
- The first cookie sent again is a copy someone kept. The answer is 401 `session_ended` with the cookie cleared
  (`value: ''`), every refresh row of that sign-in is gone, its Better Auth session is gone, and the newer cookie is
  dead too. No cookie at all is the same 401.
- "Never outlives the sign-in": the test moves the sign-in's end to two minutes from now, as if the code was typed 11
  hours 58 minutes ago. The access token normally lives 15 minutes, so the new one must be cut to the sign-in's end
  (mine 52), and the cookie's end must match.
- Farhana is a workspace owner who joins the team with her own password (`fullName` and `password` left out). Signing
  out of the console clears its cookie, deletes its refresh rows and its session, and her ERP refresh cookie still
  works. A sign-out with an old cookie, or none, is still 204.
- Someone taken off the team between two refreshes: the next refresh is 401 with the cookie cleared, and the sign-in's
  rows and session are deleted, not left to end in 12 hours.
- The sweep: a sign-in made 13 hours ago that nobody signed out of. The next sign-in by anyone deletes its rows and
  its session. The test moves `created_at` back by 13 hours and `expires_at` to an hour ago, which keeps the table's
  check (at most 12 hours) true.

### The team and the audit log

```ts
import { randomUUID } from 'node:crypto';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  type Problem,
  platformAuditPageSchema,
  type PlatformAuditEntry,
  problemSchema,
  STAFF_ROLE_PERMISSIONS,
  staffListSchema,
  staffMeSchema,
  staffMemberSchema,
  type StaffRole,
} from '@omnivo/contracts';
import { createDb, type Db } from '@omnivo/db';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, eventually, lockWaitsOfApi, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, refreshCookieOf, type SignedIn, signUp } from '../testing/http.js';
import { StaffConsole, type StaffSignedIn, TestAuthenticator } from '../testing/staff.js';
import {
  addStaff,
  listStaff,
  resetStaffTwoStep,
  StaffCommandError,
  type StaffCommandDeps,
} from './staff-commands.js';

// Step 23b: the team (decision 6) and the platform's audit log (decision 10) end to end: the
// server's command that adds people, /admin/me, the team page and its rules, and the log that
// keeps all of it. The describes run in order and build on each other, like a first week: the
// command adds the team, everyone signs in, the super admin changes roles, resets a lost phone and
// takes someone off; the last test removes a super admin, so it comes last.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
let sql: postgres.Sql;
let migrator: Db;
let deps: StaffCommandDeps;
let admin: StaffConsole;

const PASSWORD = 'correct horse battery';
// The console's address in this file. The team page's rows keep it (ip_address)
const ADDRESS = '10.24.0.1';

type InjectResponse = Awaited<ReturnType<NestFastifyApplication['inject']>>;

function problemOf(response: InjectResponse): Problem {
  return problemSchema.parse(response.json());
}

// Each person's console sign-in, their app, and (for the two workspace owners) their ERP
// sign-in. Filled in as the describes go
interface Person {
  email: string;
  userId: string;
  console: StaffSignedIn;
  authenticator: TestAuthenticator;
}
const NAMES = ['boss', 'deputy', 'farhana', 'finance', 'karim'] as const;
const people: Record<(typeof NAMES)[number], Person> = {
  boss: blank('boss@omnivo.test'),
  deputy: blank('deputy@omnivo.test'),
  farhana: blank('farhana@rahman.test'),
  finance: blank('finance@omnivo.test'),
  karim: blank('karim@karim.test'),
};
const erp: { farhana: SignedIn; karim: SignedIn } = {
  farhana: { accessToken: '', refreshToken: '' },
  karim: { accessToken: '', refreshToken: '' },
};

function blank(email: string): Person {
  return {
    email,
    userId: '',
    console: { accessToken: '', cookie: '' },
    authenticator: new TestAuthenticator('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
  };
}

function as(person: Person) {
  return bearer(person.console.accessToken);
}

function get(url: string, headers: Record<string, string>) {
  return app.inject({ method: 'GET', url, headers, remoteAddress: ADDRESS });
}

function send(method: 'PUT' | 'POST', url: string, by: Person, payload: object) {
  return app.inject({ method, url, headers: as(by), payload, remoteAddress: ADDRESS });
}

async function memberOf(person: Person) {
  const list = staffListSchema.parse((await get('/admin/staff', as(people.boss))).json());
  const member = list.items.find((item) => item.userId === person.userId);
  if (!member) throw new Error(`${person.email} is not on the team`);
  return member;
}

async function sessionExists(sessionId: string): Promise<boolean> {
  return (await sql`SELECT 1 FROM sessions WHERE id = ${sessionId}`).length > 0;
}

// The Better Auth session behind a person's console sign-in
async function consoleSessionOf(person: Person): Promise<string> {
  const [row] = await sql<{ sessionId: string }[]>`
    SELECT DISTINCT session_id AS "sessionId" FROM platform_staff_refresh_tokens
    WHERE user_id = ${person.userId}`;
  if (!row) throw new Error(`${person.email} has no console sign-in`);
  return row.sessionId;
}

// The ERP sign-in goes on: its refresh cookie still renews (and is kept for the next check)
async function expectErpSignedIn(who: 'farhana' | 'karim'): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/refresh',
    cookies: { omnivo_rt: erp[who].refreshToken },
  });
  expect(response.statusCode, response.body).toBe(200);
  erp[who] = { ...erp[who], refreshToken: refreshCookieOf(response) };
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  const url = new URL(pg.superuserUrl);
  url.username = 'omnivo_migrator';
  url.password = 'migrator_dev_password';
  migrator = createDb(url.toString(), { max: 1 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  deps = { migrator, auth: app.get<Auth>(AUTH) };
  admin = new StaffConsole(app, ADDRESS);

  // Two workspace owners, who will be on the team too: most of the team are ERP members
  erp.farhana = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahman.test',
    password: PASSWORD,
  });
  erp.karim = await signUp(app, {
    companyName: 'Karim Traders',
    workspaceSlug: 'karim',
    fullName: 'Karim Uddin',
    email: 'karim@karim.test',
    password: PASSWORD,
  });
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await migrator.$client.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the staff command', () => {
  it('adds a new account, and an ERP member who keeps their password', async () => {
    const add = (email: string, role: StaffRole, fullName?: string) =>
      addStaff(deps, {
        email,
        role,
        fullName,
        password: fullName === undefined ? undefined : PASSWORD,
      });
    const boss = await add('boss@omnivo.test', 'super_admin', 'Al Ekram Hossain');
    expect(boss.createdAccount).toBe(true);
    const farhana = await add('farhana@rahman.test', 'catalog_manager');
    expect(farhana.createdAccount).toBe(false);
    const deputy = await add('deputy@omnivo.test', 'super_admin', 'Sumi Akter');
    const finance = await add('finance@omnivo.test', 'finance', 'Nusrat Jahan');
    const karim = await add('karim@karim.test', 'support');
    people.boss.userId = boss.userId;
    people.farhana.userId = farhana.userId;
    people.deputy.userId = deputy.userId;
    people.finance.userId = finance.userId;
    people.karim.userId = karim.userId;

    // The email is the one place a typo can't hide: upper case and spaces are the same person
    await expect(
      addStaff(deps, {
        email: ' Farhana@Rahman.test ',
        role: 'support',
        fullName: undefined,
        password: undefined,
      }),
    ).rejects.toThrow('farhana@rahman.test is on the team already');

    expect(await listStaff(deps)).toEqual([
      {
        email: 'boss@omnivo.test',
        fullName: 'Al Ekram Hossain',
        role: 'super_admin',
        twoStep: false,
      },
      {
        email: 'farhana@rahman.test',
        fullName: 'Farhana Rahman',
        role: 'catalog_manager',
        twoStep: false,
      },
      { email: 'deputy@omnivo.test', fullName: 'Sumi Akter', role: 'super_admin', twoStep: false },
      { email: 'finance@omnivo.test', fullName: 'Nusrat Jahan', role: 'finance', twoStep: false },
      { email: 'karim@karim.test', fullName: 'Karim Uddin', role: 'support', twoStep: false },
    ]);
  });

  it('refuses what it can’t add, in words the person at the server can act on', async () => {
    const cases: [Parameters<typeof addStaff>[1], string][] = [
      [{ email: 'not an email', role: 'support', fullName: 'X Y', password: PASSWORD }, '--email'],
      [{ email: 'new@omnivo.test', role: 'owner', fullName: 'X Y', password: PASSWORD }, '--role'],
      [
        { email: 'new@omnivo.test', role: undefined, fullName: 'X Y', password: PASSWORD },
        '--role',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: undefined, password: PASSWORD },
        '--name',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: 'X Y', password: undefined },
        '--password-stdin',
      ],
      [
        { email: 'new@omnivo.test', role: 'support', fullName: 'X Y', password: 'short' },
        '8 to 128',
      ],
    ];
    for (const [input, words] of cases) {
      const error: unknown = await addStaff(deps, input).catch((caught: unknown) => caught);
      expect(error, JSON.stringify(input)).toBeInstanceOf(StaffCommandError);
      expect(String(error)).toContain(words);
    }
    expect(await sql`SELECT 1 FROM users WHERE email = 'new@omnivo.test'`).toHaveLength(0);

    // A deleted account stays deleted: the command never brings it back onto the team
    await signUp(app, {
      companyName: 'Sylhet Pharmacy',
      workspaceSlug: 'sylhet',
      fullName: 'Rafiq Islam',
      email: 'rafiq@sylhet.test',
      password: PASSWORD,
    });
    await sql`UPDATE users SET deleted_at = now() WHERE email = 'rafiq@sylhet.test'`;
    await expect(
      addStaff(deps, {
        email: 'rafiq@sylhet.test',
        role: 'support',
        fullName: undefined,
        password: undefined,
      }),
    ).rejects.toThrow('The account of rafiq@sylhet.test was deleted.');
  });

  it('takes a new account back when its team row fails', async () => {
    // omnivo_app in the migrator's place: it reads users, but may not add to platform_staff
    // (0091), so the account is made and then the INSERT is refused
    const app_ = createDb(pg.appUrl, { max: 1 });
    try {
      const error: unknown = await addStaff(
        { ...deps, migrator: app_ },
        { email: 'half@omnivo.test', role: 'support', fullName: 'Half Made', password: PASSWORD },
      ).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(StaffCommandError);
    } finally {
      await app_.$client.end();
    }
    expect(await sql`SELECT 1 FROM users WHERE email = 'half@omnivo.test'`).toHaveLength(0);
  });
});

describe('who may use what', () => {
  it('signs everyone in and tells each of them who they are', async () => {
    for (const name of NAMES) {
      const person = people[name];
      const { signedIn, authenticator } = await admin.signInFully(person.email, PASSWORD);
      person.console = signedIn;
      person.authenticator = authenticator;
    }
    const roles: Record<(typeof NAMES)[number], StaffRole> = {
      boss: 'super_admin',
      deputy: 'super_admin',
      farhana: 'catalog_manager',
      finance: 'finance',
      karim: 'support',
    };
    for (const name of NAMES) {
      const response = await get('/admin/me', as(people[name]));
      expect(response.statusCode, response.body).toBe(200);
      const me = staffMeSchema.parse(response.json());
      const role = roles[name];
      expect(me.role, name).toBe(role);
      expect(me.permissions, name).toEqual([...STAFF_ROLE_PERMISSIONS[role]]);
    }
  });

  it('wants a staff token, and the permission of each route', async () => {
    const none = await get('/admin/me', {});
    expect(none.statusCode, none.body).toBe(401);
    expect(problemOf(none).code).toBe('staff_only');
    // A member's token of the same person is no staff token (another audience)
    const member = await get('/admin/me', bearer(erp.farhana.accessToken));
    expect(member.statusCode, member.body).toBe(401);
    expect(problemOf(member).code).toBe('staff_only');

    // The team page is the super admins'; the log is theirs and Finance's
    const checks: [Person, string, number][] = [
      [people.farhana, '/admin/staff', 403],
      [people.finance, '/admin/staff', 403],
      [people.karim, '/admin/staff', 403],
      [people.deputy, '/admin/staff', 200],
      [people.finance, '/admin/audit-logs', 200],
      [people.farhana, '/admin/audit-logs', 403],
      [people.karim, '/admin/audit-logs', 403],
    ];
    for (const [person, url, status] of checks) {
      const response = await get(url, as(person));
      expect(response.statusCode, `${person.email} ${url}`).toBe(status);
      if (status === 403) {
        expect(problemOf(response).code).toBe('staff_permission_missing');
      }
    }
  });
});

describe('the team page', () => {
  it('lists the team, oldest first, with who has set up the app', async () => {
    const response = await get('/admin/staff', as(people.boss));
    expect(response.statusCode, response.body).toBe(200);
    const { items } = staffListSchema.parse(response.json());
    expect(items.map((item) => item.email)).toEqual([
      'boss@omnivo.test',
      'farhana@rahman.test',
      'deputy@omnivo.test',
      'finance@omnivo.test',
      'karim@karim.test',
    ]);
    for (const item of items) {
      expect(item).toMatchObject({ twoStep: 'on', recoveryCodesLeft: 10 });
      expect(item.lastSignedInAt).not.toBeNull();
    }
    // A deleted account (Rafiq's, above) is never on the list, and neither is anyone else
    expect(items).toHaveLength(5);
  });

  it('never lets a super admin change their own staff account', async () => {
    const self = await memberOf(people.boss);
    const tries = [
      send('PUT', `/admin/staff/${self.userId}/role`, people.boss, {
        role: 'support',
        version: self.version,
      }),
      send('POST', `/admin/staff/${self.userId}/reset-two-step`, people.boss, {
        version: self.version,
      }),
      send('POST', `/admin/staff/${self.userId}/remove`, people.boss, { version: self.version }),
    ];
    for (const response of await Promise.all(tries)) {
      expect(response.statusCode, response.body).toBe(409);
      expect(problemOf(response).code).toBe('staff_self');
    }
    const unknown = await send('PUT', `/admin/staff/${randomUUID()}/role`, people.boss, {
      role: 'support',
      version: 1,
    });
    expect(unknown.statusCode, unknown.body).toBe(404);
    expect(problemOf(unknown).code).toBe('staff_not_found');
  });

  it('changes a role, which counts from the person’s next click', async () => {
    const before = await memberOf(people.farhana);
    const changed = await send('PUT', `/admin/staff/${before.userId}/role`, people.boss, {
      role: 'finance',
      version: before.version,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const after = staffMemberSchema.parse(changed.json());
    expect(after).toMatchObject({ role: 'finance', version: before.version + 1 });
    // No new sign-in: the token she has reads the log now, which Catalog Manager could not
    expect((await get('/admin/audit-logs', as(people.farhana))).statusCode).toBe(200);

    // The same role again changes nothing: no new version and no new row in the log
    const rows = async () =>
      (
        await sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM platform_audit_logs WHERE action = 'staff.role_changed'`
      )[0]?.n;
    const count = await rows();
    const same = await send('PUT', `/admin/staff/${before.userId}/role`, people.boss, {
      role: 'finance',
      version: after.version,
    });
    expect(staffMemberSchema.parse(same.json()).version).toBe(after.version);
    expect(await rows()).toBe(count);

    // A page opened before the change sends the old version
    const stale = await send('PUT', `/admin/staff/${before.userId}/role`, people.deputy, {
      role: 'support',
      version: before.version,
    });
    expect(stale.statusCode, stale.body).toBe(409);
    expect(problemOf(stale).code).toBe('version_conflict');
  });

  it('resets a lost phone: the console signs out, the ERP does not', async () => {
    const before = await memberOf(people.farhana);
    const sessionId = await consoleSessionOf(people.farhana);
    const response = await send(
      'POST',
      `/admin/staff/${before.userId}/reset-two-step`,
      people.boss,
      { version: before.version },
    );
    expect(response.statusCode, response.body).toBe(200);
    expect(staffMemberSchema.parse(response.json())).toMatchObject({
      twoStep: 'not_set_up',
      recoveryCodesLeft: 0,
      version: before.version + 1,
    });
    expect(await sessionExists(sessionId)).toBe(false);
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.farhana.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    await expectErpSignedIn('farhana');

    // Her next sign-in sets up a new app; the old one's codes are worth nothing now
    const next = await admin.signIn(people.farhana.email, PASSWORD);
    expect(next.step).toBe('setup');
    ({ signedIn: people.farhana.console, authenticator: people.farhana.authenticator } =
      await admin.signInFully(people.farhana.email, PASSWORD));
  });

  it('takes someone off the team, and nothing else of theirs', async () => {
    const before = await memberOf(people.karim);
    const sessionId = await consoleSessionOf(people.karim);
    const removed = await send('POST', `/admin/staff/${before.userId}/remove`, people.boss, {
      version: before.version,
    });
    expect(removed.statusCode, removed.body).toBe(204);

    // The console closes at once, token and cookie
    const me = await get('/admin/me', as(people.karim));
    expect(me.statusCode, me.body).toBe(403);
    expect(problemOf(me).code).toBe('staff_only');
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.karim.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    expect(await sessionExists(sessionId)).toBe(false);
    expect(
      await sql`SELECT 1 FROM platform_staff_recovery_codes WHERE user_id = ${before.userId}`,
    ).toHaveLength(0);
    const again = await send('POST', `/admin/staff/${before.userId}/remove`, people.boss, {
      version: before.version,
    });
    expect(problemOf(again).code).toBe('staff_not_found');

    // His workspace sign-in goes on, and he can still sign in to it
    await expectErpSignedIn('karim');
    await logIn(app, {
      workspace: 'karim',
      email: 'karim@karim.test',
      password: PASSWORD,
      keepSignedIn: false,
    });
  });
});

describe('the platform audit log', () => {
  it('pages through every row, newest first', async () => {
    const seen: PlatformAuditEntry[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
      const response = await get(`/admin/audit-logs?limit=4${query}`, as(people.finance));
      expect(response.statusCode, response.body).toBe(200);
      const page = platformAuditPageSchema.parse(response.json());
      seen.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor !== null);
    const all = await sql<{ id: string }[]>`
      SELECT id FROM platform_audit_logs ORDER BY created_at DESC, id DESC`;
    expect(seen.map((entry) => entry.id)).toEqual(all.map((row) => row.id));
  });

  it('shows one person’s history, with who did each step', async () => {
    const response = await get(
      `/admin/audit-logs?entityType=staff&entityId=${people.farhana.userId}&limit=100`,
      as(people.finance),
    );
    const { items } = platformAuditPageSchema.parse(response.json());
    expect(new Set(items.map((entry) => entry.entityId))).toEqual(new Set([people.farhana.userId]));
    const byAction = (action: string) => items.filter((entry) => entry.action === action);

    // The command: no person signed in, so no actor
    expect(byAction('staff.added')).toHaveLength(1);
    expect(byAction('staff.added')[0]).toMatchObject({
      actor: null,
      changes: { role: { from: null, to: 'catalog_manager' } },
    });
    // Her own sign-ins, and the boss's changes, from the console's address
    expect(byAction('staff.signed_in')).toHaveLength(2);
    expect(byAction('staff.signed_in')[0]?.actor).toEqual({
      id: people.farhana.userId,
      fullName: 'Farhana Rahman',
    });
    expect(byAction('staff.role_changed')).toEqual([
      expect.objectContaining({
        actor: { id: people.boss.userId, fullName: 'Al Ekram Hossain' },
        changes: { role: { from: 'catalog_manager', to: 'finance' } },
        ipAddress: ADDRESS,
      }),
    ]);
    expect(byAction('staff.two_step_reset')[0]?.actor?.id).toBe(people.boss.userId);
    expect(byAction('staff.two_step_enabled')).toHaveLength(2);

    const removed = await get(
      `/admin/audit-logs?entityType=staff&entityId=${people.karim.userId}`,
      as(people.finance),
    );
    expect(
      platformAuditPageSchema.parse(removed.json()).items.find((e) => e.action === 'staff.removed'),
    ).toMatchObject({ changes: { role: { from: 'support', to: null } } });
  });
});

describe('the command’s reset', () => {
  it('resets someone who lost everything, from the server', async () => {
    const sessionId = await consoleSessionOf(people.farhana);
    await resetStaffTwoStep(deps, { email: 'farhana@rahman.test' });
    expect(await sessionExists(sessionId)).toBe(false);
    const refresh = await admin.post('/staff-auth/refresh', {
      cookie: people.farhana.console.cookie,
    });
    expect(problemOf(refresh).code).toBe('session_ended');
    await expectErpSignedIn('farhana');
    const member = await memberOf(people.farhana);
    expect(member).toMatchObject({ twoStep: 'not_set_up', recoveryCodesLeft: 0 });
    const [row] = await sql<{ actor: string | null }[]>`
      SELECT actor_user_id AS actor FROM platform_audit_logs
      WHERE entity_id = ${people.farhana.userId} AND action = 'staff.two_step_reset'
      ORDER BY created_at DESC LIMIT 1`;
    expect(row).toEqual({ actor: null });

    await expect(resetStaffTwoStep(deps, { email: 'karim@karim.test' })).rejects.toThrow(
      'karim@karim.test is not on the team.',
    );
    await expect(resetStaffTwoStep(deps, { email: 'nobody@omnivo.test' })).rejects.toThrow(
      'nobody@omnivo.test has no account.',
    );
  });
});

describe('the last super admin', () => {
  it('stays, even when two super admins take each other off at the same moment', async () => {
    const boss = await memberOf(people.boss);
    const deputy = await memberOf(people.deputy);
    // The test holds the trigger's lock (0093), so both requests pass the API's own check (each
    // still sees the other) and then wait in the trigger. Released, the first goes through, and
    // the second finds no super admin left
    const gate = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended('platform_staff_super_admins', 0))`;
      const sent = [
        send('POST', `/admin/staff/${deputy.userId}/remove`, people.boss, {
          version: deputy.version,
        }),
        send('POST', `/admin/staff/${boss.userId}/remove`, people.deputy, {
          version: boss.version,
        }),
      ];
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
      return { all: Promise.all(sent) };
    });
    const answers = await gate.all;
    expect(answers.map((response) => response.statusCode).sort()).toEqual([204, 409]);
    const refused = answers.find((response) => response.statusCode === 409);
    if (!refused) throw new Error('No refusal');
    expect(problemOf(refused).code).toBe('staff_last_super_admin');
    const supers = await sql`SELECT 1 FROM platform_staff WHERE role = 'super_admin'`;
    expect(supers).toHaveLength(1);
  });
});
```

This file runs like a first week on the team, so its `describe`s run in order and build on each other. `people` is
filled as they go. Each starts with a placeholder authenticator and empty tokens rather than `undefined`, so every
helper gets a real value and no test needs a non-null assertion. `NAMES` is a constant list, so a loop over it gives
each name its exact type and `roles[name]` needs no cast. Two of the five are workspace owners (Farhana and Karim),
because most of the real team will be ERP members too, and the tests must show that the console never touches their
ERP sign-in. `expectErpSignedIn()` refreshes that ERP sign-in and keeps the new cookie, because an ERP refresh cookie
works only once too.

**The staff command.**

- A new account (`createdAccount: true`) and an ERP member who keeps their password (`false`). The email is given
  with capitals and spaces in the "on the team already" case, to show the command finds the same person: the
  contract's email schema trims it and lowers its case.
- `listStaff()` lists the team oldest first, nobody with an app yet.
- Every refused input is a `StaffCommandError` with words that name the option to fix (`--email`, `--role`,
  `--name`, `--password-stdin`, the password's length). The command prints these without a stack trace, so the test
  checks the class and the words, not only "it threw". After all of them, no account was made.
- A deleted account is refused, not brought back.
- "Takes a new account back": the command gets `omnivo_app` in the migrator's place. `omnivo_app` may read `users` but
  not add to `platform_staff` (0091), so the new account is made and then the staff row is refused. The error must
  not be a `StaffCommandError` (it is the database's), and the account must be gone again, so running the command a
  second time starts clean.

**Who may use what.**

- Everyone signs in (all five set up an app here), and `/admin/me` gives each person their role and exactly that
  role's permissions.
- No token and a member's token of the same person are both 401 `staff_only`.
- The team page is the super admins' alone; the log is the super admins' and Finance's. Each refusal is
  `staff_permission_missing`.

**The team page.**

- The list is oldest first, everyone with the app on, 10 codes left and a last sign-in. Rafiq's deleted account is not
  on it.
- A super admin can't change their own role, reset their own app or remove themselves (409 `staff_self`). An id that
  is not on the team is 404 `staff_not_found`.
- Farhana goes from Catalog Manager to Finance. Her token from before the change reads the log at once (mine 54: no
  sign-out, the role is read per request). The same role again keeps the version and writes no log row. The deputy's
  page, opened before the change, sends the old version and gets `version_conflict`.
- Farhana's reset: two-step `not_set_up`, no codes, one version newer. Her console session is deleted and her cookie
  is dead, but her ERP sign-in goes on. Her next sign-in asks for a new setup, and she sets up a new phone (the later
  tests need her signed in again).
- Karim's removal: his token is 403 `staff_only` on the next request, his cookie is dead, his session and recovery
  codes are gone, and a second removal is `staff_not_found`. His ERP sign-in goes on, and he can still sign in to his
  workspace: only the staff row went.

**The platform audit log.** Read by Finance, the role that has it without the team page.

- Four rows a page, walked to the end with the cursor, must give exactly the rows in the table, in the same order
  (newest first, then by id). A cursor that skipped rows of the same millisecond, or showed one twice, fails here.
- Farhana's history: `staff.added` by nobody (the command), her two sign-ins and two setups by herself, and the boss's
  role change with its `from` and `to` and the console's address. Karim's removal keeps `role: support → null`, so
  the log still says what he was after the row is gone.

**The command's reset.** The way back when the last super admin lost both the phone and the codes. Farhana's console
session goes at once (the command may delete it, as the migrator), her ERP sign-in goes on, the team page shows the
app as not set up, and the log row has no actor. Karim (removed) and an email with no account get their own words.

**The last super admin.** Last in the file, because it takes a super admin away. The boss and the deputy remove each
other at the same moment. The test holds the trigger's advisory lock (the same key as 0093) in its own transaction,
sends both requests, and waits until both of the API's connections wait for that lock (`lockWaitsOfApi`). By then each
request has passed the API's own check, because each still saw the other as a super admin. When the test's
transaction ends, the first request goes through and the second finds no super admin left: 204 and 409
`staff_last_super_admin`, and one super admin stays. Without the gate the test would usually run the two one after
the other, and the second would just be 403 `staff_only` (its sender was already removed), which tests nothing.

### The grants

```diff
@@ -17,6 +17,10 @@ const PLATFORM_TABLES = [
   'plan_preview_tokens',
   'platform_staff',
   'platform_audit_logs',
+  // Step 23b: the staff sign-in's own (0092, 0093)
+  'platform_staff_challenges',
+  'platform_staff_recovery_codes',
+  'platform_staff_refresh_tokens',
 ] as const;
 
 type Role = 'omnivo_platform' | 'omnivo_public' | 'omnivo_shop';
@@ -44,6 +48,8 @@ async function failureOf(run: (sql: postgres.TransactionSql) => Promise<unknown>
 
 const DENIED = '42501'; // insufficient_privilege
 const CHECK = '23514'; // check_violation (0091's triggers raise it)
+// foreign_key_violation: the statement was allowed, and only its made-up ids were refused
+const FOREIGN_KEY = '23503';
 
 beforeAll(async () => {
   pg = await startPostgres();
@@ -186,3 +192,123 @@ describe('a price and a release', () => {
     expect(await fails(() => superuser`DELETE FROM plan_releases`)).toBe(CHECK);
   });
 });
+
+// Step 23b: the staff sign-in's tables (0093). A refresh token or a challenge is a way into the
+// console, so these say exactly what omnivo_platform may do with each column: what the sign-in and
+// the team page do, nothing more. A grant on the whole table would let a bug move a sign-in's end
+// or give a used code back.
+describe('the staff sign-in’s tables', () => {
+  const as = 'omnivo_platform';
+  const hash = '0'.repeat(64);
+
+  it('let omnivo_platform do what the sign-in does', async () => {
+    const allowed = [
+      'UPDATE platform_staff SET role = role, totp_last_step = 1, last_signed_in_at = now()',
+      'UPDATE platform_staff SET totp_sealed = NULL, totp_key_version = NULL, totp_enabled_at = NULL',
+      'UPDATE platform_staff SET updated_at = now(), updated_by = NULL, version = version + 1',
+      'DELETE FROM platform_staff',
+      'UPDATE platform_staff_challenges SET tries = tries + 1',
+      'DELETE FROM platform_staff_challenges',
+      'UPDATE platform_staff_recovery_codes SET used_at = now()',
+      'DELETE FROM platform_staff_recovery_codes',
+      'UPDATE platform_staff_refresh_tokens SET used_at = now()',
+      'DELETE FROM platform_staff_refresh_tokens',
+    ];
+    for (const statement of allowed) {
+      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBeNull();
+    }
+    // An INSERT gets past the grant and stops only at the made-up user and session
+    const inserts = [
+      `INSERT INTO platform_staff_challenges (id, user_id, session_id, token_hash, kind, expires_at)
+       VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '${hash}', 'code',
+               now() + interval '1 minute')`,
+      `INSERT INTO platform_staff_recovery_codes (id, user_id, code_hash)
+       VALUES (gen_random_uuid(), gen_random_uuid(), '${hash}')`,
+      `INSERT INTO platform_staff_refresh_tokens (id, session_id, user_id, token_hash, expires_at)
+       VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '${hash}',
+               now() + interval '1 hour')`,
+    ];
+    for (const statement of inserts) {
+      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBe(FOREIGN_KEY);
+    }
+  });
+
+  it('never let omnivo_platform move a key, an end, a hash or who made a row', async () => {
+    const refused = [
+      'UPDATE platform_staff SET user_id = gen_random_uuid()',
+      'UPDATE platform_staff SET created_at = now()',
+      'UPDATE platform_staff SET created_by = NULL',
+      'UPDATE platform_staff_challenges SET expires_at = now()',
+      'UPDATE platform_staff_challenges SET token_hash = token_hash',
+      'UPDATE platform_staff_challenges SET kind = kind',
+      'UPDATE platform_staff_challenges SET secret_sealed = NULL',
+      'UPDATE platform_staff_challenges SET user_id = user_id',
+      'UPDATE platform_staff_recovery_codes SET code_hash = code_hash',
+      'UPDATE platform_staff_recovery_codes SET user_id = user_id',
+      'UPDATE platform_staff_refresh_tokens SET expires_at = now()',
+      'UPDATE platform_staff_refresh_tokens SET token_hash = token_hash',
+      'UPDATE platform_staff_refresh_tokens SET session_id = session_id',
+      // Nothing on sessions (mine 43): the console's role must not sign anyone out of the ERP
+      'SELECT id FROM sessions',
+      'DELETE FROM sessions',
+      'UPDATE sessions SET expires_at = now()',
+    ];
+    for (const statement of refused) {
+      expect(await failureOf((tx) => tx.unsafe(statement), as), statement).toBe(DENIED);
+    }
+  });
+
+  it('keep their rules for the superuser too', async () => {
+    const fails = async (run: () => Promise<unknown>) =>
+      run().then(
+        () => null,
+        (error: unknown) => (error instanceof postgres.PostgresError ? error.code : error),
+      );
+    // One person on the team, with a set-up app, a sign-in and a recovery code
+    const [user] = await superuser<{ id: string }[]>`
+      INSERT INTO users (id, email, full_name)
+      VALUES (gen_random_uuid(), 'boss@omnivo.test', 'Al Ekram Hossain') RETURNING id`;
+    if (!user) throw new Error('No user');
+    const [session] = await superuser<{ id: string }[]>`
+      INSERT INTO sessions (id, user_id, token, expires_at)
+      VALUES (gen_random_uuid(), ${user.id}, 'staff-session', now() + interval '1 day')
+      RETURNING id`;
+    if (!session) throw new Error('No session');
+    await superuser`
+      INSERT INTO platform_staff (user_id, role, totp_sealed, totp_key_version, totp_enabled_at,
+                                  totp_last_step)
+      VALUES (${user.id}, 'super_admin', decode(repeat('ab', 40), 'hex'), 1, now(), 100)`;
+    await superuser`
+      INSERT INTO platform_staff_refresh_tokens (id, session_id, user_id, token_hash, expires_at,
+                                                 used_at)
+      VALUES (gen_random_uuid(), ${session.id}, ${user.id}, ${hash}, now() + interval '1 hour',
+              now())`;
+    await superuser`
+      INSERT INTO platform_staff_recovery_codes (id, user_id, code_hash, used_at)
+      VALUES (gen_random_uuid(), ${user.id}, ${hash}, now())`;
+
+    // A used code or refresh token never becomes unused again
+    expect(
+      await fails(() => superuser`UPDATE platform_staff_recovery_codes SET used_at = NULL`),
+    ).toBe(CHECK);
+    expect(
+      await fails(() => superuser`UPDATE platform_staff_refresh_tokens SET used_at = NULL`),
+    ).toBe(CHECK);
+    // The app's step only moves on, until a new setup (a new totp_enabled_at) starts it again
+    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = 99`)).toBe(CHECK);
+    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = NULL`)).toBe(
+      CHECK,
+    );
+    expect(await fails(() => superuser`UPDATE platform_staff SET totp_last_step = 101`)).toBeNull();
+    expect(
+      await fails(
+        () =>
+          superuser`UPDATE platform_staff SET totp_enabled_at = now() + interval '1 second', totp_last_step = 5`,
+      ),
+    ).toBeNull();
+    // The only super admin stays: not by a role change, a DELETE, or the account's cascade
+    expect(await fails(() => superuser`UPDATE platform_staff SET role = 'support'`)).toBe(CHECK);
+    expect(await fails(() => superuser`DELETE FROM platform_staff`)).toBe(CHECK);
+    expect(await fails(() => superuser`DELETE FROM users WHERE id = ${user.id}`)).toBe(CHECK);
+  });
+});
```

The three new tables join `PLATFORM_TABLES`, so 23a's tests now check them too: `omnivo_app`, the website and the
shop can't read them, and `omnivo_platform` can. The new `describe` checks the columns:

- **What the sign-in does is allowed.** Each `UPDATE` and `DELETE` the API runs works for `omnivo_platform`. The tables
  are empty here, which is fine: Postgres checks the grant before it looks for rows. An `INSERT` would need a real
  user and session, so the test inserts made-up ids and expects `23503` (a foreign key refused it). That proves the
  grant let the statement through; a missing grant would be `42501` before the key is ever checked.
- **What it never does is refused.** Moving a key (`user_id`, `session_id`), an end (`expires_at`), a hash, a kind or
  a sealed secret, or who made a row, is `42501`. The `SET x = x` forms are enough: Postgres checks the grant per
  column named, not per value changed. And nothing at all on `sessions` (mine 43).
- **The rules hold for the superuser too.** With one real super admin, a used code and a used refresh token, the
  triggers of 0093 refuse what a hand-run fix on the server might do: a used row made unused, an older or empty
  step with the same setup, and taking away the only super admin by a role change, a `DELETE` or the account's
  cascade. A new setup (a new `totp_enabled_at`) may start the steps again from 5.

### Check

```sh
cd apps/api
npx vitest run src/staff src/platform src/plans src/auth --maxWorkers=3
pnpm test
cd ../..
pnpm --filter @omnivo/api typecheck
pnpm exec eslint apps/api/src/staff apps/api/src/testing/staff.ts apps/api/src/platform
```

All pass: 45 tests in the two new files and the grants file (104 with 23a's `plans.int.spec.ts` and the ERP's auth
tests), and the API's 292 unit tests. The first run had one failure, a 5-second timeout: that test asked
`TestAuthenticator` for three codes inside one 30-second step, so the helper waited for the clock. It now sends the
same code twice, which also says more (the refused request did not use the code up).

Broken on purpose, each caught by exactly one test:

- a refresh that gives the new row a new 12-hour end instead of the old row's end ("renews the token, never the
  sign-in's end": the two ends differed by 12 ms);
- a team service that no longer maps the trigger's refusal (the race gave 500 instead of 409);
- 0093 granting `UPDATE (expires_at)` on the refresh tokens (the grants test).

<!-- END PART 23b.4 -->

<!-- PART 23b.5 -->

## Part 5: The Admin console and its sign-in

The console is a new app, `apps/admin`. This part gives it its frame (Vite, the router, the API client, the session),
its own words, the sign-in screens and one page, Your account. Parts 6 and 7 add the plans, the releases, the team and
the audit log to it. Run `pnpm install` after you add `apps/admin/package.json`: it is a new workspace package, and it
brings one new library, `uqr` (the QR code).

What the console does at a sign-in, step by step:

1. The password page sends the email and the password to `POST /staff-auth/sign-in`. The answer says what comes next:
   `step: 'code'` (the person has an authenticator app) or `step: 'setup'` (their first sign-in, or the first after a
   reset), with a challenge that lasts 5 minutes and 5 tries.
2. The code page sends the app's code, or a recovery code, with the challenge to `POST /staff-auth/two-step`. The
   answer is a staff token, and the refresh cookie is set.
3. The setup page shows the QR code and the key, and sends the app's first code to `POST /staff-auth/two-step/setup`.
   The answer is a staff token and the ten recovery codes. The console shows the codes once, and opens only after the
   person ticks "I saved these codes somewhere safe".
4. The console then asks `GET /admin/me` who the token belongs to, and opens the first page the role may open.

A reload loses the token (it is kept in memory only) and gets a new one from the refresh cookie, like the ERP app.

### The console's words

```diff
@@ -15,6 +15,10 @@
     "./shop": {
       "types": "./dist/shop.d.ts",
       "default": "./dist/shop.js"
+    },
+    "./admin": {
+      "types": "./dist/admin.d.ts",
+      "default": "./dist/admin.js"
     }
   },
   "scripts": {
```

A third entry of the package, next to `./shop`. Only the console imports it, so the ERP app and the shop never load
these words.

```ts
import { i18n } from './i18n.js';
import { adminEn } from './locales/admin/en.js';
import type { AdminMessages } from './locales/admin/messages.js';

// Step 23b: the Admin console's words, the way '@omnivo/i18n/shop' adds the shop's (shop.ts). The
// console imports the main entry too: errors.* and the ui components' own words (Close, Searching…)
// live there. This entry adds `admin` to the same i18next instance and the same `translation`
// namespace, so the keys are `admin.*` and nothing else changes.

// What makes t('admin.signIn.title') type-check, in the console only: a program sees this merge
// only when it imports this file (types.ts explains the interface). In the ERP app and the shop,
// t('admin.…') stays a compile error
declare module './types.js' {
  interface Translation {
    admin: AdminMessages;
  }
}

// English only (decision 7), so the words are added once, at import, and there is no loader. The
// console never calls setLanguage(): it is on its own address, where no language was ever stored,
// so the main entry starts it in English. deep = true merges `admin` into English's words instead
// of replacing them
i18n.addResourceBundle('en', 'translation', { admin: adminEn }, true, true);

export type { AdminMessages };
```

This works like `shop.ts`: it adds `admin` to the English words of the same i18next object, and its
`declare module './types.js'` makes `t('admin.signIn.title')` type-check in the console only. In the ERP app and the
shop, `t('admin.…')` is still a compile error.

Two differences from the shop:

- There are no Bangla words and no loader. The console is English only (decision 7), so the words are added once, when
  the file is imported.
- The console never calls `setLanguage()`. The main entry starts i18next in the language stored in `localStorage`
  under `omnivo.language`. The console runs on its own address (`admin.omnivosoft.com`, and `localhost:5174` in
  development), where nothing ever stores a language, so it always starts in English. If the console ever shared the
  ERP's address, a Bangla reader of the ERP would get Bangla `errors.*` here; keep it on its own address.

The console still loads the main entry's English words. It needs `errors.*` (every refusal of the API has its words
there) and the words the `@omnivo/ui` components use themselves (Close, Searching…). That is most of the console's
first load: about 240 KB gzipped, of which the ERP's English words are the largest part. The console is used by a
handful of people on good connections, so part 5 leaves it there and sets no budget. Splitting `en.ts` by module would
shrink the ERP app too, and is a step of its own.

```ts
// Step 23b: the Admin console's words (apps/admin). English only (decision 7): the console is for
// the Omnivo team, so there is no bn.ts. They reach only the console, through
// '@omnivo/i18n/admin' (../../admin.ts), under `admin.*`. The ERP app never loads them.
export const adminEn = {
  title: 'Omnivo Admin',
  // The pill next to the logo, which already says Omnivo
  badge: 'Admin',
  signIn: {
    title: 'Sign in to the Admin console',
    subtitle: 'For the Omnivo team only. Use your staff email and password.',
    email: 'Email',
    password: 'Password',
    passwordPlaceholder: 'Enter your password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    submit: 'Continue',
    submitting: 'Checking…',
    sessionEnded: 'Your sign-in has ended. A sign-in lasts at most 12 hours. Sign in again.',
  },
  code: {
    title: 'Two-step check',
    subtitle: 'Type the 6-digit code your authenticator app shows for Omnivo Admin.',
    label: 'Code',
    submit: 'Sign in',
    submitting: 'Signing in…',
    useRecovery: 'Use a recovery code instead',
    recoveryTitle: 'Use a recovery code',
    recoverySubtitle:
      'Type one of the recovery codes you saved when you set up two-step. Each code works once.',
    recoveryLabel: 'Recovery code',
    useApp: 'Use the authenticator app instead',
    back: 'Sign in with another account',
  },
  setup: {
    title: 'Set up two-step',
    subtitle:
      'The console asks for a code from an authenticator app at every sign-in. Set the app up once, now.',
    scan: 'Open an authenticator app, like Google Authenticator, Microsoft Authenticator or 1Password, and scan this code.',
    qrLabel: 'QR code for the authenticator app',
    cantScan: 'Can’t scan it? Add the account by hand with this key:',
    keyLabel: 'Setup key',
    copyKey: 'Copy key',
    keyCopied: 'Key copied',
    copyFailed: 'Couldn’t copy. Select the text and copy it yourself.',
    type: 'Type the 6-digit code the app shows now.',
    submit: 'Turn on two-step',
    submitting: 'Turning on…',
  },
  codes: {
    title: 'Save your recovery codes',
    subtitle:
      'If you lose your phone, one recovery code signs you in once in place of the app’s code. This is the only time they are shown.',
    listLabel: 'Recovery codes',
    copy: 'Copy codes',
    copied: 'Recovery codes copied',
    download: 'Download',
    fileTitle: 'Omnivo Admin recovery codes for {{email}}',
    fileNote: 'Each code works once. Keep them somewhere only you can open.',
    saved: 'I saved these codes somewhere safe',
    continue: 'Open the console',
  },
  shell: {
    nav: 'Admin console',
    accountMenu: 'Account menu',
  },
  nav: {
    account: 'Your account',
  },
  roles: {
    super_admin: 'Super admin',
    catalog_manager: 'Catalog manager',
    support: 'Support',
    finance: 'Finance',
  },
  // By short names: a permission's own key has dots ('platform.plans.read'), and i18next reads a
  // dot as one more level. lib/staff.ts maps each permission to its name here
  permissions: {
    plansRead: 'See the plans, their prices and the releases',
    plansManage: 'Add and change the plans, their prices and what they give',
    plansPublish: 'Put the plans on the website',
    staffManage: 'Change the team: roles, two-step resets, taking people off',
    auditRead: 'Read the audit log',
  },
  account: {
    title: 'Your account',
    description: 'Who you are signed in as, and what your role can do.',
    you: 'Signed in as',
    signInEnds: 'This sign-in ends at {{time}}. Then the console asks for your password again.',
    twoStep: 'Two-step sign-in',
    twoStepOn: 'On',
    codesLeft: '{{count}} of {{total}} recovery codes left',
    codesLow_one:
      'Only {{count}} recovery code is left. Ask a super admin to reset your two-step: your next sign-in sets the app up again and gives you {{total}} new codes.',
    codesLow_other:
      'Only {{count}} recovery codes are left. Ask a super admin to reset your two-step: your next sign-in sets the app up again and gives you {{total}} new codes.',
    codesNone:
      'No recovery codes are left. Ask a super admin to reset your two-step: your next sign-in sets the app up again and gives you {{total}} new codes.',
    can: 'What your role can do',
  },
};
```

- `badge: 'Admin'` is the pill next to the logo. The logo already says "Omnivo", so the pill says only "Admin". The
  first version said "Omnivo Admin", and the screen read "Omnivo Omnivo Admin".
- `permissions` uses short names (`plansRead`), not the permission keys. A key like `platform.plans.read` has dots, and
  i18next reads every dot as one more level, so `t('admin.permissions.platform.plans.read')` would look for a
  `platform` object. `lib/staff.ts` maps each key to its short name.
- `codesLow_one` / `codesLow_other`: i18next picks the form from `count`, so "1 recovery code is left" and "3 recovery
  codes are left" both read right. `codesLeft` has one form, because "1 of 10 recovery codes left" is already right.

```ts
import type { adminEn } from './en.js';

// The console's words take their shape from English, like Messages (../messages.ts). There is no
// other language to hold to it yet (decision 7), but a later one would get its type from here
export type AdminMessages = typeof adminEn;
```

The words' type comes from the English file, like `ShopMessages`. `lib/nav.ts` and `lib/staff.ts` use it to check that
a link's label and a permission's name exist.

### The app

```json
{
  "name": "@omnivo/admin",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit",
    "test": "vitest run --passWithNoTests"
  },
  "devDependencies": {
    "@omnivo/config": "workspace:*",
    "@tailwindcss/vite": "^4.3.3",
    "@types/node": "^26.6.2",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.1.1",
    "tailwindcss": "^4.3.3",
    "typescript": "^6.0.3",
    "vite": "^8.3.0",
    "vitest": "^5.0.1"
  },
  "dependencies": {
    "@hookform/resolvers": "^5.9.1",
    "@hugeicons/core-free-icons": "^4.3.5",
    "@hugeicons/react": "^1.1.10",
    "@omnivo/contracts": "workspace:*",
    "@omnivo/i18n": "workspace:*",
    "@omnivo/ui": "workspace:*",
    "@tanstack/react-query": "^5.104.0",
    "@tanstack/react-router": "^1.170.39",
    "react": "^19.3.0",
    "react-dom": "^19.3.0",
    "react-hook-form": "^7.89.0",
    "uqr": "^0.1.3",
    "zod": "^4.6.5",
    "zustand": "^5.0.15"
  }
}
```

The ERP app's dependencies, without what the console does not do: no service worker (`vite-plugin-pwa`, `workbox-*`),
no device copy (`@omnivo/sync`, `fake-indexeddb`), and, for now, no MSW and no Playwright (part 8 adds them). The
versions are the ERP app's, so pnpm keeps one copy of each. `uqr` draws the QR code (see "The setup and the recovery
codes").

```json
{
  "extends": "../../packages/config/tsconfig/base.json",
  "compilerOptions": {
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "types": ["vite/client"],
    "noEmit": true,
    "declaration": false
  },
  "include": ["src/**/*.ts", "src/**/*.tsx", "vite.config.ts"]
}
```

The ERP app's settings, the same strict base.

```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Step 23b: the Admin console. No service worker and no web app manifest (decision 7): the console
// works only online, and nothing of it is kept on the device.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 5174, next to the ERP app's 5173: the API's ADMIN_ORIGIN in .env.example is this address, and
  // the sign-in routes answer no other (StaffOriginGuard). strictPort: on a taken port Vite would
  // quietly move to 5175, and every sign-in would then get staff_origin_refused
  server: { port: 5174, strictPort: true },
});
```

`strictPort` matters more here than in the ERP app. The API answers the sign-in routes only from `ADMIN_ORIGIN`
(`http://localhost:5174` in `.env.example`). If port 5174 were taken, Vite would quietly move to 5175, and every
sign-in would be refused with `staff_origin_refused`, which would look like a bug in the API. With `strictPort`, Vite
stops with an error instead.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <!-- The team's console: never in a search engine, even if its address leaks -->
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#111722" media="(prefers-color-scheme: dark)" />
    <title>Omnivo Admin</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- `noindex, nofollow`: the console's address should never be found by a search engine, even if a link to it leaks.
  Cloudflare Access (23c) is the real guard; this is one more.
- There is no theme script in the head, unlike the ERP app's. The console has no theme choice: it follows the
  system's light or dark setting, which the stylesheet handles by itself.

```
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26">
  <!-- Logo-র দুই বর্গ। favicon CSS token পড়তে পারে না, তাই brand-এর hex এখানে হাতে — token বদলালে এটাও -->
  <style>
    .fill { fill: #1f47b5; }
    .line { fill: #ffffff; stroke: #1f47b5; }
    @media (prefers-color-scheme: dark) {
      .fill { fill: #7c9cf2; }
      .line { fill: #0b0f17; stroke: #7c9cf2; }
    }
  </style>
  <rect class="fill" x="0" y="0" width="16" height="16" rx="5" />
  <rect class="line" x="11" y="11" width="14" height="14" rx="4" stroke-width="2" />
</svg>
```

A copy of the ERP app's icon. A browser tab of the console is told apart by its title, "Omnivo Admin".

```css
/* The console's Tailwind entry, like the ERP app's: Tailwind scans this app's files from here, and
   the tokens, fonts and base styles come from packages/ui (CLAUDE.md → Tailwind wiring) */
@import 'tailwindcss';
@import '@omnivo/ui/styles.css';
```

```ts
// Vite's ImportMetaEnv gives an unknown key the type `any` by default; this option turns that off
// (rule 3)
interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

`strictImportMetaEnv` makes an unknown `import.meta.env` key an `unknown` instead of `any` (rule 3), as in the ERP app.
`VITE_API_URL` is the only one the console reads.

```diff
@@ -10,7 +10,8 @@ export default [
   {
     // TanStack Router redirects by throwing its Redirect (a Response, not an Error) from
     // beforeLoad. Allow exactly that type, keep the rule for everything else.
-    files: ['apps/app/**/*.{ts,tsx}'],
+    // Step 23b: the Admin console's router redirects the same way
+    files: ['apps/app/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'],
     rules: {
       '@typescript-eslint/only-throw-error': [
         'error',
```

The router sends a person elsewhere by throwing TanStack Router's `Redirect` from `beforeLoad`. The lint rule
`only-throw-error` refuses anything that is not an `Error`, so the ERP app already allowed exactly that one type. The
console's router does the same, so it gets the same exception.

### The API client and the session

```ts
import {
  type AuthSession,
  buildPath,
  type ErrorCode,
  isErrorCode,
  type Problem,
  problemSchema,
  type RouteDef,
  type RouteRequest,
  type RouteResult,
  staffAuthRoutes,
} from '@omnivo/contracts';
import type { z } from 'zod';

import { sessionStore } from './session-store';

// The ERP app's api.ts, cut down to what the console needs: no offline opening, no device copy, no
// write listeners. The refresh is the staff one (/staff-auth/refresh), with the staff cookie.

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

// Every failure of a request has this one shape: the server's problem, no connection, or an
// answer that breaks the contract
export class ApiRequestError extends Error {
  readonly status: number;
  // A known code; a newer server's unknown code becomes 'unknown_error' (which has words)
  readonly code: ErrorCode;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail);
    this.name = 'ApiRequestError';
    this.status = problem.status;
    this.code = isErrorCode(problem.code) ? problem.code : 'unknown_error';
    this.problem = problem;
  }
}

// A failure the server sent no problem for. Status 0 = the request never reached the server
function clientError(status: number, code: ErrorCode, detail: string): ApiRequestError {
  return new ApiRequestError({ title: 'Client error', status, detail, code });
}

async function toError(response: Response): Promise<ApiRequestError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = problemSchema.safeParse(body);
  if (parsed.success) return new ApiRequestError(parsed.data);
  // A proxy's own HTML error page (502, 504), not our shape
  return clientError(
    response.status,
    response.status >= 500 ? 'internal_error' : 'unknown_error',
    `HTTP ${String(response.status)} without a problem body`,
  );
}

// The loose shape the implementation works with. The types are checked by call()'s overload
interface RequestParts {
  params?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

async function send(
  route: RouteDef,
  input: RequestParts,
  accessToken: string | null,
): Promise<Response> {
  const url = new URL(`${API_URL}${buildPath(route.path, input.params)}`);
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const headers = new Headers();
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  if (input.body !== undefined) headers.set('content-type', 'application/json');
  try {
    return await fetch(url, {
      method: route.method,
      headers,
      // The staff refresh cookie rides only on /staff-auth/* (its path), but `include` on every
      // request keeps one rule: the browser decides what to send, never this file
      credentials: 'include',
      body: input.body === undefined ? null : JSON.stringify(input.body),
    });
  } catch {
    // fetch throws only when no answer came (offline, DNS, CORS)
    throw clientError(0, 'network_error', `${route.method} ${route.path} did not reach the server`);
  }
}

// The answer parsed with the contract's schema: the type comes from the contract, and a server that
// breaks the contract is caught here. S is the response schema itself, so z.output<S> is known
async function read<S extends z.ZodType>(
  route: RouteDef & { response: S },
  response: Response,
): Promise<z.output<S>> {
  if (!response.ok) throw await toError(response);
  const body: unknown = response.status === 204 ? undefined : await response.json();
  const parsed = route.response.safeParse(body);
  if (!parsed.success) {
    throw clientError(
      response.status,
      'unexpected_response',
      `${route.method} ${route.path} returned a body that breaks its contract`,
    );
  }
  return parsed.data;
}

// One refresh at a time, however many requests got a 401 together. The API rotates the cookie at
// every refresh, and a second refresh with the old cookie looks like a stolen one: the API then
// ends the whole sign-in (staff-auth.int.spec.ts, "a copied cookie ends the family")
let refreshInFlight: Promise<AuthSession | null> | null = null;

export function refreshSession(): Promise<AuthSession | null> {
  refreshInFlight ??= navigator.locks
    // Web Locks: two tabs of the console refresh one after the other too, never together. Its own
    // name: the ERP app's lock ('omnivo-refresh') is on another address, so the two never meet,
    // but one name per cookie keeps that true if they ever share one. send(), not call(): call()
    // asks for a refresh itself on a 401, and would wait for this lock from inside it
    .request('omnivo-admin-refresh', async () => {
      const response = await send(staffAuthRoutes.refresh, {}, null);
      // A 502 while the API restarts is no answer: it throws like a lost connection, and the
      // person stays signed in. Only a refusal (4xx) means the sign-in is over
      if (response.status >= 500) throw await toError(response);
      if (!response.ok) return null;
      return read(staffAuthRoutes.refresh, response);
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

// The second argument may be left out when the route has no input (or only optional input).
// `& RequestParts` changes nothing for the caller (the contract's type is stricter), and lets
// TypeScript see that the overload's input fits the implementation's, with no cast
type CallArgs<R extends RouteDef> =
  Partial<RouteRequest<R>> extends RouteRequest<R>
    ? [input?: RouteRequest<R> & RequestParts]
    : [input: RouteRequest<R> & RequestParts];

// Every API call: call(staffTeamRoutes.list). Path, method, input and answer all come from the
// contract. The staff token goes as a Bearer; a 401 with a token refreshes once and tries again
export function call<R extends RouteDef>(route: R, ...args: CallArgs<R>): Promise<RouteResult<R>>;
export async function call(route: RouteDef, input: RequestParts = {}): Promise<unknown> {
  const tokenBefore = sessionStore.getState().accessToken;
  let response = await send(route, input, tokenBefore);

  // A 401 with a token = the 15 minutes are over. A 401 without one (a wrong password) is an
  // answer, and a refresh would not change it
  if (response.status === 401 && tokenBefore) {
    const session = await refreshSession();
    if (!session) {
      // The 12 hours are over, or a super admin reset or removed this person (decision 54). The
      // sign-in page says why (session-store.ts)
      sessionStore.getState().signOut('session_ended');
      throw await toError(response);
    }
    sessionStore.getState().setAccessToken(session.accessToken);
    response = await send(route, input, session.accessToken);
  }

  return read(route, response);
}
```

This is the ERP app's `api.ts` with everything about the device removed: no offline opening, no write listeners. What
stays, and why:

- `call(route, input)` takes every path, method and type from the contract, so the console never writes a URL or a
  response type by hand, and an answer that breaks the contract is caught here (`unexpected_response`).
- **One refresh at a time.** The API gives a new refresh cookie at every refresh and keeps the old one as used. A second
  refresh with the old cookie looks like a stolen cookie, and the API then ends the whole sign-in (part 4 tests this:
  "a copied cookie ends the family"). So two requests that get a 401 together must share one refresh.
  `refreshInFlight ??=` does that inside one tab, and `navigator.locks` does it across tabs: a second tab waits for the
  first one's refresh, and then sends the new cookie, which the browser has by then.
- The lock is named `omnivo-admin-refresh`, not the ERP's `omnivo-refresh`. The two apps are on different addresses,
  and a lock belongs to one address, so they could not meet anyway. A name per cookie keeps that true if they ever
  share one.
- **A 5xx on the refresh throws, a 4xx returns null.** While the API restarts, the proxy answers 502. That is no
  answer, and it must not sign anyone out. A 401 is the API saying the sign-in is over: its 12 hours are up, or a super
  admin reset or removed the person (decision 54).
- When the refresh is refused, `call()` signs out with the notice `session_ended`, and the sign-in page says why.
- A 401 *without* a token (a wrong password) never asks for a refresh: it is the answer, and a refresh would not
  change it.
- `credentials: 'include'` on every request. The refresh cookie's path is `/staff-auth`, so the browser sends it only
  to those routes; this file does not need to know which ones they are.

```ts
import type { StaffMe } from '@omnivo/contracts';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

// Why the sign-in page shows, when the person did not sign out themself: the sign-in reached its
// 12 hours, or a super admin reset or removed them (the refresh was refused)
export type SignOutNotice = 'session_ended';

interface SessionState {
  // unknown = the console has just opened, and the refresh cookie has not been tried yet
  status: 'unknown' | 'signed-in' | 'signed-out';
  // In memory only. In localStorage any script that ever ran on the page (XSS) could read it
  accessToken: string | null;
  me: StaffMe | null;
  notice: SignOutNotice | null;
  setAccessToken: (accessToken: string) => void;
  signIn: (me: StaffMe) => void;
  signOut: (notice?: SignOutNotice) => void;
}

// A vanilla store: api.ts and the router's beforeLoad read it with getState(), outside React
export const sessionStore = createStore<SessionState>()((set) => ({
  status: 'unknown',
  accessToken: null,
  me: null,
  notice: null,
  setAccessToken: (accessToken) => {
    set({ accessToken });
  },
  signIn: (me) => {
    set({ status: 'signed-in', me, notice: null });
  },
  // A sign-out without a reason keeps the one already there: the requests still on their way when
  // the sign-in ended each get a 401 and sign out again, and the notice must stay
  signOut: (notice) => {
    set((state) => ({
      status: 'signed-out',
      accessToken: null,
      me: null,
      notice: notice ?? (state.status === 'signed-out' ? state.notice : null),
    }));
  },
}));

export function useSession<T>(selector: (state: SessionState) => T): T {
  return useStore(sessionStore, selector);
}
```

- The token is in memory only. In `localStorage`, any script that ever ran on the page (an XSS) could read it.
- `signOut()` without a notice keeps the one already there. When a sign-in ends, every request still on its way gets
  its own 401 and signs out again; without this, the second sign-out would wipe the first one's "Your sign-in has
  ended".
- It is a vanilla zustand store, so `api.ts` and the router's `beforeLoad` can read it outside React.

```ts
import {
  type AuthSession,
  staffAuthRoutes,
  staffMeRoutes,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  type StaffTwoStepSetupResult,
} from '@omnivo/contracts';

import { call, refreshSession } from './api';
import { queryClient } from './query-client';
import { sessionStore } from './session-store';

// A token in hand: ask who it belongs to, then show the console. Nothing a person saw before
// (the team list, the audit log) may show for a moment in the next person's sign-in, so the cache
// is cleared before the store says signed in
export async function startSession(session: AuthSession): Promise<void> {
  sessionStore.getState().setAccessToken(session.accessToken);
  try {
    const me = await call(staffMeRoutes.me);
    queryClient.clear();
    sessionStore.getState().signIn(me);
  } catch (error) {
    // A token with no `me` is no sign-in: it must not stay in the store for the next request
    sessionStore.getState().signOut();
    throw error;
  }
}

// A reload loses the token in memory; the httpOnly refresh cookie brings a new one. One promise at
// module level: StrictMode and two routes asking together still send one refresh
let restoring: Promise<void> | null = null;

export function restoreSession(): Promise<void> {
  restoring ??= (async () => {
    try {
      const session = await refreshSession();
      if (session) {
        await startSession(session);
        return;
      }
    } catch {
      // No answer (the API is down, no connection): the sign-in page, where a try says why.
      // Rejecting here would break every route's beforeLoad for good
    }
    sessionStore.getState().signOut();
  })();
  return restoring;
}

// The password step (decision 2). The answer says which step comes next: the code, or the setup
// of the authenticator app at the first sign-in. No token yet, and nothing in the store changes
export function checkPassword(input: StaffSignInInput): Promise<StaffSignInResult> {
  return call(staffAuthRoutes.signIn, { body: input });
}

// The code step, with the app's code or a recovery code: the sign-in starts
export async function finishSignIn(input: StaffTwoStepInput): Promise<void> {
  await startSession(await call(staffAuthRoutes.twoStep, { body: input }));
}

// The setup's code. The answer holds the session and the ten recovery codes, but the session does
// not start here: the codes page shows first, and the console opens only after the person says
// they saved them (startSession then). A reload in between still signs in, with the cookie the
// answer set, but the codes are gone; the page warns before it is left
export function setUpTwoStep(input: StaffTwoStepSetupInput): Promise<StaffTwoStepSetupResult> {
  return call(staffAuthRoutes.setUpTwoStep, { body: input });
}

// The server ends the sign-in behind the cookie and clears it. Any failure still signs out here:
// the token goes from memory, and the cookie's sign-in ends by itself within 12 hours
export async function signOut(): Promise<void> {
  try {
    await call(staffAuthRoutes.signOut);
  } catch {
    // Nothing to do: the person asked to leave, and leaves
  }
  queryClient.clear();
  sessionStore.getState().signOut();
}
```

- `startSession()` clears the query cache *before* the store says signed in. Otherwise the last person's team list
  could show for a moment in the next person's sign-in on the same browser.
- If `GET /admin/me` fails, `startSession()` takes the token out of the store again. A token with no `me` is not a
  sign-in, and the next request must not send it.
- `restoreSession()` runs once per page load (one promise at module level), however many routes ask for it at the same
  time. It never rejects: a rejected promise there would break every route's `beforeLoad` until a reload. With no
  answer from the API, the person sees the sign-in page, and a try there says what is wrong.
- `setUpTwoStep()` does **not** start the session, unlike `finishSignIn()`. The setup's answer has the token and the
  ten codes, and the codes page must show first. The console opens only when the person says they saved the codes.
  The API has already set the refresh cookie by then, so a reload on the codes page would sign in, and the codes would
  be gone. The codes page warns before a reload (see below).
- `signOut()` signs out here even when the request fails. The person asked to leave; the token leaves memory at once,
  and the cookie's sign-in ends by itself within 12 hours at most.

```ts
import { QueryClient } from '@tanstack/react-query';

import { ApiRequestError } from './api';

// A 4xx says the same thing however often it is asked (no permission, a wrong id). Only no answer
// and a 5xx are tried again
function shouldRetry(failureCount: number, error: Error): boolean {
  if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

// One client, at module level, so session.ts can clear it outside React
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetry,
    },
  },
});
```

The ERP app's client: a 4xx is not tried again (it would give the same answer), and lists stay fresh for 30 seconds.

```ts
import { isErrorCode } from '@omnivo/contracts';
import { i18n } from '@omnivo/i18n';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiRequestError } from './api';

// The words of a refusal, with its params: "Tries left: 3." (two_step_code_wrong), "Wait 15
// minutes" (staff_sign_in_too_many). The ERP app keeps only the code in a form's error and lets
// Field and FormAlert write it, so the words follow a change of language. The console has one
// language (decision 7), and some of its refusals carry params, which a code alone loses: so the
// words are written here, once. Field and FormAlert show a message that is not a code as it is
export function problemText(error: ApiRequestError): string {
  return i18n.t(`errors.${error.code}`, { ...error.problem.params });
}

// The server's error into react-hook-form: under its box when the problem names one (its code, as
// in the ERP app), else at the top of the form with its words ('root.server', which the next
// submit clears by itself)
export function applyApiError<TValues extends FieldValues>(
  error: unknown,
  // From schema.keyof().options: matches the server's string names to typed field names
  fieldNames: readonly Path<TValues>[],
  setError: UseFormSetError<TValues>,
): void {
  // Not an ApiRequestError = a bug in our own code (no connection is an ApiRequestError too)
  if (!(error instanceof ApiRequestError)) {
    setError('root.server', { message: 'unknown_error' });
    return;
  }
  let placed = false;
  for (const [field, codes] of Object.entries(error.problem.fieldErrors ?? {})) {
    // find: string → Path<TValues> without a cast; a name the form does not have is left out
    const name = fieldNames.find((candidate) => candidate === field);
    const first = codes[0];
    if (name && first !== undefined) {
      setError(name, { message: isErrorCode(first) ? first : 'invalid_value' });
      placed = true;
    }
  }
  if (!placed) setError('root.server', { message: problemText(error) });
}

// What a refused code means, for the three code boxes (the app's code, a recovery code, the
// setup's first code). 'ended': the 5th wrong code (triesLeft 0) or a challenge older than 5
// minutes (staff_challenge_ended); a new challenge needs the password again. 'wrong': a code that
// is not right, with the tries left in its words. null: any other refusal, for applyApiError
export type CodeRefusal = { kind: 'ended' } | { kind: 'wrong'; text: string } | null;

export function codeRefusal(error: unknown): CodeRefusal {
  if (!(error instanceof ApiRequestError)) return null;
  if (error.code === 'staff_challenge_ended') return { kind: 'ended' };
  if (error.code !== 'two_step_code_wrong' && error.code !== 'recovery_code_wrong') return null;
  return error.problem.params?.triesLeft === 0
    ? { kind: 'ended' }
    : { kind: 'wrong', text: problemText(error) };
}
```

- **`problemText()`** writes a refusal's words with its params. The ERP app puts only the code in a form's error, and
  `Field` and `FormAlert` write the words, so they change with the language. But some staff refusals have params that
  a code alone loses: "Tries left: 3." (`two_step_code_wrong`) and "Wait 15 minutes" (`staff_sign_in_too_many`). The
  console has one language, so it writes the words once, when the error happens. `Field` and `FormAlert` show a
  message that is not an error code as it is.
- **`applyApiError()`** still puts a field's own error under its box as a code (as in the ERP app), and every other
  refusal at the top of the form, with its words.
- **`codeRefusal()`** is shared by the three code boxes (the app's code, a recovery code, the setup's first code). The
  API refuses a wrong code with its `triesLeft`. At the fifth wrong code (`triesLeft: 0`) it also deletes the
  challenge, and a challenge older than 5 minutes is `staff_challenge_ended`. In both cases the code page can't go on,
  because a new challenge needs the password. So both are `ended`, and the page goes back to the password.

```ts
import type { StaffPermission } from '@omnivo/contracts';

import type { AdminMessages } from '@omnivo/i18n/admin';

// Each permission's name under admin.permissions. A map, because the permission's own key has dots
// that i18next would read as levels. satisfies: a new staff permission does not compile until it
// has a name here, and a name must exist in the words
export const PERMISSION_NAMES = {
  'platform.plans.read': 'plansRead',
  'platform.plans.manage': 'plansManage',
  'platform.plans.publish': 'plansPublish',
  'platform.staff.manage': 'staffManage',
  'platform.audit.read': 'auditRead',
} as const satisfies Record<StaffPermission, keyof AdminMessages['permissions']>;

// The browser's own time zone, for the times the console shows (when a sign-in ends). The team is
// in Dhaka, but a staff member abroad reads their own clock; the console belongs to no workspace,
// so there is no workspace time zone to use
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
```

- `PERMISSION_NAMES` is checked both ways by `satisfies`: a new staff permission does not compile until it has a name,
  and a name must exist in the words.
- `localTimeZone()`: the console belongs to no workspace, so there is no workspace time zone. A time is shown on the
  reader's own clock.

```ts
import { UserAccountIcon } from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { StaffPermission } from '@omnivo/contracts';
import type { AdminMessages } from '@omnivo/i18n/admin';

// The console's sidebar (decision 7: one list of links, no module rail). Each link names the
// permission its page needs, the same one its routes check (null = anyone on the team, like
// GET /admin/me). Hiding a link is only a convenience: StaffGuard is the real check.

// The pages a link opens. A list of its own, so a link to a page that does not exist is a compile
// error here and in the shell's typed <Link>. Parts 6 and 7 add the plans, the releases, the team
// and the audit log in front of Your account
type LinkTo = '/account';

export interface NavLinkDef {
  to: LinkTo;
  label: keyof AdminMessages['nav'];
  icon: IconSvgElement;
  permission: StaffPermission | null;
}

// Typed as the interface, not `as const`: with one link and no permission, `as const` would make
// `permission` the literal null, and the filter below an "always true" the linter refuses
export const NAV_LINKS: readonly NavLinkDef[] = [
  { to: '/account', label: 'account', icon: UserAccountIcon, permission: null },
];

export function visibleLinks(permissions: readonly StaffPermission[]): NavLinkDef[] {
  return NAV_LINKS.filter(
    (link) => link.permission === null || permissions.includes(link.permission),
  );
}

// Where `/` goes: the first link the person may open. Your account needs no permission, so there
// is always one
export function landingFor(permissions: readonly StaffPermission[]): NavLinkDef['to'] {
  return visibleLinks(permissions)[0]?.to ?? '/account';
}
```

- `LinkTo` lists the pages a link may open, so a link to a page that does not exist is a compile error here, and the
  shell's typed `<Link>` checks it again. Parts 6 and 7 add their pages to it.
- `NAV_LINKS` is typed as `readonly NavLinkDef[]`, not `as const`. With one link that needs no permission, `as const`
  would type `permission` as the literal `null`, and the lint rule `no-unnecessary-condition` refuses
  `link.permission === null` as "always true". Typed as the interface, the check stays honest when parts 6 and 7 add
  links that need a permission.
- `landingFor()`: `/` opens the first page the role may open. Your account needs no permission, so there is always
  one.

```tsx
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  redirect,
} from '@tanstack/react-router';

import { landingFor } from './lib/nav';
import { restoreSession } from './lib/session';
import { sessionStore } from './lib/session-store';

const rootRoute = createRootRoute({ component: Outlet });

// Each page is its own chunk (lazyRouteComponent), as in the ERP app: the sign-in page does not
// download the shell's menus or the plan editor

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  // Someone already signed in goes to the console
  beforeLoad: async () => {
    await restoreSession();
    if (sessionStore.getState().status === 'signed-in') throw redirect({ to: '/' });
  },
  component: lazyRouteComponent(() => import('./routes/sign-in'), 'SignInPage'),
});

// A pathless layout: every page under it needs a sign-in, and sits inside the shell
const consoleRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'console',
  beforeLoad: async () => {
    await restoreSession();
    if (sessionStore.getState().status !== 'signed-in') throw redirect({ to: '/sign-in' });
  },
  component: lazyRouteComponent(() => import('./routes/shell'), 'Shell'),
});

// `/` has no page of its own: it opens the first page the person's role may open
const indexRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: landingFor(sessionStore.getState().me?.permissions ?? []) });
  },
});

const accountRoute = createRoute({
  getParentRoute: () => consoleRoute,
  path: '/account',
  component: lazyRouteComponent(() => import('./routes/account'), 'AccountPage'),
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  consoleRoute.addChildren([indexRoute, accountRoute]),
]);

export const router = createRouter({
  routeTree,
  // Pointing at a link downloads its page; the click then paints at once (as in the ERP app)
  defaultPreload: 'intent',
  defaultPreloadDelay: 50,
});

// Typed links: <Link to="/acount"> is a compile error
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
```

- `/sign-in` sends someone who is already signed in to `/`.
- `console` is a layout route with no path. Every page under it needs a sign-in, and is drawn inside the shell.
- `/` has no page. Its `beforeLoad` sends the person to `landingFor()` of their permissions.
- Each page is its own chunk, and the router downloads a page while the pointer is on its link (`defaultPreload:
  'intent'`), as in the ERP app.

```tsx
import './styles.css';
// The console's words (admin.*). This import also starts i18next in English (the main entry)
// before the first render, so the first paint never shows a key
import '@omnivo/i18n/admin';

import { Toaster } from '@omnivo/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { queryClient } from './lib/query-client';
import { router } from './router';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root is missing from index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
    {/* Outside the routes: a toast stays when the page changes */}
    <Toaster />
  </StrictMode>,
);
```

Importing `@omnivo/i18n/admin` first also starts i18next (the main entry runs when the admin entry imports it), so the
first paint never shows a key like `admin.signIn.title`.

### The sign-in screens

```tsx
import { useLocale } from '@omnivo/i18n';
import { Card, cn, Logo } from '@omnivo/ui';
import type { ReactNode } from 'react';

// Decision 7: the sign-in is one centered card, without the ERP's side panel (that panel sells the
// product to a customer; the team needs none of it). The frame is the invitation page's: the logo
// at the top, the card in the middle of what is left. 420px holds the password form; the setup's
// QR code and the recovery codes need 480px
export function SignInFrame({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  const { t } = useLocale();
  return (
    <div className="flex min-h-dvh flex-col bg-bg px-4 py-8 sm:px-16">
      <div className="flex items-center gap-2.5">
        <Logo />
        {/* Which console this is, next to the same logo as the ERP: a staff member who has both
            open must never type a staff password into the wrong one */}
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-caption font-medium text-brand">
          {t('admin.badge')}
        </span>
      </div>
      <main className="flex flex-1 items-center justify-center py-10">
        {/* The wizard panel's padding: 32px, 22px on a phone */}
        <Card className={cn('w-full p-[22px] sm:p-8', wide ? 'max-w-[480px]' : 'max-w-[420px]')}>
          {children}
        </Card>
      </main>
    </div>
  );
}
```

Decision 7: one centered card, without the ERP's side panel. That panel sells the product to a new customer; the team
needs none of it. The "Admin" pill next to the logo tells the two sign-in pages apart: a staff member who has both
open must never type their staff password into the wrong one. The card is 420px for the password and the codes, and
480px for the setup, which holds the QR code and the key.

```tsx
import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';

// The neutral document notice of the ERP app (CLAUDE.md → Document notice: subtle, ink-2,
// InformationCircle), for a line that says what happened and is no error: the sign-in ended after
// its 12 hours. The ERP's DocumentNotice lives in apps/app, which the console never imports
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-control bg-subtle px-3 py-2.5 text-body-sm text-ink-2"
    >
      <HugeiconsIcon
        icon={InformationCircleIcon}
        size={17}
        strokeWidth={1.5}
        className="mt-px shrink-0"
      />
      <span>{children}</span>
    </p>
  );
}
```

The ERP's neutral document notice, for "Your sign-in has ended". That is not an error, so not the red `FormAlert`. The
ERP's own `DocumentNotice` lives in `apps/app`, and one app never imports another's code.

```tsx
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

// "Sign in with another account": back to the password, as a text link under a step's form
export function BackLink({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-ink-2 underline-offset-[3px] hover:underline"
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
      {label}
    </button>
  );
}
```

"Sign in with another account". It is its own file because both the code steps (`routes/sign-in.tsx`) and the setup
(`components/two-step-setup.tsx`) use it. If the setup imported it from `sign-in.tsx`, the two files would import each
other (sign-in loads the setup with `import()`), and `pnpm boundaries` refuses a circular import.

```tsx
import {
  Key01Icon,
  LockPasswordIcon,
  Mail01Icon,
  SmartPhone01Icon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type StaffSignInResult,
  staffSignInInputSchema,
  staffTwoStepInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, FormAlert, TextField } from '@omnivo/ui';
import { useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { BackLink } from '../components/back-link';
import { Notice } from '../components/notice';
import { SignInFrame } from '../components/sign-in-frame';
import { applyApiError, codeRefusal } from '../lib/form-errors';
import { checkPassword, finishSignIn } from '../lib/session';
import { useSession } from '../lib/session-store';

// The setup and the recovery codes, with the QR code's library: only a first sign-in (or one after
// a reset) needs them, so every other sign-in never downloads them
const TwoStepSetup = lazy(async () => ({
  default: (await import('../components/two-step-setup')).TwoStepSetup,
}));

const PASSWORD_FIELDS = staffSignInInputSchema.keyof().options;
// The union's two shapes as two forms, like the invitation page: one useForm over the union would
// type every box as "this or that". The contract's order: [0] = the app's code, [1] = recovery
const [appCodeSchema, recoveryCodeInputSchema] = staffTwoStepInputSchema.options;
const CODE_FIELDS = appCodeSchema.keyof().options;
const RECOVERY_FIELDS = recoveryCodeInputSchema.keyof().options;

// Where the sign-in is. The challenge (decision 2) is in memory only: a reload starts again at the
// password, which is what a challenge of 5 minutes and 5 tries is for
type Step =
  | { kind: 'password'; email: string; alert: string | null }
  | { kind: 'code'; email: string; challenge: string; recovery: boolean }
  | {
      kind: 'setup';
      email: string;
      result: Extract<StaffSignInResult, { step: 'setup' }>;
    };

export function SignInPage() {
  const { t } = useLocale();
  const [step, setStep] = useState<Step>({ kind: 'password', email: '', alert: null });

  // A challenge that ended (5 minutes, or the 5th wrong code) can't be tried again: back to the
  // password, with the reason above the form. The email stays, so only the password is typed again
  const ended = (email: string) => {
    setStep({ kind: 'password', email, alert: t('errors.staff_challenge_ended') });
  };
  const back = (email: string) => {
    setStep({ kind: 'password', email, alert: null });
  };

  if (step.kind === 'setup') {
    return (
      <SignInFrame wide>
        <Suspense fallback={null}>
          <TwoStepSetup
            email={step.email}
            result={step.result}
            onEnded={() => {
              ended(step.email);
            }}
            onBack={() => {
              back(step.email);
            }}
          />
        </Suspense>
      </SignInFrame>
    );
  }

  return (
    <SignInFrame>
      {step.kind === 'password' ? (
        <PasswordStep
          email={step.email}
          alert={step.alert}
          onNext={(result, email) => {
            setStep(
              result.step === 'setup'
                ? { kind: 'setup', email, result }
                : { kind: 'code', email, challenge: result.challenge, recovery: false },
            );
          }}
        />
      ) : step.recovery ? (
        <RecoveryStep
          challenge={step.challenge}
          onEnded={() => {
            ended(step.email);
          }}
          onSwitch={() => {
            setStep({ ...step, recovery: false });
          }}
          onBack={() => {
            back(step.email);
          }}
        />
      ) : (
        <CodeStep
          challenge={step.challenge}
          onEnded={() => {
            ended(step.email);
          }}
          onSwitch={() => {
            setStep({ ...step, recovery: true });
          }}
          onBack={() => {
            back(step.email);
          }}
        />
      )}
    </SignInFrame>
  );
}

function PasswordStep({
  email,
  alert,
  onNext,
}: {
  email: string;
  alert: string | null;
  onNext: (result: StaffSignInResult, email: string) => void;
}) {
  const { t } = useLocale();
  const [showPassword, setShowPassword] = useState(false);
  // Why the sign-in page shows: the sign-in ended after its 12 hours (api.ts). It stays until the
  // next sign-in, which clears it (session-store.ts)
  const notice = useSession((state) => state.notice);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({
    // The API's own schema: the same rules and the same codes as the server's
    resolver: zodResolver(staffSignInInputSchema, { error: contractErrorMap }),
    defaultValues: { email, password: '' },
  });

  // Back from a code step with the email already there: the password box takes the focus
  useEffect(() => {
    setFocus(email === '' ? 'email' : 'password');
  }, [email, setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      onNext(await checkPassword(values), values.email);
    } catch (error) {
      // invalid_credentials (a wrong password, or someone not on the team: one answer, decision
      // 2), staff_sign_in_too_many with its minutes, admin_console_off, staff_origin_refused
      applyApiError(error, PASSWORD_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.signIn.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.signIn.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {notice === 'session_ended' && <Notice>{t('admin.signIn.sessionEnded')}</Notice>}
        {/* The ended challenge's words come from the step before; the server's come from this
            form's own submit. The second one wins: it is newer */}
        {errors.root?.server?.message ? (
          <FormAlert message={errors.root.server.message} />
        ) : (
          alert && <FormAlert message={alert} />
        )}
        <TextField
          label={t('admin.signIn.email')}
          icon={Mail01Icon}
          type="email"
          autoComplete="username"
          placeholder="name@omnivosoft.com"
          {...register('email')}
          error={errors.email?.message}
        />
        <TextField
          label={t('admin.signIn.password')}
          icon={LockPasswordIcon}
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder={t('admin.signIn.passwordPlaceholder')}
          {...register('password')}
          error={errors.password?.message}
          trailing={
            <button
              type="button"
              aria-label={
                showPassword ? t('admin.signIn.hidePassword') : t('admin.signIn.showPassword')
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
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.signIn.submitting') : t('admin.signIn.submit')}
        </Button>
      </form>
    </>
  );
}

// The code steps. A wrong code says how many tries are left; the 5th one, or a challenge older than
// 5 minutes, goes back to the password (codeRefusal in form-errors.ts)
interface CodeStepProps {
  challenge: string;
  onEnded: () => void;
  onSwitch: () => void;
  onBack: () => void;
}

function CodeStep({ challenge, onEnded, onSwitch, onBack }: CodeStepProps) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(appCodeSchema, { error: contractErrorMap }),
    defaultValues: { method: 'code' as const, challenge, code: '' },
  });

  useEffect(() => {
    setFocus('code');
  }, [setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await finishSignIn(values);
      await navigate({ to: '/' });
    } catch (error) {
      const refusal = codeRefusal(error);
      if (refusal?.kind === 'ended') {
        onEnded();
        return;
      }
      // Under the box, with the tries left; the box is emptied for the next code
      if (refusal?.kind === 'wrong') {
        resetField('code');
        setError('code', { message: refusal.text }, { shouldFocus: true });
        return;
      }
      applyApiError(error, CODE_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.code.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.code.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('admin.code.label')}
          icon={SmartPhone01Icon}
          // numeric: a phone shows the digit pad. one-time-code: a password manager that keeps the
          // authenticator (1Password) offers the code itself
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123 456"
          {...register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.code.submitting') : t('admin.code.submit')}
        </Button>
      </form>
      <StepLinks switchLabel={t('admin.code.useRecovery')} onSwitch={onSwitch} onBack={onBack} />
    </>
  );
}

function RecoveryStep({ challenge, onEnded, onSwitch, onBack }: CodeStepProps) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(recoveryCodeInputSchema, { error: contractErrorMap }),
    defaultValues: { method: 'recovery' as const, challenge, code: '' },
  });

  useEffect(() => {
    setFocus('code');
  }, [setFocus]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await finishSignIn(values);
      await navigate({ to: '/' });
    } catch (error) {
      const refusal = codeRefusal(error);
      if (refusal?.kind === 'ended') {
        onEnded();
        return;
      }
      if (refusal?.kind === 'wrong') {
        resetField('code');
        setError('code', { message: refusal.text }, { shouldFocus: true });
        return;
      }
      applyApiError(error, RECOVERY_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.code.recoveryTitle')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.code.recoverySubtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-[18px]">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <TextField
          label={t('admin.code.recoveryLabel')}
          icon={Key01Icon}
          // Off: a recovery code must never be saved or offered again by the browser. The schema
          // takes small letters and dashes too (recoveryCodeSchema), so it is typed as printed
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="7KQ2-M9XD-4PRT"
          {...register('code')}
          error={errors.code?.message}
        />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.code.submitting') : t('admin.code.submit')}
        </Button>
      </form>
      <StepLinks switchLabel={t('admin.code.useApp')} onSwitch={onSwitch} onBack={onBack} />
    </>
  );
}

// The two ways out of a code step, as text links under the form
function StepLinks({
  switchLabel,
  onSwitch,
  onBack,
}: {
  switchLabel: string;
  onSwitch: () => void;
  onBack: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-7 grid justify-items-center gap-3 text-body-sm">
      <button
        type="button"
        onClick={onSwitch}
        className="font-medium text-brand underline-offset-[3px] hover:underline"
      >
        {switchLabel}
      </button>
      <BackLink onBack={onBack} label={t('admin.code.back')} />
    </div>
  );
}
```

The page keeps one `Step` in its state: the password, a code step (the app's code or a recovery code) or the setup.

- **The challenge stays in memory.** A reload starts again at the password, which is what a challenge of 5 minutes and
  5 tries is meant for. Nothing about the sign-in is stored in the browser.
- **`ended()`** is where a challenge that can't go on leads: back to the password, with "This sign-in has ended. Sign
  in again with your password." above the form. The email stays filled in, and the focus goes to the password box
  (`setFocus`), so only the password is typed again.
- **The setup is a lazy chunk** (`lazy(() => import('../components/two-step-setup'))`). Only a first sign-in, or the
  first after a reset, needs it and the QR library. Every other sign-in never downloads them.
- **Two forms for the two kinds of code**, like the invitation page. The contract's `staffTwoStepInputSchema` is a
  union of `method: 'code'` and `method: 'recovery'`. One `useForm` over the union would type each box as "this or
  that". `.options[0]` and `.options[1]` are the two shapes, in the contract's order.
- **The password step's errors.** A wrong password and a right password of someone who is not on the team get the same
  `invalid_credentials` (decision 2), so the page can't tell them apart either. `staff_sign_in_too_many` says how many
  minutes to wait, through `problemText`.
- **The alert above the password form.** `alert` (from the step before) shows only while the form has no error of its
  own. After a new submit, the server's newer answer takes its place.
- **The code box.** `inputMode="numeric"` gives a phone the digit pad. `autoComplete="one-time-code"` lets a password
  manager that keeps the authenticator (1Password does) offer the code itself. The schema removes spaces, so "123 456"
  works.
- **A wrong code** goes under the box, with the tries left, and the box is emptied (`resetField`) so the next code is
  typed fresh. `shouldFocus: true` puts the focus back in the box.
- **The recovery box.** `autoComplete="off"`: a browser must never save a recovery code or offer it again.
  `autoCapitalize="characters"` and `spellCheck={false}`: a phone does not change the letters. The contract's schema
  takes small letters and dashes too, so a code is typed as it is printed.
- After the code, `navigate({ to: '/' })`. `/` sends the person to their first page.

```tsx
import { useMemo } from 'react';
import { encode } from 'uqr';

// The setup's QR code (decision 3): the otpauth:// address the authenticator app reads. uqr only
// works out the dark and light squares; we draw them as one SVG path, so no HTML from a library is
// put into the page. ecc 'M' (15%) reads well off a laptop screen with a glare; the address is short
// (about 120 characters), so the code stays small. border 4 is the quiet zone the QR standard asks
// for: without it some phone cameras do not find the code's corners
export function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const { path, width } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 4 });
    // One "M x y h1 v1 h-1 z" per dark square. A path, not a <rect> each: about 600 elements less
    let d = '';
    qr.data.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) d += `M${String(x)} ${String(y)}h1v1h-1z`;
      });
    });
    return { path: d, width: qr.size };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(width)} ${String(width)}`}
      width={size}
      height={size}
      // crispEdges: no blurred seams between squares when the size is not a whole multiple
      shapeRendering="crispEdges"
      className="rounded-lg border border-line"
    >
      {/* The one place with raw colors (CLAUDE.md asks for tokens): a QR code must be dark on light
          in both themes, because cameras read it that way, and the tokens turn light in the dark
          theme. Black on white, like the parcel label and the receipt */}
      <rect width={width} height={width} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
```

- `uqr` only works out which squares are dark. The component draws them itself as one SVG `path`, so no HTML from a
  library goes into the page, and there is no `dangerouslySetInnerHTML`. One path, not a `<rect>` per square: about
  600 elements fewer.
- `ecc: 'M'` corrects up to 15% damage, which helps a phone camera read a laptop screen with a glare on it. The
  address is short (about 120 characters), so the code stays small.
- `border: 4` is the quiet zone (the empty margin) the QR standard asks for. Without it, some cameras do not find the
  code's corners.
- `shapeRendering="crispEdges"`: no thin light lines between the squares when the size is not a whole number of
  pixels per square.
- **The one place with raw colors.** The design system asks for tokens, but a QR code must be dark on light in both
  themes, because cameras read it that way. In the dark theme the tokens turn light. So the code is black on white,
  like the parcel label and the receipt.

```tsx
import { Copy01Icon, Download04Icon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthSession,
  contractErrorMap,
  type StaffSignInResult,
  staffTwoStepSetupInputSchema,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Checkbox, FormAlert, TextField, toast } from '@omnivo/ui';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { ApiRequestError } from '../lib/api';
import { applyApiError, codeRefusal, problemText } from '../lib/form-errors';
import { setUpTwoStep, startSession } from '../lib/session';
import { BackLink } from './back-link';
import { QrCode } from './qr-code';

const SETUP_FIELDS = staffTwoStepSetupInputSchema.keyof().options;

type SetupResult = Extract<StaffSignInResult, { step: 'setup' }>;

// The first sign-in, or the first after a super admin's reset (decision 3): set up the app, then
// save the recovery codes. Its own chunk with the QR code's library (sign-in.tsx loads it)
export function TwoStepSetup({
  email,
  result,
  onEnded,
  onBack,
}: {
  email: string;
  result: SetupResult;
  onEnded: () => void;
  onBack: () => void;
}) {
  // The setup's answer: the session (not started yet) and the ten codes, shown once
  const [done, setDone] = useState<{ session: AuthSession; codes: string[] } | null>(null);
  if (done) return <RecoveryCodes email={email} session={done.session} codes={done.codes} />;
  return (
    <SetupForm
      result={result}
      onEnded={onEnded}
      onBack={onBack}
      onDone={(session, codes) => {
        setDone({ session, codes });
      }}
    />
  );
}

// "AB3D EF5G …": the key in groups of four, the way authenticator apps print it, so typing it by
// hand is easier to check. The spaces are only shown; every app takes the key with or without them
function groupKey(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret;
}

async function copy(text: string, done: string, failed: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    // The clipboard needs the page's focus and a secure address; it can still refuse
    toast(failed);
  }
}

function SetupForm({
  result,
  onEnded,
  onBack,
  onDone,
}: {
  result: SetupResult;
  onEnded: () => void;
  onBack: () => void;
  onDone: (session: AuthSession, codes: string[]) => void;
}) {
  const { t } = useLocale();
  const {
    register,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(staffTwoStepSetupInputSchema, { error: contractErrorMap }),
    defaultValues: { challenge: result.challenge, code: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const answer = await setUpTwoStep(values);
      onDone(answer.session, answer.recoveryCodes);
    } catch (error) {
      const refusal = codeRefusal(error);
      if (refusal?.kind === 'ended') {
        onEnded();
        return;
      }
      if (refusal?.kind === 'wrong') {
        resetField('code');
        setError('code', { message: refusal.text }, { shouldFocus: true });
        return;
      }
      applyApiError(error, SETUP_FIELDS, setError);
    }
  });

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.setup.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.setup.subtitle')}</p>
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-8 grid gap-6">
        {errors.root?.server?.message && <FormAlert message={errors.root.server.message} />}
        <ol className="grid gap-6">
          <SetupStepItem number={1} text={t('admin.setup.scan')}>
            <div className="mt-4 grid justify-items-center gap-4 sm:justify-items-start">
              <QrCode value={result.otpauthUri} label={t('admin.setup.qrLabel')} />
              <div className="grid w-full gap-2">
                <p className="text-label text-ink-3">{t('admin.setup.cantScan')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {/* select-all: one click takes the whole key, for a copy by hand. It wraps only at
                      the spaces between groups, never inside one */}
                  <code
                    aria-label={t('admin.setup.keyLabel')}
                    className="min-w-0 flex-1 rounded-lg bg-subtle px-3 py-2 font-mono text-body-sm text-ink select-all"
                  >
                    {groupKey(result.secret)}
                  </code>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void copy(
                        result.secret,
                        t('admin.setup.keyCopied'),
                        t('admin.setup.copyFailed'),
                      )
                    }
                  >
                    <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
                    {t('admin.setup.copyKey')}
                  </Button>
                </div>
              </div>
            </div>
          </SetupStepItem>
          <SetupStepItem number={2} text={t('admin.setup.type')}>
            <div className="mt-4">
              <TextField
                label={t('admin.code.label')}
                icon={SmartPhone01Icon}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123 456"
                {...register('code')}
                error={errors.code?.message}
              />
            </div>
          </SetupStepItem>
        </ol>
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('admin.setup.submitting') : t('admin.setup.submit')}
        </Button>
      </form>
      <div className="mt-7 grid justify-items-center text-body-sm">
        <BackLink label={t('admin.code.back')} onBack={onBack} />
      </div>
    </>
  );
}

// A numbered step: a real sequence, so numbers are right here (CLAUDE.md → Stepper). The circle is
// the stepper's 26px one, in brand-soft: neither step is done yet
function SetupStepItem({
  number,
  text,
  children,
}: {
  number: number;
  text: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[26px_minmax(0,1fr)] gap-x-3">
      <span
        aria-hidden="true"
        className="grid size-[26px] place-items-center rounded-full bg-brand-soft text-caption font-medium text-brand tabular-nums"
      >
        {number}
      </span>
      <div className="min-w-0">
        <p className="pt-0.5 text-body-sm text-ink">{text}</p>
        {children}
      </div>
    </li>
  );
}

// The ten codes, once, as the API prints them (7KQ2-M9XD-4PRT: staff-auth.service.ts formats them,
// so formatting them here again would double the dashes). The console opens only after the box is ticked, and leaving the page before
// that asks first (beforeunload): a reload would still sign in (the cookie is set), but the codes
// would be gone, and the next lost phone would need a super admin
function RecoveryCodes({
  email,
  session,
  codes,
}: {
  email: string;
  session: AuthSession;
  codes: string[];
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    // preventDefault is what asks; the browser writes its own words (a page can't set them)
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  // A text file, made in the browser: the codes never go to a server to come back as a download
  const download = () => {
    const text = [
      t('admin.codes.fileTitle', { email }),
      t('admin.codes.fileNote'),
      '',
      ...codes,
      '',
    ].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'omnivo-admin-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const open = async () => {
    setOpening(true);
    setFailure(null);
    try {
      await startSession(session);
      await navigate({ to: '/' });
    } catch (error) {
      setFailure(error instanceof ApiRequestError ? problemText(error) : 'unknown_error');
      setOpening(false);
    }
  };

  return (
    <>
      <h1 className="text-[28px] leading-[1.2]">{t('admin.codes.title')}</h1>
      <p className="mt-2 text-ink-2">{t('admin.codes.subtitle')}</p>
      <div className="mt-8 grid gap-[18px]">
        {failure && <FormAlert message={failure} />}
        <ul
          aria-label={t('admin.codes.listLabel')}
          className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-control border border-line p-4 font-mono text-body-sm text-ink tabular-nums"
        >
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void copy(codes.join('\n'), t('admin.codes.copied'), t('admin.setup.copyFailed'))
            }
          >
            <HugeiconsIcon icon={Copy01Icon} size={17} strokeWidth={1.5} />
            {t('admin.codes.copy')}
          </Button>
          <Button variant="secondary" size="sm" onClick={download}>
            <HugeiconsIcon icon={Download04Icon} size={17} strokeWidth={1.5} />
            {t('admin.codes.download')}
          </Button>
        </div>
        <Checkbox
          id="codes-saved"
          label={t('admin.codes.saved')}
          checked={saved}
          // Radix gives true | false | 'indeterminate'; only a real tick counts
          onCheckedChange={(checked) => {
            setSaved(checked === true);
          }}
        />
        <Button className="w-full" disabled={!saved || opening} onClick={() => void open()}>
          {t('admin.codes.continue')}
        </Button>
      </div>
    </>
  );
}
```

**The setup:**

- The key is shown in groups of four ("TLGQ C3GX …"), the way authenticator apps print it, so typing it by hand is
  easier to check. The spaces are for reading only: every app takes the key with or without them. "Copy key" copies the
  key without spaces. The box wraps only at those spaces; the first version also used `break-all`, which cut a group in
  two on a narrow card.
- `select-all`: one click selects the whole key, for a copy by hand when the clipboard refuses.
- `copy()` catches a refusal of the clipboard (it needs the page's focus and a secure address) and says to copy by
  hand, the ERP's own words for it.
- The numbered steps use the stepper's 26px circle, in `brand-soft`: the steps are a real order (CLAUDE.md →
  Stepper), and neither is done yet.

**The recovery codes:**

- **They are shown exactly as the API sends them** (`7KQ2-M9XD-4PRT`). The API formats them already
  (`staff-auth.service.ts`, `formatRecoveryCode`). The first version formatted them again, and the screen showed
  `V234--DPJ-R-D8-TZ`. The smoke run against the real API found it (see "Check").
- "Open the console" stays disabled until the box is ticked. Only then does `startSession()` run.
- `beforeunload`: while the codes are on the screen, leaving or reloading the page asks first. A reload would still
  sign in (the cookie is set), but the codes would be gone, and the next lost phone would need a super admin. The
  browser writes the question itself; a page can't choose the words. The listener is removed when the page moves on.
- "Download" makes the text file in the browser (`Blob` and `URL.createObjectURL`). The codes never go to a server to
  come back as a download. `revokeObjectURL` frees the memory at once.
- If `startSession()` fails (no connection), the error shows above the codes and the button works again. The codes are
  still on the screen.

### The shell and Your account

```tsx
import { Logout01Icon, UnfoldMoreIcon, UserCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale } from '@omnivo/i18n';
import {
  AppShell,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Logo,
  NavGroup,
  NavItem,
  SidebarNav,
} from '@omnivo/ui';
import { createLink, Navigate, Outlet, useNavigate } from '@tanstack/react-router';

import { visibleLinks } from '../lib/nav';
import { signOut } from '../lib/session';
import { useSession } from '../lib/session-store';

// A router link that looks like the ERP's sidebar item. The active state comes from aria-current,
// which the router's Link sets (CLAUDE.md → Sidebar nav)
const NavLink = createLink(NavItem);

// The console's frame: the ERP's AppShell without the module rail (decision 7). The sidebar is the
// links the person's role may open; the account menu holds who they are and Sign out
export function Shell() {
  const { t } = useLocale();
  const me = useSession((state) => state.me);
  const status = useSession((state) => state.status);
  const navigate = useNavigate();

  // The sign-in ended while a page was open (api.ts: the refresh was refused). beforeLoad runs only
  // when the page changes, so the shell itself sends the person to the sign-in page, which says why
  if (status !== 'signed-in' || me === null) return <Navigate to="/sign-in" />;

  const leave = async () => {
    await signOut();
    await navigate({ to: '/sign-in' });
  };

  const menu = (align: 'start' | 'end') => (
    <DropdownMenuContent align={align}>
      <DropdownMenuLabel>
        {me.user.fullName} · {t(`admin.roles.${me.role}`)}
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem icon={Logout01Icon} onSelect={() => void leave()}>
        {t('common.signOut')}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <AppShell
      brand={
        <span className="flex items-center gap-2">
          <Logo />
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-caption font-medium text-brand">
            {t('admin.badge')}
          </span>
        </span>
      }
      topBarActions={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton icon={UserCircleIcon} label={t('admin.shell.accountMenu')} />
          </DropdownMenuTrigger>
          {menu('end')}
        </DropdownMenu>
      }
      nav={
        <SidebarNav label={t('admin.shell.nav')}>
          {/* Five links or fewer: no section label (CLAUDE.md → Module menu) */}
          <NavGroup>
            {visibleLinks(me.permissions).map((link) => (
              <NavLink key={link.to} to={link.to} icon={link.icon}>
                {t(`admin.nav.${link.label}`)}
              </NavLink>
            ))}
          </NavGroup>
        </SidebarNav>
      }
      sidebarFooter={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t('admin.shell.accountMenu')}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 hover:bg-subtle"
            >
              <HugeiconsIcon
                icon={UserCircleIcon}
                size={18}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body-sm font-medium">{me.user.fullName}</span>
                <span className="block truncate text-caption text-ink-3">{me.user.email}</span>
              </span>
              <HugeiconsIcon
                icon={UnfoldMoreIcon}
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
            </button>
          </DropdownMenuTrigger>
          {menu('start')}
        </DropdownMenu>
      }
    >
      <Outlet />
    </AppShell>
  );
}
```

- The ERP's `AppShell` without the `rail` (decision 7: one list of links, no module rail). The shell already lays out
  a sidebar without a rail (`grid-cols-[244px_…]`).
- **`<Navigate to="/sign-in">` when the store is signed out.** `beforeLoad` runs only when the page changes. If the
  sign-in ends while a page is open (a refused refresh in `api.ts`), the store says signed out, and the shell itself
  sends the person to the sign-in page, which shows "Your sign-in has ended".
- `NavLink = createLink(NavItem)`: a router link that looks like the ERP's sidebar item. The router sets
  `aria-current="page"` on the active one, and the item's style reads it (CLAUDE.md → Sidebar nav).
- There is no section label over the links: five links or fewer have none (CLAUDE.md → Module menu).
- The account menu (the sidebar's foot on a computer, the top bar's icon on a phone) says who is signed in and with
  which role, and has Sign out.

```tsx
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  ShieldUserIcon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { STAFF_PERMISSIONS, STAFF_RECOVERY_CODE_COUNT } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Card, CardHeader, PageHeader, Pill } from '@omnivo/ui';

import { localTimeZone, PERMISSION_NAMES } from '../lib/staff';
import { useSession } from '../lib/session-store';

// From this many codes left, the page warns: a lost phone with none left needs a super admin
const FEW_CODES = 3;

// Your account: who is signed in, the role and what it can do, the two-step state and when this
// sign-in ends. Everyone on the team opens it (GET /admin/me needs no permission), so `/` always
// has somewhere to go. It reads the `me` the shell already has: no request of its own
export function AccountPage() {
  const { t, format } = useLocale();
  const me = useSession((state) => state.me);
  // The shell draws this page only with a `me` (shell.tsx); the check keeps the type honest
  if (me === null) return null;

  const left = me.recoveryCodesLeft;
  const total = STAFF_RECOVERY_CODE_COUNT;
  const granted = STAFF_PERMISSIONS.filter((permission) => me.permissions.includes(permission));

  return (
    <div className="grid max-w-[720px] gap-5">
      <PageHeader title={t('admin.account.title')} description={t('admin.account.description')} />

      <Card>
        <CardHeader title={t('admin.account.you')} />
        <div className="grid gap-1 px-5 pt-3 pb-5">
          <p className="flex flex-wrap items-center gap-2 text-body font-medium text-ink">
            {me.user.fullName}
            <Pill tone="brand" icon={ShieldUserIcon}>
              {t(`admin.roles.${me.role}`)}
            </Pill>
          </p>
          <p className="text-body-sm text-ink-2">{me.user.email}</p>
          <p className="mt-2 text-label text-ink-3">
            {t('admin.account.signInEnds', {
              time: format.dateTime(new Date(me.sessionExpiresAt), localTimeZone()),
            })}
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={t('admin.account.twoStep')}
          actions={
            <Pill tone="good" icon={CheckmarkCircle02Icon}>
              {t('admin.account.twoStepOn')}
            </Pill>
          }
        />
        <div className="grid gap-3 px-5 pt-3 pb-5">
          <p className="text-body-sm text-ink-2 tabular-nums">
            {t('admin.account.codesLeft', { count: left, total })}
          </p>
          {/* warn, not crit: nothing is broken yet, but the person must act before a lost phone */}
          {left <= FEW_CODES && (
            <p className="flex items-start gap-2 rounded-control bg-warn-bg px-3 py-2.5 text-body-sm text-warn">
              <HugeiconsIcon
                icon={Alert02Icon}
                size={17}
                strokeWidth={1.5}
                className="mt-px shrink-0"
              />
              {left === 0
                ? t('admin.account.codesNone', { total })
                : t('admin.account.codesLow', { count: left, total })}
            </p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title={t('admin.account.can')} />
        <ul className="grid gap-2 px-5 pt-3 pb-5">
          {granted.map((permission) => (
            <li key={permission} className="flex items-start gap-2 text-body-sm text-ink-2">
              <HugeiconsIcon
                icon={Tick02Icon}
                size={16}
                strokeWidth={1.5}
                className="mt-0.5 shrink-0 text-brand"
              />
              {/* The key on its own line, as the permission matrix shows it: in the same line a
                  screen reader read the two as one word ("releasesplatform.plans.read") */}
              <span className="grid">
                {t(`admin.permissions.${PERMISSION_NAMES[permission]}`)}
                <span className="font-mono text-caption text-ink-3">{permission}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
```

Everyone on the team can open this page (`GET /admin/me` needs no permission), so `/` always has somewhere to go. It
reads the `me` the shell already has and makes no request of its own.

- "This sign-in ends at …" is `sessionExpiresAt`, the 12-hour end that refreshing never moves (decision 45).
- The two-step pill is always On: a person reaches this page only through the second step.
- At 3 recovery codes or fewer, a `warn` line says to ask a super admin for a reset. It is `warn`, not `crit`: nothing
  is broken yet, but the person must act before they lose their phone. There is no "make new codes" button: the API
  has no such route, and a reset gives ten new codes at the next sign-in.
- Each permission's key (`platform.plans.read`) is on its own line under its name. On the same line, a screen reader
  read the two as one word ("releasesplatform.plans.read"); the smoke run's accessibility tree showed it.

### Tests

```ts
import { staffMeRoutes, type StaffMe } from '@omnivo/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_URL, call } from './api';
import { sessionStore } from './session-store';

// fetch stubbed by hand: the console has no MSW until part 8, and these tests need only to count
// requests and pick each answer

const ME: StaffMe = {
  user: {
    id: '0b6a2f8e-4c1d-4e5a-9b7c-3d2e1f0a9b8c',
    email: 'nusrat@omnivosoft.com',
    fullName: 'Nusrat Jahan',
  },
  role: 'catalog_manager',
  permissions: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  recoveryCodesLeft: 10,
  sessionExpiresAt: '2026-11-30T18:00:00.000Z',
};

const SESSION = { accessToken: 'new-token', accessTokenExpiresAt: '2026-11-30T06:15:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function problem(status: number, code: string): Response {
  return json({ title: 'Refused', status, detail: code, code }, status);
}

// The request's path and its Bearer token, for each call fetch got
interface Sent {
  path: string;
  token: string | null;
}

function stubFetch(answer: (sent: Sent) => Response): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: URL, init: RequestInit) => {
      const headers = new Headers(init.headers);
      const authorization = headers.get('authorization');
      const one = {
        path: input.pathname,
        token: authorization === null ? null : authorization.replace('Bearer ', ''),
      };
      sent.push(one);
      return Promise.resolve(answer(one));
    }),
  );
  return sent;
}

beforeEach(() => {
  sessionStore.getState().signOut();
  sessionStore.setState({ notice: null });
  sessionStore.getState().setAccessToken('old-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('call', () => {
  it('sends the staff token and parses the answer with the contract', async () => {
    const sent = stubFetch(() => json(ME));
    await expect(call(staffMeRoutes.me)).resolves.toEqual(ME);
    expect(sent).toEqual([{ path: '/admin/me', token: 'old-token' }]);
    expect(API_URL).toBe('http://localhost:3000');
  });

  it('refreshes once for two requests that got a 401 together, then sends both again', async () => {
    const sent = stubFetch(({ path, token }) => {
      if (path === '/staff-auth/refresh') return json(SESSION);
      return token === 'new-token' ? json(ME) : problem(401, 'unauthorized');
    });
    const [first, second] = await Promise.all([call(staffMeRoutes.me), call(staffMeRoutes.me)]);
    expect(first).toEqual(ME);
    expect(second).toEqual(ME);
    // A second refresh would send the cookie the first one already rotated: the API would take it
    // for a copied cookie and end the whole sign-in
    expect(sent.filter((one) => one.path === '/staff-auth/refresh')).toHaveLength(1);
    expect(sessionStore.getState().accessToken).toBe('new-token');
  });

  it('signs out with session_ended when the refresh is refused', async () => {
    stubFetch(({ path }) =>
      path === '/staff-auth/refresh' ? problem(401, 'session_ended') : problem(401, 'unauthorized'),
    );
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ status: 401 });
    expect(sessionStore.getState()).toMatchObject({
      status: 'signed-out',
      accessToken: null,
      notice: 'session_ended',
    });
  });

  it('stays signed in when the refresh gets no answer (a 502 while the API restarts)', async () => {
    stubFetch(({ path }) =>
      path === '/staff-auth/refresh'
        ? new Response('Bad gateway', { status: 502 })
        : problem(401, 'unauthorized'),
    );
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ code: 'internal_error' });
    expect(sessionStore.getState()).toMatchObject({ accessToken: 'old-token', notice: null });
  });

  it('never refreshes for a 401 without a token (a wrong password is an answer)', async () => {
    sessionStore.getState().signOut();
    const sent = stubFetch(() => problem(401, 'invalid_credentials'));
    await expect(call(staffMeRoutes.me)).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(sent.map((one) => one.path)).toEqual(['/admin/me']);
  });
});
```

`fetch` is replaced by hand (`vi.stubGlobal`). The console has no MSW until part 8, and these tests only count
requests and choose each answer. Node 24 has `navigator.locks`, so the real lock runs.

- Two requests that get a 401 together send **one** refresh, then both go again with the new token.
- A refused refresh signs out with `session_ended`.
- A 502 on the refresh keeps the person signed in, with the old token.
- A 401 without a token (a wrong password) never asks for a refresh.

```ts
import '@omnivo/i18n/admin';

import type { ErrorCode, Problem } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from './api';
import { codeRefusal, problemText } from './form-errors';
import { landingFor } from './nav';

function refused(code: ErrorCode, params?: Problem['params']): ApiRequestError {
  return new ApiRequestError({
    title: 'Refused',
    status: 401,
    detail: code,
    code,
    ...(params && { params }),
  });
}

describe('problemText', () => {
  it('writes the params into the words', () => {
    expect(problemText(refused('two_step_code_wrong', { triesLeft: 3 }))).toBe(
      'This code is not right. Type the newest code the app shows. Tries left: 3.',
    );
    expect(problemText(refused('staff_sign_in_too_many', { minutes: 15 }))).toBe(
      'Too many tries. Wait 15 minutes, then sign in again.',
    );
  });
});

describe('codeRefusal', () => {
  it('keeps the person on the code step while tries are left', () => {
    expect(codeRefusal(refused('recovery_code_wrong', { triesLeft: 1 }))).toEqual({
      kind: 'wrong',
      text: 'This recovery code does not work. Each code works once. Tries left: 1.',
    });
  });

  it('ends the challenge at the 5th wrong code and after its 5 minutes', () => {
    expect(codeRefusal(refused('two_step_code_wrong', { triesLeft: 0 }))).toEqual({
      kind: 'ended',
    });
    expect(codeRefusal(refused('staff_challenge_ended'))).toEqual({ kind: 'ended' });
  });

  it('leaves every other refusal to applyApiError', () => {
    expect(codeRefusal(refused('staff_sign_in_too_many', { minutes: 15 }))).toBeNull();
    expect(codeRefusal(new Error('a bug'))).toBeNull();
  });
});

describe('landingFor', () => {
  it('opens Your account for every role, since it needs no permission', () => {
    expect(landingFor([])).toBe('/account');
    expect(landingFor(['platform.plans.read'])).toBe('/account');
  });
});
```

The real English words, with their params, and the three answers of `codeRefusal`: wrong with tries left, ended at
`triesLeft: 0` and at `staff_challenge_ended`, and null for anything else. `landingFor` is checked here too.

### Check

```sh
pnpm install
pnpm --filter @omnivo/i18n build
pnpm --filter @omnivo/i18n test
cd apps/admin
pnpm typecheck
pnpm test
pnpm build
cd ../..
pnpm typecheck
pnpm exec eslint apps/admin packages/i18n/src eslint.config.js
pnpm exec prettier --check apps/admin packages/i18n eslint.config.js
pnpm boundaries
```

All pass: types in all 17 packages (the console is the 17th), the console's 10 tests, i18n's 21, the build and the
boundaries.

**Smoke run against the real API.** The API was built and run on throwaway Postgres and Redis containers (other ports,
never the dev ones), with `ADMIN_ORIGIN` set to the console's address. `staff add` made a super admin, and the console
ran with `pnpm dev`. A browser then went through every screen, on a computer (1280px) and a phone (390px), with codes
made from the setup's key by the API's own TOTP functions:

- a wrong password ("Email or password is incorrect");
- the setup: the QR code, read back by the browser's own barcode reader, is exactly the `otpauth://` address; a wrong
  first code ("Tries left: 4.", the box emptied); the right one; the ten codes; the tick; Your account;
- a reload signs in again with the cookie; Sign out;
- a recovery code typed in small letters with dashes (then "9 of 10 recovery codes left"); the same code again
  ("This recovery code does not work … Tries left: 4."); the app's code;
- `staff reset-two-step` on the server, then a reload (the sign-in page) and a new setup on the phone;
- no page scrolls sideways at 390px.

The smoke run found three things, all fixed above: the recovery codes formatted twice (`V234--DPJ-R-D8-TZ`), "Omnivo
Omnivo Admin" next to the logo, and the permission keys run into their names for a screen reader. It also showed that
a reload on the codes page signs in and loses the codes, which is why that page warns first.

Broken on purpose, each caught by exactly one test:

- `refreshInFlight = …` in place of `??=` (two refreshes for two 401s);
- `codeRefusal` no longer ending the challenge at `triesLeft: 0`.

Not tested in this part: the screens in Playwright (part 8 adds MSW and the browser tests on mock data).

<!-- END PART 23b.5 -->

<!-- PART 23b.6 -->

## Part 6: The plans list and a product's page

The first real pages of the console: **Plans** (`/plans`), the draft's products, and a product's own page
(`/plans/new` and `/plans/$planId`). Everything here changes the **draft** only. The website shows a change after
someone publishes it, which is part 7.

What a person sees:

- **Plans:** a page header with "Add product", a Current / Archived switch, and a table: the product (name and code),
  its type, its price ("৳1,500 a month", "Talk to us"), whether the pricing page shows it, its status ("Not released
  yet", "Released", "Archived"), and when it changed. Each current row has Move up and Move down buttons and a menu
  (Edit, Archive). An archived row's menu has Restore. A click on a row opens the product. On a phone the table is a
  list of cards.
- **A product's page:** four cards. **Product** is the type, the code and the name. **Pricing card** is the line under
  the name, the badge, the card's lines and two ticks. **Price** is "Talk to us" or a month and a year price. **What it
  gives** is one row for each feature key. A saved product also shows its **price history**. A new product ends with
  Cancel and "Add product"; a saved one shows a save bar while it has changes.
- A role that may only read the plans (Support, Finance) gets the same pages, read only: no Add, no Move, no menu, and
  a note that says why.

My decisions in this part (numbered from 64):

- **64. One form schema for both pages.** The form checks with `createPlanProductInputSchema`, which has every box,
  the type too. The update schema has the same rules, without the type and with the version. So what the create schema
  passes, the update route takes. A saved product's page sends everything but the type, plus the version.
- **65. The version the form opened with.** The page keeps the version it was opened with, not the query's. The
  product is asked for again in the background (a focus, a save in another tab). Sending the newer version with the
  boxes as they were would quietly write over the other person's change. With the opened version, the API answers
  `version_conflict`, and the page says to reload.
- **66. What it gives: fixed rows, not a free list.** The keys are fixed in code (23a's decision 5), so the card shows
  one row per key with a tick, and a number box on a limit. A free list ("Add feature", then pick a key) would let a
  person add one key twice or type a number on a flag. The API refuses both, but the form can't even make them.
- **67. The badge is one value.** No badge is `null` in the API. Two plain boxes would send `{ en: '', bn: '' }`,
  which the schema refuses. So the two boxes are one form value: both empty is `null`.
- **68. Move up and down, not drag and drop.** The API moves one place at a time and answers with the whole list in
  its new order. The table draws that answer at once. Buttons also work with a keyboard and on a phone, with no extra
  library.
- **69. Read only, not hidden.** A role without `platform.plans.manage` opens the same page with every box disabled
  (one `fieldset`). So does an archived product, which the API refuses to change until it is restored. `/plans/new`
  sends a read-only role to the list.
- **70. A price change needs no extra question.** A changed price is a new price row, and the website shows it only
  after a publish. Publish's dialog (part 7) lists every price that changes. The price card says this in one line, and
  the price history shows every row.
- **71. The pills.** The type is a fact: a neutral pill with its own icon. "Not released yet" and "Archived" are
  neutral too: nothing is wrong, and nobody has to act. "Released" is `good`: a release has had it, so its code is
  fixed.
- **72. Plans first in the sidebar.** Every role has `platform.plans.read`, so `/` now opens the plans for the whole
  team.
- **73. The Current / Archived switch is not in the address.** The list is short, and a link to the archived ones is
  rare.

### The words

```diff
@@ -64,8 +64,154 @@ export const adminEn = {
     accountMenu: 'Account menu',
   },
   nav: {
+    plans: 'Plans',
     account: 'Your account',
   },
+  // Step 23b.6: the plans list (/plans)
+  plans: {
+    title: 'Plans',
+    description:
+      'What Omnivo sells: plans, modules and add-ons. A change stays in the draft until someone publishes it.',
+    add: 'Add product',
+    views: { label: 'Show', current: 'Current', archived: 'Archived' },
+    tableLabel: 'Plans, modules and add-ons',
+    columns: {
+      product: 'Product',
+      type: 'Type',
+      price: 'Price',
+      website: 'Pricing page',
+      status: 'Status',
+      changed: 'Changed',
+      actions: 'Actions',
+    },
+    talkToUs: 'Talk to us',
+    shown: 'Shown',
+    highlighted: 'Shown, highlighted',
+    hidden: 'Hidden: direct link only',
+    archivedOn: 'Archived {{date}}',
+    moveUp: 'Move {{name}} up',
+    moveDown: 'Move {{name}} down',
+    actionsFor: 'Actions for {{name}}',
+    edit: 'Edit',
+    open: 'Open',
+    archive: 'Archive',
+    restore: 'Restore',
+    restored: '{{name}} is back in the draft, at the end of the order',
+    confirmArchive: 'Archive {{name}}?',
+    archiveBody:
+      'It leaves the draft. The website keeps showing it until the next release, which leaves it out. Its prices stay, and Restore puts it back at the end of the order.',
+    archived: '{{name}} is archived',
+    emptyTitle: 'No products yet',
+    emptyBody: 'Add the plans the website sells, like Free, Starter and Growth.',
+    emptyArchivedTitle: 'No archived products',
+    emptyArchivedBody: 'A product you archive shows here, and Restore puts it back in the draft.',
+    loadFailed: 'The plans did not load.',
+  },
+  // The words of a product's type, price and status, shared by the list and the editor
+  product: {
+    types: { plan: 'Plan', module: 'Module', addon: 'Add-on' },
+    typeHints: {
+      plan: 'What a workspace is on, like Free, Starter or Growth. A workspace has one plan.',
+      module: 'A part of the ERP sold on its own, like Payroll.',
+      addon: 'More of something a plan already has, like 5 more users.',
+    },
+    perMonth: '{{amount}} a month',
+    perYear: '{{amount}} a year',
+    notReleased: 'Not released yet',
+    released: 'Released',
+    archived: 'Archived',
+  },
+  // Step 23b.6: a product's page (/plans/new, /plans/$planId)
+  plan: {
+    back: 'Plans',
+    newTitle: 'New product',
+    newDescription: 'It goes into the draft. The website shows it after the next publish.',
+    moreActions: 'More actions',
+    readOnly: 'Your role can see the plans but not change them.',
+    archivedNotice:
+      'This product is archived, so the next release leaves it out. Restore it to change it.',
+    restore: 'Restore',
+    notFound: 'This product does not exist. It may have been typed wrong in the address.',
+    loadFailed: 'The product did not load.',
+    basics: 'Product',
+    basicsHint: 'What it is and what it is called.',
+    type: 'Type',
+    typeFixed:
+      'The type can’t change once the product is made: it would change what every workspace on it has.',
+    code: 'Code',
+    codeHint:
+      'Lower case letters, digits and _, like growth or payroll_addon. Links name the product by it.',
+    codeLocked: 'A release has had this product, so its code can’t change.',
+    nameEn: 'Name in English',
+    nameBn: 'Name in Bangla',
+    bnHint: 'Empty = the website shows the English.',
+    card: 'Pricing card',
+    cardHint: 'What the website’s card for it says.',
+    audienceEn: 'Who it is for, in English',
+    audienceBn: 'Who it is for, in Bangla',
+    audiencePlaceholder: 'For a shop or a small trader',
+    badgeEn: 'Badge in English',
+    badgeBn: 'Badge in Bangla',
+    badgePlaceholder: 'Most popular',
+    badgeHint: 'Shown over the card. Empty = no badge.',
+    bullets: 'Lines on the card',
+    bulletsCount: '{{count}} of {{max}}',
+    bullet: 'Line {{number}}',
+    bulletEn: 'In English',
+    bulletBn: 'In Bangla',
+    bulletPlaceholder: 'Up to 5 users',
+    bulletUp: 'Move line {{number}} up',
+    bulletDown: 'Move line {{number}} down',
+    bulletRemove: 'Remove line {{number}}',
+    addBullet: 'Add line',
+    noBullets: 'No lines yet. Each line is one thing the card lists, like “Up to 5 users”.',
+    highlight: 'Draw this card in the brand’s color',
+    showOnWebsite: 'Show it on the pricing page',
+    showOnWebsiteHint:
+      'Unticked, it is still published, but sold only by a direct link, like a plan for one client.',
+    price: 'Price',
+    priceHint: 'Taka. Empty = not sold for that time.',
+    contactSales: 'Talk to us: no price on the card',
+    contactSalesHint: 'The card says “Talk to us” in place of a price, like Enterprise.',
+    month: 'A month',
+    year: 'A year',
+    priceRule:
+      'A new price is a new price row: workspaces keep the price they bought, and the website shows the new one after the next publish.',
+    gives: 'What it gives',
+    givesPlan: 'What a workspace on this plan has. A number is the whole limit.',
+    givesExtra: 'What it adds to the workspace’s plan. A number is how many it adds.',
+    features: 'Features',
+    limits: 'Limits',
+    noLimit: 'No limit',
+    limitOf: 'How many: {{name}}',
+    givesRule: 'Nothing checks these yet: from step 24 the ERP opens and counts by them.',
+    history: 'Price history',
+    historyHint: 'Every price it ever had, newest first. A price row never changes.',
+    historyEmpty: 'No prices yet.',
+    historyBy: '{{date}} · {{name}}',
+    historyByNobody: '{{date}}',
+    inDraft: 'In the draft',
+    live: 'On the website',
+    create: 'Add product',
+    creating: 'Adding…',
+    created: '{{name}} is in the draft',
+    saved: '{{name}} saved in the draft',
+    unsaved: 'Changes not saved yet',
+    discard: 'Discard changes',
+  },
+  // What a product gives, by short names: the keys themselves have dots ('feature.pos'), which
+  // i18next reads as levels. lib/plans.ts maps each key to its name here
+  featureNames: {
+    purchase: 'Purchase: requisitions, orders and bills',
+    pos: 'Point of sale',
+    approvals: 'Approvals',
+    storefront: 'Online shop',
+    scheduledReports: 'Reports by email on a schedule',
+    users: 'Users',
+    branches: 'Branches',
+    posRegisters: 'POS registers',
+    invoicesPerMonth: 'Invoices a month',
+  },
   roles: {
     super_admin: 'Super admin',
     catalog_manager: 'Catalog manager',
```

- `plans.*` is the list, `plan.*` the product's page, `product.*` the words both use (the types, "a month",
  the statuses).
- `featureNames` has one name for each feature key, under a short name. A key has dots (`feature.pos`), and i18next
  reads a dot as one more level, the same reason `permissions` uses short names (part 5).
- `plan.typeFixed`, `plan.codeLocked` and `plan.priceRule` say *why* a box can't change, or what a change does, next
  to the box. A person who finds a grey box needs the reason there, not in a guide.

### The plan helpers

```ts
import {
  adminPlanRoutes,
  PLAN_FEATURE_KEYS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanFeatureKey,
  type PlanInterval,
  type PlanProduct,
  type PlanProductFormValues,
  type PLAN_PRODUCT_VIEWS,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { queryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { call } from './api';

// Step 23b.6: what the plans list and a product's page share: the queries, the form's values and
// the words of a price.

export type PlanView = (typeof PLAN_PRODUCT_VIEWS)[number];

// ---------------------------------------------------------------------------------------------
// The queries

// Every key starts with 'plans', so one invalidateQueries({ queryKey: ['plans'] }) after a change
// refreshes the lists, the product and its price history together. There are at most 100
// products (MAX_PLAN_PRODUCTS), so asking again for all of it is cheap, and it is never wrong
export const PLANS_KEY = ['plans'] as const;

export function planListQuery(view: PlanView) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'list', view],
    queryFn: () => call(adminPlanRoutes.listProducts, { query: { view } }),
  });
}

export function planQuery(id: string) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'product', id],
    queryFn: () => call(adminPlanRoutes.getProduct, { params: { id } }),
  });
}

export function planPricesQuery(id: string) {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'prices', id],
    queryFn: () => call(adminPlanRoutes.priceHistory, { params: { id } }),
  });
}

// ---------------------------------------------------------------------------------------------
// Amounts

// The API sends an amount as Postgres keeps it, "1500.0000". The form's price box takes at most two
// decimals (planPriceBoxSchema), so an amount goes into the box as a person would type it
// ("1500", "1499.5"): else a product could not be saved again without retyping every price
export function plainAmount(value: string): string {
  if (!value.includes('.')) return value;
  return value.replace(/0+$/, '').replace(/\.$/, '');
}

// A price as the website shows it: whole taka, and the paisa only when there are some (৳1,500,
// ৳1,499.50). "৳1,500.00" on every row would hide the one price that has paisa
export function useMoney(): (value: string) => string {
  const { format } = useLocale();
  return useCallback(
    (value: string) => {
      const paisa = /\.(\d+)$/.exec(value)?.[1] ?? '';
      return format.money(value, { decimals: /[1-9]/.test(paisa) ? 2 : 0 });
    },
    [format],
  );
}

// The draft's amount for one interval, or null when it is not sold for it
export function priceFor(product: PlanProduct, interval: PlanInterval): string | null {
  return product.prices.find((price) => price.interval === interval)?.amount ?? null;
}

// The price's words for the list: "৳1,500 a month", "৳15,000 a year", one line each, or "Talk to
// us". An empty list = no price yet, which the API refuses to save, so it is a dash
export function usePriceLines(): (product: PlanProduct) => string[] {
  const { t } = useLocale();
  const money = useMoney();
  return useCallback(
    (product: PlanProduct) => {
      if (product.contactSales) return [t('admin.plans.talkToUs')];
      return PLAN_INTERVALS.flatMap((interval) => {
        const amount = priceFor(product, interval);
        if (amount === null) return [];
        const words = interval === 'month' ? 'admin.product.perMonth' : 'admin.product.perYear';
        return [t(words, { amount: money(amount) })];
      });
    },
    [t, money],
  );
}

// ---------------------------------------------------------------------------------------------
// What a product gives

// Each key's name under admin.featureNames (a key's dots would be levels to i18next). satisfies: a
// new key in PLAN_FEATURE_KEYS does not compile until it has a name here
export const FEATURE_NAMES = {
  'feature.purchase': 'purchase',
  'feature.pos': 'pos',
  'feature.approvals': 'approvals',
  'feature.storefront': 'storefront',
  'feature.scheduled_reports': 'scheduledReports',
  'limit.users': 'users',
  'limit.branches': 'branches',
  'limit.pos_registers': 'posRegisters',
  'limit.invoices_per_month': 'invoicesPerMonth',
} as const satisfies Record<PlanFeatureKey, keyof AdminMessages['featureNames']>;

// The list with one key turned on (with its limit) or off. Always in PLAN_FEATURE_KEYS order, the
// order the API answers in: a product saved and read back then has the same list, and the form
// is not "changed" by the order alone
export function withEntitlement(
  list: readonly PlanEntitlement[],
  key: PlanFeatureKey,
  next: { limit: number | null } | null,
): PlanEntitlement[] {
  const byKey = new Map(list.map((entitlement) => [entitlement.key, entitlement]));
  if (next === null) byKey.delete(key);
  else byKey.set(key, { key, limit: next.limit });
  return PLAN_FEATURE_KEYS.flatMap((candidate) => {
    const entitlement = byKey.get(candidate);
    return entitlement === undefined ? [] : [entitlement];
  });
}

// A limit box's text as the number it means. Digits only; '' = no limit (null). The box drops any
// other key before it gets here (entitlements card), so this never sees "12a"
export function parseLimit(text: string): number | null {
  return text === '' ? null : Number(text);
}

// ---------------------------------------------------------------------------------------------
// The form

// What the boxes hold for a product, or for a new one. A Bangla box the API left null starts as
// '' (the schema turns '' back into null), so typing into it and clearing it again leaves the
// form unchanged. The prices are boxes too: '' = not sold for that interval
export function planFormValues(product: PlanProduct | null): PlanProductFormValues {
  if (product === null) {
    return {
      // A plan first: the console's first products are the plans the website sells
      type: 'plan',
      code: '',
      name: { en: '', bn: '' },
      audience: { en: '', bn: '' },
      bullets: [],
      badge: null,
      highlight: false,
      showOnWebsite: true,
      contactSales: false,
      prices: { month: '', year: '' },
      entitlements: [],
    };
  }
  const text = ({ en, bn }: { en: string; bn: string | null }) => ({ en, bn: bn ?? '' });
  const box = (interval: PlanInterval) => {
    const amount = priceFor(product, interval);
    return amount === null ? '' : plainAmount(amount);
  };
  return {
    type: product.type,
    code: product.code,
    name: text(product.name),
    audience: text(product.audience),
    bullets: product.bullets.map(text),
    badge: product.badge === null ? null : text(product.badge),
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: { month: box('month'), year: box('year') },
    entitlements: product.entitlements,
  };
}
```

- **The query keys** all start with `['plans']`. After any change, one `invalidateQueries({ queryKey: PLANS_KEY })`
  asks again for the lists, the product and its price history together. There are at most 100 products
  (`MAX_PLAN_PRODUCTS`), so asking again for all of it is cheap, and it is never out of date.
- **`plainAmount`.** The API sends an amount as Postgres keeps it, `"1500.0000"`. The form's price box takes at most two
  decimals (`planPriceBoxSchema`). Without this, the saved product would fail its own form with `money_format`, and
  could not be saved again until every price was typed again. The ERP's coupon form had the same bug once (27c.7).
- **`useMoney`** shows the paisa only when there are some (`৳1,500`, `৳1,499.50`), like the shop. With `.00` on every
  row, the one price that has paisa would be hard to see.
- **`usePriceLines`** gives the list's price words: one line per interval, or "Talk to us". An empty array (no price)
  can't be saved through the API, so the cell shows a dash only for safety.
- **`FEATURE_NAMES`** maps each key to its short name. `satisfies Record<PlanFeatureKey, …>` makes a new key in
  `PLAN_FEATURE_KEYS` a compile error until it has a name here, and makes every name a real key of the words.
- **`withEntitlement`** turns one key on (with its limit) or off. It always returns the list in `PLAN_FEATURE_KEYS`
  order, the order the API answers in. Without that, ticking Users and then Point of sale would give a list in another
  order than the saved one. The form would then look changed after a save, with nothing changed.
- **`parseLimit`**: an empty box is `null`, which means no limit. The card drops every key but digits first, so this
  never sees `"12a"`.
- **`planFormValues`** fills the boxes. A Bangla text the API left `null` starts as `''`. Then typing into the box and
  clearing it again leaves the form unchanged: with `null` at the start, the empty box would be `''` and the save bar
  would stay. The prices go through `plainAmount`, and a missing price is `''`. A new product starts as a plan shown
  on the website: the first products are the plans the website sells.

```diff
@@ -2,6 +2,8 @@ import type { StaffPermission } from '@omnivo/contracts';
 
 import type { AdminMessages } from '@omnivo/i18n/admin';
 
+import { useSession } from './session-store';
+
 // Each permission's name under admin.permissions. A map, because the permission's own key has dots
 // that i18next would read as levels. satisfies: a new staff permission does not compile until it
 // has a name here, and a name must exist in the words
@@ -19,3 +21,9 @@ export const PERMISSION_NAMES = {
 export function localTimeZone(): string {
   return Intl.DateTimeFormat().resolvedOptions().timeZone;
 }
+
+// Whether the signed-in person's role has a permission, to show or hide a button. Only a
+// convenience, like the sidebar's links: StaffGuard checks every request on the server
+export function useCan(permission: StaffPermission): boolean {
+  return useSession((state) => state.me?.permissions.includes(permission) ?? false);
+}
```

`useCan(permission)` reads the signed-in person's permissions to show or hide a button. Like the sidebar's links, it is
only a convenience: `StaffGuard` checks every request on the server.

### The pills

```tsx
import {
  AddSquareIcon,
  Archive02Icon,
  CheckmarkCircle02Icon,
  FileEditIcon,
  Layers01Icon,
  PuzzleIcon,
} from '@hugeicons/core-free-icons';
import type { PlanProduct, PlanProductType } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

// Step 23b.6: the pills of a product, on the list and on its page.

// The type is a fact, not a state: neutral, with its own icon so the three read apart at a glance.
// The new product's type cards use the same icons
export const TYPE_ICONS = {
  plan: Layers01Icon,
  module: PuzzleIcon,
  addon: AddSquareIcon,
} as const satisfies Record<PlanProductType, unknown>;

export function PlanTypePill({ type }: { type: PlanProductType }) {
  const { t } = useLocale();
  return (
    <Pill tone="neutral" icon={TYPE_ICONS[type]}>
      {t(`admin.product.types.${type}`)}
    </Pill>
  );
}

// Where the product stands. Archived and "not released yet" are neutral: nothing is wrong, and
// nobody has to act (CLAUDE.md: warn is for what someone must act on). Released is good: a release
// has had it, so its code is fixed and the website has shown it
export type PlanStatus = 'archived' | 'notReleased' | 'released';

export function planStatus(product: PlanProduct): PlanStatus {
  if (product.archivedAt !== null) return 'archived';
  return product.released ? 'released' : 'notReleased';
}

const STATUS_PILLS = {
  archived: { tone: 'neutral', icon: Archive02Icon },
  notReleased: { tone: 'neutral', icon: FileEditIcon },
  released: { tone: 'good', icon: CheckmarkCircle02Icon },
} as const satisfies Record<PlanStatus, { tone: string; icon: unknown }>;

export function PlanStatusPill({ product }: { product: PlanProduct }) {
  const { t } = useLocale();
  const status = planStatus(product);
  const pill = STATUS_PILLS[status];
  return (
    <Pill tone={pill.tone} icon={pill.icon}>
      {t(`admin.product.${status}`)}
    </Pill>
  );
}
```

`TYPE_ICONS` is exported because the new product's type cards use the same icons. Both maps use
`satisfies Record<…>`, so a new type or status does not compile until it has an icon. `planStatus` puts archived first:
an archived product may also have been released, but "Archived" is what matters for the next release.

### Archive and restore

```tsx
import { adminPlanRoutes, type PlanProduct } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DialogClose, DialogContent, FormAlert, toast } from '@omnivo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, planQuery } from '../lib/plans';

// Step 23b.6: archive and restore, from the list's row menu and from a product's page.

// A refusal's words for a dialog or a toast (a version clash; plan_move_edge after someone else
// moved it). Not an ApiRequestError = a bug in our own code, which still gets words
export function refusalText(error: unknown): string {
  return error instanceof ApiRequestError ? problemText(error) : 'unknown_error';
}

// After an archive or a restore: the product's page shows the saved row at once, and every list
// and price history is asked again (the current list's order changed: an archived product has no
// place in it, and a restored one goes last)
async function settle(queryClient: ReturnType<typeof useQueryClient>, saved: PlanProduct) {
  queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
  await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
}

// Archive asks first: the next release leaves the product out, so the website stops selling it.
// The dialog is the content only; the page owns the <Dialog> and its open state
export function ArchiveDialog({
  product,
  onDone,
}: {
  product: PlanProduct;
  onDone: (saved: PlanProduct) => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const archive = useMutation({
    mutationFn: () =>
      call(adminPlanRoutes.archiveProduct, {
        params: { id: product.id },
        body: { version: product.version },
      }),
    onSuccess: async (saved) => {
      await settle(queryClient, saved);
      toast(t('admin.plans.archived', { name: saved.name.en }));
      onDone(saved);
    },
  });
  return (
    <DialogContent
      title={t('admin.plans.confirmArchive', { name: product.name.en })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={archive.isPending}
            onClick={() => {
              archive.mutate();
            }}
          >
            {t('admin.plans.archive')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {/* version_conflict: someone changed it meanwhile. Cancel, and the page shows theirs */}
        {archive.error && <FormAlert message={refusalText(archive.error)} />}
        <p className="text-body-sm text-ink-2">{t('admin.plans.archiveBody')}</p>
      </div>
    </DialogContent>
  );
}

// Restore does not ask: nothing changes on the website until the next publish either. A refusal
// has no dialog to show it in, so the toast says it
export function useRestorePlan(onDone?: (saved: PlanProduct) => void) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (product: PlanProduct) =>
      call(adminPlanRoutes.restoreProduct, {
        params: { id: product.id },
        body: { version: product.version },
      }),
    onSuccess: async (saved) => {
      await settle(queryClient, saved);
      toast(t('admin.plans.restored', { name: saved.name.en }));
      onDone?.(saved);
    },
    onError: (error) => {
      toast(refusalText(error));
    },
  });
}
```

The list's row menu and the product's page both archive and restore, so the dialog and the mutation live here.

- **Archive asks first**, because the next release leaves the product out and the website stops selling it. Restore
  does not ask: nothing changes on the website until the next publish either.
- **`settle`** puts the saved product into its page's query at once, then asks again for every list. The current
  list's order changed: an archived product has no place in it, and a restored one goes last.
- **`refusalText`** gives a refusal's words for a dialog or a toast. A `version_conflict` here means someone changed
  the product meanwhile: Cancel, and the page shows their version.
- The dialog is only the content. The page owns `<Dialog>` and its open state, the same way the ERP's coupon list
  does it.

### The plans list

```tsx
import {
  Archive02Icon,
  ArchiveRestoreIcon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Edit02Icon,
  Layers01Icon,
  MoreHorizontalIcon,
  PlusSignIcon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { adminPlanRoutes, PLAN_PRODUCT_VIEWS, type PlanProduct } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  PageHeader,
  SegmentedControl,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';

import { ArchiveDialog, refusalText, useRestorePlan } from '../components/plan-archive';
import { PlanStatusPill, PlanTypePill } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, planListQuery, type PlanView, usePriceLines } from '../lib/plans';
import { useCan } from '../lib/staff';

// Step 23b.6: Plans (decision 8), platform.plans.read. The draft's products: the current ones in
// the website's order, with Move up / down, and the archived ones. A row opens the product's page.
// Nothing here changes the website: Publish (23b.7) does.

const column = dataTableColumns<PlanProduct>();

export function PlansPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.plans.manage');
  const priceLines = usePriceLines();
  // The view is not in the address: the list is short, and a link to the archived ones is rare
  const [view, setView] = useState<PlanView>('current');
  const [archiving, setArchiving] = useState<PlanProduct | null>(null);

  const list = useQuery(planListQuery(view));
  const rows = list.data?.items;

  // useCallback: the columns use it, and a new function on every render would rebuild them
  const open = useCallback(
    (product: PlanProduct) => {
      void navigate({ to: '/plans/$planId', params: { planId: product.id } });
    },
    [navigate],
  );

  // The API answers a move with the whole current list in its new order, so the table is drawn
  // from that answer at once; the product pages are asked again for their new version
  const move = useMutation({
    mutationFn: ({ product, direction }: { product: PlanProduct; direction: 'up' | 'down' }) =>
      call(adminPlanRoutes.moveProduct, {
        params: { id: product.id },
        body: { direction, version: product.version },
      }),
    onSuccess: async (next) => {
      queryClient.setQueryData(planListQuery('current').queryKey, next);
      await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'product'] });
    },
    // No dialog to show it in. A clash means the list on screen is old: the toast says so, and the
    // list is asked again, so the next click moves what the person sees
    onError: async (error) => {
      toast(refusalText(error));
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
    },
  });
  const restore = useRestorePlan();
  // mutate is stable; the mutation objects are new on every render and would rebuild the columns
  const { mutate: moveProduct, isPending: moving } = move;
  const { mutate: restoreProduct, isPending: restoring } = restore;

  const columns = useMemo(() => {
    const count = rows?.length ?? 0;
    return column.columns([
      column.display({
        id: 'product',
        header: t('admin.plans.columns.product'),
        meta: { card: 'title' },
        cell: ({ row }) => (
          <span className="grid">
            <span className="font-medium text-ink">{row.original.name.en}</span>
            {/* The code names it in links and, from step 24, on every subscription */}
            <span className="font-mono text-caption font-normal text-ink-3">
              {row.original.code}
            </span>
          </span>
        ),
      }),
      column.accessor('type', {
        header: t('admin.plans.columns.type'),
        enableSorting: false,
        meta: { card: 'subtitle' },
        cell: ({ getValue }) => <PlanTypePill type={getValue()} />,
      }),
      column.display({
        id: 'price',
        header: t('admin.plans.columns.price'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const lines = priceLines(row.original);
          return (
            <span className="grid whitespace-nowrap tabular-nums">
              {lines.length === 0 ? '—' : lines.map((line) => <span key={line}>{line}</span>)}
            </span>
          );
        },
      }),
      column.display({
        id: 'website',
        header: t('admin.plans.columns.website'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const { showOnWebsite, highlight } = row.original;
          let words = t('admin.plans.hidden');
          if (showOnWebsite) words = t(highlight ? 'admin.plans.highlighted' : 'admin.plans.shown');
          return (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
              <HugeiconsIcon
                icon={showOnWebsite ? ViewIcon : ViewOffSlashIcon}
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-ink-3"
              />
              {words}
            </span>
          );
        },
      }),
      column.display({
        id: 'status',
        header: t('admin.plans.columns.status'),
        meta: { card: 'detail' },
        cell: ({ row }) => <PlanStatusPill product={row.original} />,
      }),
      column.display({
        id: 'changed',
        header: t('admin.plans.columns.changed'),
        meta: { card: 'detail' },
        cell: ({ row }) => {
          const { archivedAt, updatedAt } = row.original;
          return (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {archivedAt === null
                ? format.date(new Date(updatedAt))
                : t('admin.plans.archivedOn', { date: format.date(new Date(archivedAt)) })}
            </span>
          );
        },
      }),
      column.display({
        id: 'actions',
        header: () => <span className="sr-only">{t('admin.plans.columns.actions')}</span>,
        meta: { align: 'end', card: 'trailing' },
        cell: ({ row }) => {
          const product = row.original;
          const name = product.name.en;
          const current = product.archivedAt === null;
          return (
            // The row opens the product on a click or Enter. React passes the buttons' and the
            // menu's events up its own tree (through the menu's portal too), so without this
            // wrapper a Move up would also open the product. `contents`: it draws no box
            <div
              className="contents"
              onClick={(event) => {
                event.stopPropagation();
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
              }}
            >
              <span className="inline-flex items-center gap-0.5">
                {canManage && current && (
                  <>
                    <IconButton
                      icon={ArrowUp01Icon}
                      label={t('admin.plans.moveUp', { name })}
                      disabled={row.index === 0 || moving}
                      className="-my-1"
                      onClick={() => {
                        moveProduct({ product, direction: 'up' });
                      }}
                    />
                    <IconButton
                      icon={ArrowDown01Icon}
                      label={t('admin.plans.moveDown', { name })}
                      disabled={row.index === count - 1 || moving}
                      className="-my-1"
                      onClick={() => {
                        moveProduct({ product, direction: 'down' });
                      }}
                    />
                  </>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      icon={MoreHorizontalIcon}
                      label={t('admin.plans.actionsFor', { name })}
                      className="-my-1"
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {/* Without platform.plans.manage the page opens read-only: "Open", not "Edit" */}
                    <DropdownMenuItem
                      icon={Edit02Icon}
                      onSelect={() => {
                        open(product);
                      }}
                    >
                      {t(canManage && current ? 'admin.plans.edit' : 'admin.plans.open')}
                    </DropdownMenuItem>
                    {canManage && current && (
                      <DropdownMenuItem
                        icon={Archive02Icon}
                        onSelect={() => {
                          setArchiving(product);
                        }}
                      >
                        {t('admin.plans.archive')}
                      </DropdownMenuItem>
                    )}
                    {canManage && !current && (
                      <DropdownMenuItem
                        icon={ArchiveRestoreIcon}
                        disabled={restoring}
                        onSelect={() => {
                          restoreProduct(product);
                        }}
                      >
                        {t('admin.plans.restore')}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          );
        },
      }),
    ]);
  }, [
    t,
    format,
    priceLines,
    rows,
    canManage,
    moving,
    restoring,
    moveProduct,
    restoreProduct,
    open,
  ]);

  const add = canManage && (
    <Button
      onClick={() => {
        void navigate({ to: '/plans/new' });
      }}
    >
      <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
      {t('admin.plans.add')}
    </Button>
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.plans.title')}
        description={t('admin.plans.description')}
        actions={add}
      />
      <div>
        <SegmentedControl
          label={t('admin.plans.views.label')}
          value={view}
          options={PLAN_PRODUCT_VIEWS.map((value) => ({
            value,
            label: t(`admin.plans.views.${value}`),
          }))}
          onChange={setView}
        />
      </div>

      {list.isError ? (
        <EmptyState
          tone="crit"
          icon={Layers01Icon}
          title={t('admin.plans.loadFailed')}
          description={list.error instanceof ApiRequestError ? problemText(list.error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void list.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        rows && (
          <DataTable
            label={t('admin.plans.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            empty={
              view === 'current' ? (
                <EmptyState
                  icon={Layers01Icon}
                  title={t('admin.plans.emptyTitle')}
                  description={t('admin.plans.emptyBody')}
                  action={add}
                />
              ) : (
                <EmptyState
                  icon={Archive02Icon}
                  title={t('admin.plans.emptyArchivedTitle')}
                  description={t('admin.plans.emptyArchivedBody')}
                />
              )
            }
          />
        )
      )}

      <Dialog
        open={archiving !== null}
        onOpenChange={(next) => {
          if (!next) setArchiving(null);
        }}
      >
        {archiving !== null && (
          <ArchiveDialog
            key={archiving.id}
            product={archiving}
            onDone={() => {
              setArchiving(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
```

- **Move.** The API answers a move with the whole current list. `setQueryData` draws that answer at once, with no
  second request, and the product pages are asked again because their version changed. A failed move (a version
  clash, or `plan_move_edge` after someone else moved it) has no dialog to show in. A toast says it, and the list is
  asked again, so the next click moves what the person sees.
- **`row.index`** turns off Move up on the first row and Move down on the last. The table is never sorted (no column
  can be), so the row's index is its place on the pricing page.
- **The wrapper with `stopPropagation`.** A click on a row opens the product. React sends a button's and a menu
  item's events up its own tree, through the menu's portal too. Without the wrapper, Move up would also open the
  product. `contents` means the wrapper draws no box. The ERP's coupon list found this the hard way (27c.7).
- **`useMemo` for the columns**, with the mutations' stable `mutate` functions and a `useCallback` for `open`. A new
  columns array on every render would make the table rebuild every row.
- **Read-only roles** see no Add and no Move. The menu says "Open" in place of "Edit".
- **Empty states.** Current: "No products yet", with Add product for a role that may add. Archived: what Restore does.
  A failed load is the `crit` empty state with Retry.

### The parts of a product's form

```tsx
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  FileEditIcon,
  PlusSignIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  MAX_PLAN_BULLETS,
  MAX_PLAN_LIMIT,
  PLAN_BADGE_MAX,
  PLAN_BULLET_MAX,
  PLAN_FEATURE_KEYS,
  PLAN_FEATURE_KIND,
  type PlanEntitlement,
  type PlanFeatureKey,
  type PlanFeatureKind,
  type PlanProductFormValues,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  IconButton,
  Input,
  normalizeMoneyInput,
  Pill,
  TextField,
} from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import {
  type Control,
  Controller,
  type FieldErrors,
  useFieldArray,
  type UseFormGetValues,
  type UseFormRegister,
} from 'react-hook-form';

import {
  FEATURE_NAMES,
  parseLimit,
  planPricesQuery,
  useMoney,
  withEntitlement,
} from '../lib/plans';

// Step 23b.6: the parts of a product's form that are more than one box: the badge, the card's
// lines, what the product gives, and (on a saved product) its price history. One form type, the
// product's (PlanProductFormValues), so the parts take its control and its errors as they are.

type FormControl = Control<PlanProductFormValues>;
type FormErrors = FieldErrors<PlanProductFormValues>;

// ---------------------------------------------------------------------------------------------
// The badge: null, or both languages

// The form value is null when there is no badge, the API's own "none". Two plain boxes would send
// { en: '', bn: '' }, which the schema refuses (the English is required once there is a badge).
// So the two boxes are one value: both empty = null, and a Bangla word alone keeps the English box
// as '' and gets "Type it in English" under it
export function BadgeBoxes({ control, errors }: { control: FormControl; errors: FormErrors }) {
  const { t } = useLocale();
  return (
    <Controller
      control={control}
      name="badge"
      render={({ field }) => {
        const en = field.value?.en ?? '';
        const bn = field.value?.bn ?? '';
        const change = (next: { en: string; bn: string }) => {
          field.onChange(next.en === '' && next.bn === '' ? null : next);
        };
        return (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('admin.plan.badgeEn')}
              optional
              placeholder={t('admin.plan.badgePlaceholder')}
              hint={t('admin.plan.badgeHint')}
              maxLength={PLAN_BADGE_MAX}
              value={en}
              onChange={(event) => {
                change({ en: event.target.value, bn });
              }}
              onBlur={field.onBlur}
              error={errors.badge?.en?.message}
            />
            <TextField
              label={t('admin.plan.badgeBn')}
              optional
              hint={t('admin.plan.bnHint')}
              maxLength={PLAN_BADGE_MAX}
              lang="bn"
              value={bn}
              onChange={(event) => {
                change({ en, bn: event.target.value });
              }}
              onBlur={field.onBlur}
              error={errors.badge?.bn?.message}
            />
          </div>
        );
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// The card's lines

// A line's box name. react-hook-form types it `bullets.${number}.en`. The lint rule
// restrict-template-expressions wants String(index) inside a template, but that gives
// `${string}`, which react-hook-form does not accept. The one cast only says "this text was made
// from a number", and String(index) makes sure of it: the journal form's linePath, kept in this
// one place (CLAUDE.md rule 3)
function bulletPath<L extends 'en' | 'bn'>(index: number, lang: L): `bullets.${number}.${L}` {
  return `bullets.${String(index)}.${lang}` as `bullets.${number}.${L}`;
}

export function BulletList({
  control,
  register,
  errors,
}: {
  control: FormControl;
  register: UseFormRegister<PlanProductFormValues>;
  errors: FormErrors;
}) {
  const { t, format } = useLocale();
  // useFieldArray, not a Controller: each line is two boxes registered on their own, so typing in
  // one line does not draw every other line again. field.id is the array's own key, stable while
  // lines move; the index is not
  const { fields, append, remove, move } = useFieldArray({ control, name: 'bullets' });
  const full = fields.length >= MAX_PLAN_BULLETS;

  return (
    <div className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-label font-medium text-ink">{t('admin.plan.bullets')}</p>
        <span className="text-caption font-normal text-ink-3 tabular-nums">
          {t('admin.plan.bulletsCount', {
            count: format.number(fields.length),
            max: format.number(MAX_PLAN_BULLETS),
          })}
        </span>
      </div>
      {fields.length === 0 ? (
        <p className="text-body-sm text-ink-3">{t('admin.plan.noBullets')}</p>
      ) : (
        <ol className="grid gap-3">
          {fields.map((line, index) => {
            const number = format.number(index + 1);
            return (
              <li
                key={line.id}
                // A group named "Line 2", so a screen reader knows which line its two boxes are in
                role="group"
                aria-label={t('admin.plan.bullet', { number })}
                className="grid gap-3 rounded-control border border-line p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-label font-medium text-ink-2">
                    {t('admin.plan.bullet', { number })}
                  </span>
                  <span className="flex gap-0.5">
                    <IconButton
                      icon={ArrowUp01Icon}
                      label={t('admin.plan.bulletUp', { number })}
                      disabled={index === 0}
                      onClick={() => {
                        move(index, index - 1);
                      }}
                    />
                    <IconButton
                      icon={ArrowDown01Icon}
                      label={t('admin.plan.bulletDown', { number })}
                      disabled={index === fields.length - 1}
                      onClick={() => {
                        move(index, index + 1);
                      }}
                    />
                    <IconButton
                      icon={Delete02Icon}
                      label={t('admin.plan.bulletRemove', { number })}
                      onClick={() => {
                        remove(index);
                      }}
                    />
                  </span>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label={t('admin.plan.bulletEn')}
                    placeholder={t('admin.plan.bulletPlaceholder')}
                    maxLength={PLAN_BULLET_MAX}
                    {...register(bulletPath(index, 'en'))}
                    error={errors.bullets?.[index]?.en?.message}
                  />
                  <TextField
                    label={t('admin.plan.bulletBn')}
                    optional
                    maxLength={PLAN_BULLET_MAX}
                    lang="bn"
                    {...register(bulletPath(index, 'bn'))}
                    error={errors.bullets?.[index]?.bn?.message}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div>
        <Button
          variant="secondary"
          size="sm"
          disabled={full}
          onClick={() => {
            append({ en: '', bn: '' });
          }}
        >
          <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
          {t('admin.plan.addBullet')}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// What it gives

// The longest number a limit box takes: MAX_PLAN_LIMIT is a million, seven digits. maxLength stops
// an eighth key; the schema refuses 1,000,001 under the box
const LIMIT_DIGITS = String(MAX_PLAN_LIMIT).length;

// Only digits stay in a limit box. normalizeMoneyInput turns Bangla digits into ASCII ones first
// (a Bangla keyboard types ১০), as every number box in the app does
function limitDigits(text: string): string {
  return normalizeMoneyInput(text).replace(/\D/g, '');
}

function FeatureRow({
  featureKey,
  value,
  onChange,
  error,
}: {
  featureKey: PlanFeatureKey;
  value: PlanEntitlement | undefined;
  onChange: (next: { limit: number | null } | null) => void;
  error: string | undefined;
}) {
  const { t } = useLocale();
  const id = `feature-${featureKey}`;
  const name = t(`admin.featureNames.${FEATURE_NAMES[featureKey]}`);
  const kind = PLAN_FEATURE_KIND[featureKey];
  const on = value !== undefined;
  return (
    <li className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_200px] sm:items-center sm:gap-4">
      <Checkbox
        id={id}
        label={name}
        checked={on}
        // A ticked limit starts with no number: "users, no limit" until a number is typed
        onCheckedChange={(checked) => {
          onChange(checked === true ? { limit: null } : null);
        }}
      />
      {kind === 'limit' && on && (
        <div className="grid gap-1.5">
          <Input
            aria-label={t('admin.plan.limitOf', { name })}
            aria-invalid={error !== undefined}
            aria-describedby={error === undefined ? undefined : `${id}-error`}
            invalid={error !== undefined}
            inputMode="numeric"
            align="end"
            maxLength={LIMIT_DIGITS}
            placeholder={t('admin.plan.noLimit')}
            value={value.limit === null ? '' : String(value.limit)}
            onChange={(event) => {
              onChange({ limit: parseLimit(limitDigits(event.target.value)) });
            }}
          />
          {error !== undefined && (
            <p id={`${id}-error`} className="text-label text-crit">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const KIND_GROUPS = [
  { kind: 'flag', label: 'features' },
  { kind: 'limit', label: 'limits' },
] as const satisfies readonly { kind: PlanFeatureKind; label: 'features' | 'limits' }[];

// One row per key of PLAN_FEATURE_KEYS, never a free list: the keys are fixed in code (23a's
// decision 5), so the person ticks what the product gives instead of picking keys from a select.
// That also keeps out the two refusals a free list could make (a key twice, a number on a flag).
// The value is still the API's list, so the schema and the API see what they always see
export function EntitlementsCard({
  control,
  getValues,
  errors,
  extra,
}: {
  control: FormControl;
  getValues: UseFormGetValues<PlanProductFormValues>;
  errors: FormErrors;
  // A module or an add-on: its numbers add to the plan's, so the words say so
  extra: boolean;
}) {
  const { t, errorText } = useLocale();
  return (
    <Card>
      <CardHeader
        title={t('admin.plan.gives')}
        subtitle={t(extra ? 'admin.plan.givesExtra' : 'admin.plan.givesPlan')}
      />
      <Controller
        control={control}
        name="entitlements"
        render={({ field }) => (
          <div className="grid gap-4 p-5">
            {KIND_GROUPS.map((group) => (
              <section key={group.kind} className="grid gap-2">
                <h3 className="text-caption font-medium text-ink-3">
                  {t(`admin.plan.${group.label}`)}
                </h3>
                <ul className="divide-y divide-line rounded-control border border-line">
                  {PLAN_FEATURE_KEYS.filter((key) => PLAN_FEATURE_KIND[key] === group.kind).map(
                    (key) => {
                      // The schema's errors name the list's index, not the key: find the row's
                      // place in the list to show its error under its own box
                      const index = field.value.findIndex((entitlement) => entitlement.key === key);
                      const code =
                        index === -1 ? undefined : errors.entitlements?.[index]?.limit?.message;
                      return (
                        <FeatureRow
                          key={key}
                          featureKey={key}
                          value={field.value[index]}
                          error={code === undefined ? undefined : errorText(code)}
                          // The list as it is now, not as this render saw it: two changes before
                          // the next render (two boxes ticked in one go, found by 23b.6's smoke
                          // run) would each start from the old list, and the second would undo
                          // the first
                          onChange={(next) => {
                            field.onChange(withEntitlement(getValues('entitlements'), key, next));
                          }}
                        />
                      );
                    },
                  )}
                </ul>
              </section>
            ))}
            <p className="text-label text-ink-3">{t('admin.plan.givesRule')}</p>
          </div>
        )}
      />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The price history

// Every price row the product ever had, newest first (decision 4 of 23a: a row never changes, a new
// price is a new row). Its own query, read only on a saved product: a new one has no rows
export function PriceHistoryCard({ productId }: { productId: string }) {
  const { t, format } = useLocale();
  const money = useMoney();
  const history = useQuery(planPricesQuery(productId));
  const rows = history.data?.items ?? [];
  return (
    <Card>
      <CardHeader title={t('admin.plan.history')} subtitle={t('admin.plan.historyHint')} />
      <div className="p-5">
        {history.isSuccess && rows.length === 0 ? (
          <p className="text-body-sm text-ink-3">{t('admin.plan.historyEmpty')}</p>
        ) : (
          <ul className="divide-y divide-line rounded-control border border-line">
            {rows.map((row) => {
              const date = format.date(new Date(row.createdAt));
              const amount = money(row.amount);
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3"
                >
                  <span className="grid min-w-0 flex-1 basis-48">
                    <span className="text-body-sm font-medium text-ink tabular-nums">
                      {t(
                        row.interval === 'month'
                          ? 'admin.product.perMonth'
                          : 'admin.product.perYear',
                        {
                          amount,
                        },
                      )}
                    </span>
                    <span className="text-caption font-normal text-ink-3 tabular-nums">
                      {row.createdBy === null
                        ? t('admin.plan.historyByNobody', { date })
                        : t('admin.plan.historyBy', { date, name: row.createdBy.name })}
                    </span>
                  </span>
                  {/* A row can be both: the draft has not changed that interval's price since the
                      last publish */}
                  <span className="flex flex-wrap gap-1.5">
                    {row.live && (
                      <Pill tone="good" icon={CheckmarkCircle02Icon}>
                        {t('admin.plan.live')}
                      </Pill>
                    )}
                    {row.draft && (
                      <Pill tone="neutral" icon={FileEditIcon}>
                        {t('admin.plan.inDraft')}
                      </Pill>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}
```

- **`BadgeBoxes`** is decision 67: a `Controller` on `badge`, with two plain inputs inside. Both empty gives `null`.
  A Bangla word alone keeps the English as `''`, and the schema then puts "Type it in English" under the English box.
- **`bulletPath`** is the one cast in this part. react-hook-form types a line's box as `bullets.${number}.en`. The lint
  rule `restrict-template-expressions` refuses a number inside a template, and `String(index)` gives `${string}`,
  which react-hook-form refuses. The cast only says "this text was made from a number". It is the journal form's
  `linePath`, kept in one place (CLAUDE.md rule 3).
- **`BulletList`** uses `useFieldArray`, not a `Controller` on the whole list. Each line's two boxes are registered on
  their own, so typing in one line does not draw the other lines again. `line.id` is the key: it stays with the line
  when it moves, and the index does not. Each line is a `role="group"` named "Line 2", so a screen reader knows which
  line a box is in.
- **`EntitlementsCard`** is decision 66. The schema's errors name the list's index (`entitlements.1.limit`), not the
  key, so each row finds its own place in the list to show its error under its own box.
  - It reads the list with `getValues('entitlements')` when a box changes, not with the render's `field.value`. Two
    changes before the next render would each start from the old list, and the second would undo the first. The smoke
    run found it: a script ticked Point of sale and Users in one go, and only Users was saved.
  - A ticked limit starts with no number, which means no limit. A limit box keeps only digits, after
    `normalizeMoneyInput` turns Bangla digits into ASCII ones, as every number box in the app does. `maxLength` is
    seven, the digits of `MAX_PLAN_LIMIT`. The schema still refuses 1,000,001 under the box.
  - The card's subtitle depends on the type. On a plan, a number is the whole limit. On a module or an add-on, it is
    how many it adds (23a's comment on `PLAN_FEATURE_KEYS`).
- **`PriceHistoryCard`** reads `GET /admin/plans/:id/prices`, every row newest first. A row can be both "On the
  website" (`good`) and "In the draft" (neutral), when the draft has not changed that price since the last publish.

### A product's page

```tsx
import {
  Archive02Icon,
  ArchiveRestoreIcon,
  ArrowLeft01Icon,
  Layers01Icon,
  LockKeyholeIcon,
  MoreHorizontalIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  adminPlanRoutes,
  contractErrorMap,
  createPlanProductInputSchema,
  PLAN_AUDIENCE_MAX,
  PLAN_NAME_MAX,
  PLAN_PRODUCT_TYPES,
  type PlanProduct,
  type PlanProductFormValues,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  FormAlert,
  FormField,
  IconButton,
  MoneyInput,
  PageHeader,
  SelectableCardGroup,
  TextField,
  toast,
} from '@omnivo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { Controller, type Path, useForm, useWatch } from 'react-hook-form';

import { Notice } from '../components/notice';
import { ArchiveDialog, useRestorePlan } from '../components/plan-archive';
import {
  BadgeBoxes,
  BulletList,
  EntitlementsCard,
  PriceHistoryCard,
} from '../components/plan-fields';
import { PlanStatusPill, PlanTypePill, TYPE_ICONS } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError, problemText } from '../lib/form-errors';
import { PLANS_KEY, planFormValues, planQuery } from '../lib/plans';
import { useCan } from '../lib/staff';

// Step 23b.6: a product's page (decision 8): /plans/new and /plans/$planId. One form for both,
// in cards: what it is, its pricing card, its price, and what it gives; a saved product also shows
// its price history. Saving changes the draft only: the website shows it after a publish (23b.7).

const FORM_ID = 'plan-form';

// One schema for both pages: the create schema, which has every box (the type too). The update
// schema is the same rules without the type and with the version, so a form the create schema
// passes, the update route takes too. `raw: true`: the API's body is what the boxes hold (z.input,
// '' for an empty box), and the API runs the same schema again, so the form sends its own values
// once the schema has checked them, not the schema's output
const formResolver = zodResolver(
  createPlanProductInputSchema,
  { error: contractErrorMap },
  { raw: true },
);

// The boxes the API may name in a refusal: plan_code_taken and plan_code_locked land under the
// code. Anything else goes to the top of the form with its words
const FIELD_NAMES = [
  'code',
  'name.en',
  'name.bn',
  'prices.month',
  'prices.year',
] as const satisfies readonly Path<PlanProductFormValues>[];

// The bar under a long form while it has changes, as in the ERP's storefront pages: the buttons
// stay in reach wherever the person scrolled. Sticky, so it sits at the end of the form when that
// is on screen
function SaveBar({ saving, onDiscard }: { saving: boolean; onDiscard: () => void }) {
  const { t } = useLocale();
  return (
    <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-end gap-3 rounded-card border border-line bg-surface px-5 py-3 shadow-md">
      <p className="mr-auto text-body-sm text-ink-2">{t('admin.plan.unsaved')}</p>
      <Button variant="secondary" disabled={saving} onClick={onDiscard}>
        {t('admin.plan.discard')}
      </Button>
      <Button type="submit" form={FORM_ID} disabled={saving}>
        {saving ? t('common.saving') : t('common.save')}
      </Button>
    </div>
  );
}

function PlanEditor({ product }: { product: PlanProduct | null }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.plans.manage');
  const archived = product !== null && product.archivedAt !== null;
  // Without platform.plans.manage the page is the same, read-only; an archived product is too,
  // because the API refuses a change to it (plan_archived) until it is restored
  const readOnly = !canManage || archived;

  // The version the form was opened with, not the query's: the product is asked again in the
  // background (a focus, another tab's change), and sending that newer version with the boxes as
  // they were would quietly write over the other person's change. With the opened version the API
  // refuses it (version_conflict). It moves only when this page saves, archives or restores
  const [version, setVersion] = useState(product?.version ?? 1);
  const [archiving, setArchiving] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: formResolver, defaultValues: planFormValues(product) });
  const type = useWatch({ control, name: 'type' });
  const contactSales = useWatch({ control, name: 'contactSales' });

  // The saved product, everywhere: its page shows it at once, and the lists and its price history
  // are asked again (a new price is a new row there)
  const settle = async (saved: PlanProduct) => {
    queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
    setVersion(saved.version);
    reset(planFormValues(saved));
    await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
  };
  const restore = useRestorePlan((saved) => {
    setVersion(saved.version);
    reset(planFormValues(saved));
  });

  const onSubmit = handleSubmit(async ({ type: chosen, ...fields }) => {
    try {
      if (product === null) {
        const saved = await call(adminPlanRoutes.createProduct, {
          body: { type: chosen, ...fields },
        });
        queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
        await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'list'] });
        toast(t('admin.plan.created', { name: saved.name.en }));
        // replace: Back from the saved product goes to the list, not to an empty new form
        await navigate({ to: '/plans/$planId', params: { planId: saved.id }, replace: true });
        return;
      }
      // The type is not sent: it never changes (the update schema has none)
      const saved = await call(adminPlanRoutes.updateProduct, {
        params: { id: product.id },
        body: { ...fields, version },
      });
      await settle(saved);
      toast(t('admin.plan.saved', { name: saved.name.en }));
    } catch (error) {
      applyApiError(error, FIELD_NAMES, setError);
    }
  });

  const title = product?.name.en ?? t('admin.plan.newTitle');
  const menu = product !== null && canManage && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          icon={MoreHorizontalIcon}
          label={t('admin.plan.moreActions')}
          className="size-[42px] rounded-control border border-line-strong bg-surface shadow-sm"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {archived ? (
          <DropdownMenuItem
            icon={ArchiveRestoreIcon}
            disabled={restore.isPending}
            onSelect={() => {
              restore.mutate(product);
            }}
          >
            {t('admin.plans.restore')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            icon={Archive02Icon}
            // Archive takes the saved product: unsaved boxes would be lost behind the dialog
            disabled={isDirty}
            onSelect={() => {
              setArchiving(true);
            }}
          >
            {t('admin.plans.archive')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <Link
          to="/plans"
          className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
          {t('admin.plan.back')}
        </Link>
        <PageHeader
          title={title}
          description={
            product === null ? (
              t('admin.plan.newDescription')
            ) : (
              <span className="mt-1 flex flex-wrap gap-1.5">
                <PlanTypePill type={product.type} />
                <PlanStatusPill product={product} />
              </span>
            )
          }
          actions={menu}
        />
      </div>

      {!canManage && <Notice>{t('admin.plan.readOnly')}</Notice>}
      {canManage && archived && (
        <Notice
          action={
            <button
              type="button"
              disabled={restore.isPending}
              onClick={() => {
                restore.mutate(product);
              }}
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('admin.plan.restore')}
            </button>
          }
        >
          {t('admin.plan.archivedNotice')}
        </Notice>
      )}

      <form
        id={FORM_ID}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid min-w-0 gap-5"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        {/* A disabled fieldset disables every box, button and checkbox inside it at once: the
            read-only page cannot be typed into, and nothing in it is a form of its own */}
        <fieldset disabled={readOnly} className="grid min-w-0 gap-5">
          <Card>
            <CardHeader title={t('admin.plan.basics')} subtitle={t('admin.plan.basicsHint')} />
            <div className="grid gap-5 p-5">
              {product === null ? (
                <Controller
                  control={control}
                  name="type"
                  render={({ field }) => (
                    // Not a Field: a Field's label points at one box, and here the cards are the
                    // boxes. The group's own legend names it for a screen reader, so the words
                    // on screen are hidden from it
                    <div className="grid gap-1.5">
                      <p aria-hidden="true" className="text-label font-medium text-ink">
                        {t('admin.plan.type')}
                      </p>
                      <SelectableCardGroup
                        legend={t('admin.plan.type')}
                        value={field.value}
                        onChange={field.onChange}
                        options={PLAN_PRODUCT_TYPES.map((value) => ({
                          value,
                          icon: TYPE_ICONS[value],
                          title: t(`admin.product.types.${value}`),
                          description: t(`admin.product.typeHints.${value}`),
                        }))}
                      />
                    </div>
                  )}
                />
              ) : (
                // The type is chosen once (createPlanProductInputSchema's comment): shown, not
                // offered
                <Field id="plan-type" label={t('admin.plan.type')} hint={t('admin.plan.typeFixed')}>
                  <p
                    id="plan-type"
                    aria-describedby="plan-type-hint"
                    className="flex min-h-[42px] items-center gap-2.5 rounded-control border border-line bg-subtle px-3 text-body text-ink"
                  >
                    <HugeiconsIcon
                      icon={TYPE_ICONS[product.type]}
                      size={17}
                      strokeWidth={1.5}
                      className="shrink-0 text-ink-3"
                    />
                    {t(`admin.product.types.${product.type}`)}
                  </p>
                </Field>
              )}

              {product?.released ? (
                // A release has had it: links name it, and from step 24 subscriptions do. The form
                // still sends it (the default value); the API refuses only a change
                <Field
                  id="plan-code"
                  label={t('admin.plan.code')}
                  hint={t('admin.plan.codeLocked')}
                >
                  <p
                    id="plan-code"
                    aria-describedby="plan-code-hint"
                    className="flex min-h-[42px] items-center gap-2.5 rounded-control border border-line bg-subtle px-3 font-mono text-body text-ink"
                  >
                    <HugeiconsIcon
                      icon={LockKeyholeIcon}
                      size={17}
                      strokeWidth={1.5}
                      className="shrink-0 text-ink-3"
                    />
                    {product.code}
                  </p>
                </Field>
              ) : (
                <TextField
                  label={t('admin.plan.code')}
                  hint={t('admin.plan.codeHint')}
                  placeholder="growth"
                  // A code is a word to copy, not a sentence: no capital, no spelling marks
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  {...register('code')}
                  error={errors.code?.message}
                />
              )}

              <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                <TextField
                  label={t('admin.plan.nameEn')}
                  placeholder="Growth"
                  maxLength={PLAN_NAME_MAX}
                  {...register('name.en')}
                  error={errors.name?.en?.message}
                />
                <TextField
                  label={t('admin.plan.nameBn')}
                  optional
                  hint={t('admin.plan.bnHint')}
                  maxLength={PLAN_NAME_MAX}
                  lang="bn"
                  {...register('name.bn')}
                  error={errors.name?.bn?.message}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('admin.plan.card')} subtitle={t('admin.plan.cardHint')} />
            <div className="grid gap-5 p-5">
              <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                <TextField
                  label={t('admin.plan.audienceEn')}
                  placeholder={t('admin.plan.audiencePlaceholder')}
                  maxLength={PLAN_AUDIENCE_MAX}
                  {...register('audience.en')}
                  error={errors.audience?.en?.message}
                />
                <TextField
                  label={t('admin.plan.audienceBn')}
                  optional
                  hint={t('admin.plan.bnHint')}
                  maxLength={PLAN_AUDIENCE_MAX}
                  lang="bn"
                  {...register('audience.bn')}
                  error={errors.audience?.bn?.message}
                />
              </div>
              <BadgeBoxes control={control} errors={errors} />
              <BulletList control={control} register={register} errors={errors} />
              <div className="grid gap-3">
                <Controller
                  control={control}
                  name="highlight"
                  render={({ field }) => (
                    <Checkbox
                      id="plan-highlight"
                      label={t('admin.plan.highlight')}
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        field.onChange(checked === true);
                      }}
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="showOnWebsite"
                  render={({ field }) => (
                    <div className="grid gap-1">
                      <Checkbox
                        id="plan-show"
                        label={t('admin.plan.showOnWebsite')}
                        aria-describedby="plan-show-hint"
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          field.onChange(checked === true);
                        }}
                      />
                      {/* Lined up with the label, past the 17px box and its 10px gap */}
                      <p id="plan-show-hint" className="pl-[27px] text-label text-ink-3">
                        {t('admin.plan.showOnWebsiteHint')}
                      </p>
                    </div>
                  )}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('admin.plan.price')} subtitle={t('admin.plan.priceHint')} />
            <div className="grid gap-5 p-5">
              <Controller
                control={control}
                name="contactSales"
                render={({ field }) => (
                  <div className="grid gap-1">
                    <Checkbox
                      id="plan-contact"
                      label={t('admin.plan.contactSales')}
                      aria-describedby="plan-contact-hint"
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        const on = checked === true;
                        field.onChange(on);
                        // "Talk to us" and a price say two things (plan_price_not_allowed): the
                        // boxes empty themselves rather than wait for the save to refuse them
                        if (on) {
                          setValue('prices.month', '', { shouldDirty: true });
                          setValue('prices.year', '', { shouldDirty: true });
                        }
                      }}
                    />
                    <p id="plan-contact-hint" className="pl-[27px] text-label text-ink-3">
                      {t('admin.plan.contactSalesHint')}
                    </p>
                  </div>
                )}
              />
              {!contactSales && (
                <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
                  <FormField
                    control={control}
                    name="prices.month"
                    label={t('admin.plan.month')}
                    optional
                  >
                    {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
                  </FormField>
                  <FormField
                    control={control}
                    name="prices.year"
                    label={t('admin.plan.year')}
                    optional
                  >
                    {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
                  </FormField>
                </div>
              )}
              <p className="text-label text-ink-3">{t('admin.plan.priceRule')}</p>
            </div>
          </Card>

          <EntitlementsCard
            control={control}
            getValues={getValues}
            errors={errors}
            extra={type !== 'plan'}
          />
        </fieldset>

        {product === null ? (
          <div className="flex justify-end gap-2.5">
            <Button
              variant="secondary"
              onClick={() => {
                void navigate({ to: '/plans' });
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('admin.plan.creating') : t('admin.plan.create')}
            </Button>
          </div>
        ) : (
          isDirty &&
          !readOnly && (
            <SaveBar
              saving={isSubmitting}
              onDiscard={() => {
                reset();
              }}
            />
          )
        )}
      </form>

      {product !== null && <PriceHistoryCard productId={product.id} />}

      {product !== null && (
        <Dialog open={archiving} onOpenChange={setArchiving}>
          {archiving && (
            <ArchiveDialog
              product={{ ...product, version }}
              onDone={(saved) => {
                setArchiving(false);
                setVersion(saved.version);
                reset(planFormValues(saved));
              }}
            />
          )}
        </Dialog>
      )}
    </div>
  );
}

// The page: a new product, or the saved one once it has loaded. The editor is keyed by the product,
// so moving from one product to another starts a fresh form, never the last one's boxes
export function PlanPage() {
  const { t } = useLocale();
  // No id on /plans/new
  const { planId } = useParams({ strict: false });
  const product = useQuery({ ...planQuery(planId ?? ''), enabled: planId !== undefined });

  if (planId === undefined) return <PlanEditor key="new" product={null} />;
  if (product.isError) {
    const missing = product.error instanceof ApiRequestError && product.error.status === 404;
    return (
      <EmptyState
        tone="crit"
        icon={Layers01Icon}
        title={t(missing ? 'admin.plan.notFound' : 'admin.plan.loadFailed')}
        description={
          !missing && product.error instanceof ApiRequestError ? problemText(product.error) : ''
        }
        action={
          missing ? (
            <Link to="/plans" className="font-medium text-brand underline-offset-3 hover:underline">
              {t('admin.plan.back')}
            </Link>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                void product.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          )
        }
      />
    );
  }
  if (!product.data) return null;
  return <PlanEditor key={product.data.id} product={product.data} />;
}
```

- **`formResolver`** is decision 64, with `raw: true` as in the ERP's coupon form. The API's body is what the boxes
  hold (`''` for an empty box), and the API runs the same schema again. So the form sends its own values once the
  schema has checked them, not the schema's output. `contractErrorMap` turns every Zod issue into an error code, which
  `Field` shows in words.
- **`FIELD_NAMES`** are the boxes the API may name in a refusal. `plan_code_taken` and `plan_code_locked` land under
  the code; anything else goes to the top of the form, with its words (`applyApiError`, part 5).
- **`version` in state** is decision 65. It changes only when this page saves, archives or restores. The smoke run
  proved it: the same product open in two tabs, a save in the second, then a save in the first got "Someone else saved
  changes while you were editing", and the second tab's words stayed.
- **`onSubmit`** takes the type out of the values (`{ type: chosen, ...fields }`). A new product sends it; a saved one
  never does, because the type never changes. After a create, the page moves to the saved product with
  `replace: true`, so Back goes to the list, not to an empty new form. After an update, `settle` puts the saved
  product everywhere and `reset` starts the form again from it, so the save bar goes away and the next change is
  measured from the saved values.
- **Archive from the menu is disabled while the form has changes.** The archive dialog takes the saved product, and
  unsaved boxes would be lost behind it. The dialog gets `{ ...product, version }`, the page's version, for the same
  reason as decision 65.
- **The type.** A new product picks it from three selectable cards. The visible "Type" is a plain line, not a
  `Field`: a `Field`'s label points at one box, and here the cards are the boxes. The group's own legend names it for
  a screen reader, so the visible line is `aria-hidden`. On a saved product the type is a grey box with the reason
  under it.
- **The code** is a grey box with a lock once a release has had the product. Links name it, and from step 24
  subscriptions do. The form still sends it (the default value), and the API refuses only a change.
- **"Talk to us"** empties both price boxes when it is ticked, and hides them. The schema refuses a price next to
  "Talk to us" (`plan_price_not_allowed`), so the boxes empty themselves instead of waiting for the save to refuse
  them.
- **The `fieldset`** is decision 69. A disabled `fieldset` disables every input, button and checkbox inside it, the
  Radix checkboxes too (they are buttons). The save buttons are outside it, and they do not show on a read-only page.
- **`SaveBar`** is the ERP storefront's sticky bar, written again here: the console never imports from `apps/app`.
- **`PlanPage`** keys the editor by the product's id. Going from one product to another starts a fresh form, never the
  last product's boxes. A 404 says the product does not exist; any other failure has Retry.

```diff
@@ -4,12 +4,14 @@ import type { ReactNode } from 'react';
 
 // The neutral document notice of the ERP app (CLAUDE.md → Document notice: subtle, ink-2,
 // InformationCircle), for a line that says what happened and is no error: the sign-in ended after
-// its 12 hours. The ERP's DocumentNotice lives in apps/app, which the console never imports
-export function Notice({ children }: { children: ReactNode }) {
+// its 12 hours. The ERP's DocumentNotice lives in apps/app, which the console never imports.
+// Step 23b.6: an optional action at the end of the line (Restore on an archived product), which
+// wraps under the words on a phone, as the ERP's notice does
+export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
   return (
     <p
       role="status"
-      className="flex items-start gap-2 rounded-control bg-subtle px-3 py-2.5 text-body-sm text-ink-2"
+      className="flex flex-wrap items-start gap-x-2 gap-y-1 rounded-control bg-subtle px-3 py-2.5 text-body-sm text-ink-2"
     >
       <HugeiconsIcon
         icon={InformationCircleIcon}
@@ -17,7 +19,8 @@ export function Notice({ children }: { children: ReactNode }) {
         strokeWidth={1.5}
         className="mt-px shrink-0"
       />
-      <span>{children}</span>
+      <span className="min-w-0 flex-1 basis-60">{children}</span>
+      {action}
     </p>
   );
 }
```

The notice can now end with an action (Restore on an archived product), which wraps under the words on a phone, as
the ERP's notice does.

### The routes and the sidebar

```diff
@@ -47,6 +47,33 @@ const indexRoute = createRoute({
   },
 });
 
+// Step 23b.6: the plans list, and one product's page. /plans/new is a path of its own, so the
+// router matches it before $planId (a static segment wins), and "new" never reaches the API as an id
+const plansRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/plans',
+  component: lazyRouteComponent(() => import('./routes/plans'), 'PlansPage'),
+});
+
+// One page for both: PlanPage reads the id, and without one it is a new product. A role that may
+// only read the plans goes to the list: the page would be a form it cannot send (found in 23b.6's
+// smoke run, where a Support member typed /plans/new and got an "Add product" the API refuses)
+const newPlanRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/plans/new',
+  beforeLoad: () => {
+    const permissions = sessionStore.getState().me?.permissions ?? [];
+    if (!permissions.includes('platform.plans.manage')) throw redirect({ to: '/plans' });
+  },
+  component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
+});
+
+const planRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/plans/$planId',
+  component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
+});
+
 const accountRoute = createRoute({
   getParentRoute: () => consoleRoute,
   path: '/account',
@@ -55,7 +82,7 @@ const accountRoute = createRoute({
 
 const routeTree = rootRoute.addChildren([
   signInRoute,
-  consoleRoute.addChildren([indexRoute, accountRoute]),
+  consoleRoute.addChildren([indexRoute, plansRoute, newPlanRoute, planRoute, accountRoute]),
 ]);
 
 export const router = createRouter({
```

- `/plans/new` is a route of its own. A static segment wins over `$planId`, so the word "new" never reaches the API as
  an id. Both routes load the same lazy `PlanPage`.
- `/plans/new`'s `beforeLoad` sends a role without `platform.plans.manage` to the list. The smoke run found the gap:
  a Support member typed `/plans/new` and got an "Add product" that the API refuses.

```diff
@@ -1,4 +1,4 @@
-import { UserAccountIcon } from '@hugeicons/core-free-icons';
+import { Layers01Icon, UserAccountIcon } from '@hugeicons/core-free-icons';
 import type { IconSvgElement } from '@hugeicons/react';
 import type { StaffPermission } from '@omnivo/contracts';
 import type { AdminMessages } from '@omnivo/i18n/admin';
@@ -8,9 +8,9 @@ import type { AdminMessages } from '@omnivo/i18n/admin';
 // GET /admin/me). Hiding a link is only a convenience: StaffGuard is the real check.
 
 // The pages a link opens. A list of its own, so a link to a page that does not exist is a compile
-// error here and in the shell's typed <Link>. Parts 6 and 7 add the plans, the releases, the team
-// and the audit log in front of Your account
-type LinkTo = '/account';
+// error here and in the shell's typed <Link>. Part 7 adds the releases, the team and the audit log
+// in front of Your account
+type LinkTo = '/plans' | '/account';
 
 export interface NavLinkDef {
   to: LinkTo;
@@ -19,9 +19,11 @@ export interface NavLinkDef {
   permission: StaffPermission | null;
 }
 
-// Typed as the interface, not `as const`: with one link and no permission, `as const` would make
-// `permission` the literal null, and the filter below an "always true" the linter refuses
+// Typed as the interface, not `as const`: `as const` would make each link's `permission` its own
+// literal, and the linter would call the filter's null check always true or always false.
+// Plans first: every role may read them, so `/` opens the plans for the whole team
 export const NAV_LINKS: readonly NavLinkDef[] = [
+  { to: '/plans', label: 'plans', icon: Layers01Icon, permission: 'platform.plans.read' },
   { to: '/account', label: 'account', icon: UserAccountIcon, permission: null },
 ];
 
```

`LinkTo` gains `/plans`, and Plans is the first link. Every role has `platform.plans.read`, so `/` now opens the plans
(decision 72). The comment about `as const` changes too: with two links, `as const` would make each link's
`permission` its own literal, and the linter would call the null check always true or always false.

### Tests

```ts
import { createPlanProductInputSchema, type PlanProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { FEATURE_NAMES, parseLimit, planFormValues, plainAmount, withEntitlement } from './plans';

// A product as the API answers it: amounts with four decimals, Bangla left empty (null)
const growth: PlanProduct = {
  id: '0193a8c2-7c1e-7000-8000-000000000001',
  code: 'growth',
  type: 'plan',
  name: { en: 'Growth', bn: null },
  audience: { en: 'For a distributor with a few depots', bn: 'কয়েকটা ডিপোর ডিস্ট্রিবিউটরের জন্য' },
  bullets: [
    { en: 'Up to 15 users', bn: null },
    { en: 'Point of sale', bn: 'পয়েন্ট অফ সেল' },
  ],
  badge: { en: 'Most popular', bn: null },
  highlight: true,
  showOnWebsite: true,
  contactSales: false,
  prices: [
    {
      id: '0193a8c2-7c1e-7000-8000-0000000000a1',
      interval: 'month',
      currency: 'BDT',
      amount: '1500.0000',
    },
    {
      id: '0193a8c2-7c1e-7000-8000-0000000000a2',
      interval: 'year',
      currency: 'BDT',
      amount: '14999.5000',
    },
  ],
  entitlements: [
    { key: 'feature.pos', limit: null },
    { key: 'limit.users', limit: 15 },
  ],
  sortOrder: 2,
  released: true,
  archivedAt: null,
  version: 4,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-30T09:30:00.000Z',
};

describe('plainAmount', () => {
  it('writes an amount as a person types it', () => {
    expect(plainAmount('1500.0000')).toBe('1500');
    expect(plainAmount('14999.5000')).toBe('14999.5');
    expect(plainAmount('0.0000')).toBe('0');
    expect(plainAmount('1500')).toBe('1500');
  });
});

describe('planFormValues', () => {
  it('fills the boxes so the saved product passes the form schema again', () => {
    const values = planFormValues(growth);
    expect(values.name).toEqual({ en: 'Growth', bn: '' });
    expect(values.badge).toEqual({ en: 'Most popular', bn: '' });
    expect(values.prices).toEqual({ month: '1500', year: '14999.5' });
    // The bug this guards: "1500.0000" in a box would fail money_format, and the product could not
    // be saved again without retyping every price
    expect(createPlanProductInputSchema.safeParse(values).success).toBe(true);
  });

  it('starts a new product as a plan shown on the website, with nothing filled in', () => {
    const values = planFormValues(null);
    expect(values.type).toBe('plan');
    expect(values.showOnWebsite).toBe(true);
    expect(values.badge).toBeNull();
    expect(values.prices).toEqual({ month: '', year: '' });
  });

  it('leaves a contact-sales product with empty price boxes', () => {
    const enterprise = { ...growth, contactSales: true, prices: [] };
    expect(planFormValues(enterprise).prices).toEqual({ month: '', year: '' });
    expect(createPlanProductInputSchema.safeParse(planFormValues(enterprise)).success).toBe(true);
  });
});

describe('withEntitlement', () => {
  it('keeps the list in the order of the feature keys, whatever order they are ticked in', () => {
    let list = withEntitlement([], 'limit.users', { limit: 5 });
    list = withEntitlement(list, 'feature.purchase', { limit: null });
    expect(list.map((entitlement) => entitlement.key)).toEqual(['feature.purchase', 'limit.users']);
  });

  it('changes a limit in place and takes a key out', () => {
    const changed = withEntitlement(growth.entitlements, 'limit.users', { limit: 25 });
    expect(changed).toEqual([
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 25 },
    ]);
    expect(withEntitlement(changed, 'feature.pos', null)).toEqual([
      { key: 'limit.users', limit: 25 },
    ]);
  });
});

describe('parseLimit', () => {
  it('reads an empty box as no limit', () => {
    expect(parseLimit('')).toBeNull();
    expect(parseLimit('0')).toBe(0);
    expect(parseLimit('250')).toBe(250);
  });
});

describe('FEATURE_NAMES', () => {
  it('gives every key its own name', () => {
    expect(new Set(Object.values(FEATURE_NAMES)).size).toBe(Object.keys(FEATURE_NAMES).length);
  });
});
```

- A saved product's form values pass the form schema again. This guards the `"1500.0000"` bug.
- A new product's starting values; a "Talk to us" product with empty price boxes.
- `withEntitlement` keeps the keys' order whatever order they are ticked in, changes a limit in place, and takes a
  key out.
- `parseLimit` and `FEATURE_NAMES` (every key has its own name).

```diff
@@ -50,8 +50,10 @@ describe('codeRefusal', () => {
 });
 
 describe('landingFor', () => {
-  it('opens Your account for every role, since it needs no permission', () => {
+  it('opens the plans for a role that may read them, else Your account', () => {
+    // Step 23b.6: every role has platform.plans.read today, so the whole team lands on the plans
+    expect(landingFor(['platform.plans.read'])).toBe('/plans');
+    // Your account needs no permission, so `/` has a page even for a role with none
     expect(landingFor([])).toBe('/account');
-    expect(landingFor(['platform.plans.read'])).toBe('/account');
   });
 });
```

`landingFor` now opens the plans for a role that may read them, and Your account for a role with no permission.

### Check

```sh
pnpm --filter @omnivo/i18n build
cd apps/admin
pnpm typecheck
pnpm test
pnpm build
cd ../..
pnpm typecheck
pnpm exec eslint apps/admin packages/i18n/src
pnpm exec prettier --check apps/admin packages/i18n
pnpm boundaries
```

All pass: types in all 17 packages, the console's 18 tests, i18n's 21, the build and the boundaries.

**Smoke run against the real API**, set up as in part 5 (throwaway containers, `staff add` for a super admin and a
Support member). A browser went through:

- Plans, empty, then "Add product" with nothing typed: the errors land under the code, the two English boxes and the
  month price;
- a plan with a code typed as "Growth" (saved as `growth`), a Bangla name, a badge, one line, ৳1,500 a month and
  ৳15,000 a year, and Users typed as `1৫` (it became 15). After the save, the page moved to the product, with two
  price rows "In the draft";
- a change to ৳1,800 and a tick on Point of sale: the save bar, then a third price row, and the ৳1,500 row is no longer
  in the draft;
- the same product in two tabs: a save in one, then a save in the other is refused, and the first tab's change stays;
- "Talk to us" ticked after ৳9,000 was typed: the box empties and hides, and the product saves;
- the list: the right first and last Move buttons are off; Move up; Archive (the dialog, and no product page opened
  behind it); the Archived view; the archived product's page, read only, with Restore in its notice;
- the Support member: no Add, no Move, the product's page read only with its note, and `/plans/new` goes to the list;
- no sideways scroll at 390px on the list (cards) and on the product's page.

The smoke run found two things, both fixed above: `/plans/new` open to a read-only role, and the feature card losing
one of two changes made before a render.

Broken on purpose, each caught by exactly one test:

- `planFormValues` without `plainAmount` (the saved product fails its own form);
- `withEntitlement` returning the keys in the order they were ticked.

Not changed in this part: a disabled input looks the same as one you can type in (the `@omnivo/ui` input box has no
disabled style). The read-only note and the `not-allowed` cursor say it, but a grey box would say it better. That
change touches every ERP screen with a disabled box, so it is left for a decision.

Not tested in this part: the screens in Playwright (part 8).

<!-- END PART 23b.6 -->

<!-- PART 23b.7 -->

## Part 7: Publish, the releases, the team and the audit log

The rest of the console's screens (decision 8). After this part the sidebar has its six links: Plans, **Publish**,
**Releases**, **Team**, **Audit log** and Your account.

What a person sees:

- **Publish** (`/publish`): which release is on the website ("On the website: release 3, published 30 Nov 2026,
  11:38 by Rahim Uddin."), then a card "What changes" with one row per product that differs from it: the name, the
  code, a pill (New, Changed, Leaves) and what changes ("Changes its price and place on the page.", "A month: ৳1,500
  → ৳1,800"). Publish opens a dialog with the same list, an optional note and "Publish release 4". With nothing to
  publish, the empty state "Nothing to publish".
- **Plans** gets a line above the list while the draft differs from the website: "2 products differ from release 3,
  the one on the website…", with "Review and publish".
- **Releases** (`/releases`): every release, newest first, with "On the website" on the newest. A release's page
  (`/releases/$releaseId`) has its facts (published, by, note, which release it put back) and its products as the
  website sold them. "Put this release back" publishes that release's plans again as the next release.
- **Team** (`/team`, super admins only): each person with their role, their two-step state and recovery codes, when
  they last signed in, and a menu: Change role, Reset two-step, Take off the team. Nobody is added here.
- **Audit log** (`/audit`, super admins and Finance): who did what, newest first, filtered by kind. A product's page
  has "History in the audit log", which opens the log filtered to that product.
- A role without a permission does not get the link, and a typed address sends it to its first page. Support and
  Finance see Publish and the releases, without the Publish and "Put this release back" buttons.

My decisions in this part (numbered from 74):

- **74. Publish asks for the draft again first.** The API checks only that nobody *published* since the page loaded
  (`basedOn`). It does not check that the draft is the same. A product changed in another tab would be published
  without anyone seeing it. So the Publish button asks for the draft again, and the dialog shows that answer, frozen
  while it is open. The smoke run proved it: a name changed in a second tab showed up in the dialog, not on the page
  behind it.
- **75. The preview link needs the website's address.** The console gets it as `VITE_WEBSITE_URL`, which is not set
  in 23b (the website reads a preview only from 23c, decision 9). Without it, the Publish page has no preview button
  at all. With it, the button makes a 15-minute link and shows it as a real link to click. The token goes after `#`
  in `/pricing/preview#…`, so it never reaches a server's log. 23c builds that page, and may change the path in one
  function (`previewUrl`).
- **76. Publish is open to every role.** Its link needs `platform.plans.read`, like the plans. Support can then answer
  "is this price live yet?", and the page says that their role can't publish.
- **77. Put a release back is a new release.** A release never changes (23a's decision 3), so undoing one publishes
  an earlier snapshot again, with the next number. The button is not on the release that is on the website: the API
  would refuse it (`plan_release_unchanged`). After a publish or a put-back, the console opens the new release's
  page.
- **78. The team's menu is not on your own row.** The API refuses any change to your own account (`staff_self`), so
  the row has a "You" pill and no menu. Reset two-step shows only for someone whose app is set up. Reset and Take off
  the team ask first and say what happens, because both sign the person out at once (decision 54).
- **79. The audit log's filter is in the address.** `/audit?entityType=plan&entityId=…` is one product's history, so
  a product's page can link to it, and Back undoes a filter. A wrong value in the address shows everything, never an
  error page.
- **80. The log names things from the lists the reader may read.** An entry holds only an id. The page asks for the
  products (every role reads them) and the team (super admins only) and shows a name where it has one. A release's
  number is in its entry. Someone taken off the team is no longer in the team list, so their row says only "Took
  someone off the team".
- **81. Prices in the log are in taka.** The API writes a price as it has it: `15000` for a new product, `1500.0000`
  after a change. The log shows both as `৳15,000` and `৳1,500`.

### The words

```diff
@@ -65,6 +65,10 @@ export const adminEn = {
   },
   nav: {
     plans: 'Plans',
+    publish: 'Publish',
+    releases: 'Releases',
+    team: 'Team',
+    audit: 'Audit log',
     account: 'Your account',
   },
   // Step 23b.6: the plans list (/plans)
@@ -106,6 +110,14 @@ export const adminEn = {
     emptyArchivedTitle: 'No archived products',
     emptyArchivedBody: 'A product you archive shows here, and Restore puts it back in the draft.',
     loadFailed: 'The plans did not load.',
+    // Step 23b.7: the line above the list while the draft differs from the website
+    draftChanged_one:
+      '{{count}} product differs from release {{number}}, the one on the website. The website shows the change after a publish.',
+    draftChanged_other:
+      '{{count}} products differ from release {{number}}, the one on the website. The website shows the changes after a publish.',
+    draftFirst: 'Nothing is on the website yet. Publish puts these plans there.',
+    review: 'Review and publish',
+    seeChanges: 'See the changes',
   },
   // The words of a product's type, price and status, shared by the list and the editor
   product: {
@@ -120,6 +132,9 @@ export const adminEn = {
     notReleased: 'Not released yet',
     released: 'Released',
     archived: 'Archived',
+    // Step 23b.7: a limit in a release's list of what a product gives, "Users: 5"
+    limit: '{{name}}: {{limit}}',
+    noLimit: 'no limit',
   },
   // Step 23b.6: a product's page (/plans/new, /plans/$planId)
   plan: {
@@ -198,6 +213,8 @@ export const adminEn = {
     saved: '{{name}} saved in the draft',
     unsaved: 'Changes not saved yet',
     discard: 'Discard changes',
+    // Step 23b.7: the menu's link to this product's rows in the audit log
+    auditLink: 'History in the audit log',
   },
   // What a product gives, by short names: the keys themselves have dots ('feature.pos'), which
   // i18next reads as levels. lib/plans.ts maps each key to its name here
@@ -212,6 +229,230 @@ export const adminEn = {
     posRegisters: 'POS registers',
     invoicesPerMonth: 'Invoices a month',
   },
+  // Step 23b.7: what a publish changes, product by product (the Publish page and its dialog)
+  change: {
+    kinds: { added: 'New', removed: 'Leaves', changed: 'Changed' },
+    added: 'Comes onto the website.',
+    removed: 'Leaves the website: it is archived in the draft.',
+    // By the names of PLAN_CHANGE_FIELDS; 'order' = it moved on the pricing page
+    fields: {
+      code: 'code',
+      name: 'name',
+      audience: 'who it is for',
+      bullets: 'lines on the card',
+      badge: 'badge',
+      highlight: 'highlight',
+      showOnWebsite: 'shown on the pricing page',
+      contactSales: 'Talk to us',
+      prices: 'price',
+      entitlements: 'what it gives',
+      order: 'place on the page',
+    },
+    changedFields: 'Changes its {{fields}}.',
+    price: '{{interval}}: {{from}} → {{to}}',
+    noPrice: 'none',
+    intervals: { month: 'A month', year: 'A year' },
+  },
+  // Step 23b.7: Publish (/publish)
+  publish: {
+    title: 'Publish',
+    description:
+      'What the next release puts on the website. The website always shows the newest release.',
+    live: 'On the website: release {{number}}, published {{date}} by {{name}}.',
+    liveNobody: 'On the website: release {{number}}, published {{date}}.',
+    none: 'Nothing is published yet, so the website has no plans to show.',
+    changes: 'What changes',
+    changesHint_one: '{{count}} product differs from the website.',
+    changesHint_other: '{{count}} products differ from the website.',
+    listLabel: 'What the next release changes',
+    emptyTitle: 'Nothing to publish',
+    emptyBody:
+      'The draft is the same as the website. Change a product on Plans, then publish it here.',
+    readOnly: 'Your role can see the changes but not publish them.',
+    loadFailed: 'The draft did not load.',
+    publish: 'Publish',
+    checking: 'Checking the draft again…',
+    confirmTitle: 'Publish release {{number}}?',
+    confirmBody:
+      'Release {{number}} becomes what the website sells. A release never changes: to undo it, put an earlier release back on Releases.',
+    nothingNow: 'The draft is the same as the website now, so there is nothing to publish.',
+    note: 'Note',
+    noteHint: 'For the team: why this release. Up to 200 characters.',
+    notePlaceholder: 'Growth costs ৳1,800 a month from January',
+    submit: 'Publish release {{number}}',
+    submitting: 'Publishing…',
+    published: 'Release {{number}} is published',
+    preview: 'Preview on the website',
+    previewing: 'Making the link…',
+    previewReady: 'This preview link works until {{time}}.',
+    openPreview: 'Open the preview',
+  },
+  // Step 23b.7: the releases (/releases)
+  releases: {
+    title: 'Releases',
+    description: 'Every publish, newest first. A release never changes.',
+    tableLabel: 'Releases',
+    columns: {
+      release: 'Release',
+      published: 'Published',
+      by: 'By',
+      products: 'Products',
+      note: 'Note',
+    },
+    number: 'Release {{number}}',
+    again: 'Release {{number}} put back',
+    live: 'On the website',
+    products_one: '{{count}} product',
+    products_other: '{{count}} products',
+    emptyTitle: 'Nothing published yet',
+    emptyBody: 'Publish the draft to make the first release. The website then shows its plans.',
+    loadFailed: 'The releases did not load.',
+  },
+  // Step 23b.7: one release (/releases/$releaseId)
+  release: {
+    back: 'Releases',
+    facts: 'Release',
+    published: 'Published',
+    by: 'By',
+    note: 'Note',
+    restoredFrom: 'Put back',
+    restoredFromValue: 'The plans of release {{number}}',
+    products: 'Products',
+    productsHint: 'What it sells, in the pricing page’s order. Archived products are not in it.',
+    productsLabel: 'The products of release {{number}}',
+    columns: {
+      product: 'Product',
+      type: 'Type',
+      price: 'Price',
+      website: 'Pricing page',
+      gives: 'Gives',
+    },
+    givesNothing: 'Nothing',
+    noProducts: 'No products',
+    noProductsBody:
+      'Every product was archived when this was published, so the website had no plans.',
+    liveNotice: 'This is the release on the website now.',
+    restore: 'Put this release back',
+    restoreTitle: 'Put release {{number}} back?',
+    restoreBody:
+      'Its plans go on the website again, as release {{next}}. The draft does not change, so Publish then lists the draft’s changes against it.',
+    restoreSubmit: 'Put it back as release {{next}}',
+    restored: 'Release {{next}} is published, with the plans of release {{number}}',
+    notFound: 'This release does not exist. It may have been typed wrong in the address.',
+    loadFailed: 'The release did not load.',
+  },
+  // Step 23b.7: the team (/team), super admins only
+  team: {
+    title: 'Team',
+    description:
+      'The Omnivo team and their roles. People are added with the staff command on the server.',
+    tableLabel: 'The Omnivo team',
+    columns: {
+      person: 'Person',
+      role: 'Role',
+      twoStep: 'Two-step',
+      lastSignIn: 'Last signed in',
+      added: 'Added',
+      actions: 'Actions',
+    },
+    you: 'You',
+    twoStepOn: 'On',
+    twoStepNotSetUp: 'Not set up',
+    codesLeft: '{{count}} of {{total}} recovery codes left',
+    notSetUpHint: 'The next sign-in sets up the app.',
+    never: 'Never',
+    actionsFor: 'Actions for {{name}}',
+    changeRole: 'Change role',
+    resetTwoStep: 'Reset two-step',
+    remove: 'Take off the team',
+    roleTitle: 'Change {{name}}’s role',
+    roleLabel: 'Role',
+    roleCan: 'What this role can do',
+    roleRule: 'It counts from their next click: they stay signed in.',
+    roleSubmit: 'Change role',
+    roleSaved: '{{name}}’s role is {{role}} now',
+    resetTitle: 'Reset {{name}}’s two-step?',
+    resetBody:
+      'Their authenticator app and recovery codes stop working, and they are signed out of the console now. Their next sign-in sets up the app again and gives them new recovery codes.',
+    resetSubmit: 'Reset two-step',
+    resetDone: '{{name}}’s two-step is reset',
+    removeTitle: 'Take {{name}} off the team?',
+    removeBody:
+      'They are signed out of the console now and can’t sign in to it again. Their Omnivo account and their workspaces stay. To put them back, run the staff command on the server.',
+    removeSubmit: 'Take off the team',
+    removed: '{{name}} is off the team',
+    loadFailed: 'The team did not load.',
+  },
+  // Step 23b.7: the platform's audit log (/audit)
+  audit: {
+    title: 'Audit log',
+    description: 'What the Omnivo team did on the platform, newest first.',
+    show: 'Show',
+    everything: 'Everything',
+    entityTypes: {
+      plan: 'Plans',
+      plan_release: 'Releases',
+      plan_preview: 'Preview links',
+      staff: 'The team',
+    },
+    historyOf: 'The history of {{name}}',
+    historyOfThis: 'The history of one product',
+    showEverything: 'Show everything',
+    tableLabel: 'Audit log',
+    columns: { who: 'Who', what: 'What', changes: 'Changes' },
+    // actor null: the staff command on the server (decision 6)
+    command: 'The staff command',
+    // By short names: an action has dots ('plan.created'). lib/audit.ts maps each action here
+    actions: {
+      planCreated: 'Added a product',
+      planUpdated: 'Changed a product',
+      planMoved: 'Moved a product',
+      planArchived: 'Archived a product',
+      planRestored: 'Restored a product',
+      releasePublished: 'Published a release',
+      releaseRestored: 'Put a release back',
+      previewCreated: 'Made a preview link',
+      signedIn: 'Signed in',
+      twoStepEnabled: 'Set up two-step',
+      twoStepReset: 'Reset two-step',
+      recoveryCodeUsed: 'Signed in with a recovery code',
+      staffAdded: 'Put someone on the team',
+      roleChanged: 'Changed a role',
+      staffRemoved: 'Took someone off the team',
+    },
+    release: 'Release {{number}}',
+    // The fields the API writes in `changes`; a field without a name here shows its own name
+    fields: {
+      code: 'Code',
+      type: 'Type',
+      name: 'Name',
+      nameBn: 'Name in Bangla',
+      audience: 'Who it is for',
+      audienceBn: 'Who it is for, in Bangla',
+      bullets: 'Lines on the card',
+      badge: 'Badge',
+      badgeBn: 'Badge in Bangla',
+      highlight: 'Highlight',
+      showOnWebsite: 'Shown on the pricing page',
+      contactSales: 'Talk to us',
+      monthPrice: 'Price a month',
+      yearPrice: 'Price a year',
+      entitlements: 'What it gives',
+      sortOrder: 'Place',
+      role: 'Role',
+      number: 'Release',
+      restoredFrom: 'Put back',
+      products: 'Products',
+      note: 'Note',
+      expiresAt: 'Works until',
+    },
+    yes: 'Yes',
+    no: 'No',
+    emptyTitle: 'Nothing here yet',
+    emptyBody: 'Changes to the plans and to the team show here, and every sign-in.',
+    emptyFiltered: 'Nothing of this kind yet.',
+    loadFailed: 'The audit log did not load.',
+  },
   roles: {
     super_admin: 'Super admin',
     catalog_manager: 'Catalog manager',
```

- `change.*` is what a publish changes, `publish.*` the page and its dialog, `releases.*` the list, `release.*` one
  release, `team.*` and `audit.*` their pages.
- `change.fields` are lower case, because they go inside a sentence ("Changes its price and place on the page.").
- `audit.actions` uses short names for the same reason as `permissions` and `featureNames`: an action has dots
  (`plan.created`), and i18next reads a dot as one more level.
- `audit.fields` names the fields the API writes in an entry's `changes`. A field a newer API writes, with no name
  here, shows its own name.
- `product.limit` and `product.noLimit` write a limit on a release's page ("Users: 5", "Branches: no limit").
- `plan.auditLink` is the product menu's link to its history. The first name I gave it was `plan.history`, which
  part 6 already uses for the "Price history" card. A second key with the same name in an object literal is a type
  error in `@omnivo/i18n` (TS1117), but the console's own type check passed, because it reads the package's built
  files, where the second value had quietly replaced the first. The repo-wide `pnpm typecheck` caught it.

### The draft and the releases

```ts
import { adminPlanReleaseRoutes, type PlanChange, type PlanChangeField } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { useCallback } from 'react';

import { call } from './api';
import { PLANS_KEY, useMoney } from './plans';

// Step 23b.7: what Publish, the releases list and a release's page share.

// ---------------------------------------------------------------------------------------------
// The queries

// Under PLANS_KEY too: a product's change also changes the draft's change list, and a publish
// changes the products' status (Released). One invalidateQueries({ queryKey: PLANS_KEY }) after
// any change in the console then asks again for all of it
export const DRAFT_KEY = [...PLANS_KEY, 'draft'] as const;
export const RELEASES_KEY = [...PLANS_KEY, 'releases'] as const;

export function draftQuery() {
  return queryOptions({
    queryKey: DRAFT_KEY,
    queryFn: () => call(adminPlanReleaseRoutes.draft),
  });
}

// Newest first, 50 at a time (the API's default). pageParam null = the first page
export function releasesQuery() {
  return infiniteQueryOptions({
    queryKey: [...RELEASES_KEY, 'list'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(adminPlanReleaseRoutes.listReleases, {
        query: { limit: 50, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function releaseQuery(id: string) {
  return queryOptions({
    queryKey: [...RELEASES_KEY, 'one', id],
    queryFn: () => call(adminPlanReleaseRoutes.getRelease, { params: { id } }),
  });
}

// ---------------------------------------------------------------------------------------------
// The words of a change

// Each changed field's name under admin.change.fields. satisfies: a new field in
// PLAN_CHANGE_FIELDS does not compile until it has words
const FIELD_NAMES = {
  code: 'code',
  name: 'name',
  audience: 'audience',
  bullets: 'bullets',
  badge: 'badge',
  highlight: 'highlight',
  showOnWebsite: 'showOnWebsite',
  contactSales: 'contactSales',
  prices: 'prices',
  entitlements: 'entitlements',
  order: 'order',
} as const satisfies Record<PlanChangeField, keyof AdminMessages['change']['fields']>;

// "name, price and place on the page": the list's own words, joined as English joins them
export function joinWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;
}

// One change as lines: what happens to the product, then one line per price that changes
// ("A month: ৳1,500 → ৳1,800"). The API worked the change out (plan-changes.ts), so this page
// and the confirm dialog always say the same as the release will hold
export function useChangeLines(): (change: PlanChange) => string[] {
  const { t } = useLocale();
  const money = useMoney();
  return useCallback(
    (change: PlanChange) => {
      if (change.kind === 'added') return [t('admin.change.added')];
      if (change.kind === 'removed') return [t('admin.change.removed')];
      const fields = joinWords(
        change.fields.map((field) => t(`admin.change.fields.${FIELD_NAMES[field]}`)),
      );
      const prices = change.prices.map((price) =>
        t('admin.change.price', {
          interval: t(`admin.change.intervals.${price.interval}`),
          from: price.from === null ? t('admin.change.noPrice') : money(price.from),
          to: price.to === null ? t('admin.change.noPrice') : money(price.to),
        }),
      );
      return [t('admin.change.changedFields', { fields }), ...prices];
    },
    [t, money],
  );
}

// ---------------------------------------------------------------------------------------------
// The preview on the website (decision 9)

// The website's address, built into the console like the API's. Not set in step 23b: the website
// reads a preview only from 23c, so without it the Publish page has no preview button at all
export const WEBSITE_URL: string | null = import.meta.env.VITE_WEBSITE_URL ?? null;

// Where a preview opens. The token goes in the fragment (after #), which the browser never sends
// to a server: it can't land in the website's or a proxy's access log. 23c's page reads it there
// and hands it to the website's own server in a POST body, as the API's preview route asks
export function previewUrl(website: string, token: string): string {
  const url = new URL('/pricing/preview', website);
  url.hash = token;
  return url.toString();
}
```

- **The keys are under `PLANS_KEY`** (`['plans', 'draft']`, `['plans', 'releases', …]`). A change to a product also
  changes the draft's change list, and a publish changes every product's status (Released). So the one
  `invalidateQueries({ queryKey: PLANS_KEY })` that part 6 runs after a save, an archive or a restore now asks again
  for the draft and the releases too.
- **`releasesQuery`** pages the way the ERP's audit log does: `infiniteQueryOptions`, the API's `nextCursor` as the
  next page, and `null` for the first page.
- **`FIELD_NAMES`** maps each `PLAN_CHANGE_FIELDS` name to its words. `satisfies` makes a new field in the contracts a
  compile error here until it has words.
- **`joinWords`** joins the fields the way English joins them ("name, price and place on the page"). The words come
  from `t()`, so only the joining is here.
- **`useChangeLines`** turns one change into lines. The API worked the change out (`plan-changes.ts`, 23a), so the
  console never compares the draft and the release itself. The page and the dialog then always say what the release
  will hold. A price line shows each side with `useMoney`, and "none" for a side without a price.
- **`WEBSITE_URL` and `previewUrl`** are decision 75. `new URL('/pricing/preview', website)` keeps only the origin of
  the address, with or without a slash at its end. `url.hash = token` puts the token after `#`: a browser never sends
  that part to a server, so it can't land in an access log of the website, a proxy or the CDN.

```diff
@@ -6,6 +6,8 @@ interface ViteTypeOptions {
 
 interface ImportMetaEnv {
   readonly VITE_API_URL?: string;
+  // Step 23b.7: the marketing website, for Publish's preview link. Unset until step 23c
+  readonly VITE_WEBSITE_URL?: string;
 }
 
 interface ImportMeta {
```

`VITE_WEBSITE_URL` is optional, and the file's `strictImportMetaEnv` (part 5) makes a misspelled name a type error.

### The change list

```tsx
import { AddCircleIcon, Archive02Icon, Edit02Icon } from '@hugeicons/core-free-icons';
import type { PlanChange, PlanChangeKind } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

import { useChangeLines } from '../lib/releases';

// Step 23b.7: what the next release changes, one row per product, on the Publish page and in its
// dialog (decision 9: the dialog's list is the check before a release).

// Neutral, each with its own icon: a change is not good or bad, and nobody has to act on it. The
// icons tell the three apart at a glance; the words say it for a screen reader
const KIND_ICONS = {
  added: AddCircleIcon,
  removed: Archive02Icon,
  changed: Edit02Icon,
} as const satisfies Record<PlanChangeKind, unknown>;

export function ChangeList({ changes, label }: { changes: readonly PlanChange[]; label: string }) {
  const { t } = useLocale();
  const lines = useChangeLines();
  return (
    // A real list: a screen reader says "list, 3 items" before it reads them
    <ul aria-label={label} className="divide-y divide-line rounded-control border border-line">
      {changes.map((change) => (
        <li key={change.productId} className="grid gap-1.5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-ink">{change.name}</span>
            <span className="font-mono text-caption text-ink-3">{change.code}</span>
            <Pill tone="neutral" icon={KIND_ICONS[change.kind]}>
              {t(`admin.change.kinds.${change.kind}`)}
            </Pill>
          </div>
          <ul className="grid gap-0.5 text-body-sm text-ink-2 tabular-nums">
            {lines(change).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
```

The Publish page and its dialog both draw this list. The three kinds are neutral pills with their own icons: a change
is not good or bad, and nobody has to act on it (CLAUDE.md: `warn` is for what someone must act on). The list is a
real `<ul>` with a name, so a screen reader says how many changes there are before it reads them.

### The Publish page

```tsx
import { LinkSquare02Icon, Rocket01Icon, ViewIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  adminPlanReleaseRoutes,
  PLAN_RELEASE_NOTE_MAX,
  type PlanDraft,
  type PlanPreviewLink,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  PageHeader,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { Notice } from '../components/notice';
import { ChangeList } from '../components/plan-changes';
import { refusalText } from '../components/plan-archive';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY } from '../lib/plans';
import { DRAFT_KEY, draftQuery, previewUrl, WEBSITE_URL } from '../lib/releases';
import { localTimeZone, useCan } from '../lib/staff';

// Step 23b.7: Publish (decisions 8 and 9), platform.plans.read to see it. What the next release
// changes against the one on the website, the preview link, and Publish itself, which needs
// platform.plans.publish.

export function PublishPage() {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const canPublish = useCan('platform.plans.publish');
  const draft = useQuery(draftQuery());
  // The draft the dialog shows, frozen when it opens (decision 74). null = the dialog is shut
  const [confirming, setConfirming] = useState<PlanDraft | null>(null);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<PlanPreviewLink | null>(null);

  // The draft is asked for again first, so the dialog lists what the release will really hold. A
  // product changed in another tab since the page loaded would otherwise be published unseen: the
  // API checks only that nobody published meanwhile (basedOn), not that the draft is the same
  const startPublish = async () => {
    setChecking(true);
    try {
      const fresh = await queryClient.query({ ...draftQuery(), staleTime: 0 });
      if (fresh.changes.length === 0) toast(t('admin.publish.nothingNow'));
      else setConfirming(fresh);
    } catch (error) {
      toast(refusalText(error));
    } finally {
      setChecking(false);
    }
  };

  if (draft.isError) {
    return (
      <div className="grid max-w-[880px] grid-cols-1 gap-5">
        <PageHeader title={t('admin.publish.title')} description={t('admin.publish.description')} />
        <EmptyState
          tone="crit"
          icon={Rocket01Icon}
          title={t('admin.publish.loadFailed')}
          description={draft.error instanceof ApiRequestError ? problemText(draft.error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void draft.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }

  const data = draft.data;
  const changes = data?.changes ?? [];
  const live = data?.live ?? null;

  let liveLine = t('admin.publish.none');
  if (live !== null) {
    const date = format.dateTime(new Date(live.publishedAt), localTimeZone());
    liveLine =
      live.publishedBy === null
        ? t('admin.publish.liveNobody', { number: live.number, date })
        : t('admin.publish.live', { number: live.number, date, name: live.publishedBy.name });
  }

  const actions = (
    <>
      {WEBSITE_URL !== null && <PreviewButton onMade={setPreview} />}
      {canPublish && (
        <Button
          disabled={data === undefined || changes.length === 0 || checking}
          onClick={() => {
            void startPublish();
          }}
        >
          <HugeiconsIcon icon={Rocket01Icon} size={17} strokeWidth={1.5} />
          {checking ? t('admin.publish.checking') : t('admin.publish.publish')}
        </Button>
      )}
    </>
  );

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.publish.title')}
        description={t('admin.publish.description')}
        actions={actions}
      />
      {data && <p className="-mt-2 text-label text-ink-3 tabular-nums">{liveLine}</p>}
      {WEBSITE_URL !== null && preview !== null && (
        <PreviewLine website={WEBSITE_URL} link={preview} />
      )}
      {!canPublish && <Notice>{t('admin.publish.readOnly')}</Notice>}

      {data &&
        (changes.length === 0 ? (
          <EmptyState
            icon={Rocket01Icon}
            title={t('admin.publish.emptyTitle')}
            description={t('admin.publish.emptyBody')}
          />
        ) : (
          <Card>
            <CardHeader
              title={t('admin.publish.changes')}
              subtitle={t('admin.publish.changesHint', { count: changes.length })}
            />
            <div className="px-5 pt-3 pb-5">
              <ChangeList changes={changes} label={t('admin.publish.listLabel')} />
            </div>
          </Card>
        ))}

      <Dialog
        open={confirming !== null}
        onOpenChange={(next) => {
          if (!next) setConfirming(null);
        }}
      >
        {confirming !== null && (
          <PublishDialog
            draft={confirming}
            onDone={() => {
              setConfirming(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// The check before a release (decision 9): every change, an optional note, and the release's
// number. basedOn is the release the person saw: if someone published since, the API refuses
// (plan_release_conflict) rather than publish over a release this person never saw
function PublishDialog({ draft, onDone }: { draft: PlanDraft; onDone: () => void }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const basedOn = draft.live?.number ?? null;
  const next = (basedOn ?? 0) + 1;

  const publish = useMutation({
    mutationFn: () => call(adminPlanReleaseRoutes.publish, { body: { note, basedOn } }),
    onSuccess: async (release) => {
      // The draft's change list, the releases and every product's status (Released) changed
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      toast(t('admin.publish.published', { number: release.number }));
      onDone();
      await navigate({ to: '/releases/$releaseId', params: { releaseId: release.id } });
    },
    // A clash or "nothing to publish" means the page behind is old: it is asked again, and the
    // dialog keeps the words until the person closes it and looks
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
    },
  });

  // A field error is the note's (too long); anything else goes on top, with its words
  const noteError =
    publish.error instanceof ApiRequestError
      ? publish.error.problem.fieldErrors?.note?.[0]
      : undefined;

  return (
    <DialogContent
      title={t('admin.publish.confirmTitle', { number: next })}
      // The list can be long: at most 560px wide, and the dialog scrolls inside (ui's Dialog)
      className="max-w-[560px]"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={publish.isPending}
            onClick={() => {
              publish.mutate();
            }}
          >
            {publish.isPending
              ? t('admin.publish.submitting')
              : t('admin.publish.submit', { number: next })}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {publish.error && noteError === undefined && (
          <FormAlert message={refusalText(publish.error)} />
        )}
        <p className="text-body-sm text-ink-2">
          {t('admin.publish.confirmBody', { number: next })}
        </p>
        <ChangeList changes={draft.changes} label={t('admin.publish.listLabel')} />
        <TextAreaField
          label={t('admin.publish.note')}
          optional
          hint={t('admin.publish.noteHint')}
          placeholder={t('admin.publish.notePlaceholder')}
          // The box can't take more than the API keeps; the API still checks it
          maxLength={PLAN_RELEASE_NOTE_MAX}
          value={note}
          error={noteError}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </div>
    </DialogContent>
  );
}

// Decision 9: a preview link for the website, only once the console knows the website's address
// (step 23c). Each click makes a new link that works for 15 minutes (PLAN_PREVIEW_MINUTES)
function PreviewButton({ onMade }: { onMade: (link: PlanPreviewLink) => void }) {
  const { t } = useLocale();
  const make = useMutation({
    mutationFn: () => call(adminPlanReleaseRoutes.previewLink),
    onSuccess: onMade,
    onError: (error) => {
      toast(refusalText(error));
    },
  });
  return (
    <Button
      variant="secondary"
      disabled={make.isPending}
      onClick={() => {
        make.mutate();
      }}
    >
      <HugeiconsIcon icon={ViewIcon} size={17} strokeWidth={1.5} />
      {make.isPending ? t('admin.publish.previewing') : t('admin.publish.preview')}
    </Button>
  );
}

// The link as a real link to click, not opened by a script: a window opened after a request has
// answered is a pop-up, which most browsers block
function PreviewLine({ website, link }: { website: string; link: PlanPreviewLink }) {
  const { t, format } = useLocale();
  return (
    <p role="status" className="-mt-2 text-label text-ink-3">
      {t('admin.publish.previewReady', {
        time: format.time(new Date(link.expiresAt), localTimeZone()),
      })}{' '}
      {/* noreferrer: the website never learns the console's address from this click */}
      <a
        href={previewUrl(website, link.token)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-medium text-brand underline-offset-3 hover:underline"
      >
        {t('admin.publish.openPreview')}
        <HugeiconsIcon icon={LinkSquare02Icon} size={14} strokeWidth={1.5} />
      </a>
    </p>
  );
}
```

- **`startPublish`** is decision 74. `queryClient.query({ ...draftQuery(), staleTime: 0 })` asks the API again
  whatever the cache holds (`fetchQuery` does the same, but this version of TanStack Query marks it deprecated, and the
  linter refuses it). With no changes left (someone else just published them), a toast says so, and no dialog opens.
- **`confirming`** holds the draft the dialog shows. A background refetch (a focus, another tab) can change the page's
  query, but not this copy: the dialog lists what the person is about to publish, and `basedOn` comes from the same
  answer.
- **The dialog's refusals.** `plan_release_conflict` (someone published while the dialog was open) and
  `plan_release_unchanged` stay in the dialog with their words, and the page behind asks for the draft again. The
  person closes the dialog and sees the new state. The smoke run did it: a publish in a second tab, then "Publish
  release 2" here was refused, and Cancel showed "Nothing to publish".
- **The note** is a plain `useState`, not a form: one optional box. `maxLength` stops typing at the API's limit, and
  a refusal that names `note` still goes under the box.
- **After a publish** the page asks again for everything under `PLANS_KEY` and opens the new release.
- **`PreviewButton` and `PreviewLine`** are decision 75. The link is shown, not opened by a script: a window opened
  after a request has answered is a pop-up, which most browsers block. `rel="noopener noreferrer"`: the website's page
  can't reach back into the console's tab, and does not learn the console's address.

### The releases

```tsx
import { CheckmarkCircle02Icon, PackageIcon } from '@hugeicons/core-free-icons';
import type { PlanReleaseSummary } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DataTable, dataTableColumns, EmptyState, PageHeader, Pill } from '@omnivo/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { ApiRequestError } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { releasesQuery } from '../lib/releases';
import { localTimeZone } from '../lib/staff';

// Step 23b.7: the releases (decision 8), platform.plans.read. Newest first, paged by the server; a
// row opens the release with its products. The newest is the one on the website.

const column = dataTableColumns<PlanReleaseSummary>();

export function ReleasesPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(releasesQuery());
  const rows = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  // The website shows the newest release, and the list is newest first
  const liveId = rows?.[0]?.id ?? null;

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const open = useCallback(
    (release: PlanReleaseSummary) => {
      void navigate({ to: '/releases/$releaseId', params: { releaseId: release.id } });
    },
    [navigate],
  );

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'release',
          header: t('admin.releases.columns.release'),
          meta: { card: 'title' },
          cell: ({ row }) => {
            const release = row.original;
            return (
              <span className="grid justify-items-start gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium whitespace-nowrap text-ink tabular-nums">
                    {t('admin.releases.number', { number: release.number })}
                  </span>
                  {release.id === liveId && (
                    <Pill tone="good" icon={CheckmarkCircle02Icon}>
                      {t('admin.releases.live')}
                    </Pill>
                  )}
                </span>
                {release.restoredFrom !== null && (
                  <span className="text-caption font-normal text-ink-3 tabular-nums">
                    {t('admin.releases.again', { number: release.restoredFrom })}
                  </span>
                )}
              </span>
            );
          },
        }),
        column.display({
          id: 'published',
          header: t('admin.releases.columns.published'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.dateTime(new Date(row.original.publishedAt), localTimeZone())}
            </span>
          ),
        }),
        column.display({
          id: 'by',
          header: t('admin.releases.columns.by'),
          meta: { card: 'detail' },
          // null: that person's account is gone; the release stays
          cell: ({ row }) => row.original.publishedBy?.name ?? '—',
        }),
        column.display({
          id: 'products',
          header: t('admin.releases.columns.products'),
          meta: { card: 'detail', align: 'end' },
          cell: ({ row }) => (
            <span className="whitespace-nowrap tabular-nums">
              {t('admin.releases.products', { count: row.original.products })}
            </span>
          ),
        }),
        column.display({
          id: 'note',
          header: t('admin.releases.columns.note'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            // Up to 200 characters: two lines here, the whole note on the release's page
            <span className="line-clamp-2 whitespace-normal text-ink-2">
              {row.original.note ?? '—'}
            </span>
          ),
        }),
      ]),
    [t, format, liveId],
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.releases.title')} description={t('admin.releases.description')} />
      {isError ? (
        <EmptyState
          tone="crit"
          icon={PackageIcon}
          title={t('admin.releases.loadFailed')}
          description={error instanceof ApiRequestError ? problemText(error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        rows && (
          <DataTable
            label={t('admin.releases.tableLabel')}
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            onRowClick={open}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={PackageIcon}
                title={t('admin.releases.emptyTitle')}
                description={t('admin.releases.emptyBody')}
              />
            }
            footer={
              isFetchingNextPage && (
                <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
              )
            }
          />
        )
      )}
    </div>
  );
}
```

- **The newest row is the one on the website**: the website always shows the newest release, and the list is newest
  first. So the first row gets the `good` "On the website" pill, with no extra request.
- **Paging.** The table calls `onEndReached` near its last row, and `loadMore` asks for the next page only while there
  is one and none is on its way. No column sorts: sorting a paged list in the browser would sort only the rows it has.
- **The note** is clamped to two lines here. The release's page shows all of it.

```tsx
import {
  ArrowLeft01Icon,
  ArrowTurnBackwardIcon,
  CheckmarkCircle02Icon,
  PackageIcon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  adminPlanReleaseRoutes,
  PLAN_RELEASE_NOTE_MAX,
  type PlanRelease,
  type PlanSnapshotProduct,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  dataTableColumns,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  PageHeader,
  Pill,
  SectionHeader,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { Notice } from '../components/notice';
import { refusalText } from '../components/plan-archive';
import { PlanTypePill } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, useEntitlementLines, usePriceLines } from '../lib/plans';
import { DRAFT_KEY, draftQuery, releaseQuery } from '../lib/releases';
import { localTimeZone, useCan } from '../lib/staff';

// Step 23b.7: one release (decision 8), platform.plans.read: when it was published, by whom, its
// note, and the products it sells, read from its snapshot. "Put this release back" publishes the
// snapshot again as the next release (platform.plans.publish).

const column = dataTableColumns<PlanSnapshotProduct>();

export function ReleasePage() {
  const { t } = useLocale();
  const { releaseId } = useParams({ from: '/console/releases/$releaseId' });
  const release = useQuery(releaseQuery(releaseId));

  if (release.isError) {
    const missing = release.error instanceof ApiRequestError && release.error.status === 404;
    return (
      <EmptyState
        tone="crit"
        icon={PackageIcon}
        title={t(missing ? 'admin.release.notFound' : 'admin.release.loadFailed')}
        description={
          !missing && release.error instanceof ApiRequestError ? problemText(release.error) : ''
        }
        action={
          missing ? (
            <Link
              to="/releases"
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('admin.release.back')}
            </Link>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                void release.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          )
        }
      />
    );
  }
  if (!release.data) return null;
  return <ReleaseView release={release.data} />;
}

function ReleaseView({ release }: { release: PlanRelease }) {
  const { t, format } = useLocale();
  const canPublish = useCan('platform.plans.publish');
  const priceLines = usePriceLines();
  const givesLines = useEntitlementLines();
  // The release on the website now, from the draft's answer: whether this one is it, and the
  // number a restore is based on
  const draft = useQuery(draftQuery());
  const live = draft.data?.live ?? null;
  const isLive = live?.id === release.id;
  const [restoring, setRestoring] = useState(false);

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'product',
          header: t('admin.release.columns.product'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="grid">
              <span className="font-medium text-ink">{row.original.name.en}</span>
              <span className="font-mono text-caption font-normal text-ink-3">
                {row.original.code}
              </span>
            </span>
          ),
        }),
        column.display({
          id: 'type',
          header: t('admin.release.columns.type'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => <PlanTypePill type={row.original.type} />,
        }),
        column.display({
          id: 'price',
          header: t('admin.release.columns.price'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            <span className="grid whitespace-nowrap tabular-nums">
              {priceLines(row.original).map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          ),
        }),
        column.display({
          id: 'website',
          header: t('admin.release.columns.website'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const { showOnWebsite, highlight } = row.original;
            let words = t('admin.plans.hidden');
            if (showOnWebsite) {
              words = t(highlight ? 'admin.plans.highlighted' : 'admin.plans.shown');
            }
            return (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
                <HugeiconsIcon
                  icon={showOnWebsite ? ViewIcon : ViewOffSlashIcon}
                  size={16}
                  strokeWidth={1.5}
                  className="shrink-0 text-ink-3"
                />
                {words}
              </span>
            );
          },
        }),
        column.display({
          id: 'gives',
          header: t('admin.release.columns.gives'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const lines = givesLines(row.original.entitlements);
            if (lines.length === 0) {
              return <span className="text-ink-3">{t('admin.release.givesNothing')}</span>;
            }
            return (
              <ul className="grid gap-0.5 whitespace-normal text-ink-2 tabular-nums">
                {lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            );
          },
        }),
      ]),
    [t, priceLines, givesLines],
  );

  const title = t('admin.releases.number', { number: release.number });
  // Not on the one on the website: putting it back would change nothing (plan_release_unchanged).
  // Not before the draft has answered: the restore needs the live number it is based on
  const restore = canPublish && !isLive && draft.data !== undefined && (
    <Button
      variant="secondary"
      onClick={() => {
        setRestoring(true);
      }}
    >
      <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={17} strokeWidth={1.5} />
      {t('admin.release.restore')}
    </Button>
  );

  const facts: { label: string; value: string }[] = [
    {
      label: t('admin.release.published'),
      value: format.dateTime(new Date(release.publishedAt), localTimeZone()),
    },
    { label: t('admin.release.by'), value: release.publishedBy?.name ?? '—' },
    ...(release.restoredFrom === null
      ? []
      : [
          {
            label: t('admin.release.restoredFrom'),
            value: t('admin.release.restoredFromValue', { number: release.restoredFrom }),
          },
        ]),
    { label: t('admin.release.note'), value: release.note ?? '—' },
  ];

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <Link
          to="/releases"
          className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
          {t('admin.release.back')}
        </Link>
        <PageHeader
          title={title}
          description={
            isLive ? (
              <span className="mt-1 flex">
                <Pill tone="good" icon={CheckmarkCircle02Icon}>
                  {t('admin.releases.live')}
                </Pill>
              </span>
            ) : undefined
          }
          actions={restore}
        />
      </div>
      {isLive && <Notice>{t('admin.release.liveNotice')}</Notice>}

      <Card className="max-w-[880px]">
        <CardHeader title={t('admin.release.facts')} />
        {/* Two columns from sm; the note takes a whole row (it can be 200 characters) */}
        <dl className="grid gap-x-6 gap-y-3 px-5 pt-3 pb-5 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="grid min-w-0 gap-0.5 sm:last:col-span-2">
              <dt className="text-caption text-ink-3">{fact.label}</dt>
              <dd className="text-body-sm break-words text-ink tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid gap-3">
        <SectionHeader
          title={t('admin.release.products')}
          subtitle={t('admin.release.productsHint')}
        />
        <DataTable
          label={t('admin.release.productsLabel', { number: release.number })}
          data={release.snapshot.products}
          columns={columns}
          getRowId={(row) => row.id}
          empty={
            <EmptyState
              icon={PackageIcon}
              title={t('admin.release.noProducts')}
              description={t('admin.release.noProductsBody')}
            />
          }
        />
      </div>

      <Dialog open={restoring} onOpenChange={setRestoring}>
        {restoring && (
          <RestoreDialog
            release={release}
            basedOn={live?.number ?? null}
            onDone={() => {
              setRestoring(false);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// A release never changes, so undoing one is publishing an earlier snapshot again, as a new
// release. basedOn: the live number this page saw, as Publish sends it
function RestoreDialog({
  release,
  basedOn,
  onDone,
}: {
  release: PlanRelease;
  basedOn: number | null;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const next = (basedOn ?? 0) + 1;

  const restore = useMutation({
    mutationFn: () =>
      call(adminPlanReleaseRoutes.restore, {
        params: { id: release.id },
        body: { note, basedOn },
      }),
    onSuccess: async (made) => {
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      toast(t('admin.release.restored', { next: made.number, number: release.number }));
      onDone();
      await navigate({ to: '/releases/$releaseId', params: { releaseId: made.id } });
    },
    // Someone published meanwhile, or the website already shows these plans: the page asks
    // again, so the button and the live pill are right once the dialog is closed
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
    },
  });

  const noteError =
    restore.error instanceof ApiRequestError
      ? restore.error.problem.fieldErrors?.note?.[0]
      : undefined;

  return (
    <DialogContent
      title={t('admin.release.restoreTitle', { number: release.number })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate();
            }}
          >
            {t('admin.release.restoreSubmit', { next })}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {restore.error && noteError === undefined && (
          <FormAlert message={refusalText(restore.error)} />
        )}
        <p className="text-body-sm text-ink-2">
          {t('admin.release.restoreBody', { next, number: release.number })}
        </p>
        <TextAreaField
          label={t('admin.publish.note')}
          optional
          hint={t('admin.publish.noteHint')}
          maxLength={PLAN_RELEASE_NOTE_MAX}
          value={note}
          error={noteError}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </div>
    </DialogContent>
  );
}
```

- **Whether it is on the website** comes from the draft's answer (`live`), which the Publish page and the Plans line
  share. The same answer gives the number a put-back is `basedOn`. Until it has answered, the button is not shown,
  rather than sent with a wrong number.
- **The products** come from the release's snapshot, the website's exact copy, never from the draft. Their prices use
  the list's words (`usePriceLines`), and "Gives" uses `useEntitlementLines` (below).
- **The facts** are a `<dl>` in two columns from `sm`; the last one (the note, up to 200 characters) takes a whole row.
- **`RestoreDialog`** is decision 77, the same shape as the Publish dialog. A refusal stays in it, and the draft is
  asked again, so the live pill and the button are right once the dialog closes. The smoke run put release 1 back as
  release 3, then tried release 1 again: "The website shows this already…".
- **The route's `from`** (`/console/releases/$releaseId`) is the route's id: the pathless `console` layout's id, then
  the path. It types `releaseId` as a string with no `undefined`.

```diff
@@ -1,6 +1,7 @@
 import {
   adminPlanRoutes,
   PLAN_FEATURE_KEYS,
+  PLAN_FEATURE_KIND,
   PLAN_INTERVALS,
   type PlanEntitlement,
   type PlanFeatureKey,
@@ -74,18 +75,22 @@ export function useMoney(): (value: string) => string {
   );
 }
 
+// What the price's words need. A product in a release's snapshot (23b.7) has these two too, so
+// the release's page writes its prices with the same words as the list
+export type PricedProduct = Pick<PlanProduct, 'contactSales' | 'prices'>;
+
 // The draft's amount for one interval, or null when it is not sold for it
-export function priceFor(product: PlanProduct, interval: PlanInterval): string | null {
+export function priceFor(product: PricedProduct, interval: PlanInterval): string | null {
   return product.prices.find((price) => price.interval === interval)?.amount ?? null;
 }
 
 // The price's words for the list: "৳1,500 a month", "৳15,000 a year", one line each, or "Talk to
 // us". An empty list = no price yet, which the API refuses to save, so it is a dash
-export function usePriceLines(): (product: PlanProduct) => string[] {
+export function usePriceLines(): (product: PricedProduct) => string[] {
   const { t } = useLocale();
   const money = useMoney();
   return useCallback(
-    (product: PlanProduct) => {
+    (product: PricedProduct) => {
       if (product.contactSales) return [t('admin.plans.talkToUs')];
       return PLAN_INTERVALS.flatMap((interval) => {
         const amount = priceFor(product, interval);
@@ -132,6 +137,26 @@ export function withEntitlement(
   });
 }
 
+// What a product gives, one line per key, for a page that only reads it (a release's products):
+// "Point of sale", "Users: 5", "Branches: no limit". The keys come in PLAN_FEATURE_KEYS order
+// already (the API's order)
+export function useEntitlementLines(): (list: readonly PlanEntitlement[]) => string[] {
+  const { t, format } = useLocale();
+  return useCallback(
+    (list: readonly PlanEntitlement[]) =>
+      list.map((entitlement) => {
+        const name = t(`admin.featureNames.${FEATURE_NAMES[entitlement.key]}`);
+        if (PLAN_FEATURE_KIND[entitlement.key] === 'flag') return name;
+        const limit =
+          entitlement.limit === null
+            ? t('admin.product.noLimit')
+            : format.number(entitlement.limit);
+        return t('admin.product.limit', { name, limit });
+      }),
+    [t, format],
+  );
+}
+
 // A limit box's text as the number it means. Digits only; '' = no limit (null). The box drops any
 // other key before it gets here (entitlements card), so this never sees "12a"
 export function parseLimit(text: string): number | null {
```

- **`PricedProduct`** is the two fields a price needs. A product in a snapshot has them too, so the release's page uses
  the list's price words without a cast. `priceFor` and `usePriceLines` take it; every part 6 caller still passes a
  whole product.
- **`useEntitlementLines`** writes what a product gives: a feature by its name, a limit as "Users: 5" or "Branches: no
  limit". `PLAN_FEATURE_KIND` says which keys are limits, so a flag never shows a number.

### The team

```diff
@@ -1,7 +1,8 @@
-import type { StaffPermission } from '@omnivo/contracts';
-
+import { type StaffPermission, staffTeamRoutes } from '@omnivo/contracts';
 import type { AdminMessages } from '@omnivo/i18n/admin';
+import { queryOptions } from '@tanstack/react-query';
 
+import { call } from './api';
 import { useSession } from './session-store';
 
 // Each permission's name under admin.permissions. A map, because the permission's own key has dots
@@ -27,3 +28,22 @@ export function localTimeZone(): string {
 export function useCan(permission: StaffPermission): boolean {
   return useSession((state) => state.me?.permissions.includes(permission) ?? false);
 }
+
+// Step 23b.7: the team list. Here, not in the team page: the audit log names people with it too,
+// and importing it from a page would pull that page's chunk into the audit log's
+export const TEAM_KEY = ['team'] as const;
+
+export function teamQuery() {
+  return queryOptions({ queryKey: TEAM_KEY, queryFn: () => call(staffTeamRoutes.list) });
+}
+
+// "Nusrat Jahan" → "NJ", for the 30px tile at the start of a row (CLAUDE.md → Table), as the ERP's
+// audit log draws it
+export function initials(name: string): string {
+  return name
+    .split(/\s+/)
+    .slice(0, 2)
+    .map((word) => word[0] ?? '')
+    .join('')
+    .toUpperCase();
+}
```

- **`teamQuery`** lives here, not in the team page: the audit log uses it for names too. Importing it from
  `routes/team.tsx` would pull the team page's chunk into the audit log's.
- **`initials`** is the ERP audit log's, for the 30px tile at the start of a row (CLAUDE.md → Table).

```tsx
import {
  CheckmarkCircle02Icon,
  MinusSignCircleIcon,
  MoreHorizontalIcon,
  SecurityLockIcon,
  ShieldUserIcon,
  Tick02Icon,
  UserMultiple02Icon,
  UserRemove01Icon,
  UserSwitchIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  STAFF_RECOVERY_CODE_COUNT,
  STAFF_ROLE_PERMISSIONS,
  STAFF_ROLES,
  type StaffMember,
  type StaffPermission,
  type StaffRole,
  staffTeamRoutes,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  FormAlert,
  IconButton,
  PageHeader,
  Pill,
  SelectField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { refusalText } from '../components/plan-archive';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { useSession } from '../lib/session-store';
import { initials, localTimeZone, PERMISSION_NAMES, TEAM_KEY, teamQuery } from '../lib/staff';

// Step 23b.7: the team (decision 6), platform.staff.manage (super admins). Each person's role and
// two-step state; a row's menu changes the role, resets two-step or takes the person off the
// team. Nobody is added here: the staff command on the server adds people.

// Which dialog is open, and for whom. The row as it was when the menu was used: its version goes
// with the change, so a change someone else made meanwhile is refused (version_conflict)
type Acting = { kind: 'role' | 'reset' | 'remove'; member: StaffMember } | null;

const column = dataTableColumns<StaffMember>();

function isRole(value: string): value is StaffRole {
  return STAFF_ROLES.some((role) => role === value);
}

export function TeamPage() {
  const { t, format } = useLocale();
  const myId = useSession((state) => state.me?.user.id ?? null);
  const team = useQuery(teamQuery());
  const [acting, setActing] = useState<Acting>(null);

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'person',
          header: t('admin.team.columns.person'),
          meta: { card: 'title' },
          // CLAUDE.md → Table: a 30px tile with the initials, the name and an ink-3 sub-line
          cell: ({ row }) => {
            const member = row.original;
            return (
              <span className="flex items-center gap-3">
                <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
                  {initials(member.fullName)}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium text-ink">{member.fullName}</span>
                    {member.userId === myId && (
                      <Pill tone="brand" icon={ShieldUserIcon}>
                        {t('admin.team.you')}
                      </Pill>
                    )}
                  </span>
                  <span className="block truncate text-caption font-normal text-ink-3">
                    {member.email}
                  </span>
                </span>
              </span>
            );
          },
        }),
        column.display({
          id: 'role',
          header: t('admin.team.columns.role'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => t(`admin.roles.${row.original.role}`),
        }),
        column.display({
          id: 'twoStep',
          header: t('admin.team.columns.twoStep'),
          meta: { card: 'detail' },
          // Not set up is neutral, not warn: it is a new or reset person, and the next sign-in
          // sets the app up by itself. Nobody here has to act
          cell: ({ row }) => {
            const member = row.original;
            const on = member.twoStep === 'on';
            return (
              <span className="grid justify-items-start gap-1">
                <Pill
                  tone={on ? 'good' : 'neutral'}
                  icon={on ? CheckmarkCircle02Icon : MinusSignCircleIcon}
                >
                  {t(on ? 'admin.team.twoStepOn' : 'admin.team.twoStepNotSetUp')}
                </Pill>
                {/* whitespace-normal: on a phone the card's cell is one line (truncate), and this
                    line would be cut off */}
                <span className="text-caption font-normal whitespace-normal text-ink-3 tabular-nums">
                  {on
                    ? t('admin.team.codesLeft', {
                        count: member.recoveryCodesLeft,
                        total: STAFF_RECOVERY_CODE_COUNT,
                      })
                    : t('admin.team.notSetUpHint')}
                </span>
              </span>
            );
          },
        }),
        column.display({
          id: 'lastSignIn',
          header: t('admin.team.columns.lastSignIn'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const at = row.original.lastSignedInAt;
            return (
              <span className="whitespace-nowrap text-ink-2 tabular-nums">
                {at === null
                  ? t('admin.team.never')
                  : format.dateTime(new Date(at), localTimeZone())}
              </span>
            );
          },
        }),
        column.display({
          id: 'added',
          header: t('admin.team.columns.added'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-ink-2 tabular-nums">
              {format.date(new Date(row.original.addedAt))}
            </span>
          ),
        }),
        column.display({
          id: 'actions',
          header: () => <span className="sr-only">{t('admin.team.columns.actions')}</span>,
          meta: { align: 'end', card: 'trailing' },
          cell: ({ row }) => {
            const member = row.original;
            // Nobody changes their own account here (staff_self): no menu that would only be refused
            if (member.userId === myId) return null;
            const act = (kind: 'role' | 'reset' | 'remove') => () => {
              setActing({ kind, member });
            };
            return (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    icon={MoreHorizontalIcon}
                    label={t('admin.team.actionsFor', { name: member.fullName })}
                    className="-my-1"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem icon={UserSwitchIcon} onSelect={act('role')}>
                    {t('admin.team.changeRole')}
                  </DropdownMenuItem>
                  {/* Nothing to reset before the app is set up */}
                  {member.twoStep === 'on' && (
                    <DropdownMenuItem icon={SecurityLockIcon} onSelect={act('reset')}>
                      {t('admin.team.resetTwoStep')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem icon={UserRemove01Icon} onSelect={act('remove')}>
                    {t('admin.team.remove')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          },
        }),
      ]),
    [t, format, myId],
  );

  const close = () => {
    setActing(null);
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.team.title')} description={t('admin.team.description')} />
      {team.isError ? (
        <EmptyState
          tone="crit"
          icon={UserMultiple02Icon}
          title={t('admin.team.loadFailed')}
          description={team.error instanceof ApiRequestError ? problemText(team.error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void team.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        team.data && (
          // Never empty: the person reading it is on the team
          <DataTable
            label={t('admin.team.tableLabel')}
            data={team.data.items}
            columns={columns}
            getRowId={(row) => row.userId}
          />
        )
      )}

      <Dialog
        open={acting !== null}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        {acting?.kind === 'role' && (
          <RoleDialog key={acting.member.userId} member={acting.member} onDone={close} />
        )}
        {acting?.kind === 'reset' && (
          <ConfirmDialog
            key={acting.member.userId}
            title={t('admin.team.resetTitle', { name: acting.member.fullName })}
            body={t('admin.team.resetBody')}
            submit={t('admin.team.resetSubmit')}
            done={t('admin.team.resetDone', { name: acting.member.fullName })}
            send={() =>
              call(staffTeamRoutes.resetTwoStep, {
                params: { userId: acting.member.userId },
                body: { version: acting.member.version },
              })
            }
            onDone={close}
          />
        )}
        {acting?.kind === 'remove' && (
          <ConfirmDialog
            key={acting.member.userId}
            title={t('admin.team.removeTitle', { name: acting.member.fullName })}
            body={t('admin.team.removeBody')}
            submit={t('admin.team.removeSubmit')}
            done={t('admin.team.removed', { name: acting.member.fullName })}
            send={() =>
              call(staffTeamRoutes.remove, {
                params: { userId: acting.member.userId },
                body: { version: acting.member.version },
              })
            }
            onDone={close}
          />
        )}
      </Dialog>
    </div>
  );
}

// After any change, or a refusal: the list is asked again. A refusal is often a stale row (a
// version clash, or the last super admin), and the fresh list shows why
function useSettleTeam() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TEAM_KEY });
}

function RoleDialog({ member, onDone }: { member: StaffMember; onDone: () => void }) {
  const { t } = useLocale();
  const settle = useSettleTeam();
  const [role, setRole] = useState<StaffRole>(member.role);
  // Widened to one list type: each role's own list is a different tuple
  const granted: readonly StaffPermission[] = STAFF_ROLE_PERMISSIONS[role];
  const change = useMutation({
    mutationFn: () =>
      call(staffTeamRoutes.changeRole, {
        params: { userId: member.userId },
        body: { role, version: member.version },
      }),
    onSuccess: async (saved) => {
      await settle();
      toast(
        t('admin.team.roleSaved', { name: saved.fullName, role: t(`admin.roles.${saved.role}`) }),
      );
      onDone();
    },
    onError: settle,
  });

  return (
    <DialogContent
      title={t('admin.team.roleTitle', { name: member.fullName })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            // The same role would change nothing; the API would take it, and log nothing
            disabled={change.isPending || role === member.role}
            onClick={() => {
              change.mutate();
            }}
          >
            {t('admin.team.roleSubmit')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {/* staff_last_super_admin, version_conflict: words at the top, the list asked again */}
        {change.error && <FormAlert message={refusalText(change.error)} />}
        <SelectField
          label={t('admin.team.roleLabel')}
          icon={ShieldUserIcon}
          hint={t('admin.team.roleRule')}
          options={STAFF_ROLES.map((value) => ({ value, label: t(`admin.roles.${value}`) }))}
          value={role}
          onChange={(event) => {
            if (isRole(event.target.value)) setRole(event.target.value);
          }}
        />
        <div className="grid gap-2">
          <p className="text-label font-medium text-ink">{t('admin.team.roleCan')}</p>
          {/* What the chosen role can do, so nobody picks a role by its name alone */}
          <ul className="grid gap-1.5 text-body-sm text-ink-2">
            {granted.map((permission) => (
              <li key={permission} className="flex items-start gap-2">
                <HugeiconsIcon
                  icon={Tick02Icon}
                  size={16}
                  strokeWidth={1.5}
                  className="mt-0.5 shrink-0 text-brand"
                />
                {t(`admin.permissions.${PERMISSION_NAMES[permission]}`)}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </DialogContent>
  );
}

// Reset two-step and Take off the team: each signs the person out at once (decision 54), so each
// asks first, and says what happens
function ConfirmDialog({
  title,
  body,
  submit,
  done,
  send,
  onDone,
}: {
  title: string;
  body: string;
  submit: string;
  done: string;
  send: () => Promise<unknown>;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const settle = useSettleTeam();
  const action = useMutation({
    mutationFn: send,
    onSuccess: async () => {
      await settle();
      toast(done);
      onDone();
    },
    onError: settle,
  });
  return (
    <DialogContent
      title={title}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={action.isPending}
            onClick={() => {
              action.mutate();
            }}
          >
            {submit}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {action.error && <FormAlert message={refusalText(action.error)} />}
        <p className="text-body-sm text-ink-2">{body}</p>
      </div>
    </DialogContent>
  );
}
```

- **`acting`** holds the open dialog and the row as it was when the menu was used. Its `version` goes with the change:
  if someone else changed that person meanwhile, the API answers `version_conflict`. The smoke run did it with two
  tabs.
- **Your own row** has a `brand` "You" pill and no menu (decision 78).
- **Two-step** is a `good` "On" pill with "8 of 10 recovery codes left", or a neutral "Not set up" with "The next
  sign-in sets up the app." Not set up is not `warn`: it is a new or reset person, and nobody has to act.
- **`whitespace-normal`** on that line: on a phone the table's cells are cards, and a card's cell is one line
  (`truncate` in `@omnivo/ui`). The smoke run's 390px screenshot showed "The next sign-in sets up the" cut off. The
  same class is on every cell that can be long: the release's note and "Gives", and the log's changes.
- **`RoleDialog`** lists what the chosen role can do (`STAFF_ROLE_PERMISSIONS` with the permissions' words), so nobody
  picks a role by its name alone. The same role disables the button. `granted` widens the list to one type: each
  role's own list is a different tuple, and `.map` on a union of tuples is awkward for TypeScript.
- **`ConfirmDialog`** is Reset two-step and Take off the team: a title, a sentence that says what happens, and the
  request. Both sign the person out at once, so both ask first.
- **`useSettleTeam`** asks for the list again after a change and after a refusal. A refusal usually means the row on
  screen is old (a version clash, or the last super admin), and the fresh list shows why.
- `staff_last_super_admin` can't be reached from this page alone: you can't change yourself, so the last super admin
  is always someone else only while you are a super admin too. It is the trigger's net for two super admins who
  change each other at the same moment (decision 46). The dialog would show its words.

### The audit log

```ts
import {
  type AuditValue,
  PLATFORM_AUDIT_ACTIONS,
  PLATFORM_AUDIT_ENTITY_TYPES,
  type PlatformAuditAction,
  type PlatformAuditEntityType,
  platformAuditRoutes,
  STAFF_ROLES,
} from '@omnivo/contracts';
import { i18n } from '@omnivo/i18n';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { infiniteQueryOptions, keepPreviousData } from '@tanstack/react-query';
import { z } from 'zod';

import { call } from './api';

// Step 23b.7: the platform's audit log (/audit): its filter in the address, the query and the
// words of an entry.

// ---------------------------------------------------------------------------------------------
// The filter, in the address

// /audit?entityType=plan&entityId=…: one product's history, linked from its page. Only what the
// API takes: a typed-in address with a wrong value shows everything, never an error page.
// Both keys are always there, `undefined` when not valid: the router lays the validator's answer
// over the address's own values ({ ...raw, ...validated }), so a key left out would keep the raw
// value (found in the smoke run: ?entityType=workspace reached the API, which refused it)
// Optional, so a link to /audit needs no search; `| undefined`, so the validator can name a key
// with no value (exactOptionalPropertyTypes tells the two apart)
export interface AuditSearch {
  entityType?: PlatformAuditEntityType | undefined;
  entityId?: string | undefined;
}

const entityTypeSchema = z.enum(PLATFORM_AUDIT_ENTITY_TYPES);
const entityIdSchema = z.uuid();

export function auditSearch(search: Record<string, unknown>): AuditSearch {
  const entityType = entityTypeSchema.safeParse(search.entityType);
  if (!entityType.success) return { entityType: undefined, entityId: undefined };
  const entityId = entityIdSchema.safeParse(search.entityId);
  // An id means nothing without its type, so it is read only after a type
  return { entityType: entityType.data, entityId: entityId.success ? entityId.data : undefined };
}

// ---------------------------------------------------------------------------------------------
// The query

export function auditQuery(search: AuditSearch) {
  return infiniteQueryOptions({
    queryKey: ['audit', search.entityType ?? 'all', search.entityId ?? null],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(platformAuditRoutes.list, {
        query: {
          limit: 50,
          ...(search.entityType !== undefined && { entityType: search.entityType }),
          ...(search.entityId !== undefined && { entityId: search.entityId }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // A new filter keeps the old rows on screen until its own answer: no empty flash
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------------------------
// The words of an entry

// Each action's name under admin.audit.actions (an action has dots, which i18next reads as
// levels). satisfies: a new action in PLATFORM_AUDIT_ACTIONS does not compile until it has words
export const ACTION_NAMES = {
  'plan.created': 'planCreated',
  'plan.updated': 'planUpdated',
  'plan.moved': 'planMoved',
  'plan.archived': 'planArchived',
  'plan.restored': 'planRestored',
  'plan_release.published': 'releasePublished',
  'plan_release.restored': 'releaseRestored',
  'plan_preview.created': 'previewCreated',
  'staff.signed_in': 'signedIn',
  'staff.two_step_enabled': 'twoStepEnabled',
  'staff.two_step_reset': 'twoStepReset',
  'staff.recovery_code_used': 'recoveryCodeUsed',
  'staff.added': 'staffAdded',
  'staff.role_changed': 'roleChanged',
  'staff.removed': 'staffRemoved',
} as const satisfies Record<PlatformAuditAction, keyof AdminMessages['audit']['actions']>;

// The entry's action is a plain string (contracts: a newer API's action must not break an older
// console). One it does not know shows as it is
export function isPlatformAuditAction(action: string): action is PlatformAuditAction {
  return PLATFORM_AUDIT_ACTIONS.some((known) => known === action);
}

type AuditField = keyof AdminMessages['audit']['fields'];

// Whether a changed field has a name in the words, asked of i18next itself, as the ERP's audit log
// does. A field a newer API writes shows its own name
export function isAuditField(field: string): field is AuditField {
  return i18n.exists(`admin.audit.fields.${field}`);
}

function isRole(value: AuditValue): value is (typeof STAFF_ROLES)[number] {
  return STAFF_ROLES.some((role) => role === value);
}

// The fields that hold an amount. The API writes them as it has them: "15000" from a new product's
// input, "1500.0000" from the database after a change. Both are shown as the website shows a price
const MONEY_FIELDS: ReadonlySet<string> = new Set(['monthPrice', 'yearPrice']);
const MONEY = /^\d+(?:\.\d+)?$/;

// How the page writes a time and an amount (useLocale's format, and useMoney)
export interface AuditFormats {
  dateTime: (iso: string) => string;
  money: (amount: string) => string;
}

// A changed value as words. null and '' are a dash (nothing there), true and false say Yes and No,
// a role says its name, a price is in taka. Everything else is what the API wrote: the lines of a
// card are one text, what a product gives is its keys (the API's audit snapshot)
export function auditValueText(field: string, value: AuditValue, formats: AuditFormats): string {
  if (value === null || value === '') return '—';
  if (typeof value === 'boolean') return i18n.t(value ? 'admin.audit.yes' : 'admin.audit.no');
  if (field === 'role' && isRole(value)) return i18n.t(`admin.roles.${value}`);
  if (typeof value === 'string') {
    if (field === 'expiresAt') return formats.dateTime(value);
    // A price the console can't read as an amount (a newer API's text) stays as it is
    if (MONEY_FIELDS.has(field) && MONEY.test(value)) return formats.money(value);
  }
  return String(value);
}
```

- **`auditSearch`** is decision 79, the route's `validateSearch`. The router lays its answer over the address's own
  values (`{ ...raw, ...validated }`), so the answer always names both keys, `undefined` when not valid. The smoke run
  found it: the first version returned `{}` for `?entityType=workspace`, the raw value stayed, and the API refused the
  request. The keys are optional (`?:`), so a link to `/audit` needs no search, and `| undefined`, so the function can
  name a key with no value (`exactOptionalPropertyTypes` tells the two apart).
- **`auditQuery`** sends only the keys that have a value: an explicit `undefined` in a query is dropped by `call()`
  anyway, but the spread keeps the request's type exact. `keepPreviousData` keeps the old rows on screen while a new
  filter loads.
- **`ACTION_NAMES`** maps each action to its words, with `satisfies` like the other maps. `isPlatformAuditAction`
  checks a plain string: the contracts keep `action` a string, so a newer API's action shows as it is.
- **`isAuditField`** asks i18next whether a field has words, as the ERP's audit log does.
- **`auditValueText`** is decision 81, plus the small rules: `null` and `''` are a dash, `true` and `false` say Yes and
  No, a role says its name, `expiresAt` is a time. A price that is not an amount (a newer API's text) stays as it is.

```tsx
import { FilterHorizontalIcon, WorkHistoryIcon } from '@hugeicons/core-free-icons';
import {
  PLATFORM_AUDIT_ENTITY_TYPES,
  type PlatformAuditEntityType,
  type PlatformAuditEntry,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  SelectField,
} from '@omnivo/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useCallback, useMemo } from 'react';

import { ApiRequestError } from '../lib/api';
import {
  ACTION_NAMES,
  auditQuery,
  auditValueText,
  isAuditField,
  isPlatformAuditAction,
} from '../lib/audit';
import { problemText } from '../lib/form-errors';
import { planListQuery, planQuery, useMoney } from '../lib/plans';
import { initials, localTimeZone, teamQuery, useCan } from '../lib/staff';

// Step 23b.7: the platform's audit log (decision 10), platform.audit.read (super admins and
// Finance). Newest first, paged by the server, filtered by kind in the address; a product's page
// links its own history here (?entityType=plan&entityId=…).

const column = dataTableColumns<PlatformAuditEntry>();

type Filter = PlatformAuditEntityType | 'all';

function isFilter(value: string): value is Filter {
  return value === 'all' || PLATFORM_AUDIT_ENTITY_TYPES.some((type) => type === value);
}

const linkClass = 'font-medium text-brand underline-offset-3 hover:underline';

// The names of what an entry was done to. The API's entry has only an id (the log keeps no copy
// of a name that may change), so the page asks the lists it may read: the products (every role
// reads them) and the team (super admins only). Without one, the row still says what was done
function useEntityNames(): Map<string, string> {
  const canSeeTeam = useCan('platform.staff.manage');
  const current = useQuery(planListQuery('current'));
  const archived = useQuery(planListQuery('archived'));
  const team = useQuery({ ...teamQuery(), enabled: canSeeTeam });
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const product of [...(current.data?.items ?? []), ...(archived.data?.items ?? [])]) {
      names.set(product.id, product.name.en);
    }
    for (const member of team.data?.items ?? []) names.set(member.userId, member.fullName);
    return names;
  }, [current.data, archived.data, team.data]);
}

export function AuditPage() {
  const { t, format } = useLocale();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/audit' });
  const names = useEntityNames();
  const money = useMoney();
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(auditQuery(search));
  const entries = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  // One product's history: its name for the line above the table
  const product = useQuery({
    ...planQuery(search.entityId ?? ''),
    enabled: search.entityType === 'plan' && search.entityId !== undefined,
  });

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = useMemo(() => {
    const dateTime = (iso: string) => format.dateTime(new Date(iso), localTimeZone());
    const formats = { dateTime, money };

    // What the entry was done to, under its action: a link to the product or the release, or the
    // person's name. Nothing for a preview link, and nothing when it is the actor themselves
    // (a sign-in, a two-step set up), which the Who column already names
    const subject = (entry: PlatformAuditEntry): ReactNode => {
      if (entry.entityType === 'plan') {
        const name = names.get(entry.entityId);
        return name === undefined ? null : (
          <Link to="/plans/$planId" params={{ planId: entry.entityId }} className={linkClass}>
            {name}
          </Link>
        );
      }
      if (entry.entityType === 'plan_release') {
        // A release's entry writes its number (plan-releases.service.ts)
        const number = entry.changes.number?.to;
        return typeof number === 'number' ? (
          <Link
            to="/releases/$releaseId"
            params={{ releaseId: entry.entityId }}
            className={linkClass}
          >
            {t('admin.audit.release', { number })}
          </Link>
        ) : null;
      }
      if (entry.entityType === 'staff' && entry.entityId !== entry.actor?.id) {
        return names.get(entry.entityId) ?? null;
      }
      return null;
    };

    return column.columns([
      column.accessor((entry) => entry.actor?.fullName ?? t('admin.audit.command'), {
        id: 'who',
        header: t('admin.audit.columns.who'),
        // A paged list sorted in the browser would sort only the rows it has: no sort at all
        enableSorting: false,
        meta: { card: 'title' },
        cell: ({ getValue, row }) => (
          <span className="flex items-center gap-3">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
              {initials(getValue())}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{getValue()}</span>
              <span className="block truncate text-caption font-normal text-ink-3 tabular-nums">
                {dateTime(row.original.createdAt)}
              </span>
            </span>
          </span>
        ),
      }),
      column.display({
        id: 'what',
        header: t('admin.audit.columns.what'),
        meta: { card: 'subtitle' },
        cell: ({ row }) => {
          const { action } = row.original;
          const thing = subject(row.original);
          return (
            <span className="grid justify-items-start">
              <span>
                {isPlatformAuditAction(action)
                  ? t(`admin.audit.actions.${ACTION_NAMES[action]}`)
                  : action}
              </span>
              {thing !== null && <span className="text-body-sm">{thing}</span>}
            </span>
          );
        },
      }),
      column.display({
        id: 'changes',
        header: t('admin.audit.columns.changes'),
        meta: { card: 'detail' },
        // "Price a month: 1500.00 → 1800.00", one line per changed field. A long value (the lines
        // of a card) wraps; the table scrolls inside its own box, never the page
        cell: ({ row }) => {
          const changes = Object.entries(row.original.changes);
          if (changes.length === 0) return <span className="text-ink-3">—</span>;
          return (
            // whitespace-normal: a phone's card cell is one line (truncate); a change must wrap
            <ul className="grid max-w-[480px] gap-0.5 whitespace-normal">
              {changes.map(([field, change]) => (
                <li key={field} className="break-words">
                  <span className="text-ink-3">
                    {isAuditField(field) ? t(`admin.audit.fields.${field}`) : field}:
                  </span>{' '}
                  {auditValueText(field, change.from, formats)} →{' '}
                  {auditValueText(field, change.to, formats)}
                </li>
              ))}
            </ul>
          );
        },
      }),
    ]);
  }, [t, format, money, names]);

  const filterOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.audit.everything') },
      ...PLATFORM_AUDIT_ENTITY_TYPES.map((type) => ({
        value: type,
        label: t(`admin.audit.entityTypes.${type}`),
      })),
    ],
    [t],
  );

  const filtered = search.entityType !== undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.audit.title')} description={t('admin.audit.description')} />

      {search.entityId === undefined ? (
        <div className="max-w-xs">
          <SelectField
            label={t('admin.audit.show')}
            icon={FilterHorizontalIcon}
            options={filterOptions}
            value={search.entityType ?? 'all'}
            onChange={(event) => {
              const value = event.target.value;
              if (!isFilter(value)) return;
              // In the address, so Back undoes a filter, and a link can open one
              void navigate({ to: '/audit', search: value === 'all' ? {} : { entityType: value } });
            }}
          />
        </div>
      ) : (
        // One thing's history: say whose, and the way back to the whole log
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-ink-2">
          <span className="font-medium text-ink">
            {product.data
              ? t('admin.audit.historyOf', { name: product.data.name.en })
              : t('admin.audit.historyOfThis')}
          </span>
          <Link to="/audit" className={linkClass}>
            {t('admin.audit.showEverything')}
          </Link>
        </p>
      )}

      {isError ? (
        <EmptyState
          tone="crit"
          icon={WorkHistoryIcon}
          title={t('admin.audit.loadFailed')}
          description={error instanceof ApiRequestError ? problemText(error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        entries && (
          <DataTable
            label={t('admin.audit.tableLabel')}
            data={entries}
            columns={columns}
            getRowId={(entry) => entry.id}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={WorkHistoryIcon}
                title={t('admin.audit.emptyTitle')}
                description={t(filtered ? 'admin.audit.emptyFiltered' : 'admin.audit.emptyBody')}
              />
            }
            footer={
              isFetchingNextPage && (
                <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
              )
            }
          />
        )
      )}
    </div>
  );
}
```

- **`useEntityNames`** is decision 80. The two plan lists are the same queries the Plans page uses, so they are often
  in the cache already. The team is asked only with `platform.staff.manage`: Finance would get 403.
- **`subject`** is the line under the action: a link to the product or the release, or a person's name. Nothing when
  the entry is about the actor themselves (a sign-in, setting up two-step): the Who column says it already.
- **The filter** is a select that moves to a new address (decision 79). With an id in the address, the select gives
  way to "The history of Growth" and "Show everything".
- **The empty state** says "Nothing of this kind yet." under a filter, and what the log will hold without one.

```diff
@@ -5,6 +5,7 @@ import {
   Layers01Icon,
   LockKeyholeIcon,
   MoreHorizontalIcon,
+  WorkHistoryIcon,
 } from '@hugeicons/core-free-icons';
 import { HugeiconsIcon } from '@hugeicons/react';
 import { zodResolver } from '@hookform/resolvers/zod';
@@ -57,6 +58,7 @@ import { PlanStatusPill, PlanTypePill, TYPE_ICONS } from '../components/plan-pil
 import { ApiRequestError, call } from '../lib/api';
 import { applyApiError, problemText } from '../lib/form-errors';
 import { PLANS_KEY, planFormValues, planQuery } from '../lib/plans';
+import { DRAFT_KEY } from '../lib/releases';
 import { useCan } from '../lib/staff';
 
 // Step 23b.6: a product's page (decision 8): /plans/new and /plans/$planId. One form for both,
@@ -109,6 +111,7 @@ function PlanEditor({ product }: { product: PlanProduct | null }) {
   const navigate = useNavigate();
   const queryClient = useQueryClient();
   const canManage = useCan('platform.plans.manage');
+  const canAudit = useCan('platform.audit.read');
   const archived = product !== null && product.archivedAt !== null;
   // Without platform.plans.manage the page is the same, read-only; an archived product is too,
   // because the API refuses a change to it (plan_archived) until it is restored
@@ -155,6 +158,8 @@ function PlanEditor({ product }: { product: PlanProduct | null }) {
         });
         queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
         await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'list'] });
+        // Step 23b.7: a new product is a change for the next release
+        await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
         toast(t('admin.plan.created', { name: saved.name.en }));
         // replace: Back from the saved product goes to the list, not to an empty new form
         await navigate({ to: '/plans/$planId', params: { planId: saved.id }, replace: true });
@@ -173,7 +178,7 @@ function PlanEditor({ product }: { product: PlanProduct | null }) {
   });
 
   const title = product?.name.en ?? t('admin.plan.newTitle');
-  const menu = product !== null && canManage && (
+  const menu = product !== null && (canManage || canAudit) && (
     <DropdownMenu>
       <DropdownMenuTrigger asChild>
         <IconButton
@@ -183,7 +188,21 @@ function PlanEditor({ product }: { product: PlanProduct | null }) {
         />
       </DropdownMenuTrigger>
       <DropdownMenuContent align="end">
-        {archived ? (
+        {/* Step 23b.7: this product's rows in the audit log, for the roles that may read it */}
+        {canAudit && (
+          <DropdownMenuItem
+            icon={WorkHistoryIcon}
+            onSelect={() => {
+              void navigate({
+                to: '/audit',
+                search: { entityType: 'plan', entityId: product.id },
+              });
+            }}
+          >
+            {t('admin.plan.auditLink')}
+          </DropdownMenuItem>
+        )}
+        {!canManage ? null : archived ? (
           <DropdownMenuItem
             icon={ArchiveRestoreIcon}
             disabled={restore.isPending}
```

- The menu now shows for a role that may read the audit log, even one that may not change the product (Finance), with
  "History in the audit log" alone. Archive and Restore stay for `platform.plans.manage`.
- **After a create, the draft is asked again.** A new product is a change for the next release. Part 6 asked only for
  the lists here.

```diff
@@ -29,14 +29,16 @@ import {
   toast,
 } from '@omnivo/ui';
 import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
-import { useNavigate } from '@tanstack/react-router';
+import { Link, useNavigate } from '@tanstack/react-router';
 import { useCallback, useMemo, useState } from 'react';
 
+import { Notice } from '../components/notice';
 import { ArchiveDialog, refusalText, useRestorePlan } from '../components/plan-archive';
 import { PlanStatusPill, PlanTypePill } from '../components/plan-pills';
 import { ApiRequestError, call } from '../lib/api';
 import { problemText } from '../lib/form-errors';
 import { PLANS_KEY, planListQuery, type PlanView, usePriceLines } from '../lib/plans';
+import { DRAFT_KEY, draftQuery } from '../lib/releases';
 import { useCan } from '../lib/staff';
 
 // Step 23b.6: Plans (decision 8), platform.plans.read. The draft's products: the current ones in
@@ -50,12 +52,18 @@ export function PlansPage() {
   const navigate = useNavigate();
   const queryClient = useQueryClient();
   const canManage = useCan('platform.plans.manage');
+  const canPublish = useCan('platform.plans.publish');
   const priceLines = usePriceLines();
   // The view is not in the address: the list is short, and a link to the archived ones is rare
   const [view, setView] = useState<PlanView>('current');
   const [archiving, setArchiving] = useState<PlanProduct | null>(null);
 
   const list = useQuery(planListQuery(view));
+  // Step 23b.7: whether the draft differs from the website, for the line above the list. The
+  // API works the changes out; this page only counts them
+  const draft = useQuery(draftQuery());
+  const changes = draft.data?.changes.length ?? 0;
+  const live = draft.data?.live ?? null;
   const rows = list.data?.items;
 
   // useCallback: the columns use it, and a new function on every render would rebuild them
@@ -77,6 +85,9 @@ export function PlansPage() {
     onSuccess: async (next) => {
       queryClient.setQueryData(planListQuery('current').queryKey, next);
       await queryClient.invalidateQueries({ queryKey: [...PLANS_KEY, 'product'] });
+      // Step 23b.7: a move changes the draft's change list too ("place on the page"). Found in
+      // the smoke run: without this, Publish listed the draft from before the move
+      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
     },
     // No dialog to show it in. A clash means the list on screen is old: the toast says so, and the
     // list is asked again, so the next click moves what the person sees
@@ -290,6 +301,22 @@ export function PlansPage() {
         description={t('admin.plans.description')}
         actions={add}
       />
+      {changes > 0 && (
+        <Notice
+          action={
+            <Link
+              to="/publish"
+              className="font-medium text-brand underline-offset-3 hover:underline"
+            >
+              {t(canPublish ? 'admin.plans.review' : 'admin.plans.seeChanges')}
+            </Link>
+          }
+        >
+          {live === null
+            ? t('admin.plans.draftFirst')
+            : t('admin.plans.draftChanged', { count: changes, number: live.number })}
+        </Notice>
+      )}
       <div>
         <SegmentedControl
           label={t('admin.plans.views.label')}
```

- **The draft line** reads the draft's answer and only counts its changes. "Review and publish" for a role that may
  publish, "See the changes" for the others; both open `/publish`.
- **After a move, the draft is asked again.** A move changes "place on the page". The smoke run found it: Growth moved
  up, but Publish still listed the draft from before the move. Part 6's move asked again only for the product pages.
  (Archive and restore ask for everything under `PLANS_KEY`, so they were already right.)

### The routes and the sidebar

```diff
@@ -1,3 +1,4 @@
+import type { StaffPermission } from '@omnivo/contracts';
 import {
   createRootRoute,
   createRoute,
@@ -7,7 +8,8 @@ import {
   redirect,
 } from '@tanstack/react-router';
 
-import { landingFor } from './lib/nav';
+import { auditSearch } from './lib/audit';
+import { landingFor, type LinkTo } from './lib/nav';
 import { restoreSession } from './lib/session';
 import { sessionStore } from './lib/session-store';
 
@@ -61,10 +63,7 @@ const plansRoute = createRoute({
 const newPlanRoute = createRoute({
   getParentRoute: () => consoleRoute,
   path: '/plans/new',
-  beforeLoad: () => {
-    const permissions = sessionStore.getState().me?.permissions ?? [];
-    if (!permissions.includes('platform.plans.manage')) throw redirect({ to: '/plans' });
-  },
+  beforeLoad: needs('platform.plans.manage', '/plans'),
   component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
 });
 
@@ -74,6 +73,49 @@ const planRoute = createRoute({
   component: lazyRouteComponent(() => import('./routes/plan'), 'PlanPage'),
 });
 
+// Step 23b.7: Publish, the releases, the team and the audit log. A page whose permission the role
+// lacks sends the person to `/` (their first page): the API would refuse each request, and a page
+// of errors helps nobody. A link to it is hidden too (lib/nav.ts); this covers a typed address
+function needs(permission: StaffPermission, fallback: LinkTo | '/' = '/') {
+  return () => {
+    const permissions = sessionStore.getState().me?.permissions ?? [];
+    if (!permissions.includes(permission)) throw redirect({ to: fallback });
+  };
+}
+
+const publishRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/publish',
+  component: lazyRouteComponent(() => import('./routes/publish'), 'PublishPage'),
+});
+
+const releasesRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/releases',
+  component: lazyRouteComponent(() => import('./routes/releases'), 'ReleasesPage'),
+});
+
+const releaseRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/releases/$releaseId',
+  component: lazyRouteComponent(() => import('./routes/release'), 'ReleasePage'),
+});
+
+const teamRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/team',
+  beforeLoad: needs('platform.staff.manage'),
+  component: lazyRouteComponent(() => import('./routes/team'), 'TeamPage'),
+});
+
+const auditRoute = createRoute({
+  getParentRoute: () => consoleRoute,
+  path: '/audit',
+  validateSearch: auditSearch,
+  beforeLoad: needs('platform.audit.read'),
+  component: lazyRouteComponent(() => import('./routes/audit'), 'AuditPage'),
+});
+
 const accountRoute = createRoute({
   getParentRoute: () => consoleRoute,
   path: '/account',
@@ -82,7 +124,18 @@ const accountRoute = createRoute({
 
 const routeTree = rootRoute.addChildren([
   signInRoute,
-  consoleRoute.addChildren([indexRoute, plansRoute, newPlanRoute, planRoute, accountRoute]),
+  consoleRoute.addChildren([
+    indexRoute,
+    plansRoute,
+    newPlanRoute,
+    planRoute,
+    publishRoute,
+    releasesRoute,
+    releaseRoute,
+    teamRoute,
+    auditRoute,
+    accountRoute,
+  ]),
 ]);
 
 export const router = createRouter({
```

- **`needs(permission)`** is the `beforeLoad` of a page a role may lack. The API would refuse every request on it, and
  a page of errors helps nobody, so a typed address goes to the person's first page. `/plans/new` uses it too now,
  with `/plans` as its fallback. Publish and the releases need only `platform.plans.read`, which every role has.
- **`/audit` validates its search** with `auditSearch`, so `useSearch` gives typed keys.

```diff
@@ -1,4 +1,11 @@
-import { Layers01Icon, UserAccountIcon } from '@hugeicons/core-free-icons';
+import {
+  Layers01Icon,
+  PackageIcon,
+  Rocket01Icon,
+  UserAccountIcon,
+  UserMultiple02Icon,
+  WorkHistoryIcon,
+} from '@hugeicons/core-free-icons';
 import type { IconSvgElement } from '@hugeicons/react';
 import type { StaffPermission } from '@omnivo/contracts';
 import type { AdminMessages } from '@omnivo/i18n/admin';
@@ -8,9 +15,8 @@ import type { AdminMessages } from '@omnivo/i18n/admin';
 // GET /admin/me). Hiding a link is only a convenience: StaffGuard is the real check.
 
 // The pages a link opens. A list of its own, so a link to a page that does not exist is a compile
-// error here and in the shell's typed <Link>. Part 7 adds the releases, the team and the audit log
-// in front of Your account
-type LinkTo = '/plans' | '/account';
+// error here and in the shell's typed <Link>. Exported for the router's redirects (23b.7)
+export type LinkTo = '/plans' | '/publish' | '/releases' | '/team' | '/audit' | '/account';
 
 export interface NavLinkDef {
   to: LinkTo;
@@ -24,6 +30,12 @@ export interface NavLinkDef {
 // Plans first: every role may read them, so `/` opens the plans for the whole team
 export const NAV_LINKS: readonly NavLinkDef[] = [
   { to: '/plans', label: 'plans', icon: Layers01Icon, permission: 'platform.plans.read' },
+  // Step 23b.7. Publish needs only plans.read: a role that may not publish still sees what the
+  // next release would change (the page says it can't publish)
+  { to: '/publish', label: 'publish', icon: Rocket01Icon, permission: 'platform.plans.read' },
+  { to: '/releases', label: 'releases', icon: PackageIcon, permission: 'platform.plans.read' },
+  { to: '/team', label: 'team', icon: UserMultiple02Icon, permission: 'platform.staff.manage' },
+  { to: '/audit', label: 'audit', icon: WorkHistoryIcon, permission: 'platform.audit.read' },
   { to: '/account', label: 'account', icon: UserAccountIcon, permission: null },
 ];
 
```

The four links go between Plans and Your account. `LinkTo` is exported for the router's `needs()`.

### Tests

```ts
import '@omnivo/i18n/admin';

import { PLATFORM_AUDIT_ACTIONS } from '@omnivo/contracts';
import { i18n } from '@omnivo/i18n';
import { describe, expect, it } from 'vitest';

import { ACTION_NAMES, auditSearch, auditValueText, isAuditField } from './audit';

const PLAN_ID = '0193a8c2-7c1e-7000-8000-000000000001';
const formats = { dateTime: (iso: string) => `at ${iso}`, money: (amount: string) => `৳${amount}` };

describe('auditSearch', () => {
  it('keeps a kind and an id the API takes', () => {
    expect(auditSearch({ entityType: 'plan', entityId: PLAN_ID })).toEqual({
      entityType: 'plan',
      entityId: PLAN_ID,
    });
    expect(auditSearch({ entityType: 'staff' })).toEqual({
      entityType: 'staff',
      entityId: undefined,
    });
  });

  it('drops what the API would refuse, so a typed address never shows an error page', () => {
    const none = { entityType: undefined, entityId: undefined };
    expect(auditSearch({ entityType: 'workspace', entityId: 'x' })).toStrictEqual(none);
    expect(auditSearch({ entityType: 'plan', entityId: 'growth' })).toStrictEqual({
      entityType: 'plan',
      entityId: undefined,
    });
    // An id means nothing without its kind
    expect(auditSearch({ entityId: PLAN_ID })).toStrictEqual(none);
  });

  it('names both keys, so the router never keeps a wrong value from the address', () => {
    // The router lays the answer over the raw search ({ ...raw, ...validated })
    const raw = { entityType: 'workspace', entityId: 'x' };
    expect({ ...raw, ...auditSearch(raw) }).toStrictEqual({
      entityType: undefined,
      entityId: undefined,
    });
  });
});

describe('auditValueText', () => {
  it('says nothing, yes, no and a role in words', () => {
    expect(auditValueText('badge', null, formats)).toBe('—');
    expect(auditValueText('badgeBn', '', formats)).toBe('—');
    expect(auditValueText('highlight', true, formats)).toBe('Yes');
    expect(auditValueText('showOnWebsite', false, formats)).toBe('No');
    expect(auditValueText('role', 'catalog_manager', formats)).toBe('Catalog manager');
    expect(auditValueText('expiresAt', '2026-11-30T09:15:00.000Z', formats)).toBe(
      'at 2026-11-30T09:15:00.000Z',
    );
  });

  it('writes a price in taka, whichever way the API wrote it', () => {
    expect(auditValueText('monthPrice', '1500.0000', formats)).toBe('৳1500.0000');
    expect(auditValueText('yearPrice', '15000', formats)).toBe('৳15000');
    // Not an amount (a newer API's text): as it is
    expect(auditValueText('yearPrice', 'on request', formats)).toBe('on request');
  });

  it('shows any other value as the API wrote it', () => {
    expect(auditValueText('bullets', 'Up to 5 users', formats)).toBe('Up to 5 users');
    expect(auditValueText('sortOrder', 3, formats)).toBe('3');
    // A role field with a value the console does not know (a newer API's role) is not dropped
    expect(auditValueText('role', 'auditor', formats)).toBe('auditor');
  });
});

describe('the words of an entry', () => {
  it('has words for every action', () => {
    for (const action of PLATFORM_AUDIT_ACTIONS) {
      expect(i18n.exists(`admin.audit.actions.${ACTION_NAMES[action]}`)).toBe(true);
    }
  });

  it('names the fields it knows and leaves a new one as it is', () => {
    expect(isAuditField('monthPrice')).toBe(true);
    expect(isAuditField('restoredFrom')).toBe(true);
    expect(isAuditField('discountRate')).toBe(false);
  });
});
```

- `auditSearch` keeps what the API takes, drops the rest, and always names both keys (the router's merge is written
  out in the test).
- `auditValueText`: the dash, Yes and No, a role, a time, a price in taka whichever way the API wrote it.
- Every action has words; a field the console does not know is left as it is.

```ts
import { describe, expect, it } from 'vitest';

import { joinWords, previewUrl } from './releases';

describe('joinWords', () => {
  it('joins a change’s fields as English joins them', () => {
    expect(joinWords([])).toBe('');
    expect(joinWords(['price'])).toBe('price');
    expect(joinWords(['name', 'price'])).toBe('name and price');
    expect(joinWords(['name', 'price', 'place on the page'])).toBe(
      'name, price and place on the page',
    );
  });
});

describe('previewUrl', () => {
  it('puts the token after #, which the browser never sends to a server', () => {
    const url = new URL(previewUrl('https://omnivosoft.com', 'tok_abc-123'));
    expect(url.origin).toBe('https://omnivosoft.com');
    expect(url.pathname).toBe('/pricing/preview');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#tok_abc-123');
  });

  it('takes the website’s address with or without a slash at the end', () => {
    expect(previewUrl('https://demo-site.omnivosoft.com/', 't')).toBe(
      'https://demo-site.omnivosoft.com/pricing/preview#t',
    );
  });
});
```

`joinWords`, and `previewUrl`: the token after `#`, never in the query, with or without a slash at the end of the
website's address.

```ts
import { STAFF_ROLE_PERMISSIONS } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { visibleLinks } from './nav';

const linksOf = (role: keyof typeof STAFF_ROLE_PERMISSIONS) =>
  visibleLinks(STAFF_ROLE_PERMISSIONS[role]).map((link) => link.to);

describe('visibleLinks', () => {
  it('gives each role the pages its permissions open', () => {
    expect(linksOf('super_admin')).toEqual([
      '/plans',
      '/publish',
      '/releases',
      '/team',
      '/audit',
      '/account',
    ]);
    expect(linksOf('catalog_manager')).toEqual(['/plans', '/publish', '/releases', '/account']);
    // Support may see what the next release changes, not publish it (the page says so)
    expect(linksOf('support')).toEqual(['/plans', '/publish', '/releases', '/account']);
    expect(linksOf('finance')).toEqual(['/plans', '/publish', '/releases', '/audit', '/account']);
  });
});
```

Each role's sidebar, from `STAFF_ROLE_PERMISSIONS` itself: a change to a role's permissions shows up here as a
changed list of pages.

### Check

```sh
pnpm --filter @omnivo/i18n build
cd apps/admin
pnpm typecheck
pnpm test
pnpm build
cd ../..
pnpm typecheck
pnpm exec eslint apps/admin packages/i18n/src
pnpm exec prettier --check apps/admin packages/i18n
pnpm boundaries
```

All pass: types in all 17 packages, the console's 30 tests, i18n's 21, the build and the boundaries.

**Smoke run against the real API**, set up as in part 6 (throwaway containers, `staff add` for a super admin, a
catalog manager, Finance and Support), with `VITE_WEBSITE_URL` set so the preview button shows. A browser went through:

- Publish before anything: "Nothing is published yet", "Nothing to publish", the button disabled;
- two new plans, the Plans line "Nothing is on the website yet…", Review and publish, the dialog's list, a note,
  release 1, and its page with "On the website";
- a price change, a feature and a move: "Changes its price, what it gives and place on the page." with "A month:
  ৳1,500 → ৳1,800", and "Changes its place on the page." on the other plan;
- a name changed in a second tab shows in the dialog (decision 74); a publish in the second tab, then this dialog's
  publish is refused with `plan_release_conflict`, and the page shows "Nothing to publish";
- Releases with the live pill; release 1 put back as release 3 ("The plans of release 1"); release 1 again refused
  as unchanged;
- the preview link: a 15-minute line and a real link with the token after `#` and `rel="noopener noreferrer"`;
- Team: your own row without a menu, "Not set up" rows without Reset, a role change with the role's list, a version
  clash from a second tab, Take off the team;
- the audit log: everything, the Releases filter in the address and Back, Growth's history from its page with its
  prices in taka, and a wrong address (`?entityType=workspace`) showing everything;
- Finance: Plans, Publish, Releases, Audit log; no Publish or put-back button; `/team` goes to the plans; the
  product's menu has only "History in the audit log";
- no sideways scroll at 390px on Publish, Releases, a release, Team, the audit log and Plans.

The smoke run found three things, all fixed above: the draft not asked again after a move or a create, the phone
card cutting long cells, and a wrong audit filter in the address reaching the API.

Broken on purpose, each caught by the tests:

- `auditSearch` returning `{}` for a wrong kind (two `auditSearch` tests fail);
- `previewUrl` putting the token in the query (both `previewUrl` tests fail).

Not changed in this part: the log names nobody for an entry about someone who has left the team (their name is gone
with their team row). The API could write the name into the entry's `changes`; that is an API change, so it is left
for a decision.

Not tested in this part: the screens in Playwright (part 8).

<!-- END PART 23b.7 -->

<!-- PART 23b.8 -->

## Part 8: The mock API and the browser tests

The console can now be opened without an API. `pnpm --filter @omnivo/admin dev:mock` answers every request from MSW
(Mock Service Worker: a service worker that catches the page's requests and hands them to handlers in the page), as
the ERP app's `dev:mock` does. Playwright drives the console on that mock, on a computer and on a 390px phone, in its
own CI step. The real sign-in, team and plan routes stay covered by the API's integration tests (parts 3 and 4): the
browser tests check what a person sees and does.

My decisions in this part:

- 82: the mock keeps its "refresh cookie" in `sessionStorage` (`omnivo.admin.mock.signedIn`, the person's user id). A
  sign-in writes it, a sign-out removes it, so a reload stays signed in, as with the real httpOnly cookie. A test
  starts signed in by writing it before the console starts (the `signedInAs` option, a super admin by default); only
  the sign-in tests type a password.
- 83: one fixed code for every "authenticator app" (`123456`), one password for the whole team (`staff-password`),
  and fixed recovery codes, like the shop mock's `123456`. The mock leaves out what a browser test can't see anyway:
  real TOTP, the 5-minute end of a challenge, the 12-hour end of a sign-in, the origin check and the per-address
  limit. The per-email limit is in, because it changes what the sign-in page says.
- 84: two tabs can't show a publish clash in mock mode, because each tab has its own handlers and its own data. A test
  option (`otherPublisher`) makes Tanvir publish the draft a moment before the test's own publish arrives, which is
  the same clash two desks make.
- 85: the mock's change list is its own short version of `plan-changes.ts`, not a copy. The API compares field by
  field because Postgres gives jsonb keys back in its own order; the mock builds every object with the same few
  functions, so comparing their JSON text is enough.
- 86: the mock's guard reads each route's `staffPermission` from the contract, as `StaffGuard` does. A page that calls
  a route its role may not use gets the same 403 in mock mode as on the server.
- 87: port 4174 for the console's tests (the ERP app's are on 4173, the console's `pnpm dev` on 5174). No
  version-conflict test in the browser: two tabs don't share mock data, and the API's integration tests cover it.
- 88: the audit log's seed has more than one page (84 rows, 50 a page), so its paging is tested. The releases list has
  two releases and is not paged in a test: it uses the same table and the same `onEndReached`.

### The app

```diff
@@ -5,18 +5,22 @@
   "type": "module",
   "scripts": {
     "dev": "vite",
+    "dev:mock": "vite --mode mock",
     "build": "tsc --noEmit && vite build",
     "preview": "vite preview",
-    "typecheck": "tsc --noEmit",
-    "test": "vitest run --passWithNoTests"
+    "typecheck": "tsc --noEmit && tsc --noEmit -p e2e",
+    "test": "vitest run --passWithNoTests",
+    "test:e2e": "playwright test --config e2e/playwright.config.ts"
   },
   "devDependencies": {
     "@omnivo/config": "workspace:*",
+    "@playwright/test": "^1.63.0",
     "@tailwindcss/vite": "^4.3.3",
     "@types/node": "^26.6.2",
     "@types/react": "^19.3.0",
     "@types/react-dom": "^19.3.0",
     "@vitejs/plugin-react": "^6.1.1",
+    "msw": "^2.15.0",
     "tailwindcss": "^4.3.3",
     "typescript": "^6.0.3",
     "vite": "^8.3.0",
```

- **`dev:mock`** is `vite --mode mock`: `main.tsx` starts MSW only in that mode.
- **`typecheck`** checks `e2e/` too, with its own tsconfig (Node types, no Vite types). Without it a broken test
  helper would show only when Playwright runs.
- **`test:e2e`** is Playwright with the config in `e2e/`. Turbo's `test:e2e` task builds the packages first
  (`dependsOn: ["^build"]` in `turbo.json`), so CI's step needs nothing more.
- **`msw` and `@playwright/test`** are the ERP app's versions, so the lockfile keeps one of each and CI installs one
  browser for both apps.

Then run, from the repository's root:

```sh
pnpm install
pnpm --filter @omnivo/admin exec msw init public --no-save
```

`msw init` writes `apps/admin/public/mockServiceWorker.js`, the worker file MSW's version needs (it is the same file as
the ERP app's, because the version is the same). It is generated, so it is not shown here and Prettier skips it.
`--no-save` keeps the package.json as above: without it MSW adds a `"msw"` key that names the folder, which the ERP app
does not have either. Vite copies `public/` into the build, so the file is served in production too, as the ERP app's
is. That is harmless: the worker does nothing until a page registers it, and only `enableMocking()` does.

```diff
@@ -9,20 +9,41 @@ import { RouterProvider } from '@tanstack/react-router';
 import { StrictMode } from 'react';
 import { createRoot } from 'react-dom/client';
 
+import { API_URL } from './lib/api';
 import { queryClient } from './lib/query-client';
 import { router } from './router';
 
+// Step 23b.8: `pnpm dev:mock` (vite --mode mock) answers the API from MSW's handlers, with no API,
+// Postgres or Docker. A production build sets DEV to false, and the minifier drops this branch and
+// its import(): msw never reaches the bundle (the `mocks-only-in-dev` rule in .dependency-cruiser.cjs
+// keeps it that way)
+async function enableMocking(): Promise<void> {
+  if (!import.meta.env.DEV || import.meta.env.MODE !== 'mock') return;
+  const { worker } = await import('./mocks/browser');
+  await worker.start({
+    // A request to the API with no handler is an error in the console's log; the fonts and Vite's
+    // own requests pass by quietly
+    onUnhandledRequest(request, print) {
+      if (request.url.startsWith(API_URL)) print.error();
+    },
+  });
+}
+
 const rootElement = document.getElementById('root');
 if (!rootElement) {
   throw new Error('Root element #root is missing from index.html');
 }
 
-createRoot(rootElement).render(
-  <StrictMode>
-    <QueryClientProvider client={queryClient}>
-      <RouterProvider router={router} />
-    </QueryClientProvider>
-    {/* Outside the routes: a toast stays when the page changes */}
-    <Toaster />
-  </StrictMode>,
-);
+// After the worker has started: the first request (the refresh that restores a sign-in) would
+// otherwise go out before the mock can answer it
+void enableMocking().then(() => {
+  createRoot(rootElement).render(
+    <StrictMode>
+      <QueryClientProvider client={queryClient}>
+        <RouterProvider router={router} />
+      </QueryClientProvider>
+      {/* Outside the routes: a toast stays when the page changes */}
+      <Toaster />
+    </StrictMode>,
+  );
+});
```

- **`enableMocking()`** returns at once unless the build is a dev build in mock mode. A production build sets
  `import.meta.env.DEV` to `false`, so the minifier drops the whole branch and its `import()`: MSW never reaches the
  bundle. The dynamic import is what the boundaries rule below allows.
- **`onUnhandledRequest`** prints an error only for the API's address. A new page that calls a route the mock does not
  answer says so in the browser's console, while fonts and Vite's own requests pass quietly.
- **The render waits for the worker.** The first request is the refresh that restores a sign-in; sent before the worker
  runs, it would go to the real network and fail, and the console would show the sign-in page.

```diff
@@ -45,10 +45,13 @@ module.exports = {
       name: 'mocks-only-in-dev',
       severity: 'error',
       comment:
-        'MSW and the mock handlers are dev tools. App code may load them only through the dynamic import in main.tsx, which a production build removes.',
-      from: { path: '^apps/app/src/', pathNot: ['^apps/app/src/mocks/', '\\.spec\\.ts$'] },
+        'MSW and the mock handlers are dev tools. App code (the ERP app and, since step 23b, the Admin console) may load them only through the dynamic import in main.tsx, which a production build removes.',
+      from: {
+        path: '^apps/(app|admin)/src/',
+        pathNot: ['^apps/(app|admin)/src/mocks/', '\\.spec\\.ts$'],
+      },
       to: {
-        path: ['^apps/app/src/mocks/', 'node_modules/msw/'],
+        path: ['^apps/(app|admin)/src/mocks/', 'node_modules/msw/'],
         dependencyTypesNot: ['dynamic-import'],
       },
     },
```

The `mocks-only-in-dev` rule now covers the console too: no file of `apps/admin/src/` outside `mocks/` may import the
mocks or MSW, except through a dynamic import. A static `import { worker } from './mocks/browser'` in `main.tsx`
would put MSW in the production bundle; the rule stops it (broken on purpose below).

```diff
@@ -4,6 +4,7 @@ packages/db/migrations/meta/
 # জেনারেট করা ফাইল: প্রথমটা `pnpm gen:openapi` লেখে, দ্বিতীয়টা `msw init`
 packages/contracts/openapi.json
 apps/app/public/mockServiceWorker.js
+apps/admin/public/mockServiceWorker.js
 
 # Markdown docs: Prettier re-pads Bangla tables (and misjudges Bangla glyph widths), so
 # formatting them adds noise without aligning anything
```

The generated worker file, like the ERP app's.

### The mock's data

```ts
import {
  formatRecoveryCode,
  RECOVERY_CODE_ALPHABET,
  type StaffRole,
  STAFF_RECOVERY_CODE_COUNT,
} from '@omnivo/contracts';

// Step 23b.8: who is on the Omnivo team in mock mode (`pnpm dev:mock`, the e2e tests), and the
// words they sign in with. The e2e tests import this file too (e2e/helpers.ts), so it holds only
// data and plain functions: no MSW and nothing of the browser but sessionStorage, read inside a
// function.

// Everyone's password, and the code every "authenticator app" shows. A real code changes every 30
// seconds (TOTP); a fixed one lets a test and a person in `pnpm dev:mock` type it, like the shop
// mock's 123456. A wrong code is any other six digits
export const MOCK_PASSWORD = 'staff-password';
export const MOCK_TWO_STEP_CODE = '123456';

// The secret the setup shows to a person who has no app yet. The well-known example of RFC 4648's
// Base32 ("Hello!\xDE\xAD\xBE\xEF"), so it is clearly not a real one
export const MOCK_SETUP_SECRET = 'JBSWY3DPEHPK3PXP';

// Twelve characters from the recovery alphabet: a person's four letters, one that counts up, and
// seven the same for everyone. Upper case without dashes, as the API keeps them before hashing
function recoveryCodes(prefix: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${RECOVERY_CODE_ALPHABET.charAt(index)}7KQ2M9X`,
  );
}

export interface MockStaff {
  userId: string;
  email: string;
  fullName: string;
  role: StaffRole;
  twoStep: 'on' | 'not_set_up';
  // The codes not used yet. recoveryCodesLeft is their count, as the API counts its unused rows
  recoveryCodes: string[];
  addedAt: string;
  lastSignedInAt: string | null;
}

// One person per role, plus Sabbir, who was added by the staff command and has not signed in yet:
// his first sign-in sets up the app (the setup screens). Rafiq has two codes left, so his account
// page asks for a reset. Oldest first, the order of the team page
export const STAFF: readonly MockStaff[] = [
  {
    userId: 'fa1b04aa-a189-4bc6-aa4c-a8f2552bf3b9',
    email: 'nusrat@omnivosoft.com',
    fullName: 'Nusrat Jahan',
    role: 'super_admin',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('NJ4H', STAFF_RECOVERY_CODE_COUNT),
    addedAt: '2026-09-01T04:00:00.000Z',
    lastSignedInAt: '2026-11-29T03:15:00.000Z',
  },
  {
    userId: '00fc1e7b-bfe9-42e2-8f27-354cbb8f37af',
    email: 'tanvir@omnivosoft.com',
    fullName: 'Tanvir Ahmed',
    role: 'catalog_manager',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('TA7M', 8),
    addedAt: '2026-09-15T05:30:00.000Z',
    lastSignedInAt: '2026-11-28T08:40:00.000Z',
  },
  {
    userId: '79d25899-f5cc-4b9f-b506-6e5fb9074a4f',
    email: 'rafiq@omnivosoft.com',
    fullName: 'Rafiq Islam',
    role: 'support',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('RI3K', 2),
    addedAt: '2026-10-01T04:10:00.000Z',
    lastSignedInAt: '2026-11-27T10:05:00.000Z',
  },
  {
    userId: 'f91060d7-24d1-4fc9-b244-93f1db600c3d',
    email: 'mitu@omnivosoft.com',
    fullName: 'Mitu Akter',
    role: 'finance',
    twoStep: 'on',
    recoveryCodes: recoveryCodes('MA9P', STAFF_RECOVERY_CODE_COUNT),
    addedAt: '2026-10-12T06:00:00.000Z',
    lastSignedInAt: '2026-11-25T09:20:00.000Z',
  },
  {
    userId: '2ef853fb-728a-4220-8d4a-b020a0cadb60',
    email: 'sabbir@omnivosoft.com',
    fullName: 'Sabbir Hossain',
    role: 'support',
    twoStep: 'not_set_up',
    recoveryCodes: [],
    addedAt: '2026-11-26T07:45:00.000Z',
    lastSignedInAt: null,
  },
];

// The person a test signs in as, by role, with their email. Each role has one person who has the
// app set up; Sabbir (support, not set up) is only for the setup's own tests
export const STAFF_BY_ROLE = {
  super_admin: 'nusrat@omnivosoft.com',
  catalog_manager: 'tanvir@omnivosoft.com',
  support: 'rafiq@omnivosoft.com',
  finance: 'mitu@omnivosoft.com',
} as const satisfies Record<StaffRole, string>;

export const SETUP_EMAIL = 'sabbir@omnivosoft.com';

// Nusrat's first recovery code, as it is printed on her paper
const firstCode = STAFF[0]?.recoveryCodes[0];
if (firstCode === undefined) throw new Error('Nusrat needs recovery codes in the mock');
export const MOCK_RECOVERY_CODE = formatRecoveryCode(firstCode);

// The ten codes a setup hands out, formatted, as the API sends them
export const MOCK_NEW_RECOVERY_CODES = recoveryCodes('SB5T', STAFF_RECOVERY_CODE_COUNT).map(
  formatRecoveryCode,
);

// ---------------------------------------------------------------------------------------------
// What a test leaves in sessionStorage before the console starts (e2e/helpers.ts). The handlers
// run in the page (MSW's worker hands each request to them there), so they read the page's
// storage. sessionStorage, not localStorage: each test is a new browser context anyway, and a tab
// of `pnpm dev:mock` keeps its own sign-in, as two tabs never share a real one in a test. Mock
// mode only: nothing in the console reads these keys.

// The user id of the person whose "refresh cookie" this tab holds. The real cookie is httpOnly and
// survives a reload; this key does the same for the mock's /staff-auth/refresh. A sign-in writes
// it, a sign-out removes it, and a test writes it to start signed in (helpers.ts → signedInAs)
export const MOCK_SIGNED_IN_KEY = 'omnivo.admin.mock.signedIn';

// Someone else publishes first: the next Publish finds a release made since the page loaded, the
// way two people at two desks meet. Two tabs can't show it in mock mode, because each tab has its
// own handlers and its own data
export const MOCK_OTHER_PUBLISHER_KEY = 'omnivo.admin.mock.otherPublisher';

// A key that can't be read (storage off) is no key: the mock must not break `pnpm dev:mock`
export function readMockKey(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeMockKey(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Nothing to keep: the next reload starts signed out, as a browser without cookies would
  }
}
```

This file holds only data and plain functions, because the e2e helpers import it too and run in Node, not in the page.

- **`MOCK_PASSWORD`, `MOCK_TWO_STEP_CODE`** are decision 83. A wrong code is any other six digits.
- **`MOCK_SETUP_SECRET`** is the well-known Base32 example of RFC 4648, so nobody mistakes it for a real secret.
- **`recoveryCodes()`** builds twelve characters from the recovery alphabet: four per person, one that counts up, and
  seven shared. Every code passes `recoveryCodeSchema`, so the console's own check accepts them.
- **`STAFF`** is one person per role, plus Sabbir, added by the command and never signed in, for the setup screens.
  Rafiq has two codes left, so his account page shows the "ask for a reset" warning. Fixed ids, so a test and a reload
  see the same people.
- **`MOCK_SIGNED_IN_KEY`** is decision 82, **`MOCK_OTHER_PUBLISHER_KEY`** decision 84. Both are in `sessionStorage`,
  which is per tab: a tab of `pnpm dev:mock` keeps its own sign-in, as two tabs never share one in a test.
- **`readMockKey` / `writeMockKey`** catch a storage that refuses (a private window with storage off): the mock must
  not break `pnpm dev:mock` over it.

```ts
import type { ErrorCode, HttpMethod, Problem, RouteDef, RouteResponse } from '@omnivo/contracts';
import { http, type HttpHandler, type HttpResponseResolver } from 'msw';
import type { z } from 'zod';

import { API_URL } from '../lib/api';

// Step 23b.8: the ERP app's mock helpers (apps/app/src/mocks/mock.ts), for the console's routes.
// The same five functions, so a handler here reads like one there.

const ON = {
  GET: http.get,
  POST: http.post,
  PUT: http.put,
  PATCH: http.patch,
  DELETE: http.delete,
} satisfies Record<HttpMethod, typeof http.get>;

// The handler's method and path come from the contract, never typed by hand: a path changed in the
// contract changes the mock with it. MSW writes a parameter as ":id", like Nest
export function mock(route: RouteDef, resolver: HttpResponseResolver): HttpHandler {
  return ON[route.method](`${API_URL}${route.path}`, resolver);
}

// The data's type is the contract's answer (a wrong field is a compile error), and the schema
// checks it at run time too: a fixture can never drift from the real API's shape
export function reply<R extends RouteDef>(route: R, data: RouteResponse<R>): Response {
  route.response.parse(data);
  if (route.status === 204) return new Response(null, { status: 204 });
  return Response.json(data, { status: route.status });
}

// What the mock's data functions throw, and the handlers turn into problem(): status and code, and
// the box it belongs to, and the values inside its words ({{triesLeft}}, {{minutes}})
export class MockProblem extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    readonly fieldErrors?: Record<string, ErrorCode[]>,
    readonly params?: Record<string, string | number>,
  ) {
    super(code);
  }
}

// An RFC 9457 problem like the real API's, so the console's error paths can be seen in mock mode
export function problem(
  status: number,
  code: ErrorCode,
  fieldErrors?: Record<string, ErrorCode[]>,
  params?: Record<string, string | number>,
): Response {
  const body: Problem = {
    title: 'Mocked error',
    status,
    detail: `Mocked ${code}`,
    code,
    requestId: crypto.randomUUID(),
    ...(fieldErrors && { fieldErrors }),
    ...(params && { params }),
  };
  return Response.json(body, { status, headers: { 'content-type': 'application/problem+json' } });
}

// What the console sent, read with the contract's schema: the parsed values, as the real server
// gets them
export function readQuery<S extends z.ZodObject>(schema: S, request: Request): z.output<S> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

export async function readBody<S extends z.ZodType>(
  schema: S,
  request: Request,
): Promise<z.output<S>> {
  return schema.parse(await request.json());
}
```

The ERP app's five helpers, for the console's routes. `mock()` builds each handler from the contract's method and
path, so a path changed in the contract changes the mock with it. `reply()` checks the data with the route's response
schema at run time as well as by type, so a fixture can't drift from the API's shape. `MockProblem` is what the data
functions throw, with the box it belongs to and the values in its words (`triesLeft`, `minutes`), because the
console's code boxes need them.

```ts
import type {
  AuditChanges,
  AuditValue,
  PlatformAuditAction,
  PlatformAuditEntityType,
  PlatformAuditEntry,
  PlatformAuditPage,
  platformAuditQuerySchema,
} from '@omnivo/contracts';
import type { z } from 'zod';

import type { MockStaff } from './fixtures';

// Step 23b.8: the platform's audit log in mock mode. The plan and team data write into it as the
// API's services do (platformAudit()), and seed their own history when they load. This module
// imports neither of them, so the two can import it without a loop.

// The office's address, for the rows a person made. The command's rows have none: it runs on the
// server, not behind a browser (staff-commands.ts)
export const MOCK_IP_ADDRESS = '103.4.145.10';

const entries: PlatformAuditEntry[] = [];

export interface MockAuditEvent {
  action: PlatformAuditAction;
  entityType: PlatformAuditEntityType;
  entityId: string;
  // null = the staff command on the server
  actor: Pick<MockStaff, 'userId' | 'fullName'> | null;
  changes?: AuditChanges;
  // Now, unless the seed gives its own day
  at?: string;
}

export function recordAudit(event: MockAuditEvent): void {
  entries.push({
    id: crypto.randomUUID(),
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    actor: event.actor === null ? null : { id: event.actor.userId, fullName: event.actor.fullName },
    changes: event.changes ?? {},
    ipAddress: event.actor === null ? null : MOCK_IP_ADDRESS,
    createdAt: event.at ?? new Date().toISOString(),
  });
}

// The API's diff() and created() (common/audit/audit.ts): only the fields that changed, so a Save
// with nothing changed writes an entry with no changes
export function auditDiff(
  before: Record<string, AuditValue>,
  after: Record<string, AuditValue>,
): AuditChanges {
  const changes: AuditChanges = {};
  for (const [field, to] of Object.entries(after)) {
    const from = before[field] ?? null;
    if (from !== to) changes[field] = { from, to };
  }
  return changes;
}

export function auditCreated(after: Record<string, AuditValue>): AuditChanges {
  return auditDiff({}, after);
}

type AuditQuery = z.output<typeof platformAuditQuerySchema>;

// Newest first, like the API's keyset. The cursor is how many rows came before: the real one is
// opaque too, so the console never reads it
export function listAudit(query: AuditQuery): PlatformAuditPage {
  const matching = entries
    .filter((entry) => query.entityType === undefined || entry.entityType === query.entityType)
    .filter((entry) => query.entityId === undefined || entry.entityId === query.entityId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const start = query.cursor === undefined ? 0 : Number(query.cursor);
  const end = start + query.limit;
  return {
    items: matching.slice(start, end),
    nextCursor: end < matching.length ? String(end) : null,
  };
}
```

- **No imports of the other data files.** The plan and team data both write into the log and seed their history when
  they load; if this file imported them, the three would load in a loop.
- **`recordAudit`** writes the office's address for a person's entry and none for the command's, as the API does.
- **`auditDiff` / `auditCreated`** are the API's `diff()` and `created()`: only changed fields, so a save with nothing
  changed writes an entry with no changes.
- **`listAudit`**: newest first, then the filter, then a page. The cursor is how many rows came before; the console
  never reads it, as it never reads the API's.

```ts
import {
  type AuthSession,
  type ChangeStaffRoleInput,
  STAFF_CHALLENGE_MINUTES,
  STAFF_CHALLENGE_TRIES,
  STAFF_RECOVERY_CODE_COUNT,
  STAFF_ROLE_PERMISSIONS,
  STAFF_SESSION_HOURS,
  STAFF_SIGN_IN_LIMITS,
  type StaffMe,
  type StaffMember,
  type StaffSignInInput,
  type StaffSignInResult,
  type StaffTwoStepInput,
  type StaffTwoStepSetupInput,
  type StaffTwoStepSetupResult,
} from '@omnivo/contracts';

import { auditCreated, auditDiff, recordAudit } from './audit-data';
import {
  MOCK_NEW_RECOVERY_CODES,
  MOCK_PASSWORD,
  MOCK_SETUP_SECRET,
  MOCK_SIGNED_IN_KEY,
  MOCK_TWO_STEP_CODE,
  type MockStaff,
  STAFF,
  writeMockKey,
} from './fixtures';
import { MockProblem } from './mock';

// Step 23b.8: the team and its sign-ins in mock mode: staff-auth.service.ts and
// staff-team.service.ts, cut down to what the console can see. What the mock does not do: real
// TOTP codes (one fixed code, fixtures.ts), the 5-minute end of a challenge, the 12-hour end of a
// sign-in, the origin check and the per-address limit. The API's own tests cover those.

interface TeamRow extends MockStaff {
  version: number;
}

// Copies, so a change in one page load never reaches the fixtures (the e2e helpers read them)
const team: TeamRow[] = STAFF.map((person) => ({
  ...person,
  recoveryCodes: [...person.recoveryCodes],
  version: 1,
}));

export function findStaff(userId: string): TeamRow | undefined {
  return team.find((person) => person.userId === userId);
}

// ---------------------------------------------------------------------------------------------
// The access token: "mock-staff-<user id>". The handlers read the person from it on every
// request and look them up on the team, as StaffGuard reads platform_staff: a person taken off
// the team is refused at once (403 staff_only), whatever token they hold

const TOKEN_PREFIX = 'mock-staff-';
const ACCESS_TOKEN_MINUTES = 15;

function sessionFor(person: TeamRow): AuthSession {
  return {
    accessToken: `${TOKEN_PREFIX}${person.userId}`,
    accessTokenExpiresAt: new Date(Date.now() + ACCESS_TOKEN_MINUTES * 60_000).toISOString(),
  };
}

// The user id in a token this mock made, or null for no token (or another one). The handlers then
// look the person up on the team: an id that is not there any more is 403, not 401
export function tokenUserId(header: string | null): string | null {
  const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (!token?.startsWith(TOKEN_PREFIX)) return null;
  return token.slice(TOKEN_PREFIX.length);
}

// When this tab's sign-in ends: 12 hours after the code. The mock never ends it, but /admin/me
// says when it would, for the account page
const sessionEnds = new Map<string, string>();

function twelveHoursFromNow(): string {
  return new Date(Date.now() + STAFF_SESSION_HOURS * 3_600_000).toISOString();
}

function startSignIn(person: TeamRow): AuthSession {
  sessionEnds.set(person.userId, twelveHoursFromNow());
  writeMockKey(MOCK_SIGNED_IN_KEY, person.userId);
  return sessionFor(person);
}

// The refresh cookie: this tab's key (fixtures.ts). A person no longer on the team, or one whose
// two-step was reset, has no sign-in left (decision 54), like the API's deleted refresh rows
export function refresh(userId: string | null): AuthSession | null {
  const person = userId === null ? undefined : findStaff(userId);
  if (person?.twoStep !== 'on') {
    writeMockKey(MOCK_SIGNED_IN_KEY, null);
    return null;
  }
  // A reload keeps the sign-in it had; a tab a test opened signed in starts its 12 hours now
  if (!sessionEnds.has(person.userId)) sessionEnds.set(person.userId, twelveHoursFromNow());
  return sessionFor(person);
}

export function signOut(): void {
  writeMockKey(MOCK_SIGNED_IN_KEY, null);
}

export function meOf(person: TeamRow): StaffMe {
  return {
    user: { id: person.userId, email: person.email, fullName: person.fullName },
    role: person.role,
    permissions: [...STAFF_ROLE_PERMISSIONS[person.role]],
    recoveryCodesLeft: person.recoveryCodes.length,
    sessionExpiresAt: sessionEnds.get(person.userId) ?? twelveHoursFromNow(),
  };
}

// ---------------------------------------------------------------------------------------------
// The two steps

interface Challenge {
  userId: string;
  kind: 'code' | 'setup';
  tries: number;
}

const challenges = new Map<string, Challenge>();

// Wrong passwords and codes per email, like the API's Redis count (decision 51). The window never
// ends in the mock: a page load is far shorter than 15 minutes
const misses = new Map<string, number>();

function miss(email: string): void {
  misses.set(email, (misses.get(email) ?? 0) + 1);
}

function checkLimit(email: string): void {
  if ((misses.get(email) ?? 0) >= STAFF_SIGN_IN_LIMITS.perEmail) {
    throw new MockProblem(429, 'staff_sign_in_too_many', undefined, {
      minutes: STAFF_SIGN_IN_LIMITS.windowMinutes,
    });
  }
}

function invalidCredentials(): MockProblem {
  return new MockProblem(401, 'invalid_credentials');
}

function challengeEnded(): MockProblem {
  return new MockProblem(401, 'staff_challenge_ended');
}

export function checkPassword(input: StaffSignInInput): StaffSignInResult {
  checkLimit(input.email);
  const person = team.find((member) => member.email === input.email);
  // Someone not on the team gets the same answer as a wrong password (decision 2)
  if (person === undefined || input.password !== MOCK_PASSWORD) {
    miss(input.email);
    throw invalidCredentials();
  }

  // A new sign-in replaces the person's half-done one, as the API deletes their old challenges
  for (const [token, challenge] of challenges) {
    if (challenge.userId === person.userId) challenges.delete(token);
  }
  const challenge = `mock-challenge-${crypto.randomUUID()}`;
  const kind = person.twoStep === 'on' ? 'code' : 'setup';
  challenges.set(challenge, { userId: person.userId, kind, tries: 0 });
  const expiresAt = new Date(Date.now() + STAFF_CHALLENGE_MINUTES * 60_000).toISOString();

  if (kind === 'code') return { step: 'code', challenge, expiresAt };
  const label = `${encodeURIComponent('Omnivo Admin')}:${encodeURIComponent(person.email)}`;
  const params = new URLSearchParams({
    secret: MOCK_SETUP_SECRET,
    issuer: 'Omnivo Admin',
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return {
    step: 'setup',
    challenge,
    expiresAt,
    secret: MOCK_SETUP_SECRET,
    otpauthUri: `otpauth://totp/${label}?${params.toString()}`,
  };
}

// The challenge and its person, for the kind of step asked. A setup challenge sent to the code
// step (or the other way round) is an ended one, as in the API: it costs no try
function openChallenge(token: string, kind: Challenge['kind']): [Challenge, TeamRow] {
  const challenge = challenges.get(token);
  const person = challenge === undefined ? undefined : findStaff(challenge.userId);
  if (challenge?.kind !== kind || person === undefined) throw challengeEnded();
  checkLimit(person.email);
  return [challenge, person];
}

// A wrong code costs a try. The fifth ends the challenge: triesLeft 0, and the console goes back to
// the password (codeRefusal in form-errors.ts)
function wrongCode(
  token: string,
  challenge: Challenge,
  person: TeamRow,
  code: 'two_step_code_wrong' | 'recovery_code_wrong',
): MockProblem {
  challenge.tries += 1;
  miss(person.email);
  const triesLeft = STAFF_CHALLENGE_TRIES - challenge.tries;
  if (triesLeft === 0) challenges.delete(token);
  return new MockProblem(401, code, undefined, { triesLeft });
}

function signedIn(token: string, person: TeamRow): AuthSession {
  challenges.delete(token);
  person.lastSignedInAt = new Date().toISOString();
  recordAudit({
    action: 'staff.signed_in',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return startSignIn(person);
}

export function finishSignIn(input: StaffTwoStepInput): AuthSession {
  const [challenge, person] = openChallenge(input.challenge, 'code');
  if (input.method === 'code') {
    if (input.code !== MOCK_TWO_STEP_CODE) {
      throw wrongCode(input.challenge, challenge, person, 'two_step_code_wrong');
    }
    return signedIn(input.challenge, person);
  }
  // The schema made it upper case without dashes, the form the codes are kept in
  const index = person.recoveryCodes.indexOf(input.code);
  if (index === -1) throw wrongCode(input.challenge, challenge, person, 'recovery_code_wrong');
  // Used once: it is gone from the list, so the next try with it is wrong
  person.recoveryCodes.splice(index, 1);
  recordAudit({
    action: 'staff.recovery_code_used',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return signedIn(input.challenge, person);
}

export function setUpTwoStep(input: StaffTwoStepSetupInput): StaffTwoStepSetupResult {
  const [challenge, person] = openChallenge(input.challenge, 'setup');
  if (input.code !== MOCK_TWO_STEP_CODE) {
    throw wrongCode(input.challenge, challenge, person, 'two_step_code_wrong');
  }
  person.twoStep = 'on';
  person.recoveryCodes = MOCK_NEW_RECOVERY_CODES.map((code) => code.replaceAll('-', ''));
  person.version += 1;
  recordAudit({
    action: 'staff.two_step_enabled',
    entityType: 'staff',
    entityId: person.userId,
    actor: person,
  });
  return {
    session: signedIn(input.challenge, person),
    recoveryCodes: [...MOCK_NEW_RECOVERY_CODES],
  };
}

// ---------------------------------------------------------------------------------------------
// The team page (staff-team.service.ts)

function toMember(person: TeamRow): StaffMember {
  return {
    userId: person.userId,
    email: person.email,
    fullName: person.fullName,
    role: person.role,
    twoStep: person.twoStep,
    recoveryCodesLeft: person.recoveryCodes.length,
    lastSignedInAt: person.lastSignedInAt,
    addedAt: person.addedAt,
    version: person.version,
  };
}

export function listTeam(): StaffMember[] {
  return [...team].sort((a, b) => a.addedAt.localeCompare(b.addedAt)).map(toMember);
}

// The person a change names, after the API's checks in its order: not oneself, on the team, and
// not changed by someone else since the list loaded
function target(actor: TeamRow, userId: string, version: number): TeamRow {
  if (userId === actor.userId) throw new MockProblem(409, 'staff_self');
  const person = findStaff(userId);
  if (person === undefined) throw new MockProblem(404, 'staff_not_found');
  if (person.version !== version) throw new MockProblem(409, 'version_conflict');
  return person;
}

// The last super admin can't go. The person asking is a super admin themself, so from the
// console this holds by itself; it is here for the same rule as the API (decision 46)
function keepASuperAdmin(person: TeamRow, nextRole: TeamRow['role'] | null): void {
  if (person.role !== 'super_admin' || nextRole === 'super_admin') return;
  const others = team.filter((member) => member.role === 'super_admin' && member !== person);
  if (others.length === 0) throw new MockProblem(409, 'staff_last_super_admin');
}

export function changeRole(
  actor: TeamRow,
  userId: string,
  input: ChangeStaffRoleInput,
): StaffMember {
  const person = target(actor, userId, input.version);
  // The same role is no change: no new version and no audit row, as in the API
  if (person.role === input.role) return toMember(person);
  keepASuperAdmin(person, input.role);
  const before = person.role;
  person.role = input.role;
  person.version += 1;
  recordAudit({
    action: 'staff.role_changed',
    entityType: 'staff',
    entityId: userId,
    actor,
    changes: auditDiff({ role: before }, { role: input.role }),
  });
  return toMember(person);
}

export function resetTwoStep(actor: TeamRow, userId: string, version: number): StaffMember {
  const person = target(actor, userId, version);
  person.twoStep = 'not_set_up';
  person.recoveryCodes = [];
  person.version += 1;
  recordAudit({ action: 'staff.two_step_reset', entityType: 'staff', entityId: userId, actor });
  return toMember(person);
}

export function removeStaff(actor: TeamRow, userId: string, version: number): void {
  const person = target(actor, userId, version);
  keepASuperAdmin(person, null);
  team.splice(team.indexOf(person), 1);
  recordAudit({
    action: 'staff.removed',
    entityType: 'staff',
    entityId: userId,
    actor,
    changes: auditDiff({ role: person.role }, { role: null }),
  });
}

// ---------------------------------------------------------------------------------------------
// The team's history: each person put on the team by the command, the app set up at their first
// sign-in, then a sign-in on most working days of the last month. More than one page of the audit
// log (50 rows), so its paging can be seen

const DAY = 86_400_000;

function daysAgo(days: number, hour: number): string {
  const day = new Date(Date.now() - days * DAY);
  day.setUTCHours(hour, (days * 7) % 60, 0, 0);
  return day.toISOString();
}

// How many days of the last month each person signed in on (Sabbir: none yet)
const SIGN_IN_DAYS: Record<string, number> = {
  'nusrat@omnivosoft.com': 24,
  'tanvir@omnivosoft.com': 18,
  'rafiq@omnivosoft.com': 12,
  'mitu@omnivosoft.com': 8,
};

for (const person of team) {
  recordAudit({
    action: 'staff.added',
    entityType: 'staff',
    entityId: person.userId,
    actor: null,
    changes: auditCreated({ role: person.role }),
    at: person.addedAt,
  });
  if (person.twoStep === 'on') {
    recordAudit({
      action: 'staff.two_step_enabled',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      at: new Date(Date.parse(person.addedAt) + 3_600_000).toISOString(),
    });
  }
  const days = SIGN_IN_DAYS[person.email] ?? 0;
  for (let day = 1; day <= days; day += 1) {
    recordAudit({
      action: 'staff.signed_in',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      // Every person's days spread over the month, so the log mixes them as a real one would
      at: daysAgo(Math.round((day * 30) / days), 3 + (day % 6)),
    });
  }
}

// A person with fewer codes than ten used some: the log says so, as it would
for (const person of team) {
  if (person.twoStep === 'on' && person.recoveryCodes.length < STAFF_RECOVERY_CODE_COUNT) {
    recordAudit({
      action: 'staff.recovery_code_used',
      entityType: 'staff',
      entityId: person.userId,
      actor: person,
      at: daysAgo(9, 4),
    });
  }
}
```

- **`team`** copies the fixtures, so a change in one page load never reaches them (the e2e helpers read them).
- **The token** is `mock-staff-<user id>`. `tokenUserId` reads the id; the handlers then look the person up on the
  team on every request, as `StaffGuard` reads `platform_staff`. So a person taken off the team is refused at once,
  whatever token they hold, and "no token" (401, the console refreshes) stays apart from "not on the team" (403).
- **`refresh`** is the cookie: the tab's key. A person no longer on the team, or whose two-step was reset, has no
  sign-in left, as the API deletes their refresh rows (decision 54). `sessionEnds` keeps the 12-hour end a sign-in
  started with, so the account page shows a fixed time across reloads.
- **`checkPassword`** checks the per-email limit first, as the API asks the limit before anything else. Someone not
  on the team gets the wrong password's answer (decision 2). A new sign-in replaces the person's half-done one. The
  `otpauth://` link is built like `packages/auth`'s `otpauthUri`, so the QR code holds the same kind of text.
- **`openChallenge`** treats a setup challenge sent to the code step (or the other way round) as ended, at no try, as
  the API does.
- **`wrongCode`** costs a try and counts a miss for the email. The fifth ends the challenge with `triesLeft: 0`,
  which the console reads as "back to the password" (`codeRefusal`).
- **A recovery code** is removed from the person's list when used, so the same code is wrong the next time.
- **`setUpTwoStep`** turns two-step on and hands out the ten fixed codes, formatted, as the API sends them.
- **The team page's functions** check in the API's order: not oneself, on the team, the version. A role changed to
  the same role changes nothing and writes no entry, as in the API. `keepASuperAdmin` can't be reached from the
  console (the person asking is a super admin themself), but the rule is the API's, so it is here too.
- **The seed** writes each person's history: put on the team by the command, the app set up an hour later, and a
  sign-in on most days of the last month. Those days are worked out from today, so the log always looks recent. A
  person with fewer than ten codes has a "recovery code used" entry.

```ts
import {
  addMoney,
  type AuditValue,
  compareMoney,
  type CreatePlanProductInput,
  type LocalizedText,
  MAX_PLAN_PRODUCTS,
  PLAN_CHANGE_FIELDS,
  PLAN_INTERVALS,
  PLAN_PREVIEW_MINUTES,
  type PlanChange,
  type PlanDraft,
  type PlanEntitlement,
  type PlanInterval,
  type PlanPreviewLink,
  type PlanPriceHistory,
  type PlanProduct,
  type PlanProductType,
  type PlanRelease,
  type PlanReleasePage,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  type PublishPlansInput,
  type UpdatePlanProductInput,
} from '@omnivo/contracts';

import { auditCreated, auditDiff, recordAudit } from './audit-data';
import {
  MOCK_OTHER_PUBLISHER_KEY,
  type MockStaff,
  readMockKey,
  STAFF,
  writeMockKey,
} from './fixtures';
import { MockProblem } from './mock';

// Step 23b.8: the plans, their prices and the releases in mock mode: plans.service.ts and
// plan-releases.service.ts, with the same refusals in the same order. Every list is worked out
// from these three arrays on each request, so a change shows everywhere at once, as the API's
// reads do. A reload starts again from the seed below.

type Actor = Pick<MockStaff, 'userId' | 'fullName'>;

interface MockPrice {
  id: string;
  productId: string;
  interval: PlanInterval;
  amount: string;
  createdAt: string;
  createdBy: Actor | null;
}

interface MockProduct {
  id: string;
  code: string;
  type: PlanProductType;
  name: LocalizedText;
  audience: LocalizedText;
  bullets: LocalizedText[];
  badge: LocalizedText | null;
  highlight: boolean;
  showOnWebsite: boolean;
  contactSales: boolean;
  monthPriceId: string | null;
  yearPriceId: string | null;
  entitlements: PlanEntitlement[];
  sortOrder: number | null;
  releasedAt: string | null;
  archivedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

interface MockRelease extends PlanReleaseSummary {
  snapshot: PlanSnapshot;
}

const products: MockProduct[] = [];
const prices: MockPrice[] = [];
const releases: MockRelease[] = [];

// An amount as Postgres keeps it in numeric(19,4): "1500" is stored and sent back as "1500.0000",
// the shape the console's plainAmount() and useMoney() are written for
function stored(amount: string): string {
  return addMoney(amount, '0');
}

function text(en: string, bn: string | null = null): LocalizedText {
  return { en, bn };
}

// ---------------------------------------------------------------------------------------------
// Reading

function priceRow(id: string | null): MockPrice | undefined {
  return id === null ? undefined : prices.find((price) => price.id === id);
}

// The draft's prices, month first, as the API answers them
function draftPrices(product: MockProduct) {
  return [priceRow(product.monthPriceId), priceRow(product.yearPriceId)].flatMap((price) =>
    price === undefined
      ? []
      : [
          {
            id: price.id,
            interval: price.interval,
            currency: 'BDT' as const,
            amount: price.amount,
          },
        ],
  );
}

function toProduct(product: MockProduct): PlanProduct {
  return {
    id: product.id,
    code: product.code,
    type: product.type,
    name: product.name,
    audience: product.audience,
    bullets: product.bullets,
    badge: product.badge,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: draftPrices(product),
    entitlements: product.entitlements,
    sortOrder: product.sortOrder,
    released: product.releasedAt !== null,
    archivedAt: product.archivedAt,
    version: product.version,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

function toSnapshotProduct(product: MockProduct): PlanSnapshotProduct {
  return {
    id: product.id,
    code: product.code,
    type: product.type,
    name: product.name,
    audience: product.audience,
    bullets: product.bullets,
    badge: product.badge,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: draftPrices(product),
    entitlements: product.entitlements,
  };
}

function currentProducts(): MockProduct[] {
  return products
    .filter((product) => product.archivedAt === null)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

// What Publish copies: the products not archived, in the pricing page's order
function draftSnapshot(): PlanSnapshot {
  return { format: 1, products: currentProducts().map(toSnapshotProduct) };
}

function liveRelease(): MockRelease | undefined {
  return releases.reduce<MockRelease | undefined>(
    (newest, release) =>
      newest === undefined || release.number > newest.number ? release : newest,
    undefined,
  );
}

function summaryOf(release: MockRelease): PlanReleaseSummary {
  return {
    id: release.id,
    number: release.number,
    publishedAt: release.publishedAt,
    publishedBy: release.publishedBy,
    note: release.note,
    restoredFrom: release.restoredFrom,
    products: release.products,
  };
}

function mustFind(id: string): MockProduct {
  const product = products.find((candidate) => candidate.id === id);
  if (product === undefined) throw new MockProblem(404, 'not_found');
  return product;
}

export function listProducts(view: 'current' | 'archived'): PlanProduct[] {
  if (view === 'current') return currentProducts().map(toProduct);
  return products
    .filter((product) => product.archivedAt !== null)
    .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
    .map(toProduct);
}

export function getProduct(id: string): PlanProduct {
  return toProduct(mustFind(id));
}

export function priceHistory(id: string): PlanPriceHistory {
  const product = mustFind(id);
  const liveIds = new Set(
    liveRelease()
      ?.snapshot.products.find((item) => item.id === id)
      ?.prices.map((price) => price.id) ?? [],
  );
  return {
    items: prices
      .filter((price) => price.productId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((price) => ({
        id: price.id,
        interval: price.interval,
        currency: 'BDT',
        amount: price.amount,
        createdAt: price.createdAt,
        createdBy:
          price.createdBy === null
            ? null
            : { id: price.createdBy.userId, name: price.createdBy.fullName },
        draft: price.id === product.monthPriceId || price.id === product.yearPriceId,
        live: liveIds.has(price.id),
      })),
  };
}

// ---------------------------------------------------------------------------------------------
// What Publish would change (plan-changes.ts). The API compares field by field because a jsonb
// snapshot comes back with its keys in another order; here every object is built by the same few
// functions, so their JSON text can be compared as it is. Prices are compared by amount, as there

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function amountOf(product: PlanSnapshotProduct | undefined, interval: PlanInterval) {
  return product?.prices.find((price) => price.interval === interval)?.amount ?? null;
}

function priceChanges(
  live: PlanSnapshotProduct | undefined,
  draft: PlanSnapshotProduct | undefined,
): PlanChange['prices'] {
  return PLAN_INTERVALS.flatMap((interval) => {
    const from = amountOf(live, interval);
    const to = amountOf(draft, interval);
    const unchanged = from === null || to === null ? from === to : compareMoney(from, to) === 0;
    return unchanged ? [] : [{ interval, from, to }];
  });
}

function planChanges(live: PlanSnapshot | null, draft: PlanSnapshot): PlanChange[] {
  const liveProducts = live?.products ?? [];
  const draftIds = new Set(draft.products.map((product) => product.id));
  const inBoth = liveProducts.filter((product) => draftIds.has(product.id)).map((p) => p.id);
  // A place counts as moved only among the products on both sides (plan-changes.ts)
  const draftOrder = draft.products.filter((product) => inBoth.includes(product.id));

  const changes: PlanChange[] = [];
  for (const product of draft.products) {
    const before = liveProducts.find((candidate) => candidate.id === product.id);
    const base = { productId: product.id, code: product.code, name: product.name.en };
    if (before === undefined) {
      changes.push({
        ...base,
        kind: 'added',
        fields: [],
        prices: priceChanges(undefined, product),
      });
      continue;
    }
    const priceDiff = priceChanges(before, product);
    const moved = inBoth.indexOf(product.id) !== draftOrder.indexOf(product);
    // In the contract's order, as the API lists them
    const fields = PLAN_CHANGE_FIELDS.filter((field) => {
      if (field === 'prices') return priceDiff.length > 0;
      if (field === 'order') return moved;
      return !same(before[field], product[field]);
    });
    if (fields.length > 0) changes.push({ ...base, kind: 'changed', fields, prices: priceDiff });
  }
  for (const product of liveProducts) {
    if (draftIds.has(product.id)) continue;
    changes.push({
      productId: product.id,
      code: product.code,
      name: product.name.en,
      kind: 'removed',
      fields: [],
      prices: priceChanges(product, undefined),
    });
  }
  return changes;
}

export function draft(): PlanDraft {
  const live = liveRelease();
  const snapshot = draftSnapshot();
  return {
    live: live === undefined ? null : summaryOf(live),
    snapshot,
    changes: planChanges(live?.snapshot ?? null, snapshot),
  };
}

// ---------------------------------------------------------------------------------------------
// The audit log's values (plans.service.ts → snapshot())

function auditSnapshot(product: MockProduct): Record<string, AuditValue> {
  return {
    code: product.code,
    type: product.type,
    name: product.name.en,
    nameBn: product.name.bn,
    audience: product.audience.en,
    audienceBn: product.audience.bn,
    bullets: product.bullets.map((line) => `${line.en} / ${line.bn ?? ''}`).join('\n'),
    badge: product.badge?.en ?? null,
    badgeBn: product.badge?.bn ?? null,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    monthPrice: priceRow(product.monthPriceId)?.amount ?? null,
    yearPrice: priceRow(product.yearPriceId)?.amount ?? null,
    entitlements: product.entitlements
      .map(({ key, limit }) => (limit === null ? key : `${key}=${String(limit)}`))
      .join(', '),
  };
}

// ---------------------------------------------------------------------------------------------
// Writing

type PlanFields = Omit<CreatePlanProductInput, 'type'>;

function codeTaken(): MockProblem {
  return new MockProblem(409, 'plan_code_taken', { code: ['plan_code_taken'] });
}

// A box per interval: empty = no price, the same amount = the same row, anything else = a new
// row. An old row is never changed (decision 4)
function pricePointers(
  product: MockProduct,
  input: PlanFields['prices'],
  actor: Actor,
  at: string,
) {
  const pointer = (interval: PlanInterval): string | null => {
    const amount = input[interval];
    if (amount === null) return null;
    const now = priceRow(interval === 'month' ? product.monthPriceId : product.yearPriceId);
    if (now !== undefined && compareMoney(now.amount, amount) === 0) return now.id;
    const row: MockPrice = {
      id: crypto.randomUUID(),
      productId: product.id,
      interval,
      amount: stored(amount),
      createdAt: at,
      createdBy: actor,
    };
    prices.push(row);
    return row.id;
  };
  product.monthPriceId = pointer('month');
  product.yearPriceId = pointer('year');
}

function applyFields(product: MockProduct, input: PlanFields, actor: Actor, at: string): void {
  product.code = input.code;
  product.name = text(input.name.en, input.name.bn);
  product.audience = text(input.audience.en, input.audience.bn);
  product.bullets = input.bullets.map((line) => text(line.en, line.bn));
  product.badge = input.badge === null ? null : text(input.badge.en, input.badge.bn);
  product.highlight = input.highlight;
  product.showOnWebsite = input.showOnWebsite;
  product.contactSales = input.contactSales;
  product.entitlements = input.entitlements.map(({ key, limit }) => ({ key, limit }));
  pricePointers(product, input.prices, actor, at);
  product.updatedAt = at;
}

function lastPlace(): number {
  return currentProducts().reduce((last, product) => Math.max(last, product.sortOrder ?? 0), 0);
}

export function createProduct(input: CreatePlanProductInput, actor: Actor): PlanProduct {
  // Archived ones count too, and their codes stay taken: an old link must never reach a new product
  if (products.length >= MAX_PLAN_PRODUCTS) throw new MockProblem(409, 'plan_too_many');
  if (products.some((product) => product.code === input.code)) throw codeTaken();
  const at = new Date().toISOString();
  const product: MockProduct = {
    id: crypto.randomUUID(),
    code: input.code,
    type: input.type,
    name: text(''),
    audience: text(''),
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    monthPriceId: null,
    yearPriceId: null,
    entitlements: [],
    sortOrder: lastPlace() + 1,
    releasedAt: null,
    archivedAt: null,
    version: 1,
    createdAt: at,
    updatedAt: at,
  };
  applyFields(product, input, actor, at);
  products.push(product);
  recordAudit({
    action: 'plan.created',
    entityType: 'plan',
    entityId: product.id,
    actor,
    changes: auditCreated(auditSnapshot(product)),
  });
  return toProduct(product);
}

// The row a change names, after the version check: someone saved it after this form opened
function locked(id: string, version: number): MockProduct {
  const product = mustFind(id);
  if (product.version !== version) throw new MockProblem(409, 'version_conflict');
  return product;
}

export function updateProduct(
  id: string,
  input: UpdatePlanProductInput,
  actor: Actor,
): PlanProduct {
  const product = locked(id, input.version);
  if (product.archivedAt !== null) throw new MockProblem(409, 'plan_archived');
  if (product.releasedAt !== null && product.code !== input.code) {
    throw new MockProblem(409, 'plan_code_locked', { code: ['plan_code_locked'] });
  }
  if (products.some((other) => other !== product && other.code === input.code)) throw codeTaken();
  const before = auditSnapshot(product);
  applyFields(product, input, actor, new Date().toISOString());
  product.version += 1;
  recordAudit({
    action: 'plan.updated',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: auditDiff(before, auditSnapshot(product)),
  });
  return toProduct(product);
}

// One place up or down: it swaps with its neighbour. Only the moved product's version goes up, as
// in the API: a neighbour's open form still saves
export function moveProduct(
  id: string,
  input: { direction: 'up' | 'down'; version: number },
  actor: Actor,
): PlanProduct[] {
  const product = locked(id, input.version);
  if (product.archivedAt !== null || product.sortOrder === null) {
    throw new MockProblem(409, 'plan_archived');
  }
  const current = currentProducts();
  const neighbour = current[current.indexOf(product) + (input.direction === 'up' ? -1 : 1)];
  if (neighbour?.sortOrder == null) throw new MockProblem(409, 'plan_move_edge');
  const from = product.sortOrder;
  product.sortOrder = neighbour.sortOrder;
  neighbour.sortOrder = from;
  product.version += 1;
  product.updatedAt = new Date().toISOString();
  recordAudit({
    action: 'plan.moved',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from, to: product.sortOrder } },
  });
  return currentProducts().map(toProduct);
}

export function archiveProduct(id: string, version: number, actor: Actor): PlanProduct {
  const product = locked(id, version);
  if (product.archivedAt !== null || product.sortOrder === null) {
    throw new MockProblem(409, 'plan_archived');
  }
  const from = product.sortOrder;
  // The ones after it move up one, so the places stay 1, 2, 3… with no gap
  for (const other of currentProducts()) {
    if ((other.sortOrder ?? 0) > from) other.sortOrder = (other.sortOrder ?? 0) - 1;
  }
  const at = new Date().toISOString();
  product.archivedAt = at;
  product.sortOrder = null;
  product.version += 1;
  product.updatedAt = at;
  recordAudit({
    action: 'plan.archived',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from, to: null } },
  });
  return toProduct(product);
}

export function restoreProduct(id: string, version: number, actor: Actor): PlanProduct {
  const product = locked(id, version);
  if (product.archivedAt === null) throw new MockProblem(409, 'plan_not_archived');
  const place = lastPlace() + 1;
  product.archivedAt = null;
  product.sortOrder = place;
  product.version += 1;
  product.updatedAt = new Date().toISOString();
  recordAudit({
    action: 'plan.restored',
    entityType: 'plan',
    entityId: id,
    actor,
    changes: { sortOrder: { from: null, to: place } },
  });
  return toProduct(product);
}

// ---------------------------------------------------------------------------------------------
// Releases

export function listReleases(limit: number, cursor: string | undefined): PlanReleasePage {
  const sorted = [...releases].sort((a, b) => b.number - a.number);
  const start = cursor === undefined ? 0 : Number(cursor);
  const end = start + limit;
  return {
    items: sorted.slice(start, end).map(summaryOf),
    nextCursor: end < sorted.length ? String(end) : null,
  };
}

export function getRelease(id: string): PlanRelease {
  const release = releases.find((candidate) => candidate.id === id);
  if (release === undefined) throw new MockProblem(404, 'not_found');
  return { ...summaryOf(release), snapshot: release.snapshot };
}

function addRelease(
  snapshot: PlanSnapshot,
  input: PublishPlansInput,
  restoredFrom: number | null,
  actor: Actor,
  at: string,
): MockRelease {
  const release: MockRelease = {
    id: crypto.randomUUID(),
    number: (liveRelease()?.number ?? 0) + 1,
    publishedAt: at,
    publishedBy: { id: actor.userId, name: actor.fullName },
    note: input.note,
    restoredFrom,
    products: snapshot.products.length,
    snapshot,
  };
  releases.push(release);
  return release;
}

// The release the person saw is still the one on the website (plan-releases.service.ts)
function checkBasedOn(basedOn: number | null): void {
  if ((liveRelease()?.number ?? null) !== basedOn) {
    throw new MockProblem(409, 'plan_release_conflict');
  }
}

function publishDraft(input: PublishPlansInput, actor: Actor): PlanReleaseSummary {
  checkBasedOn(input.basedOn);
  const snapshot = draftSnapshot();
  if (planChanges(liveRelease()?.snapshot ?? null, snapshot).length === 0) {
    throw new MockProblem(409, 'plan_release_unchanged');
  }
  const at = new Date().toISOString();
  const release = addRelease(snapshot, input, null, actor, at);
  // From now on these products' codes are fixed; released_at keeps the first day
  for (const item of snapshot.products) {
    const product = products.find((candidate) => candidate.id === item.id);
    if (product !== undefined) product.releasedAt ??= at;
  }
  recordAudit({
    action: 'plan_release.published',
    entityType: 'plan_release',
    entityId: release.id,
    actor,
    changes: auditCreated({
      number: release.number,
      products: release.products,
      note: release.note,
    }),
  });
  return summaryOf(release);
}

export function publish(input: PublishPlansInput, actor: Actor): PlanReleaseSummary {
  // A test asked for someone else to publish first (fixtures.ts): Tanvir, at his desk, publishes
  // the draft a moment before this request arrives. Once, so the next try is a normal one
  if (readMockKey(MOCK_OTHER_PUBLISHER_KEY) !== null) {
    writeMockKey(MOCK_OTHER_PUBLISHER_KEY, null);
    const other = STAFF.find((person) => person.role === 'catalog_manager');
    if (other !== undefined)
      publishDraft({ note: null, basedOn: liveRelease()?.number ?? null }, other);
  }
  return publishDraft(input, actor);
}

export function restoreRelease(
  id: string,
  input: PublishPlansInput,
  actor: Actor,
): PlanReleaseSummary {
  const target = releases.find((candidate) => candidate.id === id);
  if (target === undefined) throw new MockProblem(404, 'not_found');
  checkBasedOn(input.basedOn);
  const live = liveRelease();
  if (live !== undefined && planChanges(live.snapshot, target.snapshot).length === 0) {
    throw new MockProblem(409, 'plan_release_unchanged');
  }
  const release = addRelease(
    target.snapshot,
    input,
    target.number,
    actor,
    new Date().toISOString(),
  );
  recordAudit({
    action: 'plan_release.restored',
    entityType: 'plan_release',
    entityId: release.id,
    actor,
    changes: auditCreated({
      number: release.number,
      restoredFrom: target.number,
      products: release.products,
      note: release.note,
    }),
  });
  return summaryOf(release);
}

// Only reached once the console has the website's address (VITE_WEBSITE_URL, step 23c)
export function previewLink(actor: Actor): PlanPreviewLink {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + PLAN_PREVIEW_MINUTES * 60_000).toISOString();
  recordAudit({
    action: 'plan_preview.created',
    entityType: 'plan_preview',
    entityId: id,
    actor,
    changes: auditCreated({ expiresAt }),
  });
  return { token: `mock-preview-${crypto.randomUUID()}`, expiresAt };
}

// ---------------------------------------------------------------------------------------------
// The seed: what Omnivo sold up to today. Release 1 put the first plans on the website; release 2
// took Basic off. Since then Tanvir raised Growth's prices and added Payroll, which nobody has
// published yet: so Publish has two changes to show, and Plans says the draft differs

const [nusrat, tanvir] = STAFF;
if (nusrat === undefined || tanvir === undefined) throw new Error('The mock team is too short');

export const PLAN_IDS = {
  free: 'ac70eb2d-949d-4c0b-8a51-d74250af3ae4',
  basic: 'd7841564-26e4-4163-896c-ca4b196509f1',
  starter: '1a948b79-2eb6-4c11-8634-6c703eafe4b1',
  growth: '06fe7a17-aa99-4243-81e0-13e353101512',
  enterprise: '24ff41af-18cf-4cb9-9ec5-e2827e72f7b8',
  payroll: '4c51acf0-9930-431c-9e25-85c5877761d5',
  extraUsers: 'c68a2e27-bb72-4348-8a45-7e09224ae38b',
} as const;

interface SeedProduct {
  id: string;
  code: string;
  type: PlanProductType;
  name: LocalizedText;
  audience: LocalizedText;
  bullets: LocalizedText[];
  badge?: LocalizedText;
  highlight?: boolean;
  showOnWebsite?: boolean;
  contactSales?: boolean;
  entitlements: PlanEntitlement[];
  // Oldest first: the last one of each interval is the draft's
  prices: { interval: PlanInterval; amount: string; at: string }[];
  createdAt: string;
  createdBy: Actor;
  archivedAt?: string;
}

const RELEASE_1_AT = '2026-10-05T05:00:00.000Z';
const RELEASE_2_AT = '2026-11-02T06:30:00.000Z';

const SEED: SeedProduct[] = [
  {
    id: PLAN_IDS.free,
    code: 'free',
    type: 'plan',
    name: text('Free', 'ফ্রি'),
    audience: text('For a shop that is just starting', 'সবে শুরু করা দোকানের জন্য'),
    bullets: [
      text('Up to 2 users', '২ জন পর্যন্ত ব্যবহারকারী'),
      text('100 invoices a month', 'মাসে ১০০টি ইনভয়েস'),
    ],
    entitlements: [
      { key: 'limit.users', limit: 2 },
      { key: 'limit.branches', limit: 1 },
      { key: 'limit.invoices_per_month', limit: 100 },
    ],
    prices: [{ interval: 'month', amount: '0', at: '2026-10-01T04:00:00.000Z' }],
    createdAt: '2026-10-01T04:00:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.basic,
    code: 'basic',
    type: 'plan',
    name: text('Basic'),
    audience: text('For a small trader'),
    bullets: [text('Up to 3 users')],
    entitlements: [
      { key: 'limit.users', limit: 3 },
      { key: 'limit.branches', limit: 1 },
    ],
    prices: [{ interval: 'month', amount: '500', at: '2026-10-01T04:10:00.000Z' }],
    createdAt: '2026-10-01T04:10:00.000Z',
    createdBy: nusrat,
    archivedAt: '2026-10-28T08:00:00.000Z',
  },
  {
    id: PLAN_IDS.starter,
    code: 'starter',
    type: 'plan',
    name: text('Starter', 'স্টার্টার'),
    audience: text('For a shop or a small trader', 'দোকান বা ছোট ব্যবসায়ীর জন্য'),
    bullets: [
      text('Up to 5 users', '৫ জন পর্যন্ত ব্যবহারকারী'),
      text('Purchase and stock', 'ক্রয় আর স্টক'),
      text('One POS register', 'একটি POS কাউন্টার'),
    ],
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'limit.users', limit: 5 },
      { key: 'limit.branches', limit: 1 },
      { key: 'limit.pos_registers', limit: 1 },
    ],
    prices: [
      { interval: 'month', amount: '900', at: '2026-10-01T04:20:00.000Z' },
      { interval: 'year', amount: '9000', at: '2026-10-01T04:20:00.000Z' },
    ],
    createdAt: '2026-10-01T04:20:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.growth,
    code: 'growth',
    type: 'plan',
    name: text('Growth', 'গ্রোথ'),
    audience: text(
      'For a growing distributor with depots',
      'ডিপো আছে এমন বাড়তে থাকা ডিস্ট্রিবিউটরের জন্য',
    ),
    bullets: [
      text('Up to 15 users', '১৫ জন পর্যন্ত ব্যবহারকারী'),
      text('3 branches and depots', '৩টি শাখা আর ডিপো'),
      text('Online shop', 'অনলাইন শপ'),
      text('Approvals and reports by email', 'অনুমোদন আর ইমেইলে রিপোর্ট'),
    ],
    badge: text('Most popular', 'সবচেয়ে জনপ্রিয়'),
    highlight: true,
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'feature.pos', limit: null },
      { key: 'feature.approvals', limit: null },
      { key: 'feature.storefront', limit: null },
      { key: 'feature.scheduled_reports', limit: null },
      { key: 'limit.users', limit: 15 },
      { key: 'limit.branches', limit: 3 },
      { key: 'limit.pos_registers', limit: 3 },
    ],
    prices: [
      { interval: 'month', amount: '1500', at: '2026-10-01T04:30:00.000Z' },
      { interval: 'year', amount: '15000', at: '2026-10-01T04:30:00.000Z' },
      { interval: 'month', amount: '1800', at: '2026-11-20T09:00:00.000Z' },
      { interval: 'year', amount: '18000', at: '2026-11-20T09:00:00.000Z' },
    ],
    createdAt: '2026-10-01T04:30:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.enterprise,
    code: 'enterprise',
    type: 'plan',
    name: text('Enterprise', 'এন্টারপ্রাইজ'),
    audience: text(
      'For garments, pharma and manufacturing groups',
      'গার্মেন্টস, ফার্মা আর ম্যানুফ্যাকচারিং গ্রুপের জন্য',
    ),
    bullets: [
      text('Users and branches without a limit', 'সীমাহীন ব্যবহারকারী আর শাখা'),
      text('Help moving from another system', 'অন্য সিস্টেম থেকে আসতে সাহায্য'),
    ],
    contactSales: true,
    entitlements: [
      { key: 'feature.purchase', limit: null },
      { key: 'feature.pos', limit: null },
      { key: 'feature.approvals', limit: null },
      { key: 'feature.storefront', limit: null },
      { key: 'feature.scheduled_reports', limit: null },
      { key: 'limit.users', limit: null },
      { key: 'limit.branches', limit: null },
      { key: 'limit.pos_registers', limit: null },
      { key: 'limit.invoices_per_month', limit: null },
    ],
    prices: [],
    createdAt: '2026-10-01T04:40:00.000Z',
    createdBy: nusrat,
  },
  {
    id: PLAN_IDS.extraUsers,
    code: 'extra_users_5',
    type: 'addon',
    name: text('5 more users', 'আরও ৫ জন ব্যবহারকারী'),
    audience: text('For a plan that needs more people', 'যে plan-এ আরও লোক লাগে'),
    bullets: [text('5 more users on any paid plan', 'যেকোনো paid plan-এ আরও ৫ জন')],
    entitlements: [{ key: 'limit.users', limit: 5 }],
    prices: [{ interval: 'month', amount: '300', at: '2026-10-02T05:00:00.000Z' }],
    createdAt: '2026-10-02T05:00:00.000Z',
    createdBy: tanvir,
  },
  {
    id: PLAN_IDS.payroll,
    code: 'payroll',
    type: 'module',
    name: text('Payroll', 'পে-রোল'),
    audience: text('Salaries, attendance and payslips', 'বেতন, হাজিরা আর পে-স্লিপ'),
    bullets: [text('Payslips by email', 'ইমেইলে পে-স্লিপ')],
    entitlements: [],
    prices: [{ interval: 'month', amount: '500', at: '2026-11-24T07:00:00.000Z' }],
    createdAt: '2026-11-24T07:00:00.000Z',
    createdBy: tanvir,
  },
];

// The pricing page's order: Free, Starter, Growth, Enterprise, then the add-on and the module
const ORDER: string[] = [
  PLAN_IDS.free,
  PLAN_IDS.starter,
  PLAN_IDS.growth,
  PLAN_IDS.enterprise,
  PLAN_IDS.extraUsers,
  PLAN_IDS.payroll,
];

for (const seed of SEED) {
  const rows = seed.prices.map((price): MockPrice => ({
    id: crypto.randomUUID(),
    productId: seed.id,
    interval: price.interval,
    amount: stored(price.amount),
    createdAt: price.at,
    // A price typed later is Tanvir's: he looks after the prices
    createdBy: price.at === seed.createdAt ? seed.createdBy : tanvir,
  }));
  prices.push(...rows);
  const last = (interval: PlanInterval) => rows.filter((row) => row.interval === interval).at(-1);
  const updatedAt = [seed.createdAt, seed.archivedAt ?? '', ...rows.map((row) => row.createdAt)]
    .sort()
    .at(-1);
  products.push({
    id: seed.id,
    code: seed.code,
    type: seed.type,
    name: seed.name,
    audience: seed.audience,
    bullets: seed.bullets,
    badge: seed.badge ?? null,
    highlight: seed.highlight ?? false,
    showOnWebsite: seed.showOnWebsite ?? true,
    contactSales: seed.contactSales ?? false,
    monthPriceId: last('month')?.id ?? null,
    yearPriceId: last('year')?.id ?? null,
    entitlements: seed.entitlements,
    sortOrder: seed.archivedAt === undefined ? ORDER.indexOf(seed.id) + 1 : null,
    releasedAt: seed.id === PLAN_IDS.payroll ? null : RELEASE_1_AT,
    archivedAt: seed.archivedAt ?? null,
    // One more for each save since it was made: a later price, an archive
    version:
      1 +
      (rows.some((row) => row.createdAt !== seed.createdAt) ? 1 : 0) +
      (seed.archivedAt === undefined ? 0 : 1),
    createdAt: seed.createdAt,
    updatedAt: updatedAt ?? seed.createdAt,
  });
}

// A product as a release had it on a day: its fields as they are now (nothing but Growth's prices
// changed since), with the prices it had then
function asOf(id: string, at: string): PlanSnapshotProduct {
  const product = mustFind(id);
  const then = (interval: PlanInterval) =>
    prices
      .filter(
        (price) => price.productId === id && price.interval === interval && price.createdAt <= at,
      )
      .at(-1);
  return {
    ...toSnapshotProduct(product),
    prices: [then('month'), then('year')].flatMap((price) =>
      price === undefined
        ? []
        : [
            {
              id: price.id,
              interval: price.interval,
              currency: 'BDT' as const,
              amount: price.amount,
            },
          ],
    ),
  };
}

const SEED_RELEASES = [
  {
    id: 'c241fd0e-370b-4909-8798-fcb474a013e9',
    at: RELEASE_1_AT,
    by: nusrat,
    note: 'The first plans on the website',
    ids: [
      PLAN_IDS.free,
      PLAN_IDS.basic,
      PLAN_IDS.starter,
      PLAN_IDS.growth,
      PLAN_IDS.enterprise,
      PLAN_IDS.extraUsers,
    ],
  },
  {
    id: '5895ceef-b5a6-4764-a2bd-0282eafcf8eb',
    at: RELEASE_2_AT,
    by: tanvir,
    note: 'Basic leaves the pricing page',
    ids: [
      PLAN_IDS.free,
      PLAN_IDS.starter,
      PLAN_IDS.growth,
      PLAN_IDS.enterprise,
      PLAN_IDS.extraUsers,
    ],
  },
];

SEED_RELEASES.forEach((seed, index) => {
  const snapshot: PlanSnapshot = { format: 1, products: seed.ids.map((id) => asOf(id, seed.at)) };
  releases.push({
    id: seed.id,
    number: index + 1,
    publishedAt: seed.at,
    publishedBy: { id: seed.by.userId, name: seed.by.fullName },
    note: seed.note,
    restoredFrom: null,
    products: snapshot.products.length,
    snapshot,
  });
  recordAudit({
    action: 'plan_release.published',
    entityType: 'plan_release',
    entityId: seed.id,
    actor: seed.by,
    changes: auditCreated({
      number: index + 1,
      products: snapshot.products.length,
      note: seed.note,
    }),
    at: seed.at,
  });
});

for (const product of products) {
  const seed = SEED.find((candidate) => candidate.id === product.id);
  if (seed === undefined) continue;
  recordAudit({
    action: 'plan.created',
    entityType: 'plan',
    entityId: product.id,
    actor: seed.createdBy,
    changes: auditCreated({ code: product.code, type: product.type, name: product.name.en }),
    at: seed.createdAt,
  });
}

recordAudit({
  action: 'plan.archived',
  entityType: 'plan',
  entityId: PLAN_IDS.basic,
  actor: nusrat,
  changes: { sortOrder: { from: 2, to: null } },
  at: '2026-10-28T08:00:00.000Z',
});

recordAudit({
  action: 'plan.updated',
  entityType: 'plan',
  entityId: PLAN_IDS.growth,
  actor: tanvir,
  changes: {
    monthPrice: { from: '1500.0000', to: '1800.0000' },
    yearPrice: { from: '15000.0000', to: '18000.0000' },
  },
  at: '2026-11-20T09:00:00.000Z',
});
```

- **Three arrays** (products, price rows, releases), and every answer is worked out from them on each request. A
  change then shows everywhere at once (the list, the product, its price history, the draft), as the API's reads do.
- **`stored()`** gives an amount four decimals, "1500.0000", as Postgres keeps `numeric(19,4)`. The console's
  `plainAmount()` and `useMoney()` are written for that shape; a mock that sent "1500" would hide a bug there.
- **`planChanges`** is decision 85. The fields come in `PLAN_CHANGE_FIELDS` order, as the API lists them. A place
  counts as moved only among the products on both sides, the same rule as `plan-changes.ts`, so a new product at the
  end does not mark every other card "moved".
- **`auditSnapshot`** is the API's `snapshot()`, so a changed product's entry shows the same fields.
- **`pricePointers`**: an empty box is no price, the same amount is the same row, anything else is a new row. An old row
  is never changed (decision 4), so the price history keeps it.
- **The refusals** come in the API's order: the version, archived, a locked code, a taken code (archived ones
  count). `plan_code_taken` and `plan_code_locked` name the `code` box, so the console shows them under it.
- **`moveProduct`** swaps the two places and raises only the moved product's version, as the API does.
- **`archiveProduct`** closes the gap: the products after it move up one place.
- **`publish`** first checks the test option (decision 84): Tanvir publishes the draft, then this request's `basedOn`
  is old and the clash is refused. The key is removed first, so the next try is a normal one.
- **`publishDraft`** sets `releasedAt` only where it is empty (`??=`): the first day a release had the product stays,
  as 0091's guard keeps it.
- **`previewLink`** is answered only once the console has the website's address (step 23c). It is here so a mock run
  with `VITE_WEBSITE_URL` set does not log an unhandled request.
- **The seed** is what Omnivo sold until today. Release 1 put the first plans on the website; release 2 took Basic off.
  Since then Tanvir raised Growth's prices and added Payroll, which nobody has published: Publish has two changes, and
  Plans says the draft differs. `asOf` gives each release the prices of its day (Growth at ৳1,500), and the audit
  entries match the seed (Growth's price change, Basic archived, both releases).

```ts
import {
  adminPlanReleaseRoutes,
  adminPlanRoutes,
  platformAuditRoutes,
  type RouteDef,
  staffAuthRoutes,
  staffMeRoutes,
  staffRoleCan,
  staffTeamRoutes,
} from '@omnivo/contracts';
import type { HttpHandler, PathParams } from 'msw';

import { listAudit } from './audit-data';
import { MOCK_SIGNED_IN_KEY, readMockKey } from './fixtures';
import { mock, MockProblem, problem, readBody, readQuery, reply } from './mock';
import {
  archiveProduct,
  createProduct,
  draft,
  getProduct,
  getRelease,
  listProducts,
  listReleases,
  moveProduct,
  previewLink,
  priceHistory,
  publish,
  restoreProduct,
  restoreRelease,
  updateProduct,
} from './plan-data';
import {
  changeRole,
  checkPassword,
  findStaff,
  finishSignIn,
  listTeam,
  meOf,
  refresh,
  removeStaff,
  resetTwoStep,
  setUpTwoStep,
  signOut,
  tokenUserId,
} from './staff-data';

// Step 23b.8: every route the console calls, answered from the mock's data (`pnpm dev:mock` and the
// e2e tests). A route missing here is an error in the console's log (main.tsx), so a new page's
// first request says so plainly.

type Staff = NonNullable<ReturnType<typeof findStaff>>;

// A data function's refusal (MockProblem) as the API's problem. Anything else is a bug in the mock,
// and MSW answers it with a 500
async function answer(work: () => Response | Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof MockProblem)) throw error;
    return problem(error.status, error.code, error.fieldErrors, error.params);
  }
}

// A staff route: the token's person, read on every request and looked up on the team, then the
// route's own permission from the contract, as StaffGuard checks them. No token (or one this mock
// did not make) is 401, so the console refreshes; a person taken off the team is 403 staff_only
function staffRoute(
  route: RouteDef,
  resolve: (input: {
    request: Request;
    params: PathParams;
    actor: Staff;
  }) => Response | Promise<Response>,
): HttpHandler {
  return mock(route, ({ request, params }) =>
    answer(() => {
      const userId = tokenUserId(request.headers.get('authorization'));
      if (userId === null) return problem(401, 'staff_only');
      const actor = findStaff(userId);
      if (actor === undefined) return problem(403, 'staff_only');
      if (
        route.auth === 'staff' &&
        route.staffPermission !== null &&
        !staffRoleCan(actor.role, route.staffPermission)
      ) {
        return problem(403, 'staff_permission_missing', undefined, {
          permission: route.staffPermission,
        });
      }
      return resolve({ request, params, actor });
    }),
  );
}

export const handlers: HttpHandler[] = [
  // -------------------------------------------------------------------------------------------
  // Sign-in (public)

  mock(staffAuthRoutes.signIn, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.signIn.body, request);
      return reply(staffAuthRoutes.signIn, checkPassword(body));
    }),
  ),
  mock(staffAuthRoutes.twoStep, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.twoStep.body, request);
      return reply(staffAuthRoutes.twoStep, finishSignIn(body));
    }),
  ),
  mock(staffAuthRoutes.setUpTwoStep, ({ request }) =>
    answer(async () => {
      const body = await readBody(staffAuthRoutes.setUpTwoStep.body, request);
      return reply(staffAuthRoutes.setUpTwoStep, setUpTwoStep(body));
    }),
  ),
  // The tab's key stands for the httpOnly cookie (fixtures.ts → MOCK_SIGNED_IN_KEY)
  mock(staffAuthRoutes.refresh, () => {
    const session = refresh(readMockKey(MOCK_SIGNED_IN_KEY));
    return session === null
      ? problem(401, 'session_ended')
      : reply(staffAuthRoutes.refresh, session);
  }),
  mock(staffAuthRoutes.signOut, () => {
    signOut();
    return reply(staffAuthRoutes.signOut, undefined);
  }),

  // -------------------------------------------------------------------------------------------
  // Who is signed in, the team and the audit log

  staffRoute(staffMeRoutes.me, ({ actor }) => reply(staffMeRoutes.me, meOf(actor))),
  staffRoute(staffTeamRoutes.list, () => reply(staffTeamRoutes.list, { items: listTeam() })),
  staffRoute(staffTeamRoutes.changeRole, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.changeRole.params.parse(params);
    const body = await readBody(staffTeamRoutes.changeRole.body, request);
    return reply(staffTeamRoutes.changeRole, changeRole(actor, userId, body));
  }),
  staffRoute(staffTeamRoutes.resetTwoStep, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.resetTwoStep.params.parse(params);
    const { version } = await readBody(staffTeamRoutes.resetTwoStep.body, request);
    return reply(staffTeamRoutes.resetTwoStep, resetTwoStep(actor, userId, version));
  }),
  staffRoute(staffTeamRoutes.remove, async ({ request, params, actor }) => {
    const { userId } = staffTeamRoutes.remove.params.parse(params);
    const { version } = await readBody(staffTeamRoutes.remove.body, request);
    removeStaff(actor, userId, version);
    return reply(staffTeamRoutes.remove, undefined);
  }),
  staffRoute(platformAuditRoutes.list, ({ request }) => {
    const query = readQuery(platformAuditRoutes.list.query, request);
    return reply(platformAuditRoutes.list, listAudit(query));
  }),

  // -------------------------------------------------------------------------------------------
  // The plans

  staffRoute(adminPlanRoutes.listProducts, ({ request }) => {
    const { view } = readQuery(adminPlanRoutes.listProducts.query, request);
    return reply(adminPlanRoutes.listProducts, { items: listProducts(view) });
  }),
  staffRoute(adminPlanRoutes.getProduct, ({ params }) => {
    const { id } = adminPlanRoutes.getProduct.params.parse(params);
    return reply(adminPlanRoutes.getProduct, getProduct(id));
  }),
  staffRoute(adminPlanRoutes.priceHistory, ({ params }) => {
    const { id } = adminPlanRoutes.priceHistory.params.parse(params);
    return reply(adminPlanRoutes.priceHistory, priceHistory(id));
  }),
  staffRoute(adminPlanRoutes.createProduct, async ({ request, actor }) => {
    const body = await readBody(adminPlanRoutes.createProduct.body, request);
    return reply(adminPlanRoutes.createProduct, createProduct(body, actor));
  }),
  staffRoute(adminPlanRoutes.updateProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.updateProduct.params.parse(params);
    const body = await readBody(adminPlanRoutes.updateProduct.body, request);
    return reply(adminPlanRoutes.updateProduct, updateProduct(id, body, actor));
  }),
  staffRoute(adminPlanRoutes.moveProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.moveProduct.params.parse(params);
    const body = await readBody(adminPlanRoutes.moveProduct.body, request);
    return reply(adminPlanRoutes.moveProduct, { items: moveProduct(id, body, actor) });
  }),
  staffRoute(adminPlanRoutes.archiveProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.archiveProduct.params.parse(params);
    const { version } = await readBody(adminPlanRoutes.archiveProduct.body, request);
    return reply(adminPlanRoutes.archiveProduct, archiveProduct(id, version, actor));
  }),
  staffRoute(adminPlanRoutes.restoreProduct, async ({ request, params, actor }) => {
    const { id } = adminPlanRoutes.restoreProduct.params.parse(params);
    const { version } = await readBody(adminPlanRoutes.restoreProduct.body, request);
    return reply(adminPlanRoutes.restoreProduct, restoreProduct(id, version, actor));
  }),

  // -------------------------------------------------------------------------------------------
  // The draft and the releases

  staffRoute(adminPlanReleaseRoutes.draft, () => reply(adminPlanReleaseRoutes.draft, draft())),
  staffRoute(adminPlanReleaseRoutes.previewLink, ({ actor }) =>
    reply(adminPlanReleaseRoutes.previewLink, previewLink(actor)),
  ),
  staffRoute(adminPlanReleaseRoutes.listReleases, ({ request }) => {
    const { limit, cursor } = readQuery(adminPlanReleaseRoutes.listReleases.query, request);
    return reply(adminPlanReleaseRoutes.listReleases, listReleases(limit, cursor));
  }),
  staffRoute(adminPlanReleaseRoutes.getRelease, ({ params }) => {
    const { id } = adminPlanReleaseRoutes.getRelease.params.parse(params);
    return reply(adminPlanReleaseRoutes.getRelease, getRelease(id));
  }),
  staffRoute(adminPlanReleaseRoutes.publish, async ({ request, actor }) => {
    const body = await readBody(adminPlanReleaseRoutes.publish.body, request);
    return reply(adminPlanReleaseRoutes.publish, publish(body, actor));
  }),
  staffRoute(adminPlanReleaseRoutes.restore, async ({ request, params, actor }) => {
    const { id } = adminPlanReleaseRoutes.restore.params.parse(params);
    const body = await readBody(adminPlanReleaseRoutes.restore.body, request);
    return reply(adminPlanReleaseRoutes.restore, restoreRelease(id, body, actor));
  }),
];
```

- **`answer`** turns a `MockProblem` into the API's problem. Anything else is a bug in the mock, which MSW answers
  with a 500, so it is never mistaken for a refusal.
- **`staffRoute`** is decision 86: the token's person on the team, then the route's own permission. Every `/admin`
  route goes through it, so a page that shows a button its role may not use gets the API's 403.
- **The refresh handler** reads the tab's key: it is the cookie.
- **Every body and query is read with the contract's schema**, so the mock gets the same parsed values as the server
  (an email in lower case, a recovery code without dashes).

```ts
import { setupWorker } from 'msw/browser';

import { handlers } from './handlers';

// The browser's service worker (public/mockServiceWorker.js) catches each request on its way and
// hands it to a handler here. The console's code thinks it talks to the real API: nothing in
// fetch changes
export const worker = setupWorker(...handlers);
```

### The browser tests

```json
{
  "extends": "../../../packages/config/tsconfig/base.json",
  "compilerOptions": {
    "module": "nodenext",
    "lib": ["ES2023", "DOM"],
    "types": ["node"],
    "noEmit": true
  },
  "include": ["*.ts"]
}
```

```ts
import { defineConfig, devices } from '@playwright/test';

// Step 23b.8: the Admin console's browser tests, on MSW's mock API (`pnpm dev:mock`). Its own port:
// the console's `pnpm dev` (5174) and the ERP app's tests (4173) may run at the same time
const PORT = 4174;

export default defineConfig({
  testDir: '.',
  // *.e2e.ts, never *.spec.ts: Vitest's default pattern takes *.spec.ts, and `pnpm test` would try
  // to run these files
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // A test.only left behind would quietly shrink the suite in CI
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    // A failed test keeps its whole record (DOM, network, screenshots):
    // `pnpm exec playwright show-trace`
    trace: 'retain-on-failure',
    // The console shows times in the browser's own zone (lib/staff.ts → localTimeZone)
    timezoneId: 'Asia/Dhaka',
  },
  // The two sizes of CLAUDE.md: a desktop, and a 390px phone, where tables become cards (below 860px)
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  // The console on the mock API: no API, Postgres or Docker, so the tests run on CI's plain runner.
  // The real sign-in, team and plan routes are covered by the API's integration tests
  webServer: {
    command: `pnpm exec vite --mode mock --port ${String(PORT)} --strictPort`,
    cwd: '..',
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
  },
});
```

- **`*.e2e.ts`**, never `*.spec.ts`: Vitest's default pattern takes `*.spec.ts`, and `pnpm test` would try to run them.
- **The time zone** is Dhaka's: the console shows times in the browser's own zone (`localTimeZone()`).
- **The two projects** are CLAUDE.md's two sizes: a desktop, and a 390px phone, where every table becomes cards.
- **`webServer`** starts the console in mock mode on its own port, and reuses one already running only outside CI.

```ts
import type { StaffRole } from '@omnivo/contracts';
import { test as base, expect, type Locator, type Page } from '@playwright/test';

import {
  MOCK_OTHER_PUBLISHER_KEY,
  MOCK_SIGNED_IN_KEY,
  STAFF,
  STAFF_BY_ROLE,
} from '../src/mocks/fixtures.js';

export { expect };

// The key that says the fixture has filled this tab's storage once. An init script runs again on
// every load of the tab: without it, a sign-out followed by a reload would sign the test back in
const SEEDED_KEY = 'omnivo.admin.mock.seeded';

// Step 23b.8: every test imports `test` from here. A test starts signed in as a super admin
// (Nusrat), as if her refresh cookie were in the browser: the console's first refresh then opens
// her console, and only the sign-in tests type a password. A test of another role says
// test.use({ signedInAs: 'support' }); a sign-in test says test.use({ signedInAs: null }).
//
// The mock's data starts again on every page load (its handlers live in the page), so a test moves
// between pages by clicking (openFromNav), never with page.goto, once it has changed something.
export const test = base.extend<{
  signedInAs: StaffRole | null;
  otherPublisher: boolean;
}>({
  signedInAs: ['super_admin', { option: true }],
  // Tanvir publishes a moment before this test does (fixtures.ts → MOCK_OTHER_PUBLISHER_KEY)
  otherPublisher: [false, { option: true }],
  // `provide`, not Playwright's usual `use`: the React hooks lint rule reads `use(…)` as a hook
  page: async ({ page, signedInAs, otherPublisher }, provide) => {
    const entries: [string, string][] = [];
    if (signedInAs !== null) entries.push([MOCK_SIGNED_IN_KEY, staffId(STAFF_BY_ROLE[signedInAs])]);
    if (otherPublisher) entries.push([MOCK_OTHER_PUBLISHER_KEY, '1']);
    await page.addInitScript(
      ({ seeded, values }) => {
        if (sessionStorage.getItem(seeded) !== null) return;
        sessionStorage.setItem(seeded, '1');
        for (const [key, value] of values) sessionStorage.setItem(key, value);
      },
      { seeded: SEEDED_KEY, values: entries },
    );
    await provide(page);
  },
});

export function staffId(email: string): string {
  const person = STAFF.find((member) => member.email === email);
  if (person === undefined) throw new Error(`${email} is not on the mock team (fixtures.ts)`);
  return person.userId;
}

// The sidebar's link, then the page's own title. On a phone the links are one row that scrolls
// sideways; Playwright scrolls to the link itself. The title is the link's words on every page but
// one (Your account), so a test passes its own when they differ
export async function openFromNav(page: Page, link: string, title = link): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Admin console' })
    .getByRole('link', { name: link })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

// A table's row on a desktop, its card on a phone (role="button" when the row opens something)
export function listItem(page: Page, name: string | RegExp): Locator {
  return page.getByRole('row', { name }).or(page.getByRole('button', { name }));
}

// A row of a list nothing opens (the team, the audit log): a row on a desktop, a plain <li> on a
// phone. A list item takes no name from its text (ARIA), so it is found by its text
export function readOnlyItem(page: Page, text: string | RegExp): Locator {
  return page.getByRole('row').or(page.getByRole('listitem')).filter({ hasText: text });
}

// The page never scrolls sideways (CLAUDE.md → Page gutters): a wide table scrolls in its own box
export async function expectNoSideScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

// A toast, then wait for it to close: on a phone it sits over the buttons at the bottom, and it
// stays while the pointer rests on it, so the pointer moves away first
export async function toastShown(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text)).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.getByText(text)).toBeHidden({ timeout: 10_000 });
}
```

- **`test`** has two options. `signedInAs` writes the person's id into the tab's key before the console starts, so the
  console's first refresh opens their console. `otherPublisher` is decision 84.
- **`SEEDED_KEY`**: an init script runs again on every load of the tab. Without this key a test that signs out and
  reloads would be signed back in.
- **Moving between pages by clicks.** The mock's data starts again on every page load, so a test that changed
  something moves with `openFromNav`, never with `page.goto`. `page.goto` is used only for an address a person types.
- **`listItem`** finds a row on a desktop and a card on a phone. A card that opens something is a button, and its name
  is all its text, so the tests match its start (`/^Growth/`).
- **`readOnlyItem`** is for rows nothing opens (the team, the audit log, a release's products): on a phone they are
  plain list items, which take no name from their text, so they are found by their text.
- **`toastShown`** moves the pointer away first: a toast stays open while the pointer rests on it.

```ts
import { type Page } from '@playwright/test';

import {
  MOCK_NEW_RECOVERY_CODES,
  MOCK_PASSWORD,
  MOCK_RECOVERY_CODE,
  MOCK_TWO_STEP_CODE,
  SETUP_EMAIL,
  STAFF_BY_ROLE,
} from '../src/mocks/fixtures.js';
import { expect, expectNoSideScroll, openFromNav, test } from './helpers.js';

// Step 23b.8: the two-step sign-in (decisions 1–3) on the mock API. The mock takes one code for
// every app (123456, fixtures.ts); the real TOTP, the 5-minute end and the origin check are the
// API's integration tests (staff-auth.int.spec.ts).

// No refresh cookie: every test here starts at the sign-in page
test.use({ signedInAs: null });

const NUSRAT = STAFF_BY_ROLE.super_admin;

async function typePassword(page: Page, email: string, password = MOCK_PASSWORD): Promise<void> {
  await page.getByLabel('Email').fill(email);
  // exact: the eye button's name, "Show password", has the word in it too
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function typeCode(page: Page, code: string): Promise<void> {
  await page.getByLabel('Code', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

// The desktop has the account menu at the sidebar's foot, the phone in the top bar: the visible one
async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // A signed-out address of the console goes to the sign-in page
  await page.goto('/plans');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
});

test('the password, then the app’s code, opens the console, and a reload keeps it open', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeVisible();
  await typeCode(page, MOCK_TWO_STEP_CODE);

  // `/` opens the first page the role may open: Plans, for every role (decision 72)
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
  await expect(page).toHaveURL(/\/plans$/);
  await expectNoSideScroll(page);

  // The refresh cookie brings a new token after a reload: no password again
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();

  await signOut(page);
  // The cookie is gone with the sign-in: a reload stays out
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
});

test('a wrong password and an email not on the team get the same answer', async ({ page }) => {
  const refused = page.getByRole('alert').filter({ hasText: 'Email or password is incorrect' });

  await typePassword(page, NUSRAT, 'not-the-password');
  await expect(refused).toBeVisible();

  // Someone with an Omnivo account who is not on the team learns nothing more (decision 2)
  await typePassword(page, 'farhana@rahmangarments.com');
  await expect(refused).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Two-step check' })).toBeHidden();
});

test('a wrong code says how many tries are left, and the right one still signs in', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await typeCode(page, '654321');
  await expect(
    page.getByText('This code is not right. Type the newest code the app shows. Tries left: 4.'),
  ).toBeVisible();
  // The box is emptied for the next code
  await expect(page.getByLabel('Code', { exact: true })).toHaveValue('');

  await typeCode(page, MOCK_TWO_STEP_CODE);
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

test('the fifth wrong code ends the sign-in, and the limit then stops the password too', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  for (const tries of [4, 3, 2, 1]) {
    await typeCode(page, '000000');
    await expect(page.getByText(`Tries left: ${String(tries)}.`)).toBeVisible();
  }
  await typeCode(page, '000000');

  // Back to the password, with the reason, and the email still in its box
  await expect(page.getByRole('heading', { name: 'Sign in to the Admin console' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(
    'This sign-in has ended. Sign in again with your password.',
  );
  await expect(page.getByLabel('Email')).toHaveValue(NUSRAT);

  // Five misses for one email in 15 minutes: even the right password waits (decision 51)
  await page.getByLabel('Password', { exact: true }).fill(MOCK_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Too many tries. Wait 15 minutes, then sign in again.',
  );
});

test('a recovery code signs in once, typed as it is printed or in small letters', async ({
  page,
}) => {
  await typePassword(page, NUSRAT);
  await page.getByRole('button', { name: 'Use a recovery code instead' }).click();
  await expect(page.getByRole('heading', { name: 'Use a recovery code' })).toBeVisible();
  await page.getByLabel('Recovery code').fill(MOCK_RECOVERY_CODE.toLowerCase());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();

  // One of her ten is used
  await openFromNav(page, 'Your account');
  await expect(page.getByText('9 of 10 recovery codes left')).toBeVisible();

  // The same code again is refused: each works once
  await signOut(page);
  await typePassword(page, NUSRAT);
  await page.getByRole('button', { name: 'Use a recovery code instead' }).click();
  await page.getByLabel('Recovery code').fill(MOCK_RECOVERY_CODE);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByText('This recovery code does not work. Each code works once. Tries left: 4.'),
  ).toBeVisible();

  // The app's code is one click away again
  await page.getByRole('button', { name: 'Use the authenticator app instead' }).click();
  await typeCode(page, MOCK_TWO_STEP_CODE);
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

test('the first sign-in sets up the app and shows the recovery codes once', async ({ page }) => {
  // Sabbir was added by the staff command and has never signed in
  await typePassword(page, SETUP_EMAIL);
  await expect(page.getByRole('heading', { name: 'Set up two-step' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'QR code for the authenticator app' })).toBeVisible();
  // The key for an app that can't scan, in groups of four
  await expect(page.getByLabel('Setup key')).toHaveText('JBSW Y3DP EHPK 3PXP');
  await expectNoSideScroll(page);

  await page.getByLabel('Code', { exact: true }).fill('111111');
  await page.getByRole('button', { name: 'Turn on two-step' }).click();
  await expect(page.getByText('Tries left: 4.')).toBeVisible();

  await page.getByLabel('Code', { exact: true }).fill(MOCK_TWO_STEP_CODE);
  await page.getByRole('button', { name: 'Turn on two-step' }).click();

  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible();
  const codes = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(codes).toHaveText(MOCK_NEW_RECOVERY_CODES);
  await expectNoSideScroll(page);

  // The console opens only once the person says they kept them (decision 58)
  const open = page.getByRole('button', { name: 'Open the console' });
  await expect(open).toBeDisabled();
  await page.getByLabel('I saved these codes somewhere safe').check();
  await open.click();

  // Support: the plans, read only
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
  await openFromNav(page, 'Your account');
  await expect(page.getByText('10 of 10 recovery codes left')).toBeVisible();
});
```

- Every test starts signed out (`signedInAs: null`), and `beforeEach` checks that a console address goes to the
  sign-in page.
- **`getByLabel('Password', { exact: true })`**: the eye button's name, "Show password", has the word in it too.
- The first test signs in, reloads (the cookie keeps the sign-in), signs out and reloads again (it stays out).
- The fifth wrong code goes back to the password with its reason and the email kept; then even the right password is
  refused for a while, because five misses were counted for that email (decision 51).
- A recovery code is typed in small letters, works once, and the account page then says 9 of 10. The same code again
  is refused, and "Use the authenticator app instead" still signs in.
- The setup: the QR code, the key in groups of four, a wrong code with its tries, the ten codes, "Open the console"
  disabled until the box is ticked (decision 58), and a Support member's read-only Plans.

```ts
import type { Page } from '@playwright/test';

import { expect, expectNoSideScroll, listItem, test, toastShown } from './helpers.js';

// Step 23b.8: the plans list and a product's page (23b.6), signed in as a super admin. The mock's
// draft differs from release 2 in two products: Growth's new prices and Payroll, a new module
// (plan-data.ts).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

// An icon button by its whole name. On a phone a product is a card that is itself a button, and
// its name holds the names of the buttons inside it ("Free free Plan Move Free up")
function iconButton(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

// The price box: by its role, since "Invoices a month" (a feature's checkbox) has the words too
function monthPrice(page: Page) {
  return page.getByRole('textbox', { name: 'A month (optional)' });
}

// The draft's line above the list, by how many products differ
function draftLine(count: number) {
  return `${String(count)} products differ from release 2, the one on the website.`;
}

test('the list shows the draft in its order, its prices, and what differs from the website', async ({
  page,
}) => {
  await expect(page.getByText(draftLine(2))).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review and publish' })).toBeVisible();

  const growth = listItem(page, /^Growth/);
  await expect(growth).toContainText('৳1,800 a month');
  await expect(growth).toContainText('৳18,000 a year');
  await expect(growth).toContainText('Shown, highlighted');
  await expect(listItem(page, /^Enterprise/)).toContainText('Talk to us');
  await expect(listItem(page, /^Payroll/)).toContainText('Not released yet');

  // The ends of the order can't move further
  await expect(iconButton(page, 'Move Free up')).toBeDisabled();
  await expect(iconButton(page, 'Move Payroll down')).toBeDisabled();
  await expectNoSideScroll(page);

  // Basic left the pricing page in release 2: it waits under Archived
  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await expect(listItem(page, /^Basic/)).toContainText('Archived 28 Oct 2026');
  await expect(listItem(page, /^Growth/)).toBeHidden();
});

test('a new module goes into the draft, last in the order', async ({ page }) => {
  await page.getByRole('button', { name: 'Add product' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New product' })).toBeVisible();

  await page.getByRole('radio', { name: /^Module/ }).check({ force: true });
  await page.getByLabel('Code', { exact: true }).fill('manufacturing');
  await page.getByLabel('Name in English').fill('Manufacturing');
  await page
    .getByLabel('Who it is for, in English')
    .fill('Bills of materials and production orders');
  await monthPrice(page).fill('1200');
  await page.getByRole('button', { name: 'Add product' }).click();

  await toastShown(page, 'Manufacturing is in the draft');
  await expect(page.getByRole('heading', { level: 1, name: 'Manufacturing' })).toBeVisible();
  await expect(page).toHaveURL(/\/plans\/[0-9a-f-]{36}$/);

  await page.getByRole('link', { name: 'Plans' }).first().click();
  await expect(listItem(page, /^Manufacturing/)).toContainText('৳1,200 a month');
  await expect(iconButton(page, 'Move Manufacturing down')).toBeDisabled();
  await expect(page.getByText(draftLine(3))).toBeVisible();
});

test('a code another product has, archived ones too, is refused under its box', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add product' }).click();
  await page.getByLabel('Code', { exact: true }).fill('basic');
  await page.getByLabel('Name in English').fill('Basic again');
  await page.getByLabel('Who it is for, in English').fill('For a small trader');
  await monthPrice(page).fill('400');
  await page.getByRole('button', { name: 'Add product' }).click();

  await expect(page.getByText('Another product has this code. Pick another.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'New product' })).toBeVisible();
});

test('a new price is a new row, and the price the website sells stays in the history', async ({
  page,
}) => {
  await listItem(page, /^Growth/).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Growth' })).toBeVisible();
  // Released: links name it, so its code is fixed
  await expect(
    page.getByText('A release has had this product, so its code can’t change.'),
  ).toBeVisible();

  const history = (amount: string) => page.getByRole('listitem').filter({ hasText: amount });
  await expect(history('৳1,800 a month')).toContainText('In the draft');
  await expect(history('৳1,500 a month')).toContainText('On the website');

  await monthPrice(page).fill('2000');
  await expect(page.getByText('Changes not saved yet')).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();

  await toastShown(page, 'Growth saved in the draft');
  await expect(page.getByText('Changes not saved yet')).toBeHidden();
  await expect(history('৳2,000 a month')).toContainText('In the draft');
  // The row the draft had is kept, no longer the draft's: a price row never changes
  await expect(history('৳1,800 a month')).not.toContainText('In the draft');
  await expect(history('৳1,500 a month')).toContainText('On the website');
  await expectNoSideScroll(page);
});

test('moving and archiving from the list change what Publish would do', async ({ page }) => {
  await iconButton(page, 'Move Starter up').click();
  await expect(iconButton(page, 'Move Starter up')).toBeDisabled();
  await expect(iconButton(page, 'Move Free up')).toBeEnabled();
  // Free and Starter swapped places on the pricing page: both differ now
  await expect(page.getByText(draftLine(4))).toBeVisible();

  // Archive asks first
  await iconButton(page, 'Actions for Payroll').click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  const dialog = page.getByRole('dialog', { name: 'Archive Payroll?' });
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await toastShown(page, 'Payroll is archived');
  await expect(listItem(page, /^Payroll/)).toBeHidden();
  // Payroll was never on the website, so archiving it takes one change away
  await expect(page.getByText(draftLine(3))).toBeVisible();

  await page.getByRole('radio', { name: 'Archived' }).check({ force: true });
  await iconButton(page, 'Actions for Payroll').click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await toastShown(page, 'Payroll is back in the draft, at the end of the order');
  await expect(listItem(page, /^Payroll/)).toBeHidden();
});

test.describe('a role that may only read the plans', () => {
  test.use({ signedInAs: 'support' });

  test('sees the same pages with nothing to change', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
    await expect(iconButton(page, 'Move Starter up')).toBeHidden();
    await expect(page.getByRole('link', { name: 'See the changes' })).toBeVisible();

    await iconButton(page, 'Actions for Growth').click();
    await expect(page.getByRole('menuitem', { name: 'Archive' })).toBeHidden();
    await page.getByRole('menuitem', { name: 'Open' }).click();

    await expect(page.getByText('Your role can see the plans but not change them.')).toBeVisible();
    await expect(page.getByLabel('Name in English')).toBeDisabled();
    await expect(monthPrice(page)).toBeDisabled();

    // A typed address of the new product's page goes back to the list (23b.6's smoke run)
    await page.goto('/plans/new');
    await expect(page).toHaveURL(/\/plans$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
  });
});
```

- **`iconButton`** finds a button by its whole name. On a phone a product is a card that is itself a button, and its
  name holds the names of the buttons inside it ("Free free Plan Move Free up"): without `exact` there are two
  matches. Found by the first phone run.
- **`monthPrice`** finds the price box by its role: "Invoices a month" (a feature's checkbox) has the words too.
- The draft line counts what Publish would change: two at the start, three after a new module, four after Starter and
  Free swap places (both moved), and three again after Payroll is archived (it was never on the website).
- A code that an archived product has is refused under the box.
- A new price is a new row: the history keeps ৳1,800 (no longer the draft's) and ৳1,500 (still the website's).
- Support sees the same pages read-only, and `/plans/new` typed in the address goes back to the list.

```ts
import type { Page } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  readOnlyItem,
  test,
  toastShown,
} from './helpers.js';

// Step 23b.8: Publish and the releases (23b.7). The website shows release 2; the draft has Growth's
// new prices and Payroll, a new module (plan-data.ts).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

// One product's lines in the change list (the page's, or the dialog's over it)
function changeOf(page: Page, name: string) {
  return page
    .getByRole('list', { name: 'What the next release changes' })
    .first()
    .getByRole('listitem')
    .filter({ hasText: name })
    .first();
}

test('Publish lists what the next release changes, and publishing it makes release 3', async ({
  page,
}) => {
  await openFromNav(page, 'Publish');
  await expect(
    page.getByText(/On the website: release 2, published .+ by Tanvir Ahmed\./),
  ).toBeVisible();

  const growth = changeOf(page, 'Growth');
  await expect(growth).toContainText('Changed');
  await expect(growth).toContainText('Changes its price.');
  await expect(growth).toContainText('A month: ৳1,500 → ৳1,800');
  await expect(growth).toContainText('A year: ৳15,000 → ৳18,000');
  const payroll = changeOf(page, 'Payroll');
  await expect(payroll).toContainText('New');
  await expect(payroll).toContainText('Comes onto the website.');
  await expectNoSideScroll(page);

  // The draft is asked for again, and the dialog shows that answer (decision 74)
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish release 3?' });
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Payroll' }).first()).toBeVisible();
  await dialog.getByLabel('Note').fill('Growth costs ৳1,800 a month from December');
  await dialog.getByRole('button', { name: 'Publish release 3' }).click();

  await toastShown(page, 'Release 3 is published');
  await expect(page.getByRole('heading', { level: 1, name: 'Release 3' })).toBeVisible();
  await expect(page.getByText('Growth costs ৳1,800 a month from December')).toBeVisible();
  await expect(page.getByText('This is the release on the website now.')).toBeVisible();

  await openFromNav(page, 'Publish');
  await expect(page.getByText('Nothing to publish')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();

  // Payroll's code is fixed now, and the Plans list has no draft line
  await openFromNav(page, 'Plans');
  await expect(listItem(page, /^Payroll/)).toContainText('Released');
  await expect(page.getByText(/differs? from release/)).toBeHidden();
});

test.describe('when someone else publishes first', () => {
  test.use({ otherPublisher: true });

  test('the publish is refused, never made over a release the person did not see', async ({
    page,
  }) => {
    await openFromNav(page, 'Publish');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publish release 3?' });
    // Tanvir publishes the same draft a moment before this click arrives (fixtures.ts)
    await dialog.getByRole('button', { name: 'Publish release 3' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(
      'Someone published the plans while you were looking. Reload, check the changes again, then publish.',
    );

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    // The page was asked again: his release is the website's, and nothing is left to publish
    await expect(
      page.getByText(/On the website: release 3, published .+ by Tanvir Ahmed\./),
    ).toBeVisible();
    await expect(page.getByText('Nothing to publish')).toBeVisible();
  });
});

test.describe('a role that may not publish', () => {
  test.use({ signedInAs: 'support' });

  test('sees what the next release would change, without the button', async ({ page }) => {
    await openFromNav(page, 'Publish');
    await expect(
      page.getByText('Your role can see the changes but not publish them.'),
    ).toBeVisible();
    await expect(changeOf(page, 'Growth')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeHidden();
  });
});

test('an earlier release can be put back once, as a new release', async ({ page }) => {
  await openFromNav(page, 'Releases');
  await expect(listItem(page, /^Release 2/)).toContainText('On the website');
  await expect(listItem(page, /^Release 1/)).toContainText('6 products');
  await expectNoSideScroll(page);

  await listItem(page, /^Release 1/).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Release 1' })).toBeVisible();
  // Basic was on the website then
  await expect(readOnlyItem(page, 'Basic')).toBeVisible();

  await page.getByRole('button', { name: 'Put this release back' }).click();
  const dialog = page.getByRole('dialog', { name: 'Put release 1 back?' });
  await dialog.getByRole('button', { name: 'Put it back as release 3' }).click();
  await toastShown(page, 'Release 3 is published, with the plans of release 1');
  await expect(page.getByRole('heading', { level: 1, name: 'Release 3' })).toBeVisible();
  await expect(page.getByText('The plans of release 1')).toBeVisible();
  // The live one has no button: putting it back would change nothing
  await expect(page.getByRole('button', { name: 'Put this release back' })).toBeHidden();

  await openFromNav(page, 'Releases');
  await expect(listItem(page, /^Release 3/)).toContainText('Release 1 put back');
  await expect(listItem(page, /^Release 3/)).toContainText('On the website');

  // Release 1 again: the website shows it already
  await listItem(page, /^Release 1/).click();
  await page.getByRole('button', { name: 'Put this release back' }).click();
  await page
    .getByRole('dialog', { name: 'Put release 1 back?' })
    .getByRole('button', { name: 'Put it back as release 4' })
    .click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    'The website shows this already, so there is nothing to publish.',
  );

  // The draft did not change: Publish now lists it against release 3, where Basic is back
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await openFromNav(page, 'Publish');
  await expect(changeOf(page, 'Basic')).toContainText('Leaves');
  await expect(changeOf(page, 'Growth')).toContainText('A month: ৳1,500 → ৳1,800');
});
```

- Publish lists both changes with their prices, the dialog shows the draft asked again, and release 3 opens with its
  note. Then "Nothing to publish" with the button disabled, and Payroll is Released on Plans.
- The clash (decision 84): the dialog shows `plan_release_conflict`'s words, and after Cancel the page shows Tanvir's
  release 3 and nothing left to publish.
- A role that may not publish sees the changes without the button.
- Release 1 is put back as release 3; putting it back again is refused as unchanged. The draft did not change, so
  Publish now lists it against release 3: Basic leaves, Growth's price changes.

```ts
import {
  expect,
  expectNoSideScroll,
  openFromNav,
  readOnlyItem,
  test,
  toastShown,
} from './helpers.js';

// Step 23b.8: the team page (23b.7), super admins only. Nusrat is signed in; the mock's team is one
// person per role, plus Sabbir, who has not set up the app yet (fixtures.ts).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

test('a super admin changes a role, resets two-step and takes someone off the team', async ({
  page,
}) => {
  await openFromNav(page, 'Team');
  await expectNoSideScroll(page);

  // Her own row says so and has no menu: the API refuses a change to oneself (staff_self)
  await expect(readOnlyItem(page, 'nusrat@omnivosoft.com')).toContainText('You');
  await expect(page.getByRole('button', { name: 'Actions for Nusrat Jahan' })).toBeHidden();
  await expect(readOnlyItem(page, 'sabbir@omnivosoft.com')).toContainText('Not set up');
  await expect(readOnlyItem(page, 'rafiq@omnivosoft.com')).toContainText(
    '2 of 10 recovery codes left',
  );

  await page.getByRole('button', { name: 'Actions for Tanvir Ahmed' }).click();
  await page.getByRole('menuitem', { name: 'Change role' }).click();
  const roleDialog = page.getByRole('dialog', { name: 'Change Tanvir Ahmed’s role' });
  // The same role would change nothing
  await expect(roleDialog.getByRole('button', { name: 'Change role' })).toBeDisabled();
  await roleDialog.getByLabel('Role').selectOption({ label: 'Support' });
  await roleDialog.getByRole('button', { name: 'Change role' }).click();
  await toastShown(page, 'Tanvir Ahmed’s role is Support now');
  await expect(readOnlyItem(page, 'tanvir@omnivosoft.com')).toContainText('Support');

  // A reset asks first: it signs the person out of the console at once
  await page.getByRole('button', { name: 'Actions for Rafiq Islam' }).click();
  await page.getByRole('menuitem', { name: 'Reset two-step' }).click();
  await page
    .getByRole('dialog', { name: 'Reset Rafiq Islam’s two-step?' })
    .getByRole('button', { name: 'Reset two-step' })
    .click();
  await toastShown(page, 'Rafiq Islam’s two-step is reset');
  await expect(readOnlyItem(page, 'rafiq@omnivosoft.com')).toContainText('Not set up');
  // Not set up: nothing to reset until the next sign-in sets the app up
  await page.getByRole('button', { name: 'Actions for Rafiq Islam' }).click();
  await expect(page.getByRole('menuitem', { name: 'Reset two-step' })).toBeHidden();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Actions for Mitu Akter' }).click();
  await page.getByRole('menuitem', { name: 'Take off the team' }).click();
  await page
    .getByRole('dialog', { name: 'Take Mitu Akter off the team?' })
    .getByRole('button', { name: 'Take off the team' })
    .click();
  await toastShown(page, 'Mitu Akter is off the team');
  await expect(readOnlyItem(page, 'mitu@omnivosoft.com')).toBeHidden();

  // Each change is in the audit log, with the old and the new role
  await openFromNav(page, 'Audit log');
  const roleChange = readOnlyItem(page, 'Changed a role').filter({ hasText: 'Tanvir Ahmed' });
  await expect(roleChange).toContainText('Catalog manager → Support');
  await expect(readOnlyItem(page, 'Took someone off the team').first()).toBeVisible();
});

test.describe('a catalog manager', () => {
  test.use({ signedInAs: 'catalog_manager' });

  test('has no team page and no audit log, even typed in the address', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Admin console' });
    await expect(nav.getByRole('link', { name: 'Plans' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Team' })).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Audit log' })).toBeHidden();
    // But Add product: plans.manage is the catalog manager's own work
    await expect(page.getByRole('button', { name: 'Add product' })).toBeVisible();

    await page.goto('/team');
    await expect(page).toHaveURL(/\/plans$/);
    await page.goto('/audit');
    await expect(page).toHaveURL(/\/plans$/);
  });
});
```

- Her own row has the "You" pill and no menu. A role change (the button stays disabled on the same role), a reset that
  asks first (and then has no Reset in the menu: not set up), and taking someone off. The audit log then shows the
  role change with both roles.
- A catalog manager has no Team or Audit log link, and both addresses typed in go to the plans.

```ts
import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  readOnlyItem,
  test,
} from './helpers.js';

// Step 23b.8: the platform's audit log (23b.7). The mock's log has the team's last month (a sign-in
// on most days), the plans' history and the two releases: more than one page of 50 (staff-data.ts,
// plan-data.ts).

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible();
});

test('the log is newest first, and its filter is in the address', async ({ page }) => {
  await openFromNav(page, 'Audit log');
  // The newest rows are the team's sign-ins: the releases are weeks old
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  await expectNoSideScroll(page);

  await page.getByLabel('Show').selectOption({ label: 'Releases' });
  await expect(page).toHaveURL(/\/audit\?entityType=plan_release$/);
  await expect(
    readOnlyItem(page, 'Published a release').filter({ hasText: 'Release 1' }),
  ).toBeVisible();
  await expect(
    readOnlyItem(page, 'Published a release').filter({ hasText: 'Release 2' }),
  ).toBeVisible();
  await expect(readOnlyItem(page, 'Signed in')).toHaveCount(0);

  // Back undoes the filter, as the address changed
  await page.goBack();
  await expect(page).toHaveURL(/\/audit$/);
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();

  // A typed address the API would refuse shows everything, never an error page (decision 79)
  await page.goto('/audit?entityType=workspace');
  await expect(page.getByLabel('Show')).toHaveValue('all');
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
});

test('a product’s history opens from its page', async ({ page }) => {
  await listItem(page, /^Growth/).click();
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'History in the audit log' }).click();

  await expect(page.getByText('The history of Growth')).toBeVisible();
  const change = readOnlyItem(page, 'Changed a product');
  await expect(change).toContainText('Price a month: ৳1,500 → ৳1,800');
  await expect(change).toContainText('Price a year: ৳15,000 → ৳18,000');
  await expect(readOnlyItem(page, 'Added a product')).toBeVisible();
  await expect(readOnlyItem(page, 'Signed in')).toHaveCount(0);

  await page.getByRole('link', { name: 'Show everything' }).click();
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
});

test('the next page loads at the end of the list', async ({ page }) => {
  await openFromNav(page, 'Audit log');
  // Nusrat was the first one on the team: her row is the oldest, on the second page
  const oldest = readOnlyItem(page, 'Put someone on the team').filter({ hasText: 'Nusrat Jahan' });
  await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  await expect(oldest).toHaveCount(0);
  // The table scrolls inside its own box on a desktop and with the page on a phone, and draws only
  // the rows near the screen: the last row drawn, brought into view, draws the next ones, and the
  // end of the first page asks for the second
  await expect(async () => {
    await readOnlyItem(page, /./).last().scrollIntoViewIfNeeded();
    await expect(oldest).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  // Put there by the server's command, not by a person
  await expect(oldest).toContainText('The staff command');
});

test.describe('finance', () => {
  test.use({ signedInAs: 'finance' });

  test('reads the audit log and the plans, and changes nothing', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Admin console' });
    await expect(nav.getByRole('link', { name: 'Team' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Add product' })).toBeHidden();
    await openFromNav(page, 'Audit log');
    // The team list is a super admin's: the log names the products, not the people done to
    await expect(readOnlyItem(page, 'Signed in').first()).toBeVisible();
  });
});
```

- The newest rows are sign-ins. The Releases filter puts `?entityType=plan_release` in the address, Back undoes it,
  and a wrong value shows everything (decision 79).
- Growth's history opens from its page, with its prices in taka, and "Show everything" leaves it.
- **Paging.** The table draws only the rows near the screen and scrolls inside its own box on a desktop (560px) and
  with the page on a phone. So the test brings the last drawn row into view until the oldest entry (Nusrat put on
  the team by the command) shows: that entry is on the second page, so it shows only once the second page came.
- Finance reads the log and the plans, without Team or Add product.

### CI

```diff
@@ -56,6 +56,11 @@ jobs:
       - name: E2E (storefront on its built server)
         run: pnpm --filter @omnivo/shop test:e2e
 
+      # Step 23b.8: the Admin console on MSW's mock API (apps/admin/e2e), like the ERP app's step. Its
+      # own step, so a red run says which app broke; the same browser serves it
+      - name: E2E (Admin console on MSW mocks)
+        run: pnpm test:e2e --filter=@omnivo/admin
+
       - name: Build
         run: pnpm build
 
```

Its own step after the storefront's, so a red run says which app broke. It uses Turbo's `test:e2e` (which builds the
packages first), and the browser the step above installed: the lockfile has one `@playwright/test` for all apps.

### Check

```sh
cd apps/admin
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
cd ../..
pnpm exec eslint apps/admin
pnpm exec prettier --check apps/admin .github .dependency-cruiser.cjs
pnpm boundaries
```

All pass: types (the console and `e2e/`), the console's 30 unit tests, 44 browser tests (22 on each size), the build
and the boundaries. The built files have no MSW code: `grep -l setupWorker apps/admin/dist/assets/*.js` finds none.

The first phone run failed five tests, all in the tests, not the console: the buttons inside a product's card (fixed
with `iconButton`), and a release's products, which are plain list items on a phone (`readOnlyItem`).

Broken on purpose, each caught:

- a static `import { worker } from './mocks/browser'` in `main.tsx`: `pnpm boundaries` fails with `mocks-only-in-dev`;
- the shell showing every link (`NAV_LINKS` in place of `visibleLinks(...)`): the catalog manager's and Finance's
  tests fail.

Not changed in this part: on a phone, a card that opens something is a `role="button"` with buttons inside it (the
move buttons, the menu). A screen reader reads the card's name with those buttons' names in it, and a button inside a
button is not allowed by ARIA. It is the shared `DataTable`'s card, so the ERP app has it too; changing it touches
every list of both apps, so it is left for a decision.

<!-- END PART 23b.8 -->

## Part 9: Run it and check it

Every check ran once on the whole repo, in the order CI runs them. The run found no bug in 23b's code. One thing was
out of date: `packages/contracts/openapi.json`, which part 1's routes change and which nobody writes by hand. It is
generated again below. Every other failure was a time-out on a busy machine, in a file 23b does not touch, and each
one passed when run again on its own (the list is in the box at the top of this guide).

### The API description

```bash
pnpm --filter @omnivo/contracts build
node packages/contracts/scripts/gen-openapi.ts
pnpm test:openapi
```

`test:openapi` builds the document from the route table again and fails when the committed file differs, so a route
added without this step fails in CI. The new file adds eleven paths: the five sign-in routes under `/staff-auth/`
(`sign-in`, `two-step`, `two-step/setup`, `refresh`, `sign-out`), which need no token, and six staff routes
(`/admin/me`, `/admin/staff`, its `role`, `reset-two-step` and `remove`, and `/admin/audit-logs`), each with the
`staffBearer` security scheme. Five of them also name the staff permission they need; `/admin/me` has none, because
everyone on the team may read it (decision 36). The 11 new error codes are in every error answer's list. The file is
not shown here: it is about 1,600 lines longer, and all of it comes from the contracts already shown in part 1.

### The bundle

No budget changes. 23b adds no screen to the ERP app. Its first load is 256.4 KB of its 260 KB: the 11 error codes'
words (part 1) are in `en.ts` and `bn.ts`, which every page of the app still loads at the start. The Admin console is
its own app with its own bundle and no budget (decision 62).

### Try it

Two new migrations, and one new setting. `ADMIN_ORIGIN` is the console's address: CORS lets it in, and the staff
sign-in answers only requests from it. Without it, or without `CREDENTIALS_KEY` (which already seals the shops'
gateway passwords and now seals the authenticator secrets too), the console's sign-in answers `503
admin_console_off`. Add it to your `.env` from `.env.example`:

```bash
ADMIN_ORIGIN=http://localhost:5174
```

Then:

```bash
pnpm install
pnpm db:migrate        # 0092 and 0093
pnpm build --filter=@omnivo/api
read -s PW             # the new super admin's password; nothing shows
printf '%s' "$PW" | pnpm --filter @omnivo/api staff add \
  --email you@omnivosoft.com --role super_admin --name "Your Name" --password-stdin
pnpm dev               # the console runs on http://localhost:5174
```

`staff add` with an email that already has an ERP account needs no `--name` and no password: the person signs in to
the console with the password they already have.

- [ ] Open `http://localhost:5174`. The sign-in page asks for the email and password. A wrong password says so and
      never says whether the email is on the team.
- [ ] Sign in with the new super admin. The console asks you to set up the second step: scan the QR code with an
      authenticator app (Google Authenticator, 1Password, Authy), type the 6-digit code, and the console shows 10
      recovery codes once. It opens only after "I saved these codes".
- [ ] Reload the page: you are still signed in (the refresh cookie on `/staff-auth`). Sign out, sign in again: the
      console now asks only for the code.
- [ ] Sign in once with a recovery code instead of the code; the same recovery code is refused the next time.
- [ ] Type five wrong codes: the sign-in stops, and the next try says how many minutes to wait.
- [ ] Plans: add a plan with a monthly and a yearly price, tick two features, save. Move it up. Archive it and
      restore it.
- [ ] Publish: the page lists the changes since the live release. Publish them: the new release opens, marked live.
      `curl http://localhost:3000/public/v1/plans` now answers that release's plans.
- [ ] Releases: open the earlier release and put it back. A new release is made with its plans; the old one does not
      change.
- [ ] Team: your own row has a "You" pill and no menu. With a second person added by `staff add --role
      catalog_manager`, change their role, reset their second step and remove them; each asks first. The removed
      person can still sign in to the ERP app.
- [ ] Audit log: every change above is listed, newest first; "History in the audit log" on a plan's page shows only
      that plan's rows.
- [ ] Sign in as the catalog manager: no Team and no Audit log links, and `/team` sends you to the plans.
- [ ] At 390px wide (the browser's phone view) every page fits without sideways scrolling, and the lists become
      cards.
- [ ] `pnpm --filter @omnivo/admin dev:mock` runs the console on the mock API, with no database: the password is
      `staff-password` and the code `123456`.

## What comes next

- **23b.10 (on request):** the docs: `docs/system-design.bn.md` (the staff sign-in, its tables and limits, the
  console), `docs/build-plan.bn.md` step ২৩ (23b done) and its section ৯ (step ২২–২৪ stays open: 23c is left), and
  the `CLAUDE.md` section "Platform routes and plans" (the console, `/staff-auth/`, `ADMIN_ORIGIN`, the `staff`
  command; "nobody can sign in as staff" is no longer true).
- **23c:** the website's pricing section from `/public/v1/plans`, rendered on its server, cached at the CDN and
  cleared on Publish, and the preview page that the console's preview link opens (`VITE_WEBSITE_URL`, decision 75).
  The console on both stacks (`admin.` and `demo-admin.omnivosoft.com`) behind Cloudflare Access, its Docker image,
  and the `staff` command in the runbook. `apps/website`'s `src/data/plans.ts` is removed then.
- **Points left for a decision:**
  - On a phone, a card that opens something is a `role="button"` with buttons inside it (part 8). It is the shared
    `DataTable`, so the ERP app has it too.
  - The audit log cannot name a person who was removed from the team (part 7): the API could write the name into the
    row's changes when it removes them.
  - `@omnivo/ui`'s input has no disabled look, so a read-only product page (part 6) looks editable until you type.
- **Known limits:** nothing reads the entitlements yet (`can()` and `limit()` come in step 24, with the workspaces
  list and the coupons). The ERP app's first load has 3.6 KB left; the real fix is still loading each module's words
  with its own pages.
