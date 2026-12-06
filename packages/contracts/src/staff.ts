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
  // Step 24d (D19): the workspace the entry is about (more days, a bank transfer, a note on a
  // payment), so its page can list its own history. null for the plans and the team
  workspaceId: z.uuid().nullable(),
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
