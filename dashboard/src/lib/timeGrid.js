import { addDaysKey, fromDateKey, toDateKey } from "../constants/work";
import { dayBlocks, dayEntries, planMinutes } from "./planner";
import { layoutBlocks, minutesOf, monthMatrix, weekMatrix } from "./calendar";

// The time grid behind the calendar: which days are on screen, what sits on
// each, and the arithmetic of dragging things around it. No React here.

export const SNAP = 15;
export const MIN_LENGTH = 15;
export const DAY_MINUTES = 24 * 60;
export const LENGTH_CHOICES = [30, 60, 120, 180, 240];

export const VIEWS = [
  { id: "day", label: "Day", days: 1 },
  { id: "3day", label: "3 days", days: 3 },
  { id: "week", label: "Week", days: 7 },
  { id: "month", label: "Month", days: 42 },
];

export const viewDays = (view) => (VIEWS.find((v) => v.id === view) || VIEWS[2]).days;

/** The date keys on screen for a view that includes `anchor`. */
export function daysFor(view, anchor) {
  if (view === "week") return weekMatrix(anchor).map((day) => day.key);
  if (view === "month") {
    const d = fromDateKey(anchor);
    return monthMatrix(d.getFullYear(), d.getMonth()).flat().map((day) => day.key);
  }
  return Array.from({ length: viewDays(view) }, (_, i) => addDaysKey(anchor, i));
}

/** One screen over, backwards or forwards. */
export function shiftAnchor(view, anchor, direction) {
  if (view !== "month") return addDaysKey(anchor, direction * viewDays(view));
  const d = fromDateKey(anchor);
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + direction, 1));
}

export const snap = (minutes, step = SNAP) => Math.round(minutes / step) * step;

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export const pad = (n) => String(n).padStart(2, "0");
export const timeOf = (minutes) => {
  const m = clamp(Math.round(minutes), 0, DAY_MINUTES - 1);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

/** "3:15 PM", or "3 PM" on the hour. */
export function clockLabel(minutes) {
  const m = ((Math.round(minutes) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const h = Math.floor(m / 60);
  const min = m % 60;
  const hour = h % 12 || 12;
  return `${hour}${min ? `:${pad(min)}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** "12:40 – 2:10 PM", keeping both halves of the day only when they differ. */
export function rangeLabel(start, end) {
  const a = clockLabel(start);
  const b = clockLabel(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}

export function lengthLabel(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/**
 * What kind of thing a calendar entry is, which decides how it looks and what
 * a drag writes:
 *   google: an event from Google Calendar
 *   event:  an event made here (it has its own day and time)
 *   block:  work or a to-do planned into a time slot, only shown here
 */
export function kindOf(entry) {
  if (entry.source === "google") return "google";
  if (entry.when?.mode === "event") return "event";
  return "block";
}

/**
 * A day's contents: all-day events on top, timed blocks laid out side by side,
 * and the day's list (planned for the day, not given a time yet).
 */
export function dayContents(entries, dateKey) {
  const { fixed, timed, tray } = dayEntries(entries, dateKey);
  const allDay = fixed.filter((entry) => !entry.when.time);
  const blocks = layoutBlocks(dayBlocks(fixed, timed).map((block) => ({ ...block, kind: kindOf(block.item) })));
  return { allDay, blocks, tray };
}

/** Length of a planned block, or of an event from its times. */
export function entryLength(entry) {
  if (kindOf(entry) === "block") return planMinutes(entry);
  const start = minutesOf(entry.when.time);
  const end = entry.when.endTime ? minutesOf(entry.when.endTime) : start + 60;
  return Math.max(MIN_LENGTH, end - start);
}

/**
 * Where a drag lands. `mode` is "move" (the whole block) or "resize" (its end).
 * Moves keep the length and stay within the day; resizes keep the start.
 */
export function dragResult({ start, end }, mode, deltaMinutes, dayDelta = 0) {
  const length = end - start;
  if (mode === "resize") {
    const newEnd = clamp(snap(end + deltaMinutes), start + MIN_LENGTH, DAY_MINUTES);
    return { dayDelta: 0, start, end: newEnd };
  }
  const newStart = clamp(snap(start + deltaMinutes), 0, DAY_MINUTES - length);
  return { dayDelta, start: newStart, end: newStart + length };
}

/** The range a press-and-drag on empty time covers, at least one snap long. */
export function selectionRange(fromMinutes, toMinutes) {
  const a = snap(Math.min(fromMinutes, toMinutes), SNAP);
  let b = snap(Math.max(fromMinutes, toMinutes), SNAP);
  if (b - a < SNAP) b = a + SNAP;
  return { start: clamp(a, 0, DAY_MINUTES - SNAP), end: clamp(b, SNAP, DAY_MINUTES) };
}

/** "Wed, Dec 30" */
export function dayTitle(dateKey) {
  return fromDateKey(dateKey).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "December 2026", or "Dec 2026 – Jan 2027" across a year or month. */
export function rangeTitle(days, view, anchor) {
  if (view === "month") {
    const d = fromDateKey(anchor);
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }
  const first = fromDateKey(days[0]);
  const last = fromDateKey(days[days.length - 1]);
  const month = (d, style = "long") => d.toLocaleDateString("en-US", { month: style });
  if (first.getMonth() === last.getMonth()) return `${month(first)} ${first.getFullYear()}`;
  if (first.getFullYear() === last.getFullYear()) return `${month(first, "short")} – ${month(last, "short")} ${last.getFullYear()}`;
  return `${month(first, "short")} ${first.getFullYear()} – ${month(last, "short")} ${last.getFullYear()}`;
}

export const todayKeyNow = () => toDateKey(new Date());
