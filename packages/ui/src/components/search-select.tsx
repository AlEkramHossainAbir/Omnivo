import type { IconSvgElement } from '@hugeicons/react';
import { type Ref, useMemo, useState } from 'react';

import { PATH_SEPARATOR, type SearchSelectOption } from '../lib/tree.js';
import { Combobox, type ComboboxOption } from './combobox.js';

interface SearchSelectProps {
  id?: string;
  name?: string;
  // The chosen option's value, or '' for none
  value: string;
  options: readonly SearchSelectOption[];
  onChange: (value: string) => void;
  onBlur?: () => void;
  // FormField's field.ref: on an error, react-hook-form focuses the button
  ref?: Ref<HTMLButtonElement>;
  icon?: IconSvgElement | undefined;
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  // What the button says while nothing is chosen
  placeholder?: string | undefined;
  searchPlaceholder?: string | undefined;
  emptyText?: string | undefined;
  'aria-label'?: string | undefined;
  'aria-describedby'?: string | undefined;
}

// Both sides lowered the same way, so "FACE" finds "Face wash". toLocaleLowerCase leaves Bangla as
// it is (it has no case), so a Bangla name is found by its own letters.
const fold = (text: string) => text.toLocaleLowerCase();

// A select for a list that is already in the page but too long to scroll (categories): the
// Combobox's look and keys, with the search done here instead of on the server. A short fixed list
// (currency, month) stays a native select: it opens the phone's own picker and needs no script.
export function SearchSelect({
  value,
  options,
  onChange,
  placeholder,
  ...rest
}: SearchSelectProps) {
  const [search, setSearch] = useState('');

  const shown = useMemo<ComboboxOption[]>(() => {
    const query = fold(search.trim());
    // Nothing typed: the whole tree, indented
    if (query === '') {
      return options.map((option) => ({
        value: option.value,
        label: option.label,
        depth: option.depth,
      }));
    }
    // Typed: the matches as a flat list, each with its path under it (indenting a list with its
    // parents left out would only look broken)
    return options
      .filter((option) => fold(`${option.label} ${option.path ?? ''}`).includes(query))
      .map((option) => ({ value: option.value, label: option.label, detail: option.path }));
  }, [options, search]);

  const chosen = options.find((option) => option.value === value);
  // The button shows the whole path: "Face wash" alone could be under two parents
  const selectedLabel =
    chosen === undefined
      ? null
      : chosen.path === undefined
        ? chosen.label
        : `${chosen.path}${PATH_SEPARATOR}${chosen.label}`;

  return (
    <Combobox
      {...rest}
      value={value}
      selectedLabel={selectedLabel}
      options={shown}
      search={search}
      onSearchChange={setSearch}
      onChange={(next) => {
        onChange(next);
      }}
      placeholder={placeholder}
    />
  );
}
