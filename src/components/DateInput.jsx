import { useEffect, useRef, useState } from "react";
import { displayToIso, isoToDisplay } from "../utils/date";

function formatTyped(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  let text = digits.slice(0, 2);
  if (digits.length > 2) text += `/${digits.slice(2, 4)}`;
  if (digits.length > 4) text += `/${digits.slice(4)}`;
  return text;
}

/**
 * Date field that always shows and accepts dd/mm/yyyy, whatever the browser's language.
 * Reads and emits "yyyy-mm-dd" (or "" when cleared), the same value a native date input uses.
 * The calendar button opens the browser's own date picker.
 */
export default function DateInput({
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  className = "input",
  wrapperClassName = "relative block w-full",
  ...rest
}) {
  const textRef = useRef(null);
  const pickerRef = useRef(null);
  const [text, setText] = useState(() => isoToDisplay(value));

  useEffect(() => {
    if (displayToIso(text) !== (value || "")) setText(isoToDisplay(value));
    // Only resync when the controlled value changes from outside.
  }, [value]);

  useEffect(() => {
    const input = textRef.current;
    if (!input) return;
    const iso = displayToIso(text);
    let message = "";
    if (text && !iso) message = "Enter the date as dd/mm/yyyy";
    else if (iso && min && iso < min) message = `Date must be on or after ${isoToDisplay(min)}`;
    else if (iso && max && iso > max) message = `Date must be on or before ${isoToDisplay(max)}`;
    input.setCustomValidity(message);
  }, [text, min, max]);

  function handleType(event) {
    const next = formatTyped(event.target.value);
    setText(next);
    if (!next) onChange("");
    else {
      const iso = displayToIso(next);
      if (iso) onChange(iso);
    }
  }

  function openPicker() {
    const picker = pickerRef.current;
    if (!picker || disabled) return;
    try {
      picker.showPicker();
    } catch {
      picker.focus();
      picker.click();
    }
  }

  return (
    <span className={wrapperClassName}>
      <input
        {...rest}
        ref={textRef}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        autoComplete="off"
        maxLength={10}
        className={`${className} pr-10`}
        value={text}
        required={required}
        disabled={disabled}
        onChange={handleType}
        onBlur={() => { if (text && !displayToIso(text)) textRef.current?.reportValidity(); }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Open calendar"
        disabled={disabled}
        onClick={openPicker}
        className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4" aria-hidden="true">
          <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
          <path d="M3 8.5h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
        </svg>
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0"
        value={value || ""}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => { setText(isoToDisplay(event.target.value)); onChange(event.target.value); }}
      />
    </span>
  );
}
