import { useEffect, useState } from "react";

/** Valeur qui ne suit `value` qu'après `delayMs` sans changement : évite une requête par frappe dans un champ de recherche. */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
