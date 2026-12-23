import { consoleCleanupRoutes } from '@omnivo/contracts';
import { queryOptions } from '@tanstack/react-query';

import { call } from './api';

// Step 41 (41.5): the Cleanup page's one read. No page of its own in the address: the API answers
// the first 200 of each list, in the job's order
export function cleanupQuery() {
  return queryOptions({
    queryKey: ['cleanup'],
    queryFn: () => call(consoleCleanupRoutes.read, {}),
  });
}
