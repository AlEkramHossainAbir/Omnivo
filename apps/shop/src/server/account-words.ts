import { formatNumber } from '@omnivo/i18n';

import type { ShopLocale } from '../lib/locale';
import type { AccountRefusal } from './account';

// Step 35a: a refusal in words, with its numbers in the shop's digits ("Wait ১২ মিনিট" in Bangla).
// The three codes with a number are named, so the typed t() checks that each gets its own; a number
// that did not come is left out of the sentence's way with the rule's own value
export function refusalText(
  { t, language }: ShopLocale,
  { code, params = {} }: AccountRefusal,
): string {
  const number = (value: string | number | undefined, otherwise: number): string =>
    formatNumber(typeof value === 'number' ? value : otherwise, language);
  switch (code) {
    case 'shop_account_code_wrong': {
      const left = params.triesLeft;
      const wrong = t('errors.shop_account_code_wrong');
      if (typeof left !== 'number') return wrong;
      return `${wrong} ${t('shop.verify.triesLeft', { count: left, replace: { count: number(left, 0) } })}`;
    }
    case 'shop_account_code_limit':
      return t('errors.shop_account_code_limit', { minutes: number(params.minutes, 60) });
    case 'shop_track_too_many':
      return t('errors.shop_track_too_many', { minutes: number(params.minutes, 15) });
    case 'shop_account_addresses_full':
      return t('errors.shop_account_addresses_full', { max: number(params.max, 5) });
    default:
      return t(`errors.${code}`);
  }
}
