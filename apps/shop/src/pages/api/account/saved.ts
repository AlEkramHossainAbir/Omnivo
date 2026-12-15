import type { APIRoute } from 'astro';

import { answerSaved } from '../../../server/account-api';

// Step 35a: the signed-in shopper's saved items (lib/saved-account.ts)
export const POST: APIRoute = ({ request, locals }) =>
  answerSaved(request, locals.source, { secure: import.meta.env.PROD });
