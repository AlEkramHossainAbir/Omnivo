import { Button } from '@omnivo/ui';
import type { ReactNode } from 'react';

// Step 32: what to do with the ticked rows of a table. Under the table and sticky, like the
// SaveBar: above it, the first tick would push every row down under the pointer
export function SelectionBar({
  label,
  summary,
  clearLabel,
  onClear,
  children,
}: {
  label: string;
  summary: ReactNode;
  clearLabel: string;
  onClear: () => void;
  // The bar's one primary button, and a line of why it is off
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-5 py-3 shadow-md"
    >
      <p role="status" className="text-body-sm font-medium text-ink tabular-nums">
        {summary}
      </p>
      <Button variant="secondary" size="sm" onClick={onClear}>
        {clearLabel}
      </Button>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">{children}</div>
    </section>
  );
}
