import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';

// The neutral document notice of the ERP app (CLAUDE.md → Document notice: subtle, ink-2,
// InformationCircle), for a line that says what happened and is no error: the sign-in ended after
// its 12 hours. The ERP's DocumentNotice lives in apps/app, which the console never imports.
// Step 23b.6: an optional action at the end of the line (Restore on an archived product), which
// wraps under the words on a phone, as the ERP's notice does
export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <p
      role="status"
      className="flex flex-wrap items-start gap-x-2 gap-y-1 rounded-control bg-subtle px-3 py-2.5 text-body-sm text-ink-2"
    >
      <HugeiconsIcon
        icon={InformationCircleIcon}
        size={17}
        strokeWidth={1.5}
        className="mt-px shrink-0"
      />
      <span className="min-w-0 flex-1 basis-60">{children}</span>
      {action}
    </p>
  );
}
