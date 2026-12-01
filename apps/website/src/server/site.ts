import { API_URL, APP_URL } from 'astro:env/server';

import { websiteConfigOf } from './config';
import { createPlanReader } from './plan-reader';
import { createPreviewReader } from './preview-reader';

// Step 23c: the website server's one config and one plan reader, made when the first page imports
// this file. One reader per process, because it keeps the last good answer (plan-reader.ts). Only
// the pages import this file: the unit tests use config.ts and the readers, which do not need
// Astro's env module.
export const config = websiteConfigOf(APP_URL, API_URL);

export const plans = createPlanReader({ apiUrl: config.apiUrl });

// Part 3: the preview page's reader. It keeps nothing, so one per process is only for tidiness
export const previews = createPreviewReader({ apiUrl: config.apiUrl });
