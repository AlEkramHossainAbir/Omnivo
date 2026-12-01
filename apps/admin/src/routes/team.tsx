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
