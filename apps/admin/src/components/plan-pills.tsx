import {
  AddSquareIcon,
  Archive02Icon,
  CheckmarkCircle02Icon,
  FileEditIcon,
  Layers01Icon,
  PuzzleIcon,
} from '@hugeicons/core-free-icons';
import type { PlanProduct, PlanProductType } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

// Step 23b.6: the pills of a product, on the list and on its page.

// The type is a fact, not a state: neutral, with its own icon so the three read apart at a glance.
// The new product's type cards use the same icons
export const TYPE_ICONS = {
  plan: Layers01Icon,
  module: PuzzleIcon,
  addon: AddSquareIcon,
} as const satisfies Record<PlanProductType, unknown>;

export function PlanTypePill({ type }: { type: PlanProductType }) {
  const { t } = useLocale();
  return (
    <Pill tone="neutral" icon={TYPE_ICONS[type]}>
      {t(`admin.product.types.${type}`)}
    </Pill>
  );
}

// Where the product stands. Archived and "not released yet" are neutral: nothing is wrong, and
// nobody has to act (CLAUDE.md: warn is for what someone must act on). Released is good: a release
// has had it, so its code is fixed and the website has shown it
export type PlanStatus = 'archived' | 'notReleased' | 'released';

export function planStatus(product: PlanProduct): PlanStatus {
  if (product.archivedAt !== null) return 'archived';
  return product.released ? 'released' : 'notReleased';
}

const STATUS_PILLS = {
  archived: { tone: 'neutral', icon: Archive02Icon },
  notReleased: { tone: 'neutral', icon: FileEditIcon },
  released: { tone: 'good', icon: CheckmarkCircle02Icon },
} as const satisfies Record<PlanStatus, { tone: string; icon: unknown }>;

export function PlanStatusPill({ product }: { product: PlanProduct }) {
  const { t } = useLocale();
  const status = planStatus(product);
  const pill = STATUS_PILLS[status];
  return (
    <Pill tone={pill.tone} icon={pill.icon}>
      {t(`admin.product.${status}`)}
    </Pill>
  );
}
