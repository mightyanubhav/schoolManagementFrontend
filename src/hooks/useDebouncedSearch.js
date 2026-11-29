import { useEffect, useRef, useState } from "react";

export function useDebouncedSearch(value, onDebounce) {
  const [debouncedValue, setDebouncedValue] = useState("");
  const onDebounceRef = useRef(onDebounce);

  useEffect(() => {
    onDebounceRef.current = onDebounce;
  }, [onDebounce]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const trimmedValue = value.trim();
      onDebounceRef.current?.();
      setDebouncedValue(trimmedValue.length >= 2 ? trimmedValue : "");
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [value]);

  return debouncedValue;
}
