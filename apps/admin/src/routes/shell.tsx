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
