import type { PlatformAuditEntry } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, CardHeader } from '@omnivo/ui';
import { useMemo } from 'react';

import {
  ACTION_NAMES,
  auditValueText,
  isAuditField,
  isPlatformAuditAction,
  useAuditFormats,
} from '../lib/audit';

// What the team did: the platform's audit log for one workspace (24d.5) or one person (31a). One
// card for both pages, so the two lists of the team's actions never drift apart. Shown to everyone
// who may open the page: Support has no platform.audit.read, and still needs to see who gave days.

// The fields an entry's line shows as a quote, not as a change: the why
const QUOTED_FIELDS: ReadonlySet<string> = new Set(['reason', 'note']);

// What the card needs of the page's useInfiniteQuery, so either page's query fits without naming
// its key's type
export interface HistorySource {
  data: { pages: readonly { items: readonly PlatformAuditEntry[] }[] } | undefined;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

export function HistoryCard({ source, hint }: { source: HistorySource; hint: string }) {
  const { t } = useLocale();
  const formats = useAuditFormats();
  const { data, isError, hasNextPage, isFetchingNextPage, fetchNextPage } = source;
  const entries = useMemo(() => data?.pages.flatMap((page) => page.items), [data]);

  const line = (entry: PlatformAuditEntry) => {
    const changes = Object.entries(entry.changes);
    const quoted = changes.filter(([field]) => QUOTED_FIELDS.has(field));
    const shown = changes.filter(([field]) => !QUOTED_FIELDS.has(field));
    return (
      <li key={entry.id} className="grid gap-1 py-3 first:pt-0 last:pb-0">
        <p className="text-body-sm font-medium text-ink">
          {isPlatformAuditAction(entry.action)
            ? t(`admin.audit.actions.${ACTION_NAMES[entry.action]}`)
            : entry.action}
        </p>
        <p className="text-caption text-ink-3 tabular-nums">
          {t('admin.workspace.historyBy', {
            name: entry.actor?.fullName ?? t('admin.audit.command'),
            date: formats.dateTime(entry.createdAt),
          })}
        </p>
        {quoted.map(([field, change]) => (
          <q key={field} className="text-body-sm text-ink-2">
            {auditValueText(field, change.to, formats)}
          </q>
        ))}
        {shown.length > 0 && (
          <ul className="grid gap-0.5 text-caption text-ink-2">
            {shown.map(([field, change]) => (
              <li key={field} className="break-words">
                <span className="text-ink-3">
                  {isAuditField(field) ? t(`admin.audit.fields.${field}`) : field}:
                </span>{' '}
                {change.from === null
                  ? auditValueText(field, change.to, formats)
                  : `${auditValueText(field, change.from, formats)} → ${auditValueText(field, change.to, formats)}`}
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <Card>
      <CardHeader title={t('admin.workspace.history')} subtitle={hint} />
      <div className="grid gap-3 px-5 pt-3 pb-5">
        {isError ? (
          <p className="text-body-sm text-crit">{t('admin.workspace.historyFailed')}</p>
        ) : !entries ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('admin.workspace.loading')}
          </p>
        ) : entries.length === 0 ? (
          <p className="text-body-sm text-ink-3">{t('admin.workspace.historyEmpty')}</p>
        ) : (
          <ul className="grid divide-y divide-line">{entries.map(line)}</ul>
        )}
        {hasNextPage && (
          <Button
            variant="secondary"
            size="sm"
            className="justify-self-start"
            disabled={isFetchingNextPage}
            onClick={() => {
              void fetchNextPage();
            }}
          >
            {isFetchingNextPage ? t('common.loadingMore') : t('admin.workspace.historyMore')}
          </Button>
        )}
      </div>
    </Card>
  );
}
