import { QueryClient } from '@tanstack/react-query';

import { ApiRequestError } from './api';

// A 4xx says the same thing however often it is asked (no permission, a wrong id). Only no answer
// and a 5xx are tried again
function shouldRetry(failureCount: number, error: Error): boolean {
  if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

// One client, at module level, so session.ts can clear it outside React
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: shouldRetry,
    },
  },
});
