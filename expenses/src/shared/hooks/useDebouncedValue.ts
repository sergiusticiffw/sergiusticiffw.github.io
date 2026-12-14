import { useEffect, useState } from 'react';

/** Returns `value` delayed by `delayMs` (latest wins; cleans up on change). */
export const useDebouncedValue = <T,>(value: T, delayMs = 280): T => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
};
