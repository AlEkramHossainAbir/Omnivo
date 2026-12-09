import {
  ArrowTurnBackwardIcon,
  CheckmarkCircle02Icon,
  PaintBoardIcon,
  PlusSignIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  type ConsoleWorkspace,
  consoleDesignRoutes,
  isGrantedDesign,
  SHOP_DESIGN_IDS,
  type ShopDesignId,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  Pill,
  toast,
} from '@omnivo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { call } from '../lib/api';
import { WORKSPACES_KEY, workspaceQuery } from '../lib/console';
import { localTimeZone, useCan } from '../lib/staff';
import { refusalText } from './plan-archive';

// Step 29e (F1): the "Shop designs" card on a workspace's page. Everyone who may open the page
// sees which design its shop draws and which designs the team gave it; only a super admin
// (platform.designs.manage) gives one or takes it back. A public design (Classic) is not listed:
// every shop has it, and the API refuses to grant it (console_design_public).

// The designs the team can give, in the registry's order. Today only Bento
const GRANTED_DESIGNS = SHOP_DESIGN_IDS.filter((id) => isGrantedDesign(id));

// After a grant, a revoke or a refusal. The answer is the workspace, so its page shows it at once;
// its history (a new line) is asked again. A refusal asks for the page again too: a 409
// console_design_in_use means the owner switched to the design a moment ago, and the page then
// shows "In use"
async function settle(
  queryClient: ReturnType<typeof useQueryClient>,
  saved: ConsoleWorkspace | null,
): Promise<void> {
  if (saved !== null) queryClient.setQueryData(workspaceQuery(saved.id).queryKey, saved);
  await queryClient.invalidateQueries({ queryKey: WORKSPACES_KEY });
}

export function ShopDesignsCard({ workspace }: { workspace: ConsoleWorkspace }) {
  const { t, format } = useLocale();
  const queryClient = useQueryClient();
  const canManage = useCan('platform.designs.manage');
  const [takingBack, setTakingBack] = useState<ShopDesignId | null>(null);
  const { designs } = workspace;

  // Give asks nothing first: it only adds a choice to the owner's Design card, and Take back
  // undoes it while the shop does not use it
  const give = useMutation({
    mutationFn: (design: ShopDesignId) =>
      call(consoleDesignRoutes.grantDesign, {
        params: { tenantId: workspace.id },
        body: { design },
      }),
    onSuccess: async (saved, design) => {
      await settle(queryClient, saved);
      toast(
        t('admin.designs.givenDone', {
          design: t(`admin.designs.names.${design}`),
          name: saved.name,
        }),
      );
    },
    onError: () => settle(queryClient, null),
  });

  const nameOf = (design: ShopDesignId) => t(`admin.designs.names.${design}`);

  return (
    <Card>
      <CardHeader title={t('admin.designs.title')} subtitle={t('admin.designs.hint')} />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <p className="text-body-sm text-ink-2">
          {designs.shop === null
            ? t('admin.designs.noShop')
            : t('admin.designs.shopDraws', { design: nameOf(designs.shop) })}
        </p>
        {give.error && <FormAlert message={refusalText(give.error)} />}
        <ul className="grid divide-y divide-line rounded-control border border-line">
          {GRANTED_DESIGNS.map((design) => {
            const grant = designs.granted.find((row) => row.design === design);
            const inUse = designs.shop === design;
            return (
              <li key={design} className="grid gap-2 px-3 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                    <HugeiconsIcon icon={PaintBoardIcon} size={16} strokeWidth={1.5} />
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <span className="text-body-sm font-medium text-ink">{nameOf(design)}</span>
                    <span className="text-caption text-ink-3 tabular-nums">
                      {grant === undefined
                        ? t('admin.designs.notGiven')
                        : grant.grantedBy === null
                          ? t('admin.designs.givenBySystem', {
                              date: format.dateTime(new Date(grant.grantedAt), localTimeZone()),
                            })
                          : t('admin.designs.given', {
                              name: grant.grantedBy.fullName,
                              date: format.dateTime(new Date(grant.grantedAt), localTimeZone()),
                            })}
                    </span>
                  </span>
                  {/* Neutral: a fact about the shop, nothing for the team to do (the app's Design
                      card uses the same pill) */}
                  {inUse && (
                    <Pill tone="neutral" icon={CheckmarkCircle02Icon}>
                      {t('admin.designs.inUse')}
                    </Pill>
                  )}
                  {canManage && grant === undefined && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t('admin.designs.giveLabel', {
                        design: nameOf(design),
                        name: workspace.name,
                      })}
                      disabled={give.isPending}
                      onClick={() => {
                        give.mutate(design);
                      }}
                    >
                      <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                      {t('admin.designs.give')}
                    </Button>
                  )}
                  {/* No Take back while the shop draws it: the API would refuse it (409), and the
                      owner's shop must never lose its look without the owner knowing */}
                  {canManage && grant !== undefined && !inUse && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t('admin.designs.takeBackLabel', {
                        design: nameOf(design),
                        name: workspace.name,
                      })}
                      onClick={() => {
                        setTakingBack(design);
                      }}
                    >
                      <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={17} strokeWidth={1.5} />
                      {t('admin.designs.takeBack')}
                    </Button>
                  )}
                </div>
                {canManage && grant !== undefined && inUse && (
                  <p className="text-caption text-ink-3">{t('admin.designs.inUseHint')}</p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <Dialog
        open={takingBack !== null}
        onOpenChange={(next) => {
          if (!next) setTakingBack(null);
        }}
      >
        {takingBack !== null && (
          <TakeBackDialog
            key={takingBack}
            design={takingBack}
            workspace={workspace}
            onDone={() => {
              setTakingBack(null);
            }}
          />
        )}
      </Dialog>
    </Card>
  );
}

// Take back asks first: the owner may be choosing it on the Design card right now
function TakeBackDialog({
  design,
  workspace,
  onDone,
}: {
  design: ShopDesignId;
  workspace: ConsoleWorkspace;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const words = { design: t(`admin.designs.names.${design}`), name: workspace.name };
  const revoke = useMutation({
    mutationFn: () =>
      call(consoleDesignRoutes.revokeDesign, {
        params: { tenantId: workspace.id },
        body: { design },
      }),
    onSuccess: async (saved) => {
      await settle(queryClient, saved);
      toast(t('admin.designs.takenBack', words));
      onDone();
    },
    // The dialog stays with the reason; the page behind it is asked again
    onError: () => settle(queryClient, null),
  });
  return (
    <DialogContent
      title={t('admin.designs.confirmTitle', words)}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={revoke.isPending}
            onClick={() => {
              revoke.mutate();
            }}
          >
            {t('admin.designs.takeBack')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {revoke.error && <FormAlert message={refusalText(revoke.error)} />}
        <p className="text-body-sm text-ink-2">{t('admin.designs.confirmBody', words)}</p>
      </div>
    </DialogContent>
  );
}
