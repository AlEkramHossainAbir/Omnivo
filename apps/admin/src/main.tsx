import './styles.css';
// The console's words (admin.*). This import also starts i18next in English (the main entry)
// before the first render, so the first paint never shows a key
import '@omnivo/i18n/admin';

import { Toaster } from '@omnivo/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { API_URL } from './lib/api';
import { queryClient } from './lib/query-client';
import { router } from './router';

// Step 23b.8: `pnpm dev:mock` (vite --mode mock) answers the API from MSW's handlers, with no API,
// Postgres or Docker. A production build sets DEV to false, and the minifier drops this branch and
// its import(): msw never reaches the bundle (the `mocks-only-in-dev` rule in .dependency-cruiser.cjs
// keeps it that way)
async function enableMocking(): Promise<void> {
  if (!import.meta.env.DEV || import.meta.env.MODE !== 'mock') return;
  const { worker } = await import('./mocks/browser');
  await worker.start({
    // A request to the API with no handler is an error in the console's log; the fonts and Vite's
    // own requests pass by quietly
    onUnhandledRequest(request, print) {
      if (request.url.startsWith(API_URL)) print.error();
    },
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root is missing from index.html');
}

// After the worker has started: the first request (the refresh that restores a sign-in) would
// otherwise go out before the mock can answer it
void enableMocking().then(() => {
  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
      {/* Outside the routes: a toast stays when the page changes */}
      <Toaster />
    </StrictMode>,
  );
});
