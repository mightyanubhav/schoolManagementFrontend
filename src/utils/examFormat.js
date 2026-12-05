// Shared display helpers for exams, admit cards, and report cards.

// "14:30" -> "02:30 PM". Times are stored as 24-hour HH:MM and always shown in 12-hour format.
export function formatTime12(value) {
  if (!/^\d{2}:\d{2}$/.test(value || "")) return "";
  const [hours, minutes] = value.split(":").map(Number);
  return `${String(hours % 12 || 12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
}

export function formatTimeRange(start, end, fallback = "To be announced") {
  if (start && end) return `${formatTime12(start)} - ${formatTime12(end)}`;
  if (start) return formatTime12(start);
  return fallback;
}

// Exam name, then the session chosen at creation (if any), then the term: "Annual Exam 2026-2027 · Term 1".
export function examHeading(group) {
  if (!group) return "";
  const title = group.title || group.name || "";
  return group.term ? `${title} · ${group.term}` : title;
}

// Shifts are chosen manually per subject; stored as 1–4.
export const SHIFT_OPTIONS = [[1, "First Shift"], [2, "Second Shift"], [3, "Third Shift"], [4, "Fourth Shift"]];

export function shiftLabel(shift, fallback = "—") {
  return SHIFT_OPTIONS.find(([value]) => value === Number(shift))?.[1] || fallback;
}
