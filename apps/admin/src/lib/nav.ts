import {
  Building06Icon,
  Delete02Icon,
  CouponPercentIcon,
  CreditCardIcon,
  Layers01Icon,
  PackageIcon,
  PaintBoardIcon,
  Rocket01Icon,
  UserAccountIcon,
  UserMultiple02Icon,
  UserSearch01Icon,
  WorkHistoryIcon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { StaffPermission } from '@omnivo/contracts';
import type { AdminMessages } from '@omnivo/i18n/admin';

// The console's sidebar (decision 7: one list of links, no module rail). Each link names the
// permission its page needs, the same one its routes check (null = anyone on the team, like
// GET /admin/me). Hiding a link is only a convenience: StaffGuard is the real check.

// The pages a link opens. A list of its own, so a link to a page that does not exist is a compile
// error here and in the shell's typed <Link>. Exported for the router's redirects (23b.7)
export type LinkTo =
  | '/workspaces'
  | '/people'
  | '/templates'
  | '/cleanup'
  | '/payments'
  | '/coupons'
  | '/plans'
  | '/publish'
  | '/releases'
  | '/team'
  | '/audit'
  | '/account';

export interface NavLinkDef {
  to: LinkTo;
  label: keyof AdminMessages['nav'];
  icon: IconSvgElement;
  permission: StaffPermission | null;
}

// Typed as the interface, not `as const`: `as const` would make each link's `permission` its own
// literal, and the linter would call the filter's null check always true or always false.
// Step 24d.5 (D11): the workspaces, their payments and the coupons come first, because they are the
// team's daily work; the plans change a few times a year. `/` opens the first link a role may open:
// Workspaces for super admins, Support and Finance, Coupons for a catalog manager
export const NAV_LINKS: readonly NavLinkDef[] = [
  {
    to: '/workspaces',
    label: 'workspaces',
    icon: Building06Icon,
    permission: 'platform.workspaces.read',
  },
  // Step 31a: People, super admins only (P1). After Workspaces: helping a stuck person is daily
  // work for the team, like a workspace's days
  {
    to: '/people',
    label: 'people',
    icon: UserSearch01Icon,
    permission: 'platform.accounts.read',
  },
  // Step 42: which shop template each workspace has. Super admins only, like People
  {
    to: '/templates',
    label: 'templates',
    icon: PaintBoardIcon,
    permission: 'platform.designs.manage',
  },
  // Step 41 (41.5): what the unused-workspace cleanup will warn about and delete. With the
  // workspaces' own key: Support answers "where did my workspace go"
  {
    to: '/cleanup',
    label: 'cleanup',
    icon: Delete02Icon,
    permission: 'platform.workspaces.read',
  },
  {
    to: '/payments',
    label: 'payments',
    icon: CreditCardIcon,
    permission: 'platform.payments.read',
  },
  {
    to: '/coupons',
    label: 'coupons',
    icon: CouponPercentIcon,
    permission: 'platform.coupons.read',
  },
  { to: '/plans', label: 'plans', icon: Layers01Icon, permission: 'platform.plans.read' },
  // Step 23b.7. Publish needs only plans.read: a role that may not publish still sees what the
  // next release would change (the page says it can't publish)
  { to: '/publish', label: 'publish', icon: Rocket01Icon, permission: 'platform.plans.read' },
  { to: '/releases', label: 'releases', icon: PackageIcon, permission: 'platform.plans.read' },
  { to: '/team', label: 'team', icon: UserMultiple02Icon, permission: 'platform.staff.manage' },
  { to: '/audit', label: 'audit', icon: WorkHistoryIcon, permission: 'platform.audit.read' },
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
