import { adminPlanRoutes, type PlanProduct } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, DialogClose, DialogContent, FormAlert, toast } from '@omnivo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ApiRequestError, call } from '../lib/api';
import { problemText } from '../lib/form-errors';
import { PLANS_KEY, planQuery } from '../lib/plans';

// Step 23b.6: archive and restore, from the list's row menu and from a product's page.

// A refusal's words for a dialog or a toast (a version clash; plan_move_edge after someone else
// moved it). Not an ApiRequestError = a bug in our own code, which still gets words
export function refusalText(error: unknown): string {
  return error instanceof ApiRequestError ? problemText(error) : 'unknown_error';
}

// After an archive or a restore: the product's page shows the saved row at once, and every list
// and price history is asked again (the current list's order changed: an archived product has no
// place in it, and a restored one goes last)
async function settle(queryClient: ReturnType<typeof useQueryClient>, saved: PlanProduct) {
  queryClient.setQueryData(planQuery(saved.id).queryKey, saved);
  await queryClient.invalidateQueries({ queryKey: PLANS_KEY });
}

// Archive asks first: the next release leaves the product out, so the website stops selling it.
// The dialog is the content only; the page owns the <Dialog> and its open state
export function ArchiveDialog({
  product,
  onDone,
}: {
  product: PlanProduct;
  onDone: (saved: PlanProduct) => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const archive = useMutation({
    mutationFn: () =>
      call(adminPlanRoutes.archiveProduct, {
        params: { id: product.id },
        body: { version: product.version },
      }),
    onSuccess: async (saved) => {
      await settle(queryClient, saved);
      toast(t('admin.plans.archived', { name: saved.name.en }));
      onDone(saved);
    },
  });
  return (
    <DialogContent
      title={t('admin.plans.confirmArchive', { name: product.name.en })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={archive.isPending}
            onClick={() => {
              archive.mutate();
            }}
          >
            {t('admin.plans.archive')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {/* version_conflict: someone changed it meanwhile. Cancel, and the page shows theirs */}
        {archive.error && <FormAlert message={refusalText(archive.error)} />}
        <p className="text-body-sm text-ink-2">{t('admin.plans.archiveBody')}</p>
      </div>
    </DialogContent>
  );
}

// Restore does not ask: nothing changes on the website until the next publish either. A refusal
// has no dialog to show it in, so the toast says it
export function useRestorePlan(onDone?: (saved: PlanProduct) => void) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (product: PlanProduct) =>
      call(adminPlanRoutes.restoreProduct, {
        params: { id: product.id },
        body: { version: product.version },
      }),
    onSuccess: async (saved) => {
      await settle(queryClient, saved);
      toast(t('admin.plans.restored', { name: saved.name.en }));
      onDone?.(saved);
    },
    onError: (error) => {
      toast(refusalText(error));
    },
  });
}
