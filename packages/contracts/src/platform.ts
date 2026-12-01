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
  ],
  catalog_manager: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  support: ['platform.plans.read'],
  // The audit log says who changed a price and when: what Finance asks first about a payment
  finance: ['platform.plans.read', 'platform.audit.read'],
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
] as const;
export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];

// 'staff': the entity id is the person's user id (platform_staff has no id of its own)
export const PLATFORM_AUDIT_ENTITY_TYPES = [
  'plan',
  'plan_release',
  'plan_preview',
  'staff',
] as const;
export type PlatformAuditEntityType = (typeof PLATFORM_AUDIT_ENTITY_TYPES)[number];
