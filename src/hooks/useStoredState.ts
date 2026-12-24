import { useEffect, useState } from 'react';

/**
 * State remembered in local storage as text. `parse` turns the stored text back
 * into a value (null when it isn't valid); `fallback` applies until then.
 */
export function useStoredState<T extends string | boolean>(key: string, fallback: T, parse: (raw: string) => T | null) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return (raw === null ? null : parse(raw)) ?? fallback;
    } catch {
      // Storage unavailable.
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Storage unavailable or full: the value still applies for this session.
    }
  }, [key, value]);
  return [value, setValue] as const;
}
