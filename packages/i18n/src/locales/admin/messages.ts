import type { adminEn } from './en.js';

// The console's words take their shape from English, like Messages (../messages.ts). There is no
// other language to hold to it yet (decision 7), but a later one would get its type from here
export type AdminMessages = typeof adminEn;
