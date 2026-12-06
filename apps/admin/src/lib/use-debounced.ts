import { useEffect, useState } from 'react';

// Step 24d.5: a value, a moment after it stops changing: the bank transfer's quote is asked once
// the person stops clicking, not on every step of a quantity. The ERP app's own
// (apps/app/src/lib/use-debounced.ts); the console never imports the app
export function useDebounced(value: string, ms = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, ms);
    return () => {
      clearTimeout(timer);
    };
  }, [value, ms]);
  return settled;
}
