import { i18n } from './i18n.js';
import { adminEn } from './locales/admin/en.js';
import type { AdminMessages } from './locales/admin/messages.js';

// Step 23b: the Admin console's words, the way '@omnivo/i18n/shop' adds the shop's (shop.ts). The
// console imports the main entry too: errors.* and the ui components' own words (Close, Searching…)
// live there. This entry adds `admin` to the same i18next instance and the same `translation`
// namespace, so the keys are `admin.*` and nothing else changes.

// What makes t('admin.signIn.title') type-check, in the console only: a program sees this merge
// only when it imports this file (types.ts explains the interface). In the ERP app and the shop,
// t('admin.…') stays a compile error
declare module './types.js' {
  interface Translation {
    admin: AdminMessages;
  }
}

// English only (decision 7), so the words are added once, at import, and there is no loader. The
// console never calls setLanguage(): it is on its own address, where no language was ever stored,
// so the main entry starts it in English. deep = true merges `admin` into English's words instead
// of replacing them
i18n.addResourceBundle('en', 'translation', { admin: adminEn }, true, true);

export type { AdminMessages };
