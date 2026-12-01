import { LinkSquare02Icon, Rocket01Icon, ViewIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  adminPlanReleaseRoutes,
  PLAN_RELEASE_NOTE_MAX,
  type PlanDraft,
  type PlanPreviewLink,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  DialogClose,
  DialogContent,
  EmptyState,
  FormAlert,
  PageHeader,
  TextAreaField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { Notice } from '../components/notice';
import { ChangeList } from '../components/plan-changes';
import { refusalText } from '../components/plan-archive';
import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY } from '../lib/plans';
import { DRAFT_KEY, draftQuery, previewUrl, WEBSITE_URL } from '../lib/releases';
import { localTimeZone, useCan } from '../lib/staff';

// Step 23b.7: Publish (decisions 8 and 9), platform.plans.read to see it. What the next release
// changes against the one on the website, the preview link, and Publish itself, which needs
// platform.plans.publish.

export function PublishPage() {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const canPublish = useCan('platform.plans.publish');
  const draft = useQuery(draftQuery());
  // The draft the dialog shows, frozen when it opens (decision 74). null = the dialog is shut
  const [confirming, setConfirming] = useState<PlanDraft | null>(null);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<PlanPreviewLink | null>(null);

  // The draft is asked for again first, so the dialog lists what the release will really hold. A
  // product changed in another tab since the page loaded would otherwise be published unseen: the
  // API checks only that nobody published meanwhile (basedOn), not that the draft is the same
  const startPublish = async () => {
    setChecking(true);
    try {
      const fresh = await queryClient.query({ ...draftQuery(), staleTime: 0 });
      if (fresh.changes.length === 0) toast(t('admin.publish.nothingNow'));
      else setConfirming(fresh);
    } catch (error) {
      toast(refusalText(error));
    } finally {
      setChecking(false);
    }
  };

  if (draft.isError) {
    return (
      <div className="grid max-w-[880px] grid-cols-1 gap-5">
        <PageHeader title={t('admin.publish.title')} description={t('admin.publish.description')} />
        <EmptyState
          tone="crit"
          icon={Rocket01Icon}
          title={t('admin.publish.loadFailed')}
          description={draft.error instanceof ApiRequestError ? problemText(draft.error) : ''}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void draft.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      </div>
    );
  }

  const data = draft.data;
  const changes = data?.changes ?? [];
  const live = data?.live ?? null;

  let liveLine = t('admin.publish.none');
  if (live !== null) {
    const date = format.dateTime(new Date(live.publishedAt), localTimeZone());
    liveLine =
      live.publishedBy === null
        ? t('admin.publish.liveNobody', { number: live.number, date })
        : t('admin.publish.live', { number: live.number, date, name: live.publishedBy.name });
  }

  const actions = (
    <>
      {WEBSITE_URL !== null && <PreviewButton onMade={setPreview} />}
      {canPublish && (
        <Button
          disabled={data === undefined || changes.length === 0 || checking}
          onClick={() => {
            void startPublish();
          }}
        >
          <HugeiconsIcon icon={Rocket01Icon} size={17} strokeWidth={1.5} />
          {checking ? t('admin.publish.checking') : t('admin.publish.publish')}
        </Button>
      )}
    </>
  );

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <PageHeader
        title={t('admin.publish.title')}
        description={t('admin.publish.description')}
        actions={actions}
      />
      {data && <p className="-mt-2 text-label text-ink-3 tabular-nums">{liveLine}</p>}
      {WEBSITE_URL !== null && preview !== null && (
        <PreviewLine website={WEBSITE_URL} link={preview} />
      )}
      {!canPublish && <Notice>{t('admin.publish.readOnly')}</Notice>}

      {data &&
        (changes.length === 0 ? (
          <EmptyState
            icon={Rocket01Icon}
            title={t('admin.publish.emptyTitle')}
            description={t('admin.publish.emptyBody')}
          />
        ) : (
          <Card>
            <CardHeader
              title={t('admin.publish.changes')}
              subtitle={t('admin.publish.changesHint', { count: changes.length })}
            />
            <div className="px-5 pt-3 pb-5">
              <ChangeList changes={changes} label={t('admin.publish.listLabel')} />
            </div>
          </Card>
        ))}

      <Dialog
        open={confirming !== null}
        onOpenChange={(next) => {
          if (!next) setConfirming(null);
        }}
      >
        {confirming !== null && (
          <PublishDialog
            draft={confirming}
            onDone={() => {
              setConfirming(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

// The check before a release (decision 9): every change, an optional note, and the release's
// number. basedOn is the release the person saw: if someone published since, the API refuses
// (plan_release_conflict) rather than publish over a release this person never saw
function PublishDialog({ draft, onDone }: { draft: PlanDraft; onDone: () => void }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const basedOn = draft.live?.number ?? null;
  const next = (basedOn ?? 0) + 1;

  const publish = useMutation({
    mutationFn: () => call(adminPlanReleaseRoutes.publish, { body: { note, basedOn } }),
    onSuccess: async (release) => {
      // The draft's change list, the releases and every product's status (Released) changed
      await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
      toast(t('admin.publish.published', { number: release.number }));
      onDone();
      await navigate({ to: '/releases/$releaseId', params: { releaseId: release.id } });
    },
    // A clash or "nothing to publish" means the page behind is old: it is asked again, and the
    // dialog keeps the words until the person closes it and looks
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: DRAFT_KEY });
    },
  });

  // A field error is the note's (too long); anything else goes on top, with its words
  const noteError =
    publish.error instanceof ApiRequestError
      ? publish.error.problem.fieldErrors?.note?.[0]
      : undefined;

  return (
    <DialogContent
      title={t('admin.publish.confirmTitle', { number: next })}
      // The list can be long: at most 560px wide, and the dialog scrolls inside (ui's Dialog)
      className="max-w-[560px]"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={publish.isPending}
            onClick={() => {
              publish.mutate();
            }}
          >
            {publish.isPending
              ? t('admin.publish.submitting')
              : t('admin.publish.submit', { number: next })}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {publish.error && noteError === undefined && (
          <FormAlert message={refusalText(publish.error)} />
        )}
        <p className="text-body-sm text-ink-2">
          {t('admin.publish.confirmBody', { number: next })}
        </p>
        <ChangeList changes={draft.changes} label={t('admin.publish.listLabel')} />
        <TextAreaField
          label={t('admin.publish.note')}
          optional
          hint={t('admin.publish.noteHint')}
          placeholder={t('admin.publish.notePlaceholder')}
          // The box can't take more than the API keeps; the API still checks it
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

// Decision 9: a preview link for the website, only once the console knows the website's address
// (step 23c). Each click makes a new link that works for 15 minutes (PLAN_PREVIEW_MINUTES)
function PreviewButton({ onMade }: { onMade: (link: PlanPreviewLink) => void }) {
  const { t } = useLocale();
  const make = useMutation({
    mutationFn: () => call(adminPlanReleaseRoutes.previewLink),
    onSuccess: onMade,
    onError: (error) => {
      toast(refusalText(error));
    },
  });
  return (
    <Button
      variant="secondary"
      disabled={make.isPending}
      onClick={() => {
        make.mutate();
      }}
    >
      <HugeiconsIcon icon={ViewIcon} size={17} strokeWidth={1.5} />
      {make.isPending ? t('admin.publish.previewing') : t('admin.publish.preview')}
    </Button>
  );
}

// The link as a real link to click, not opened by a script: a window opened after a request has
// answered is a pop-up, which most browsers block
function PreviewLine({ website, link }: { website: string; link: PlanPreviewLink }) {
  const { t, format } = useLocale();
  return (
    <p role="status" className="-mt-2 text-label text-ink-3">
      {t('admin.publish.previewReady', {
        time: format.time(new Date(link.expiresAt), localTimeZone()),
      })}{' '}
      {/* noreferrer: the website never learns the console's address from this click */}
      <a
        href={previewUrl(website, link.token)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-medium text-brand underline-offset-3 hover:underline"
      >
        {t('admin.publish.openPreview')}
        <HugeiconsIcon icon={LinkSquare02Icon} size={14} strokeWidth={1.5} />
      </a>
    </p>
  );
}
