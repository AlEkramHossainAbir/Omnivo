import { type StaffPermission, staffTeamRoutes } from '@omnivo/contracts';
import type { AdminMessages } from '@omnivo/i18n/admin';
import { queryOptions } from '@tanstack/react-query';

import { call } from './api';
import { useSession } from './session-store';

// Each permission's name under admin.permissions. A map, because the permission's own key has dots
// that i18next would read as levels. satisfies: a new staff permission does not compile until it
// has a name here, and a name must exist in the words
export const PERMISSION_NAMES = {
  'platform.plans.read': 'plansRead',
  'platform.plans.manage': 'plansManage',
  'platform.plans.publish': 'plansPublish',
  'platform.staff.manage': 'staffManage',
  'platform.audit.read': 'auditRead',
  'platform.workspaces.read': 'workspacesRead',
  'platform.workspaces.extend': 'workspacesExtend',
  'platform.payments.read': 'paymentsRead',
  'platform.payments.record': 'paymentsRecord',
  'platform.coupons.read': 'couponsRead',
  'platform.coupons.manage': 'couponsManage',
  'platform.designs.manage': 'designsManage',
  'platform.accounts.read': 'accountsRead',
  'platform.accounts.manage': 'accountsManage',
} as const satisfies Record<StaffPermission, keyof AdminMessages['permissions']>;

// The browser's own time zone, for the times the console shows (when a sign-in ends). The team is
// in Dhaka, but a staff member abroad reads their own clock; the console belongs to no workspace,
// so there is no workspace time zone to use
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Whether the signed-in person's role has a permission, to show or hide a button. Only a
// convenience, like the sidebar's links: StaffGuard checks every request on the server
export function useCan(permission: StaffPermission): boolean {
  return useSession((state) => state.me?.permissions.includes(permission) ?? false);
}

// Step 23b.7: the team list. Here, not in the team page: the audit log names people with it too,
// and importing it from a page would pull that page's chunk into the audit log's
export const TEAM_KEY = ['team'] as const;

export function teamQuery() {
  return queryOptions({ queryKey: TEAM_KEY, queryFn: () => call(staffTeamRoutes.list) });
}

// "Nusrat Jahan" → "NJ", for the 30px tile at the start of a row (CLAUDE.md → Table), as the ERP's
// audit log draws it
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase();
}
