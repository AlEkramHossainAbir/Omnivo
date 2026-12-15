import type { APIRoute } from 'astro';

import { answerReorder } from '../../../server/account-api';

// Step 35a: "Order again".
export const POST: APIRoute = ({ request, locals }) => answerReorder(request, locals.source);
