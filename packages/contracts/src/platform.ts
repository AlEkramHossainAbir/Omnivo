// Step 23: the Omnivo team's own people (staff) and what each of them may do in the Admin console.
//
// Staff are not workspace members. A member's roles live in the database and the workspace's owner
// edits them (roles.ts); staff roles are fixed here, in code, because they guard the whole platform
// (prices, and from step 24 every workspace's subscription). A new staff role is a code change and a
// review, never a click in the console.

// The four roles of system-design §13.3 (decision 8):
// - super_admin: everything, and the only one who manages the team (step 23b)
// - catalog_manager: the plans, their prices and what each gives, and publishing them
// - support: reads the plans now, the workspaces from step 24; never changes a price
// - finance: reads the plans and the platform's audit log now, the payments and refunds from
//   step 24
export const STAFF_ROLES = ['super_admin', 'catalog_manager', 'support', 'finance'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

// What a staff route may ask for. Only what step 23 uses: a key nothing checks would look like a
// rule that keeps people out, and it would not (decision 5's reason, for staff too)
export const STAFF_PERMISSIONS = [
  // See the plans, their prices, the releases and the draft
  'platform.plans.read',
  // Add, change, archive and order the plans; their prices and what they give
  'platform.plans.manage',
  // Put the draft on the website, or put an earlier release back
  'platform.plans.publish',
  // Step 23b: the team: change a staff member's role, take them off the team, reset their
  // two-step sign-in. Adding someone is the server's command only (decision 6)
  'platform.staff.manage',
  // Step 23b: read platform_audit_logs, who on the team did what and when
  'platform.audit.read',
  // Step 24d: the workspaces' list and one workspace's page: its name, its owners, its plan and
  // how much of each limit it uses. Never what is inside it (its books, customers or stock)
  'platform.workspaces.read',
  // Step 24d: give a workspace more trial days, or more grace days (1 to 30, with a reason)
  'platform.workspaces.extend',
  // Step 24d: every workspace's payments for its plan, with the gateway's own facts
  'platform.payments.read',
  // Step 24d: type in a bank transfer that arrived, and add a note to a payment
  'platform.payments.record',
  // Step 24d: the platform's coupons; reading them, and making, changing and archiving them
  'platform.coupons.read',
  'platform.coupons.manage',
  // Step 29e (F1): pick a workspace's shop template (Classic or Bento). Reading the
  // grants needs only platform.workspaces.read: they are on the workspace's page
  'platform.designs.manage',
  // Step 31a (P1): People. Find any person by email or name and see their workspaces (read); send
  // the confirmation link again, mark the email confirmed, turn an account off and on (manage).
  // Super admins only: these act on every workspace the person is in at once
  'platform.accounts.read',
  'platform.accounts.manage',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

// Who may do what. `satisfies` checks that every role is here and every value is a real key, and
// keeps each role's own list as its type
export const STAFF_ROLE_PERMISSIONS = {
  super_admin: [
    'platform.plans.read',
    'platform.plans.manage',
    'platform.plans.publish',
    'platform.staff.manage',
    'platform.audit.read',
    'platform.workspaces.read',
    'platform.workspaces.extend',
    'platform.payments.read',
    'platform.payments.record',
    'platform.coupons.read',
    'platform.coupons.manage',
    'platform.designs.manage',
    'platform.accounts.read',
    'platform.accounts.manage',
  ],
  // Step 24d (D2): the coupons are the catalog's prices, so whoever sets prices makes them
  catalog_manager: [
    'platform.plans.read',
    'platform.plans.manage',
    'platform.plans.publish',
    'platform.coupons.read',
    'platform.coupons.manage',
  ],
  // Support answers the owners: "my trial ended", "I paid and nothing changed". So it reads the
  // workspaces and the payments, and gives days. It never types in money
  support: [
    'platform.plans.read',
    'platform.workspaces.read',
    'platform.workspaces.extend',
    'platform.payments.read',
  ],
  // The audit log says who changed a price and when: what Finance asks first about a payment.
  // Finance is the only role besides a super admin that types in money (a bank transfer)
  finance: [
    'platform.plans.read',
    'platform.audit.read',
    'platform.workspaces.read',
    'platform.workspaces.extend',
    'platform.payments.read',
    'platform.payments.record',
    'platform.coupons.read',
  ],
} as const satisfies Record<StaffRole, readonly StaffPermission[]>;

export function staffRoleCan(role: StaffRole, permission: StaffPermission): boolean {
  // Widened to a plain readonly list, so `includes` takes any key, not only this role's own ones
  const granted: readonly StaffPermission[] = STAFF_ROLE_PERMISSIONS[role];
  return granted.includes(permission);
}

// ---------------------------------------------------------------------------------------------
// The platform's audit log (decision 11)
//
// What the Omnivo team did, in platform_audit_logs, apart from the workspaces' audit_logs: these
// rows belong to no workspace, so a workspace's owner must never see them, and a staff member's
// change must never land in a workspace's log. The same shape as a workspace's entry (audit.ts):
// an action, the thing it was done to, and the changed fields' old and new values.

// What step 23a writes about the plans, and (23b) about the team's own accounts
export const PLATFORM_AUDIT_ACTIONS = [
  'plan.created',
  'plan.updated',
  'plan.moved',
  'plan.archived',
  'plan.restored',
  'plan_release.published',
  'plan_release.restored',
  // Who could see the draft before it was published, and until when
  'plan_preview.created',
  // Step 23b. A sign-in that passed both steps. A wrong password or code is not a row: those are
  // counted in Redis (staff-sign-in limits), so a stranger's guesses can't fill the log
  'staff.signed_in',
  // The authenticator app set up, at the first sign-in or after a reset
  'staff.two_step_enabled',
  // A super admin (or the server's command) cleared someone's authenticator and recovery codes
  'staff.two_step_reset',
  // A recovery code was used in place of the app's code: the person may have lost the phone
  'staff.recovery_code_used',
  // The server's command (actor NULL) put someone on the team, or took them off
  'staff.added',
  'staff.role_changed',
  'staff.removed',
  // Step 24d. More trial or grace days for a workspace (the days and the reason in the changes)
  'workspace.trial_extended',
  'workspace.grace_extended',
  // A bank transfer typed in by Finance, and a note added to any payment
  'subscription_payment.recorded',
  'subscription_payment.noted',
  // The platform's coupons
  'plan_coupon.created',
  'plan_coupon.updated',
  'plan_coupon.archived',
  'plan_coupon.restored',
  // Step 42: a workspace's shop got another template (entity = workspace; from, to and why in the
  // changes). The two under it are 29e's, for the rows written before
  'workspace.design_assigned',
  'workspace.design_granted',
  'workspace.design_revoked',
  // Step 31a: People. The reason is in the changes (P8). 'user.link_sent' has none: it is the
  // person's own "Send the link again", pressed for them
  'user.link_sent',
  'user.email_confirmed',
  'user.disabled',
  'user.enabled',
  // Step 31b: a person and the workspace they made, deleted for good (R6). Their email, name, the
  // subdomain and the reason are in the changes, because nothing else is left
  'user.deleted',
  'workspace.deleted',
  // Step 41 (U11): the cleanup job, the server as the actor. Its deletes use 'workspace.deleted'
  // and 'user.deleted' above, with the reason in the changes saying it was the job
  'workspace.deletion_warned',
  'workspace.deletion_kept',
] as const;
export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];

// 'staff': the entity id is the person's user id (platform_staff has no id of its own).
// 'workspace' (24d): the entity id is the tenant's id
export const PLATFORM_AUDIT_ENTITY_TYPES = [
  'plan',
  'plan_release',
  'plan_preview',
  'staff',
  'workspace',
  'subscription_payment',
  'plan_coupon',
  // Step 31a: the entity id is the person's user id
  'user',
] as const;
export type PlatformAuditEntityType = (typeof PLATFORM_AUDIT_ENTITY_TYPES)[number];
