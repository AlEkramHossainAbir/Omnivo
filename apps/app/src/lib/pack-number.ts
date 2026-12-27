import { plainQuantity } from '@omnivo/contracts';
import type { useLocale } from '@omnivo/i18n';

// Step 43: how many base units a pack holds, or a pack line comes to: "42", and "2.5" for a sack of
// 2.5 kg, which format.number alone rounds to "3". Its own small file, because the Catalog, a
// listing and a shop order all write one
export function packNumber(format: ReturnType<typeof useLocale>['format'], value: string): string {
  const plain = plainQuantity(value);
  return format.number(plain, plain.split('.')[1]?.length ?? 0);
}
