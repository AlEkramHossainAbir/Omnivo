import type { APIRoute } from 'astro';

import { leavePreview } from '../../../server/design-preview';
import { backPath } from '../../../server/shop-language';

// Step 29e (11.2): the preview bar's "Leave preview". The cookie goes, and the browser goes back to
// the page it was on, drawn as the real shop (or "No shop has this address", for a shop that is not
// open yet). A POST like the language switch: a link would end the preview for anyone a prefetch
// or a crawler led to it. backPath() keeps the way back on this shop
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  return leavePreview(backPath(form?.get('back')), { secure: import.meta.env.PROD });
};
