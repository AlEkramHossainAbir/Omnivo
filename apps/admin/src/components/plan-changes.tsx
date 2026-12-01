import { AddCircleIcon, Archive02Icon, Edit02Icon } from '@hugeicons/core-free-icons';
import type { PlanChange, PlanChangeKind } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

import { useChangeLines } from '../lib/releases';

// Step 23b.7: what the next release changes, one row per product, on the Publish page and in its
// dialog (decision 9: the dialog's list is the check before a release).

// Neutral, each with its own icon: a change is not good or bad, and nobody has to act on it. The
// icons tell the three apart at a glance; the words say it for a screen reader
const KIND_ICONS = {
  added: AddCircleIcon,
  removed: Archive02Icon,
  changed: Edit02Icon,
} as const satisfies Record<PlanChangeKind, unknown>;

export function ChangeList({ changes, label }: { changes: readonly PlanChange[]; label: string }) {
  const { t } = useLocale();
  const lines = useChangeLines();
  return (
    // A real list: a screen reader says "list, 3 items" before it reads them
    <ul aria-label={label} className="divide-y divide-line rounded-control border border-line">
      {changes.map((change) => (
        <li key={change.productId} className="grid gap-1.5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-ink">{change.name}</span>
            <span className="font-mono text-caption text-ink-3">{change.code}</span>
            <Pill tone="neutral" icon={KIND_ICONS[change.kind]}>
              {t(`admin.change.kinds.${change.kind}`)}
            </Pill>
          </div>
          <ul className="grid gap-0.5 text-body-sm text-ink-2 tabular-nums">
            {lines(change).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
