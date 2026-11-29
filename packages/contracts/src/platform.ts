// Step 23: the Omnivo team's own people (staff) and what each of them may do in the Admin console.
//
// Staff are not workspace members. A member's roles live in the database and the workspace's owner
// edits them (roles.ts); staff roles are fixed here, in code, because they guard the whole platform
// (prices, and from step 24 every workspace's subscription). A new staff role is a code change and a
// review, never a click in the console.

// The four roles of system-design §13.3 (decision 8):
// - super_admin: everything, and the only one who may grant staff roles (from step 23b)
// - catalog_manager: the plans, their prices and what each gives, and publishing them
// - support: reads the plans now, the workspaces from step 24; never changes a price
// - finance: reads the plans now, the payments and refunds from step 24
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
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

// Who may do what. `satisfies` checks that every role is here and every value is a real key, and
// keeps each role's own list as its type
export const STAFF_ROLE_PERMISSIONS = {
  super_admin: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  catalog_manager: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  support: ['platform.plans.read'],
  finance: ['platform.plans.read'],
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

// Only what step 23a writes. 23b adds the staff's own (sign-in, a role given)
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
] as const;
export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];

export const PLATFORM_AUDIT_ENTITY_TYPES = ['plan', 'plan_release', 'plan_preview'] as const;
export type PlatformAuditEntityType = (typeof PLATFORM_AUDIT_ENTITY_TYPES)[number];
