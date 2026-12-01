import {
  ArrowLeft01Icon,
  ArrowTurnBackwardIcon,
  CheckmarkCircle02Icon,
  PackageIcon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  adminPlanReleaseRoutes,
  PLAN_RELEASE_NOTE_MAX,
  type PlanRelease,
  type PlanSnapshotProduct,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  dataTableColumns,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  PageHeader,
  Pill,
  SectionHeader,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useMemo, useState } from 'react';

import { Notice } from '../components/notice';
import { refusalText } from '../components/plan-archive';
import { PlanTypePill } from '../components/plan-pills';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, useEntitlementLines, usePriceLines } from '../lib/plans';
import { DRAFT_KEY, draftQuery, releaseQuery } from '../lib/releases';
import { localTimeZone, useCan } from '../lib/staff';

// Step 23b.7: one release (decision 8), platform.plans.read: when it was published, by whom, its
// note, and the products it sells, read from its snapshot. "Put this release back" publishes the
// snapshot again as the next release (platform.plans.publish).

const column = dataTableColumns<PlanSnapshotProduct>();

export function ReleasePage() {
  const { t } = useLocale();
  const { releaseId } = useParams({ from: '/console/releases/$releaseId' });
  const release = useQuery(releaseQuery(releaseId));

  if (release.isError) {
    const missing = release.error instanceof ApiRequestError && release.error.status === 404;
    return (
      <EmptyState
        tone="crit"
        icon={PackageIcon}
        title={t(missing ? 'admin.release.notFound' : 'admin.release.loadFailed')}
        description={
          !missing && release.error instanceof ApiRequestError ? problemText(release.error) : ''
        }
        action={
          missing ? (
            <Link
              to="/releases"
              className="font-medium text-brand underline-offset-3 hover:underline"
            >
              {t('admin.release.back')}
            </Link>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                void release.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          )
        }
      />
    );
  }
  if (!release.data) return null;
  return <ReleaseView release={release.data} />;
}

function ReleaseView({ release }: { release: PlanRelease }) {
  const { t, format } = useLocale();
  const canPublish = useCan('platform.plans.publish');
  const priceLines = usePriceLines();
  const givesLines = useEntitlementLines();
  // The release on the website now, from the draft's answer: whether this one is it, and the
  // number a restore is based on
  const draft = useQuery(draftQuery());
  const live = draft.data?.live ?? null;
  const isLive = live?.id === release.id;
  const [restoring, setRestoring] = useState(false);

  const columns = useMemo(
    () =>
      column.columns([
        column.display({
          id: 'product',
          header: t('admin.release.columns.product'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="grid">
              <span className="font-medium text-ink">{row.original.name.en}</span>
              <span className="font-mono text-caption font-normal text-ink-3">
                {row.original.code}
              </span>
            </span>
          ),
        }),
        column.display({
          id: 'type',
          header: t('admin.release.columns.type'),
          meta: { card: 'subtitle' },
          cell: ({ row }) => <PlanTypePill type={row.original.type} />,
        }),
        column.display({
          id: 'price',
          header: t('admin.release.columns.price'),
          meta: { card: 'detail' },
          cell: ({ row }) => (
            <span className="grid whitespace-nowrap tabular-nums">
              {priceLines(row.original).map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          ),
        }),
        column.display({
          id: 'website',
          header: t('admin.release.columns.website'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const { showOnWebsite, highlight } = row.original;
            let words = t('admin.plans.hidden');
            if (showOnWebsite) {
              words = t(highlight ? 'admin.plans.highlighted' : 'admin.plans.shown');
            }
            return (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2">
                <HugeiconsIcon
                  icon={showOnWebsite ? ViewIcon : ViewOffSlashIcon}
                  size={16}
                  strokeWidth={1.5}
                  className="shrink-0 text-ink-3"
                />
                {words}
              </span>
            );
          },
        }),
        column.display({
          id: 'gives',
          header: t('admin.release.columns.gives'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const lines = givesLines(row.original.entitlements);
            if (lines.length === 0) {
              return <span className="text-ink-3">{t('admin.release.givesNothing')}</span>;
            }
            return (
              <ul className="grid gap-0.5 whitespace-normal text-ink-2 tabular-nums">
                {lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            );
          },
        }),
      ]),
    [t, priceLines, givesLines],
  );

  const title = t('admin.releases.number', { number: release.number });
  // Not on the one on the website: putting it back would change nothing (plan_release_unchanged).
  // Not before the draft has answered: the restore needs the live number it is based on
  const restore = canPublish && !isLive && draft.data !== undefined && (
    <Button
      variant="secondary"
      onClick={() => {
        setRestoring(true);
      }}
    >
      <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={17} strokeWidth={1.5} />
      {t('admin.release.restore')}
    </Button>
  );

  const facts: { label: string; value: string }[] = [
    {
      label: t('admin.release.published'),
      value: format.dateTime(new Date(release.publishedAt), localTimeZone()),
    },
    { label: t('admin.release.by'), value: release.publishedBy?.name ?? '—' },
    ...(release.restoredFrom === null
      ? []
      : [
          {
            label: t('admin.release.restoredFrom'),
            value: t('admin.release.restoredFromValue', { number: release.restoredFrom }),
          },
        ]),
    { label: t('admin.release.note'), value: release.note ?? '—' },
  ];

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-2.5">
        <Link
          to="/releases"
          className="inline-flex items-center gap-1 justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
          {t('admin.release.back')}
        </Link>
        <PageHeader
          title={title}
          description={
            isLive ? (
              <span className="mt-1 flex">
                <Pill tone="good" icon={CheckmarkCircle02Icon}>
                  {t('admin.releases.live')}
                </Pill>
              </span>
            ) : undefined
          }
          actions={restore}
        />
      </div>
      {isLive && <Notice>{t('admin.release.liveNotice')}</Notice>}

      <Card className="max-w-[880px]">
        <CardHeader title={t('admin.release.facts')} />
        {/* Two columns from sm; the note takes a whole row (it can be 200 characters) */}
        <dl className="grid gap-x-6 gap-y-3 px-5 pt-3 pb-5 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="grid min-w-0 gap-0.5 sm:last:col-span-2">
              <dt className="text-caption text-ink-3">{fact.label}</dt>
              <dd className="text-body-sm break-words text-ink tabular-nums">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid gap-3">
        <SectionHeader
          title={t('admin.release.products')}
          subtitle={t('admin.release.productsHint')}
        />
        <DataTable
          label={t('admin.release.productsLabel', { number: release.number })}
          data={release.snapshot.products}
          columns={columns}
          getRowId={(row) => row.id}
          empty={
            <EmptyState
              icon={PackageIcon}
              title={t('admin.release.noProducts')}
              description={t('admin.release.noProductsBody')}
            />
          }
        />
      </div>

      <Dialog open={restoring} onOpenChange={setRestoring}>
        {restoring && (
          <RestoreDialog
            release={release}
            basedOn={live?.number ?? null}
            onDone={() => {
              setRestoring(false);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// A release never changes, so undoing one is publishing an earlier snapshot again, as a new
// release. basedOn: the live number this page saw, as Publish sends it
function RestoreDialog({
  release,
  basedOn,
  onDone,
}: {
  release: PlanRelease;
  basedOn: number | null;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const next = (basedOn ?? 0) + 1;

  const restore = useMutation({
    mutationFn: () =>
      call(adminPlanReleaseRoutes.restore, {
        params: { id: release.id },
        body: { note, basedOn },
      }),
    onSuccess: async (made) => {
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      toast(t('admin.release.restored', { next: made.number, number: release.number }));
      onDone();
      await navigate({ to: '/releases/$releaseId', params: { releaseId: made.id } });
    },
    // Someone published meanwhile, or the website already shows these plans: the page asks
    // again, so the button and the live pill are right once the dialog is closed
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
    },
  });

  const noteError =
    restore.error instanceof ApiRequestError
      ? restore.error.problem.fieldErrors?.note?.[0]
      : undefined;

  return (
    <DialogContent
      title={t('admin.release.restoreTitle', { number: release.number })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={restore.isPending}
            onClick={() => {
              restore.mutate();
            }}
          >
            {t('admin.release.restoreSubmit', { next })}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {restore.error && noteError === undefined && (
          <FormAlert message={refusalText(restore.error)} />
        )}
        <p className="text-body-sm text-ink-2">
          {t('admin.release.restoreBody', { next, number: release.number })}
        </p>
        <TextAreaField
          label={t('admin.publish.note')}
          optional
          hint={t('admin.publish.noteHint')}
          maxLength={PLAN_RELEASE_NOTE_MAX}
          value={note}
          error={noteError}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </div>
    </DialogContent>
  );
}
