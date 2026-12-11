import { FilterHorizontalIcon, WorkHistoryIcon } from '@hugeicons/core-free-icons';
import {
  PLATFORM_AUDIT_ENTITY_TYPES,
  type PlatformAuditEntityType,
  type PlatformAuditEntry,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  SelectField,
} from '@omnivo/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useCallback, useMemo } from 'react';

import { ApiRequestError } from '../lib/api';
import {
  ACTION_NAMES,
  auditQuery,
  auditValueText,
  isAuditField,
  isPlatformAuditAction,
  useAuditFormats,
} from '../lib/audit';
import { problemText } from '../lib/form-errors';
import { planListQuery, planQuery } from '../lib/plans';
import { initials, teamQuery, useCan } from '../lib/staff';

// Step 23b.7: the platform's audit log (decision 10), platform.audit.read (super admins and
// Finance). Newest first, paged by the server, filtered by kind in the address; a product's page
// links its own history here (?entityType=plan&entityId=…).

const column = dataTableColumns<PlatformAuditEntry>();

type Filter = PlatformAuditEntityType | 'all';

function isFilter(value: string): value is Filter {
  return value === 'all' || PLATFORM_AUDIT_ENTITY_TYPES.some((type) => type === value);
}

const linkClass = 'font-medium text-brand underline-offset-3 hover:underline';

// The names of what an entry was done to. The API's entry has only an id (the log keeps no copy
// of a name that may change), so the page asks the lists it may read: the products (every role
// reads them) and the team (super admins only). Without one, the row still says what was done
function useEntityNames(): Map<string, string> {
  const canSeeTeam = useCan('platform.staff.manage');
  const current = useQuery(planListQuery('current'));
  const archived = useQuery(planListQuery('archived'));
  const team = useQuery({ ...teamQuery(), enabled: canSeeTeam });
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const product of [...(current.data?.items ?? []), ...(archived.data?.items ?? [])]) {
      names.set(product.id, product.name.en);
    }
    for (const member of team.data?.items ?? []) names.set(member.userId, member.fullName);
    return names;
  }, [current.data, archived.data, team.data]);
}

export function AuditPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/audit' });
  const names = useEntityNames();
  const formats = useAuditFormats();
  // Step 24d.5: a workspace's or a payment's entry links to its page, for a role that may open it
  const canSeeWorkspaces = useCan('platform.workspaces.read');
  const canSeePayments = useCan('platform.payments.read');
  // Step 31a: a person's entry links to their page, for a super admin
  const canSeePeople = useCan('platform.accounts.read');
  const { data, isError, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery(auditQuery(search));
  const entries = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);
  // One product's history: its name for the line above the table
  const product = useQuery({
    ...planQuery(search.entityId ?? ''),
    enabled: search.entityType === 'plan' && search.entityId !== undefined,
  });

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = useMemo(() => {
    const { dateTime } = formats;

    // What the entry was done to, under its action: a link to the product or the release, or the
    // person's name. Nothing for a preview link, and nothing when it is the actor themselves
    // (a sign-in, a two-step set up), which the Who column already names
    const subject = (entry: PlatformAuditEntry): ReactNode => {
      if (entry.entityType === 'plan') {
        const name = names.get(entry.entityId);
        return name === undefined ? null : (
          <Link to="/plans/$planId" params={{ planId: entry.entityId }} className={linkClass}>
            {name}
          </Link>
        );
      }
      if (entry.entityType === 'plan_release') {
        // A release's entry writes its number (plan-releases.service.ts)
        const number = entry.changes.number?.to;
        return typeof number === 'number' ? (
          <Link
            to="/releases/$releaseId"
            params={{ releaseId: entry.entityId }}
            className={linkClass}
          >
            {t('admin.audit.release', { number })}
          </Link>
        ) : null;
      }
      if (entry.entityType === 'staff' && entry.entityId !== entry.actor?.id) {
        return names.get(entry.entityId) ?? null;
      }
      // Step 24d.5. The log keeps no workspace names either: the link says what it opens
      if (entry.entityType === 'workspace' && canSeeWorkspaces) {
        return (
          <Link
            to="/workspaces/$tenantId"
            params={{ tenantId: entry.entityId }}
            className={linkClass}
          >
            {t('admin.audit.openWorkspace')}
          </Link>
        );
      }
      if (entry.entityType === 'subscription_payment' && canSeePayments) {
        // A bank transfer's entry writes its receipt number
        const receipt = entry.changes.receiptNo?.to;
        return (
          <Link
            to="/payments/$paymentId"
            params={{ paymentId: entry.entityId }}
            className={linkClass}
          >
            {typeof receipt === 'string' ? receipt : t('admin.audit.openPayment')}
          </Link>
        );
      }
      if (entry.entityType === 'user' && canSeePeople) {
        return (
          <Link to="/people/$userId" params={{ userId: entry.entityId }} className={linkClass}>
            {t('admin.audit.openPerson')}
          </Link>
        );
      }
      return null;
    };

    return column.columns([
      column.accessor((entry) => entry.actor?.fullName ?? t('admin.audit.command'), {
        id: 'who',
        header: t('admin.audit.columns.who'),
        // A paged list sorted in the browser would sort only the rows it has: no sort at all
        enableSorting: false,
        meta: { card: 'title' },
        cell: ({ getValue, row }) => (
          <span className="flex items-center gap-3">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-caption font-semibold text-brand">
              {initials(getValue())}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{getValue()}</span>
              <span className="block truncate text-caption font-normal text-ink-3 tabular-nums">
                {dateTime(row.original.createdAt)}
              </span>
            </span>
          </span>
        ),
      }),
      column.display({
        id: 'what',
        header: t('admin.audit.columns.what'),
        meta: { card: 'subtitle' },
        cell: ({ row }) => {
          const { action } = row.original;
          const thing = subject(row.original);
          return (
            <span className="grid justify-items-start">
              <span>
                {isPlatformAuditAction(action)
                  ? t(`admin.audit.actions.${ACTION_NAMES[action]}`)
                  : action}
              </span>
              {thing !== null && <span className="text-body-sm">{thing}</span>}
            </span>
          );
        },
      }),
      column.display({
        id: 'changes',
        header: t('admin.audit.columns.changes'),
        meta: { card: 'detail' },
        // "Price a month: 1500.00 → 1800.00", one line per changed field. A long value (the lines
        // of a card) wraps; the table scrolls inside its own box, never the page
        cell: ({ row }) => {
          const changes = Object.entries(row.original.changes);
          if (changes.length === 0) return <span className="text-ink-3">—</span>;
          return (
            // whitespace-normal: a phone's card cell is one line (truncate); a change must wrap
            <ul className="grid max-w-[480px] gap-0.5 whitespace-normal">
              {changes.map(([field, change]) => (
                <li key={field} className="break-words">
                  <span className="text-ink-3">
                    {isAuditField(field) ? t(`admin.audit.fields.${field}`) : field}:
                  </span>{' '}
                  {auditValueText(field, change.from, formats)} →{' '}
                  {auditValueText(field, change.to, formats)}
                </li>
              ))}
            </ul>
          );
        },
      }),
    ]);
  }, [t, formats, names, canSeeWorkspaces, canSeePayments, canSeePeople]);

  const filterOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.audit.everything') },
      ...PLATFORM_AUDIT_ENTITY_TYPES.map((type) => ({
        value: type,
        label: t(`admin.audit.entityTypes.${type}`),
      })),
    ],
    [t],
  );

  const filtered = search.entityType !== undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.audit.title')} description={t('admin.audit.description')} />

      {search.entityId === undefined ? (
        <div className="max-w-xs">
          <SelectField
            label={t('admin.audit.show')}
            icon={FilterHorizontalIcon}
            options={filterOptions}
            value={search.entityType ?? 'all'}
            onChange={(event) => {
              const value = event.target.value;
              if (!isFilter(value)) return;
              // In the address, so Back undoes a filter, and a link can open one
              void navigate({ to: '/audit', search: value === 'all' ? {} : { entityType: value } });
            }}
          />
        </div>
      ) : (
        // One thing's history: say whose, and the way back to the whole log
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-ink-2">
          <span className="font-medium text-ink">
            {product.data
              ? t('admin.audit.historyOf', { name: product.data.name.en })
              : t('admin.audit.historyOfThis')}
          </span>
          <Link to="/audit" className={linkClass}>
            {t('admin.audit.showEverything')}
          </Link>
        </p>
      )}

      {isError ? (
        <EmptyState
          tone="crit"
          icon={WorkHistoryIcon}
          title={t('admin.audit.loadFailed')}
          description={error instanceof ApiRequestError ? problemText(error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : (
        entries && (
          <DataTable
            label={t('admin.audit.tableLabel')}
            data={entries}
            columns={columns}
            getRowId={(entry) => entry.id}
            onEndReached={loadMore}
            empty={
              <EmptyState
                icon={WorkHistoryIcon}
                title={t('admin.audit.emptyTitle')}
                description={t(filtered ? 'admin.audit.emptyFiltered' : 'admin.audit.emptyBody')}
              />
            }
            footer={
              isFetchingNextPage && (
                <p className="text-caption text-ink-3">{t('common.loadingMore')}</p>
              )
            }
          />
        )
      )}
    </div>
  );
}
