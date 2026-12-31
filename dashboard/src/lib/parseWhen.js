// Reads a typed day or time ("yesterday", "dec 28", "friday 5pm") for moving a
// Log entry, using the same reading as Work except that a log looks backwards.
import { tokenize } from "./capture/tokenize";
import { findDates } from "./capture/extractors/dates";
import { findTimes } from "./capture/extractors/times";
import { fromDateKey, toDateKey } from "../constants/work";
import { distanceField, secondsFromDigits } from "./log";

const WEEKDAY = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i;
const longest = (spans) => [...spans].sort((a, b) => b.to - b.from - (a.to - a.from) || b.from - a.from)[0];

// The new time in ms for an entry logged at `from`: whatever isn't typed (the
// day or the time) stays as it was. Null when it can't be read or is ahead.
export function parseWhen(input, from, now = new Date()) {
  // The field shows "Tue, Dec 29", so an edit of that may keep the weekday.
  const tokens = tokenize(String(input || "").trim().replace(/^[a-z]{3,9},\s*/i, ""));
  if (!tokens.length) return null;
  const date = longest(findDates(tokens, { now }));
  const clock = longest(findTimes(tokens));
  const used = [date, clock].filter(Boolean);
  // Every word has to be part of the day or the time.
  if (!tokens.every((token, i) => used.some((span) => i >= span.from && i <= span.to))) return null;

  const when = new Date(from);
  if (date) {
    const day = fromDateKey(date.value);
    if (date.value > toDateKey(now)) {
      const words = tokens.slice(date.from, date.to + 1).map((token) => token.raw).join(" ");
      if (/tomorrow|next/i.test(words)) return null;
      if (WEEKDAY.test(words)) day.setDate(day.getDate() - 7);
      else day.setFullYear(day.getFullYear() - 1);
    }
    when.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  }
  if (clock) {
    const [h, m] = clock.value.split(":").map(Number);
    when.setHours(h, m, 0, 0);
  }
  return when <= now ? when.getTime() : null;
}

// The typed number for this tracker, or 0 if the word isn't one.
function readValue(exercise, word) {
  if (exercise.kind === "time") return /^\d{1,2}(:\d{2}){1,2}$|^\d{1,6}$/.test(word) ? secondsFromDigits(word) : 0;
  const value = /^\d*\.?\d+$/.test(word) ? Math.round(Number(word) * 100) / 100 : 0;
  return exercise.kind === "scale" && value > 10 ? 0 : value;
}

// A new entry: the number and, optionally, when, in either order ("20
// yesterday", "friday 7:52 1mi"). Yes/no trackers only need the when. Null if
// unreadable.
export function parseNew(exercise, input, now = new Date()) {
  let rest = String(input || "").trim();
  if (!rest) return null;
  const x = {};

  const distance = distanceField(exercise);
  const found = distance && /(?:^|\s)(\d*\.?\d+)\s*(?:mi|miles?|km|k)(?=\s|$)/i.exec(rest);
  if (found) {
    x[distance.id] = Number(found[1]);
    rest = rest.replace(found[0], "").trim();
  }

  const whenOf = (text) => (text ? parseWhen(text, now.getTime(), now) : now.getTime());
  if (exercise.kind === "check") {
    const at = whenOf(rest);
    return at === null ? null : { value: 1, x, at };
  }

  // The number is usually first or last; a day can hold a number too ("dec 28
  // 20"), so take the first one that leaves a readable day behind.
  const words = rest.split(/\s+/);
  const order = [0, words.length - 1, ...words.keys()];
  for (const i of order) {
    const value = readValue(exercise, words[i] || "");
    if (!(value > 0)) continue;
    const at = whenOf(words.filter((_, j) => j !== i).join(" "));
    if (at !== null) return { value, x, at };
  }
  return null;
}
