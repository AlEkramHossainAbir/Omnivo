import { countryName } from '@omnivo/contracts/countries';
import type { Language } from '@omnivo/i18n';

import { ORIGIN_BADGE } from '../../lib/origin-badge';

// Step 46: components/OriginBadge.astro for the checkout's lines, which React draws. The names come
// from their own entry, never '@omnivo/contracts' (zod, in the browser)
export function OriginBadge({
  country,
  language,
  label,
  design,
}: {
  country: string;
  language: Language;
  // "Made in", from the island's words
  label: string;
  design: keyof typeof ORIGIN_BADGE;
}) {
  return (
    <span data-origin className={ORIGIN_BADGE[design]}>
      <span className="sr-only">{label}: </span>
      {countryName(country, language)}
    </span>
  );
}
