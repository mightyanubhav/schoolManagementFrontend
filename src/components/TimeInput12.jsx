import { useEffect, useState } from "react";

const HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));

function fromValue(value) {
  if (!/^\d{2}:\d{2}$/.test(value || "")) return { hour: "", minute: "00", period: "AM" };
  const [hours, minutes] = value.split(":").map(Number);
  return { hour: String(hours % 12 || 12), minute: String(minutes).padStart(2, "0"), period: hours >= 12 ? "PM" : "AM" };
}

function toValue({ hour, minute, period }) {
  if (!hour) return "";
  const hours = (Number(hour) % 12) + (period === "PM" ? 12 : 0);
  return `${String(hours).padStart(2, "0")}:${minute}`;
}

/**
 * 12-hour time picker (hour / minute / AM-PM). Reads and emits a 24-hour "HH:MM" string
 * (or "" when cleared) so it stays compatible with what the API stores.
 */
export default function TimeInput12({ value, onChange, label = "Time", disabled = false }) {
  const [parts, setParts] = useState(() => fromValue(value));

  useEffect(() => {
    if (toValue(parts) !== (value || "")) setParts(fromValue(value));
    // Only resync when the controlled value changes from outside.
  }, [value]);

  function update(patch) {
    const next = { ...parts, ...patch };
    setParts(next);
    onChange(toValue(next));
  }

  return (
    <div className="flex items-center gap-1">
      <select aria-label={`${label} hour`} className="input w-[4.5rem] px-2" value={parts.hour} disabled={disabled} onChange={(event) => update({ hour: event.target.value })}>
        <option value="">--</option>
        {HOURS.map((hour) => <option key={hour} value={hour}>{hour.padStart(2, "0")}</option>)}
      </select>
      <span className="text-slate-400">:</span>
      <select aria-label={`${label} minute`} className="input w-[4.5rem] px-2" value={parts.minute} disabled={disabled || !parts.hour} onChange={(event) => update({ minute: event.target.value })}>
        {MINUTES.map((minute) => <option key={minute} value={minute}>{minute}</option>)}
      </select>
      <select aria-label={`${label} AM or PM`} className="input w-[4.75rem] px-2" value={parts.period} disabled={disabled || !parts.hour} onChange={(event) => update({ period: event.target.value })}>
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}
