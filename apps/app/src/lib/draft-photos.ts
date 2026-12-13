import {
  type ErrorCode,
  routes,
  STOREFRONT_ALT_MAX,
  STOREFRONT_IMAGES_MAX,
} from '@omnivo/contracts';
import { toast } from '@omnivo/ui';
import { useLocale } from '@omnivo/i18n';
import { useCallback, useState } from 'react';

import { ApiRequestError, call } from './api';
import {
  checkPhotoFile,
  listingFormSchema,
  listingFormValues,
  photoState,
  uploadShopPhoto,
} from './storefront';

// Step 32: "Add photo" on a draft's row in the catalog. The editor's photo card, without the
// editor: the same upload and the same image job, then the listing saved with the photo at its end.
// Kept by the page, not by the row: a virtualized row leaves the DOM when it is scrolled away, and
// its upload must go on

const ASK_MS = 2000;
// The job takes a second or two. After two minutes something is wrong, and the row must not say
// "Preparing…" for ever
const MAX_ASKS = 60;

type Step = 'uploading' | 'preparing';

function refused(code: ErrorCode): ApiRequestError {
  return new ApiRequestError({ title: 'Photo refused', status: 0, detail: code, code });
}

async function savePhoto(
  listingId: string,
  file: File,
  timeZone: string,
  onStep: (step: Step) => void,
): Promise<string> {
  const problem = checkPhotoFile(file);
  if (problem !== null) throw refused(problem);
  const { id, state: first } = await uploadShopPhoto(file, () => {
    onStep('uploading');
  });
  onStep('preparing');
  let state = first;
  for (let asks = 0; state.status === 'processing' && asks < MAX_ASKS; asks += 1) {
    await new Promise((resolve) => setTimeout(resolve, ASK_MS));
    state = photoState(await call(routes.storefront.getUpload, { params: { id } }));
  }
  if (state.status === 'failed') throw refused(state.code);
  if (state.status !== 'ready') throw refused('storefront_image_not_ready');

  // Read now, not from the list: the save sends every field back, so it must start from what the
  // listing is this moment. Someone else's save in between is a version_conflict, never lost
  const listing = await call(routes.storefront.getListing, { params: { id: listingId } });
  const values = listingFormValues(listing, timeZone);
  if (values.images.length >= STOREFRONT_IMAGES_MAX) throw refused('too_long');
  const saved = await call(routes.storefront.updateListing, {
    params: { id: listingId },
    body: listingFormSchema(timeZone).parse({
      ...values,
      // A photo needs words for who can't see it; the listing's name is a true start, and the
      // editor changes it
      images: [...values.images, { id, alt: listing.name.slice(0, STOREFRONT_ALT_MAX) }],
    }),
  });
  return saved.name;
}

export function useDraftPhotos(
  timeZone: string,
  refresh: () => Promise<void>,
): {
  steps: ReadonlyMap<string, Step>;
  failure: ErrorCode | null;
  add: (listingId: string, file: File) => void;
} {
  const { t } = useLocale();
  const [steps, setSteps] = useState<ReadonlyMap<string, Step>>(new Map());
  const [failure, setFailure] = useState<ErrorCode | null>(null);

  const add = useCallback(
    (listingId: string, file: File) => {
      const setStep = (step: Step | null) => {
        setSteps((current) => {
          const next = new Map(current);
          if (step === null) next.delete(listingId);
          else next.set(listingId, step);
          return next;
        });
      };
      setFailure(null);
      setStep('uploading');
      savePhoto(listingId, file, timeZone, setStep)
        .then(async (name) => {
          // The list first, so the row says "Ready to show" the moment "Preparing…" goes, and a
          // "Show in the shop" right after it sends the new version
          await refresh();
          toast(t('storefront.catalog.photoAdded', { name }));
        })
        .catch((error: unknown) => {
          setFailure(error instanceof ApiRequestError ? error.code : 'unknown_error');
        })
        .finally(() => {
          setStep(null);
        });
    },
    [refresh, t, timeZone],
  );
  return { steps, failure, add };
}
