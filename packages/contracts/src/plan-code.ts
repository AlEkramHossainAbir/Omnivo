import { z } from 'zod';

import { errorCode } from './errors.js';

// The code names the product in links and, from step 24, on every subscription (growth,
// payroll_addon). Lower case, digits and underscores, starting with a letter, so it is safe in a
// URL and in a log line.
//
// Its own file, not plans.ts: the sign-up form (auth.ts) needs it, and the sign-up form is in the
// app's first load. plans.ts builds the console's plan schemas at its top level, and the bundler
// cannot prove those calls are free of side effects, so importing one schema from it brought the
// whole file (about 1.6 KB gzipped) into every first load. plans.ts re-exports it
export const planCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, errorCode('plan_code_format'));
