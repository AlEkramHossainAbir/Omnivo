import {
  ArrowLeft01Icon,
  Building06Icon,
  CrownIcon,
  Delete02Icon,
  MailSend01Icon,
  MailValidation01Icon,
  UserBlock01Icon,
  UserCheck01Icon,
  UserSearch01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { type ConsolePerson, consolePeopleRoutes } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, CardHeader, Dialog, EmptyState, PageHeader, Pill, toast } from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';

import { AccountStatusPill, EmailPill, TeamPill } from '../components/console-pills';
import { HistoryCard } from '../components/history-card';
import { Notice } from '../components/notice';
import { type PersonAction, PersonActionDialog } from '../components/person-action-dialog';
import { PersonDeleteDialog } from '../components/person-delete-dialog';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { personHistoryKey, personHistoryQuery, personQuery } from '../lib/people';
import { localTimeZone, useCan } from '../lib/staff';

// Step 31a (P12): one person, platform.accounts.read. Their email, their sign-ins, their
// workspaces and what the team did to their account. The buttons need platform.accounts.manage
// and never show for someone on the team (P7). No primary button: none of the actions is the
// page's main job, and a turn-off should never look like the thing to click.

const linkClass = 'font-medium text-brand underline-offset-3 hover:underline';

function BackToList() {
  const { t } = useLocale();
  return (
    <Link
      to="/people"
      className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
    >
      <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
      {t('admin.person.back')}
    </Link>
  );
}

function PersonView({ person }: { person: ConsolePerson }) {
  const { t, format } = useLocale();
  const canManage = useCan('platform.accounts.manage') && !person.isStaff;
  const navigate = useNavigate();
  const [action, setAction] = useState<PersonAction | null>(null);
  // Step 31b: the delete has a dialog of its own (a preview, then the email typed again)
  const [deleting, setDeleting] = useState(false);
  const disabled = person.disabledAt !== null;
  const history = useInfiniteQuery(personHistoryQuery(person.id));

  const actions = canManage && (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setAction(disabled ? 'enable' : 'disable');
        }}
      >
        <HugeiconsIcon
          icon={disabled ? UserCheck01Icon : UserBlock01Icon}
          size={17}
          strokeWidth={1.5}
        />
        {t(disabled ? 'admin.person.turnOn' : 'admin.person.turnOff')}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          setDeleting(true);
        }}
      >
        <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.5} />
        {t('admin.person.deleteAccount')}
      </Button>
    </>
  );

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <BackToList />
        <PageHeader
          title={person.fullName}
          description={
            <>
              <span className="mb-2 flex flex-wrap items-center gap-2">
                <EmailPill confirmed={person.emailConfirmed} />
                <AccountStatusPill disabled={disabled} />
                {person.isStaff && <TeamPill />}
              </span>
              <a href={`mailto:${person.email}`} className={`break-all ${linkClass}`}>
                {person.email}
              </a>
              {' · '}
              {t('admin.person.joined', { date: format.date(new Date(person.createdAt)) })}
            </>
          }
          actions={actions}
        />
      </div>

      {person.disabledAt !== null && (
        <Notice icon={UserBlock01Icon}>
          {person.disabledBy === null
            ? t('admin.person.disabledNoticeNoName', {
                date: format.dateTime(new Date(person.disabledAt), localTimeZone()),
              })
            : t('admin.person.disabledNotice', {
                date: format.dateTime(new Date(person.disabledAt), localTimeZone()),
                name: person.disabledBy.fullName,
              })}
        </Notice>
      )}
      {person.isStaff && (
        <Notice
          action={
            <Link to="/team" className={linkClass}>
              {t('admin.person.teamLink')}
            </Link>
          }
        >
          {t('admin.person.teamNotice')}
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <EmailCard
          person={person}
          canManage={canManage}
          onConfirm={() => {
            setAction('confirm');
          }}
        />
        <SignInCard person={person} />
        <div className="lg:col-span-2">
          <WorkspacesCard person={person} />
        </div>
        <div className="lg:col-span-2">
          <HistoryCard source={history} hint={t('admin.person.historyHint')} />
        </div>
      </div>

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        {action !== null && (
          <PersonActionDialog
            key={action}
            action={action}
            person={person}
            onDone={() => {
              setAction(null);
            }}
          />
        )}
      </Dialog>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        {deleting && (
          <PersonDeleteDialog
            userId={person.id}
            onDeleted={() => {
              setDeleting(false);
              // replace: Back must not open the deleted person's 404
              void navigate({ to: '/people', replace: true });
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The email: confirmed or not, the link's state in one sentence, and the two ways to help

function EmailCard({
  person,
  canManage,
  onConfirm,
}: {
  person: ConsolePerson;
  canManage: boolean;
  onConfirm: () => void;
}) {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  // The clock is read once when the card mounts, not on every render (react-hooks/purity). A link
  // that ends while the page stays open says so after the next reload or refetch
  const [now] = useState(Date.now);
  const at = (iso: string) => format.dateTime(new Date(iso), localTimeZone());
  const link = person.emailLink;

  const sendLink = useMutation({
    mutationFn: (version: number) =>
      call(consolePeopleRoutes.sendLink, { params: { userId: person.id }, body: { version } }),
    onSuccess: (saved) => {
      queryClient.setQueryData(personQuery(saved.id).queryKey, saved);
      toast(t('admin.person.linkSent', { email: saved.email }));
      void queryClient.invalidateQueries({ queryKey: personHistoryKey(saved.id) });
    },
    onError: (error) => {
      toast(error instanceof ApiRequestError ? problemText(error) : t('errors.unknown_error'));
      if (error instanceof ApiRequestError && error.code === 'version_conflict') {
        void queryClient.invalidateQueries({ queryKey: personQuery(person.id).queryKey });
      }
    },
  });

  let sentence: string;
  if (person.emailConfirmed) {
    sentence =
      link === null
        ? t('admin.person.confirmedByInvitation')
        : link.confirmedAt === null
          ? t('admin.person.confirmed')
          : t('admin.person.confirmedByLink', { date: at(link.confirmedAt) });
  } else if (link === null) {
    sentence = t('admin.person.noLink');
  } else if (link.sentAt === null) {
    sentence = t('admin.person.linkOnItsWay');
  } else if (new Date(link.expiresAt).getTime() <= now) {
    sentence = t('admin.person.linkEnded', { date: at(link.expiresAt) });
  } else {
    sentence = t('admin.person.linkSentUntil', {
      sent: at(link.sentAt),
      until: at(link.expiresAt),
    });
  }

  // Only while it can help: not confirmed, not turned off, with the manage key (P10)
  const helps = canManage && !person.emailConfirmed && person.disabledAt === null;

  return (
    <Card>
      <CardHeader title={t('admin.person.email')} subtitle={t('admin.person.emailHint')} />
      <div className="grid gap-3 px-5 pt-3 pb-5">
        <p className="text-body-sm text-ink-2 tabular-nums">{sentence}</p>
        {helps && (
          <div className="flex flex-wrap gap-2">
            {link !== null && (
              <Button
                variant="secondary"
                size="sm"
                disabled={sendLink.isPending}
                onClick={() => {
                  sendLink.mutate(person.version);
                }}
              >
                <HugeiconsIcon icon={MailSend01Icon} size={17} strokeWidth={1.5} />
                {sendLink.isPending ? t('admin.person.sending') : t('admin.person.sendLink')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onConfirm}>
              <HugeiconsIcon icon={MailValidation01Icon} size={17} strokeWidth={1.5} />
              {t('admin.person.markConfirmed')}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The sign-ins

function SignInCard({ person }: { person: ConsolePerson }) {
  const { t, format } = useLocale();
  const row = (label: string, value: string, muted: boolean) => (
    <div className="grid gap-0.5">
      <dt className="text-caption text-ink-3">{label}</dt>
      <dd className={muted ? 'text-body-sm text-ink-3' : 'text-body-sm text-ink tabular-nums'}>
        {value}
      </dd>
    </div>
  );
  return (
    <Card>
      <CardHeader title={t('admin.person.signIn')} subtitle={t('admin.person.signInHint')} />
      <dl className="grid gap-3 px-5 pt-3 pb-5">
        {row(
          t('admin.person.lastSignedIn'),
          person.lastSignedInAt === null
            ? t('admin.person.notKnown')
            : format.dateTime(new Date(person.lastSignedInAt), localTimeZone()),
          person.lastSignedInAt === null,
        )}
        {row(
          t('admin.person.openSignIns'),
          person.openSignIns === 0
            ? t('admin.person.none')
            : t('admin.person.openSignInsCount', { count: person.openSignIns }),
          person.openSignIns === 0,
        )}
      </dl>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The workspaces: a link to each (the console reads nothing inside them), whether they own it,
// and their devices there

function WorkspacesCard({ person }: { person: ConsolePerson }) {
  const { t, format } = useLocale();
  const canSeeWorkspaces = useCan('platform.workspaces.read');
  return (
    <Card>
      <CardHeader
        title={t('admin.person.workspaces')}
        subtitle={t('admin.person.workspacesHint')}
      />
      {person.workspaces.length === 0 ? (
        <p className="px-5 pt-3 pb-5 text-body-sm text-ink-3">{t('admin.person.noWorkspaces')}</p>
      ) : (
        <ul className="grid divide-y divide-line px-5 pt-1 pb-2">
          {person.workspaces.map((workspace) => (
            <li key={workspace.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                <HugeiconsIcon icon={Building06Icon} size={16} strokeWidth={1.5} />
              </span>
              <span className="grid min-w-0 flex-1 basis-48">
                {canSeeWorkspaces ? (
                  <Link
                    to="/workspaces/$tenantId"
                    params={{ tenantId: workspace.id }}
                    className={`truncate text-body-sm ${linkClass}`}
                  >
                    {workspace.name}
                  </Link>
                ) : (
                  <span className="truncate text-body-sm font-medium text-ink">
                    {workspace.name}
                  </span>
                )}
                <span className="truncate font-mono text-caption text-ink-3">
                  {workspace.subdomain}
                </span>
              </span>
              <span className="grid justify-items-start gap-1 sm:justify-items-end">
                <span className="flex flex-wrap items-center gap-2">
                  {workspace.onlyOwner && (
                    <span className="text-caption text-ink-3">{t('admin.person.onlyOwner')}</span>
                  )}
                  {workspace.owner && (
                    <Pill tone="neutral" icon={CrownIcon}>
                      {t('admin.person.owner')}
                    </Pill>
                  )}
                </span>
                <span className="text-caption text-ink-3 tabular-nums">
                  {t('admin.person.workspaceJoined', {
                    date: format.date(new Date(workspace.joinedAt)),
                  })}
                  {' · '}
                  {workspace.activeDevices === 0
                    ? t('admin.person.noDevice')
                    : workspace.lastSyncAt === null
                      ? t('admin.person.devicesNeverSynced', { count: workspace.activeDevices })
                      : t('admin.person.devices', {
                          count: workspace.activeDevices,
                          date: format.dateTime(new Date(workspace.lastSyncAt), localTimeZone()),
                        })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The page

export function PersonPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { userId } = useParams({ from: '/console/people/$userId' });
  const person = useQuery(personQuery(userId));

  if (person.isError) {
    const missing = person.error instanceof ApiRequestError && person.error.status === 404;
    return (
      <div className="grid gap-5">
        <BackToList />
        <EmptyState
          tone="crit"
          icon={UserSearch01Icon}
          title={t(missing ? 'admin.person.notFound' : 'admin.person.loadFailed')}
          description={
            !missing && person.error instanceof ApiRequestError ? problemText(person.error) : ''
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                if (missing) void navigate({ to: '/people' });
                else void person.refetch();
              }}
            >
              {missing ? t('admin.person.back') : t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }
  if (!person.data) return null;
  return <PersonView key={person.data.id} person={person.data} />;
}
