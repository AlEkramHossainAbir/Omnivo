import { setupWorker } from 'msw/browser';

import { handlers } from './handlers';

// The browser's service worker (public/mockServiceWorker.js) catches each request on its way and
// hands it to a handler here. The console's code thinks it talks to the real API: nothing in
// fetch changes
export const worker = setupWorker(...handlers);
