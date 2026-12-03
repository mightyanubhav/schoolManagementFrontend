// Every date shown in the app uses dd/mm/yyyy.

function pad(value) {
  return String(value).padStart(2, "0");
}

// A plain "yyyy-mm-dd" value (what date fields send to the API) is read as that calendar day,
// so it never shifts a day because of the time zone.
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(value);
}

/** Formats any date-like value as dd/mm/yyyy, or returns `fallback` when empty or invalid. */
export function formatDate(value, fallback = "—") {
  if (value == null || value === "") return fallback;
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** "yyyy-mm-dd" → "dd/mm/yyyy" (empty string when not a valid ISO day). */
export function isoToDisplay(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** "dd/mm/yyyy" → "yyyy-mm-dd", or "" when it is not a real calendar day. */
export function displayToIso(text) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text || "");
  if (!match) return "";
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) return "";
  return `${year}-${month}-${day}`;
}

/** A stored date → "yyyy-mm-dd" for a date field (local calendar day). */
export function toDateInput(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) && value.length <= 10) return value.slice(0, 10);
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
