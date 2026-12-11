import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { cn } from '@omnivo/ui';
import type { ReactNode } from 'react';

// The neutral document notice of the ERP app (CLAUDE.md → Document notice: subtle, ink-2,
// InformationCircle), for a line that says what happened and is no error: the sign-in ended after
// its 12 hours. The ERP's DocumentNotice lives in apps/app, which the console never imports.
// Step 23b.6: an optional action at the end of the line (Restore on an archived product), which
// wraps under the words on a phone, as the ERP's notice does.
// Step 31a: its own icon (a turned-off account's UserBlock01), and the warn tone for what someone
// must act on (an only owner about to lose their sign-in), as the ERP's notice has
const TONES = {
  neutral: 'bg-subtle text-ink-2',
  warn: 'bg-warn-bg text-warn',
} as const;

export function Notice({
  children,
  action,
  icon = InformationCircleIcon,
  tone = 'neutral',
}: {
  children: ReactNode;
  action?: ReactNode;
  icon?: IconSvgElement;
  tone?: keyof typeof TONES;
}) {
  return (
    <p
      role="status"
      className={cn(
        'flex flex-wrap items-start gap-x-2 gap-y-1 rounded-control px-3 py-2.5 text-body-sm',
        TONES[tone],
      )}
    >
      <HugeiconsIcon icon={icon} size={17} strokeWidth={1.5} className="mt-px shrink-0" />
      <span className="min-w-0 flex-1 basis-60">{children}</span>
      {action}
    </p>
  );
}
