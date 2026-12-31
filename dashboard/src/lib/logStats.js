// Streaks, heatmaps, goals and summary stats for the Log tab. Pure functions.

import { addDaysKey, fromDateKey, todayKey } from "../constants/work";
import {
  activeFields,
  bestValue,
  dateKeyOf,
  distanceField,
  distanceOf,
  formatDistance,
  formatDuration,
  formatValue,
  isRun,
  sameDistance,
} from "./log";

// Weeks start on Monday.
export function weekStart(key) {
  const day = fromDateKey(key).getDay(); // 0 = Sunday
  return addDaysKey(key, -((day + 6) % 7));
}

export const daysWithEntries = (trackers, setsById) => {
  const days = new Set();
  for (const exercise of trackers) {
    for (const set of setsById[exercise.id] || []) days.add(dateKeyOf(set.at));
  }
  return days;
};

// The longest run of days in a row, for trackers without a weekly goal.
export function bestDayStreak(days) {
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of Array.from(days).sort()) {
    run = previous && addDaysKey(previous, 1) === key ? run + 1 : 1;
    best = Math.max(best, run);
    previous = key;
  }
  return best;
}

// "Hit `goal` days in a week" streak. The current week never breaks it: it
// counts once it's hit, and otherwise shows as in progress.
export function weekStreak(days, goal, today = todayKey()) {
  const thisWeek = weekStart(today);
  const countWeek = (start) => {
    let n = 0;
    for (let i = 0; i < 7; i += 1) if (days.has(addDaysKey(start, i))) n += 1;
    return n;
  };
  const current = countWeek(thisWeek);
  const metNow = current >= goal;

  let streak = 0;
  let week = addDaysKey(thisWeek, -7);
  while (countWeek(week) >= goal) {
    streak += 1;
    week = addDaysKey(week, -7);
  }
  if (metNow) streak += 1;

  // Best ever: scan back to the first logged day.
  const first = Array.from(days).sort()[0];
  let best = 0;
  let run = 0;
  if (first) {
    for (let start = weekStart(first); start <= thisWeek; start = addDaysKey(start, 7)) {
      if (countWeek(start) >= goal) {
        run += 1;
        best = Math.max(best, run);
      } else if (start !== thisWeek) run = 0;
    }
  }
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const key = addDaysKey(thisWeek, i);
    return { key, done: days.has(key), future: key > today };
  });
  return { current, goal, streak, best: Math.max(best, streak), metNow, weekDays };
}

// How much happened each day, for the heatmap: reps, distance, the highest
// 1-10, or the number of entries.
export function dayAmounts(trackers, setsById) {
  const amounts = new Map();
  for (const exercise of trackers) {
    for (const set of setsById[exercise.id] || []) {
      const key = dateKeyOf(set.at);
      let add = 1;
      if (exercise.kind === "count") add = set.value;
      else if (isRun(exercise)) add = distanceOf(exercise, set) || 1;
      if (exercise.kind === "scale") amounts.set(key, Math.max(amounts.get(key) || 0, set.value));
      else amounts.set(key, (amounts.get(key) || 0) + add);
    }
  }
  return amounts;
}

// Columns of weeks (Monday first) ending this week: [[{ key, level 0-4, amount }]].
export function heatmapWeeks(amounts, weeks = 26, today = todayKey()) {
  const values = Array.from(amounts.values());
  const max = values.length ? Math.max(...values) : 0;
  const level = (amount) => (!amount ? 0 : max ? Math.min(4, Math.ceil((amount / max) * 4)) : 1);
  const lastStart = weekStart(today);
  const columns = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const start = addDaysKey(lastStart, -7 * w);
    columns.push(
      Array.from({ length: 7 }, (_, i) => {
        const key = addDaysKey(start, i);
        const amount = amounts.get(key) || 0;
        return { key, amount, level: key > today ? -1 : level(amount) };
      })
    );
  }
  return columns;
}

// --- Goals ---------------------------------------------------------------
//
// users/{uid}/goals/{id}
//   { type: "reach" | "total" | "weekly", trackerId? | group?, target,
//     distance? (runs, for reach), start, end, createdAt }

export const GOAL_TYPES = ["reach", "total", "weekly"];

export function normalizeGoal(id, raw) {
  const data = raw || {};
  if (!GOAL_TYPES.includes(data.type)) return null;
  const target = Number(data.target);
  if (!(target > 0)) return null;
  return {
    id,
    type: data.type,
    trackerId: typeof data.trackerId === "string" ? data.trackerId : "",
    group: typeof data.group === "string" ? data.group : "",
    target,
    distance: Number(data.distance) || 0,
    from: Number(data.from) || 0,
    start: typeof data.start === "string" ? data.start : todayKey(),
    end: typeof data.end === "string" ? data.end : "",
    createdAt: Number(data.createdAt) || 0,
  };
}

const daysBetween = (a, b) => Math.round((fromDateKey(b) - fromDateKey(a)) / 86400000);

const roundTo = (n, step) => Math.round(n / step) * step;

// Best value for a reach goal among `sets`: the fastest time at the goal's
// distance for runs, the tracker's best otherwise.
export function reachValue(goal, tracker, sets) {
  if (isRun(tracker)) {
    const same = sets.filter((set) => sameDistance(distanceOf(tracker, set), goal.distance));
    return same.length ? Math.min(...same.map((set) => set.value)) : null;
  }
  return bestValue(tracker, sets);
}

// Evenly spaced steps from where you started to the target, rounded to
// numbers that read well (5 s for times, whole units otherwise).
export function milestones(from, target, timed, count = 4) {
  if (from === null || from === target) return [target];
  const step = (target - from) / count;
  const out = [];
  for (let i = 1; i < count; i += 1) {
    const raw = from + step * i;
    const value = timed ? roundTo(raw, raw >= 300 ? 15 : 5) : Math.round(raw);
    if (!out.includes(value) && value !== target) out.push(value);
  }
  out.push(target);
  return out;
}

// { done, fraction, title, now, goal, next, pace }
// Reach goals measure from your best when the goal was set (`from`), so a
// 6:30 mile goal set at 7:54 starts at 0%, not 82%.
export function goalProgress(goal, trackers, setsById, today = todayKey()) {
  const tracker = trackers.find((t) => t.id === goal.trackerId) || null;
  const group = goal.group ? trackers.filter((t) => t.group.toLowerCase() === goal.group.toLowerCase()) : [];
  const totalDays = goal.end ? Math.max(1, daysBetween(goal.start, goal.end) + 1) : 0;
  const elapsed = goal.end ? Math.min(totalDays, Math.max(0, daysBetween(goal.start, today) + 1)) : 0;
  const daysLeft = goal.end ? Math.max(0, daysBetween(today, goal.end)) : 0;
  const inRange = (set) => {
    const key = dateKeyOf(set.at);
    return key >= goal.start && (!goal.end || key <= goal.end);
  };

  if (goal.type === "reach" && tracker) {
    const all = setsById[tracker.id] || [];
    const lower = tracker.better === "less" || isRun(tracker);
    const timed = tracker.kind === "time" || isRun(tracker);
    const fmt = (v) => (timed ? formatDuration(v) : formatValue(tracker, v));
    const better = (a, b) => (a === null ? b : b === null ? a : lower ? Math.min(a, b) : Math.max(a, b));

    const before = all.filter((set) => dateKeyOf(set.at) < goal.start);
    const since = all.filter(inRange);
    const from = goal.from > 0 ? goal.from : reachValue(goal, tracker, before);
    const now = better(reachValue(goal, tracker, since), from);
    const done = now !== null && (lower ? now <= goal.target : now >= goal.target);

    let fraction = 0;
    if (done) fraction = 1;
    else if (now !== null) {
      if (lower) fraction = from !== null && from > goal.target ? (from - now) / (from - goal.target) : 0;
      else {
        const base = from ?? 0;
        fraction = goal.target > base ? (now - base) / (goal.target - base) : 0;
      }
    }
    fraction = Math.max(0, Math.min(1, fraction));

    const steps = milestones(lower ? from : from ?? 0, goal.target, timed);
    const nextStep = done ? null : steps.find((value) => (now === null ? true : lower ? value < now : value > now));

    let pace = null;
    if (!done && goal.end && now !== null && daysLeft > 0) {
      const months = Math.max(0.5, daysLeft / 30.4);
      const gap = Math.abs(now - goal.target) / months;
      pace = timed
        ? `${Math.max(1, Math.round(gap))}s faster a month to make it`
        : `${Math.round(gap * 10) / 10} more a month to make it`;
    }

    const unit = isRun(tracker) ? distanceField(tracker).unit : "";
    return {
      done,
      fraction,
      title: isRun(tracker)
        ? `${formatDistance(goal.distance, unit)} in ${fmt(goal.target)}`
        : `${fmt(goal.target)} in one go`,
      subject: tracker.name,
      short: `${tracker.name} ${isRun(tracker) ? fmt(goal.target) : fmt(goal.target)}`,
      target: isRun(tracker) ? `${formatDistance(goal.distance, unit)} in ${fmt(goal.target)}` : fmt(goal.target),
      nowValue: now === null ? null : fmt(now),
      now: now === null ? "no attempt yet" : `${done ? "did" : "now"} ${fmt(now)}`,
      next: nextStep !== undefined && nextStep !== null && nextStep !== goal.target ? `next ${fmt(nextStep)}` : null,
      pace,
      from: from === null ? null : fmt(from),
    };
  }

  if (goal.type === "total") {
    const list = tracker ? [tracker] : group;
    let value = 0;
    let unit = "";
    for (const t of list) {
      const sets = (setsById[t.id] || []).filter(inRange);
      if (isRun(t)) {
        value += sets.reduce((sum, set) => sum + distanceOf(t, set), 0);
        unit = distanceField(t).unit;
      } else if (t.kind === "count") value += sets.reduce((sum, set) => sum + set.value, 0);
      else value += sets.length;
    }
    if (!tracker && group.length) {
      // A group total counts days with anything logged ("200 workouts").
      value = daysWithEntries(group, Object.fromEntries(group.map((t) => [t.id, (setsById[t.id] || []).filter(inRange)]))).size;
      unit = "days";
    }
    const done = value >= goal.target;
    const round = (n) => Math.round(n * 10) / 10;
    let pace = null;
    if (!done && goal.end && totalDays) {
      const expected = (goal.target * elapsed) / totalDays;
      const weeksLeft = Math.max(1, daysLeft / 7);
      pace = value >= expected ? "on track" : `${round((goal.target - value) / weeksLeft)} a week to make it`;
    }
    return {
      done,
      fraction: Math.min(1, value / goal.target),
      title: `${round(goal.target)}${unit ? ` ${unit}` : ""} total`,
      subject: tracker ? tracker.name : goal.group,
      short: `${tracker ? tracker.name : goal.group} ${round(goal.target)}${unit ? ` ${unit}` : ""}`,
      target: `${round(goal.target)}${unit ? ` ${unit}` : ""}`,
      nowValue: String(round(value)),
      now: `${round(value)} so far`,
      next: null,
      pace,
      from: null,
    };
  }

  return { done: false, fraction: 0, title: "", subject: "", now: "", next: null, pace: null, from: null };
}

// Days logged per week for the last `weeks` weeks, oldest first: [{ start, count }].
export function weeklyCounts(days, weeks = 8, today = todayKey()) {
  const thisWeek = weekStart(today);
  const out = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const start = addDaysKey(thisWeek, -7 * w);
    let count = 0;
    for (let i = 0; i < 7; i += 1) if (days.has(addDaysKey(start, i))) count += 1;
    out.push({ start, count, current: w === 0 });
  }
  return out;
}

// --- Stats for things you log without a "better" (headaches) --------------

export function eventStats(exercise, sets, today = todayKey()) {
  if (!sets.length) return null;
  const last = sets[sets.length - 1];
  const sinceLast = daysBetween(dateKeyOf(last.at), today);
  const monthKey = today.slice(0, 7);
  const lastMonth = dateKeyOf(new Date(fromDateKey(`${monthKey}-01`).getTime() - 86400000).getTime()).slice(0, 7);
  const thisMonth = sets.filter((set) => dateKeyOf(set.at).startsWith(monthKey)).length;
  const prevMonth = sets.filter((set) => dateKeyOf(set.at).startsWith(lastMonth)).length;
  const buckets = [0, 0, 0, 0, 0, 0, 0, 0]; // 3-hour blocks from midnight
  for (const set of sets) buckets[Math.floor(new Date(set.at).getHours() / 3)] += 1;
  const peak = buckets.indexOf(Math.max(...buckets));
  const average = exercise.kind === "scale" ? sets.reduce((sum, set) => sum + set.value, 0) / sets.length : null;
  return { sinceLast, thisMonth, prevMonth, buckets, peak, average, total: sets.length };
}

export const bucketLabel = (index) => {
  const hour = (h) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`;
  return `${hour(index * 3)}–${hour((index * 3 + 3) % 24)}`;
};

// --- Export -------------------------------------------------------------

const csvCell = (value) => {
  const text = value === undefined || value === null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(exercise, sets) {
  const fields = exercise.fields;
  const header = ["date", "time", exercise.kind === "time" ? "seconds" : "value", ...fields.map((f) => f.label)];
  const rows = sets.map((set) => {
    const when = new Date(set.at);
    const time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
    return [
      dateKeyOf(set.at),
      time,
      set.value,
      ...fields.map((f) => {
        const v = set.x?.[f.id];
        return Array.isArray(v) ? v.join("; ") : v;
      }),
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export { activeFields };
