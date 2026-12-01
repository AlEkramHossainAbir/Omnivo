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
