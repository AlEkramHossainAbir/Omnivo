import { Alert02Icon, Clock01Icon, HourglassIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';

// Step 24c (decision C7): one full-width line over every page, only when someone has something to
// do about the plan. brand while the days run out, warn when they are nearly gone or have ended,
// crit once the workspace is read only. Icon plus words, never colour alone. It has no close
// button: it goes away when the plan is paid, not when it is waved off.
export type PlanBannerTone = 'brand' | 'warn' | 'crit';

const TONES = {
  brand: 'border-brand-line bg-brand-soft text-brand',
  warn: 'border-warn/30 bg-warn-bg text-warn',
  crit: 'border-crit/30 bg-crit-bg text-crit',
} satisfies Record<PlanBannerTone, string>;

const ICONS = {
  brand: Clock01Icon,
  warn: HourglassIcon,
  crit: Alert02Icon,
} satisfies Record<PlanBannerTone, IconSvgElement>;

export function PlanBanner({
  tone,
  label,
  icon,
  action,
  children,
}: {
  tone: PlanBannerTone;
  // The region's name for a screen reader ("Plan"), so the line can be found as a landmark
  label: string;
  icon?: IconSvgElement | undefined;
  // A text link ("Choose a plan"). It takes the banner's own colour, not brand: a brand link on
  // the warn or crit fill would be a second accent
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    // px-4 / px-8: the page's own gutters, so the words start where the page title starts.
    // print:hidden: a printed invoice never carries the workspace's plan
    <section
      aria-label={label}
      className={cn(
        'flex flex-wrap items-start gap-x-2 gap-y-1 border-b px-4 py-2.5 text-body-sm min-[860px]:px-8 print:hidden',
        TONES[tone],
      )}
    >
      <HugeiconsIcon
        icon={icon ?? ICONS[tone]}
        size={17}
        strokeWidth={1.5}
        className="mt-px shrink-0"
      />
      {/* basis-60: on a phone the link wraps under the words instead of squeezing them */}
      <p className="min-w-0 flex-1 basis-60">{children}</p>
      {action && (
        <span className="shrink-0 font-medium [&_a]:underline-offset-[3px] [&_a:hover]:underline">
          {action}
        </span>
      )}
    </section>
  );
}
