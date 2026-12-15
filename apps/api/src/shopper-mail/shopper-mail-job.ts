import { LANGUAGE_CODES, SHOP_CODE_LENGTH } from '@omnivo/contracts';
import { z } from 'zod';

// Step 35a: one sign-in code for a shop's shopper, as the API hands it to the worker. Like an SMS
// (sms/sms-job.ts) and for the same reason: the code is a secret, so it never goes into the outbox
// table. The job is deleted the moment it is sent, or has failed for good.

export const SHOPPER_MAIL_QUEUE = 'shopper-mail';
export const SHOPPER_CODE_JOB = 'shopper.code';

// The worker checks the job like any data from Redis
export const shopperCodeJobSchema = z.object({
  to: z.email(),
  shopName: z.string().min(1),
  language: z.enum(LANGUAGE_CODES),
  code: z.string().length(SHOP_CODE_LENGTH),
});

export type ShopperCodeJob = z.infer<typeof shopperCodeJobSchema>;
