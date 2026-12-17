import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { cn, controlBoxClass, type SearchSelect } from '@omnivo/ui';
import { type ComponentProps, lazy, Suspense } from 'react';

const Picker = lazy(() => import('./search-select-chunk'));

type Props = ComponentProps<typeof SearchSelect>;

// SearchSelect for a page whose chunk is at its budget (the listing editor): the picker loads in its
// own chunk. Until it is there, the box is drawn as it will look, with the chosen name, so nothing
// moves when it arrives; it is not focusable for that moment.
export function LazySearchSelect(props: Props) {
  const chosen = props.options.find((option) => option.value === props.value);
  const label =
    chosen === undefined
      ? (props.placeholder ?? '')
      : chosen.path === undefined
        ? chosen.label
        : `${chosen.path} › ${chosen.label}`;
  return (
    <Suspense
      fallback={
        <div className={cn(controlBoxClass(false), 'py-2.5 text-body')} aria-hidden>
          {props.icon && (
            <HugeiconsIcon
              icon={props.icon}
              size={17}
              strokeWidth={1.5}
              className="shrink-0 text-ink-3"
            />
          )}
          <span className={cn('min-w-0 flex-1 truncate', chosen === undefined && 'text-ink-3')}>
            {label}
          </span>
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            size={16}
            strokeWidth={1.5}
            className="shrink-0 text-ink-3"
          />
        </div>
      }
    >
      <Picker {...props} />
    </Suspense>
  );
}
