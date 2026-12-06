import { Search01Icon } from '@hugeicons/core-free-icons';
import { TextField } from '@omnivo/ui';
import { useEffect, useRef, useState } from 'react';

// Step 24d.5: the search box of the Workspaces, Payments and Coupons lists. The box keeps what is
// typed; the page hears it 300 ms after the last key (one request per word, not per key) and puts
// it in the address. `value` is the address's search: Back, or a link, changes it, and the box
// follows
const SEARCH_DELAY_MS = 300;

export function SearchBox({
  label,
  placeholder,
  value,
  onSearch,
}: {
  label: string;
  placeholder: string;
  value: string;
  onSearch: (next: string) => void;
}) {
  const [text, setText] = useState(value);

  // The address changed: the box shows it, unless it is what the box already says (the page's
  // own answer to the typing, which drops a space at the end the person is still typing past).
  // Worked out while rendering, React's way to follow a prop, not in an effect that would draw
  // the old text once first
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== text.trim()) setText(value);
  }

  // The timer lives in a ref: it belongs to the typing, never to a render
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );

  return (
    <TextField
      label={label}
      icon={Search01Icon}
      type="search"
      placeholder={placeholder}
      autoComplete="off"
      spellCheck={false}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          onSearch(next.trim());
        }, SEARCH_DELAY_MS);
      }}
    />
  );
}
