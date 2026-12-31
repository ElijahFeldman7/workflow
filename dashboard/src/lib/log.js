// Pure helpers for the Log tab: trackers and the entries logged against them.
//
//   users/{uid}/exercises/{id}
//     { name, kind, better, createdAt, archived,
//       fields: { [fieldId]: { type, label, on, order, options?, unit?, presets? } } }
//   users/{uid}/sets/{trackerId}/{id}   { at, value, x?: { [fieldId]: value } }
//
// Every tracker has one main value, set by its kind:
//   count  reps or any number     time   seconds
//   scale  1-10                   check  1 ("did it")
// Extra fields are optional and can be switched on and off per tracker; their
// values live in `x`. A timed tracker with a distance field is a run: its pace
// is time / distance, and bests compare runs of the same distance.
// A workout is not stored: it is whatever was logged on the same day.

import { todayKey } from "../constants/work";

export const KINDS = ["count", "time", "scale", "check"];
export const FIELD_TYPES = ["distance", "choice", "multi", "scale", "number", "check", "note"];
export const DISTANCE_UNITS = ["mi", "km"];

const pad = (n) => String(n).padStart(2, "0");

export const dateKeyOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const defaultBetter = (kind) =>
  kind === "time" ? "less" : kind === "scale" ? "none" : "more";

const DEFAULT_PRESETS = { mi: [1, 2, 3.1], km: [1, 5, 10] };

export function normalizeField(id, raw) {
  const data = raw || {};
  if (!FIELD_TYPES.includes(data.type)) return null;
  const field = {
    id,
    type: data.type,
    label:
      typeof data.label === "string" && data.label.trim()
        ? data.label.trim()
        : data.type === "distance"
        ? "Distance"
        : data.type === "note"
        ? "Note"
        : "Field",
    on: data.on !== false,
    order: Number.isFinite(data.order) ? data.order : 0,
  };
  if (data.type === "choice" || data.type === "multi") {
    const options = Array.isArray(data.options) ? data.options : Object.values(data.options || {});
    field.options = options.filter((option) => typeof option === "string" && option.trim()).map((o) => o.trim());
  }
  if (data.type === "distance") {
    field.unit = DISTANCE_UNITS.includes(data.unit) ? data.unit : "mi";
    const presets = Array.isArray(data.presets) ? data.presets : Object.values(data.presets || {});
    const clean = presets.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    field.presets = clean.length ? clean : DEFAULT_PRESETS[field.unit];
  }
  if (data.type === "number") field.unit = typeof data.unit === "string" ? data.unit.trim() : "";
  return field;
}

export function normalizeExercise(id, raw) {
  const data = raw || {};
  const kind = KINDS.includes(data.kind) ? data.kind : "count";
  const better = ["more", "less", "none"].includes(data.better) ? data.better : defaultBetter(kind);
  const fields = Object.entries(data.fields || {})
    .map(([fieldId, field]) => normalizeField(fieldId, field))
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
  return {
    id,
    name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : "Untitled",
    kind,
    better: kind === "check" ? "more" : better,
    fields,
    group: typeof data.group === "string" ? data.group.trim() : "",
    library: typeof data.library === "string" ? data.library : "",
    autoGrouped: !!data.autoGrouped,
    weekly: Number.isInteger(data.weekly) && data.weekly >= 1 && data.weekly <= 7 ? data.weekly : 0,
    ongoing: !!data.ongoing,
    hidden: !!data.hidden,
    folded: !!data.folded,
    archived: !!data.archived,
    createdAt: Number(data.createdAt) || 0,
  };
}

export const activeFields = (exercise) => exercise.fields.filter((field) => field.on);

export const distanceField = (exercise) =>
  exercise.kind === "time"
    ? exercise.fields.find((field) => field.type === "distance" && field.on) || null
    : null;

export const isRun = (exercise) => Boolean(distanceField(exercise));

export function normalizeSets(raw) {
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw)
    .map(([id, set]) => {
      const entry = { id, at: Number(set && set.at) || 0, value: Number(set && set.value) };
      if (set && set.x && typeof set.x === "object") entry.x = set.x;
      if (set && Number(set.end) > entry.at) entry.end = Number(set.end);
      return entry;
    })
    .filter((set) => set.at > 0 && Number.isFinite(set.value) && set.value > 0)
    .sort((a, b) => a.at - b.at);
}

// Timed exercises are typed like a microwave: "752" is 7:52, "13000" is 1:30:00.
export function secondsFromDigits(digits) {
  const clean = String(digits || "").replace(/\D/g, "").slice(-6);
  if (!clean) return 0;
  const n = clean.padStart(6, "0");
  const h = Number(n.slice(0, 2));
  const m = Number(n.slice(2, 4));
  const s = Number(n.slice(4, 6));
  return h * 3600 + m * 60 + s;
}

export function digitsFromSeconds(total) {
  const t = Math.max(0, Math.round(total));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const raw = `${h}${pad(m)}${pad(s)}`;
  return raw.replace(/^0+/, "");
}

export function formatDuration(total) {
  const t = Math.max(0, Math.round(total));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export const formatDistance = (distance, unit = "mi") => {
  if (unit === "mi" && Math.abs(distance - 3.1) < 0.02) return "5K";
  const rounded = Math.round(distance * 100) / 100;
  return `${rounded} ${unit}`;
};

export const distanceOf = (exercise, set) => {
  const field = distanceField(exercise);
  return field ? Number(set?.x?.[field.id]) || 0 : 0;
};

export const paceOf = (exercise, set) => {
  const distance = distanceOf(exercise, set);
  return distance > 0 ? set.value / distance : 0;
};

export const formatPace = (exercise, seconds) =>
  `${formatDuration(seconds)} /${distanceField(exercise)?.unit || "mi"}`;

export const sameDistance = (a, b) => a > 0 && b > 0 && Math.abs(a - b) / b < 0.02;

export const formatValue = (exercise, value) =>
  exercise.kind === "time"
    ? formatDuration(value)
    : exercise.kind === "check"
    ? "✓"
    : String(Math.round(value * 100) / 100);

// What bests and charts compare: pace for runs, the main value otherwise.
export const metricOf = (exercise, set) => (isRun(exercise) ? paceOf(exercise, set) : set.value);

export const hasBests = (exercise) => exercise.better !== "none" && exercise.kind !== "check";

export const isBetter = (exercise, a, b) =>
  exercise.better === "less" ? a < b : a > b;

const runnable = (exercise, sets) =>
  isRun(exercise) ? sets.filter((set) => distanceOf(exercise, set) > 0) : sets;

export function bestValue(exercise, sets) {
  if (!hasBests(exercise)) return null;
  let best = null;
  for (const set of runnable(exercise, sets)) {
    const metric = metricOf(exercise, set);
    if (best === null || isBetter(exercise, metric, best)) best = metric;
  }
  return best;
}

// Best time for each distance you've run, plus the longest run: [{ distance, time }].
export function runBests(exercise, sets) {
  if (!isRun(exercise)) return [];
  const byDistance = [];
  for (const set of sets) {
    const distance = distanceOf(exercise, set);
    if (!distance) continue;
    const slot = byDistance.find((entry) => sameDistance(entry.distance, distance));
    if (!slot) byDistance.push({ distance, time: set.value, count: 1 });
    else {
      slot.count += 1;
      if (set.value < slot.time) slot.time = set.value;
    }
  }
  return byDistance.sort((a, b) => a.distance - b.distance);
}

export const longestRun = (exercise, sets) =>
  runnable(exercise, sets).reduce((max, set) => Math.max(max, distanceOf(exercise, set)), 0);

// Newest day first: { date, sets, best, total }.
export function groupByDay(exercise, sets) {
  const days = new Map();
  for (const set of sets) {
    const key = dateKeyOf(set.at);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(set);
  }
  return Array.from(days, ([date, daySets]) => ({
    date,
    sets: daySets,
    best: bestValue(exercise, daySets),
    total: isRun(exercise)
      ? daySets.reduce((sum, set) => sum + distanceOf(exercise, set), 0)
      : daySets.reduce((sum, set) => sum + set.value, 0),
  })).sort((a, b) => (a.date < b.date ? 1 : -1));
}

// What to aim for next, from what was logged before today. For a run, the
// time to beat at `distance`.
export function nextTarget(exercise, sets, today = todayKey(), distance = 0) {
  if (!hasBests(exercise)) return null;
  const before = sets.filter((set) => dateKeyOf(set.at) < today);
  if (!before.length) return null;
  if (isRun(exercise)) {
    const same = before.filter((set) => sameDistance(distanceOf(exercise, set), distance));
    return same.length ? Math.min(...same.map((set) => set.value)) : null;
  }
  if (exercise.kind === "count" && exercise.better === "more") {
    const previous = groupByDay(exercise, before)[0];
    return previous.best + 1;
  }
  return bestValue(exercise, before);
}

// Would this entry beat everything logged before it? Returns the old best.
// Runs only compete with runs of the same distance.
export function beatsBest(exercise, sets, value, extras = {}) {
  if (!hasBests(exercise)) return null;
  if (isRun(exercise)) {
    const distance = Number(extras[distanceField(exercise).id]) || 0;
    if (!distance) return null;
    const same = sets.filter((set) => sameDistance(distanceOf(exercise, set), distance));
    if (!same.length) return null;
    const best = Math.min(...same.map((set) => set.value));
    return value < best ? best : null;
  }
  const best = bestValue(exercise, sets);
  return best !== null && isBetter(exercise, value, best) ? best : null;
}

export const lastSet = (sets) => (sets.length ? sets[sets.length - 1] : null);

// Field values to start a new entry with: distances and choices repeat what
// you picked last time; scales, checks, numbers and notes start empty.
export function startingExtras(exercise, sets) {
  const last = lastSet(sets);
  const out = {};
  for (const field of activeFields(exercise)) {
    const previous = last?.x?.[field.id];
    if (field.type === "distance") out[field.id] = previous || field.presets[0];
    else if ((field.type === "choice" || field.type === "multi" || field.repeats) && previous !== undefined) out[field.id] = previous;
  }
  return out;
}

// Drop empty values before saving.
export function cleanExtras(exercise, extras) {
  const out = {};
  for (const field of activeFields(exercise)) {
    const value = extras?.[field.id];
    if (value === undefined || value === null || value === "" || value === false) continue;
    if (Array.isArray(value) && !value.length) continue;
    out[field.id] = typeof value === "string" ? value.trim() : value;
  }
  return out;
}

// Short text for the extra values of an entry: "1 mi · 7:52 /mi · left".
export function describeExtras(exercise, set) {
  const bits = [];
  for (const field of exercise.fields) {
    const value = set?.x?.[field.id];
    if (value === undefined || value === null || value === "") continue;
    if (field.type === "distance") {
      bits.push(formatDistance(Number(value), field.unit));
      if (exercise.kind === "time" && Number(value) > 0) bits.push(formatPace(exercise, set.value / Number(value)));
    } else if (field.type === "multi") bits.push([].concat(value).join(", "));
    else if (field.type === "check") bits.push(field.label);
    else if (field.type === "scale") bits.push(`${field.label} ${value}`);
    else if (field.type === "number") bits.push(`${value}${field.unit ? ` ${field.unit}` : ""}`);
    else if (field.type === "note") continue;
    else bits.push(String(value));
  }
  return bits.join(" · ");
}

// Trackers used most recently come first; never-used ones keep creation order.
export function sortExercises(exercises, setsById) {
  const lastAt = (exercise) => lastSet(setsById[exercise.id] || [])?.at || 0;
  return exercises
    .filter((exercise) => !exercise.archived)
    .sort((a, b) => lastAt(b) - lastAt(a) || a.createdAt - b.createdAt);
}

// What was logged today, one entry per tracker.
export function todaySummary(exercises, setsById, today = todayKey()) {
  return exercises
    .map((exercise) => {
      const sets = (setsById[exercise.id] || []).filter(
        (set) => dateKeyOf(set.at) === today
      );
      if (!sets.length) return null;
      let value;
      let text;
      if (isRun(exercise)) {
        value = sets.reduce((sum, set) => sum + distanceOf(exercise, set), 0);
        text = formatDistance(value, distanceField(exercise).unit);
      } else if (exercise.kind === "count") {
        value = sets.reduce((sum, set) => sum + set.value, 0);
        text = String(value);
      } else if (exercise.kind === "time") {
        value = bestValue(exercise, sets) ?? sets[sets.length - 1].value;
        text = formatDuration(value);
      } else if (exercise.kind === "scale") {
        value = Math.max(...sets.map((set) => set.value));
        text = sets.length > 1 ? `×${sets.length}` : String(value);
      } else {
        value = 1;
        text = "✓";
      }
      return { exercise, count: sets.length, value, text };
    })
    .filter(Boolean);
}

// Guess which way is better for a timed exercise from its name.
export function guessBetter(name) {
  return /plank|hang|hold|wall ?sit|l-?sit|bridge|stretch/i.test(name || "")
    ? "more"
    : "less";
}

// Best per day, oldest first, for the history chart.
export function chartPoints(exercise, sets, limit = 30) {
  if (!hasBests(exercise)) return [];
  return groupByDay(exercise, sets)
    .filter((day) => day.best !== null)
    .slice(0, limit)
    .reverse()
    .map((day) => ({ date: day.date, value: day.best }));
}

// A new field with sensible defaults for its type.
export function newField(type, label = "", order = 0) {
  const base = { type, label: label.trim(), on: true, order };
  if (type === "distance") return { ...base, label: label.trim() || "Distance", unit: "mi", presets: DEFAULT_PRESETS.mi };
  if (type === "choice" || type === "multi") return { ...base, options: [] };
  if (type === "number") return { ...base, unit: "" };
  if (type === "note") return { ...base, label: label.trim() || "Note" };
  return base;
}

// Trackers by group, in the order they're already sorted (most recent first):
// { groups: [{ name, trackers }], loose: [trackers with no group] }.
export function groupTrackers(exercises) {
  const groups = [];
  const loose = [];
  for (const exercise of exercises) {
    if (!exercise.group) {
      loose.push(exercise);
      continue;
    }
    let group = groups.find((entry) => entry.name.toLowerCase() === exercise.group.toLowerCase());
    if (!group) {
      group = { name: exercise.group, trackers: [] };
      groups.push(group);
    }
    group.trackers.push(exercise);
  }
  return { groups, loose };
}

// What a session added up to: entries since `since` for these trackers.
export function sessionSummary(trackers, setsById, since) {
  let entries = 0;
  let reps = 0;
  let distance = 0;
  let unit = "mi";
  const used = [];
  for (const exercise of trackers) {
    const sets = (setsById[exercise.id] || []).filter((set) => set.at >= since);
    if (!sets.length) continue;
    used.push(exercise);
    entries += sets.length;
    if (exercise.kind === "count") reps += sets.reduce((sum, set) => sum + set.value, 0);
    if (isRun(exercise)) {
      unit = distanceField(exercise).unit;
      distance += sets.reduce((sum, set) => sum + distanceOf(exercise, set), 0);
    }
  }
  return { used, entries, reps, distance, unit };
}

// An entry on an "ongoing" tracker with no end yet, started in the last day.
export function openEntry(exercise, sets, now = Date.now()) {
  if (!exercise.ongoing) return null;
  const last = lastSet(sets);
  return last && !last.end && now - last.at < 24 * 3600 * 1000 ? last : null;
}

export function formatSpan(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

// "Logged earlier" choices: [{ id, label, at }].
export function earlierTimes(now = new Date()) {
  const ms = now.getTime();
  const at = (h, dayOffset = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, 0, 0, 0);
    return d.getTime();
  };
  const options = [
    { id: "15m", label: "15m ago", at: ms - 15 * 60000 },
    { id: "1h", label: "1h ago", at: ms - 3600000 },
    { id: "3h", label: "3h ago", at: ms - 3 * 3600000 },
  ];
  if (now.getHours() >= 11) options.push({ id: "morning", label: "this morning", at: at(8) });
  options.push({ id: "night", label: "last night", at: at(22, -1) });
  return options;
}

// The old Habits tab: { habits: [names], history: { [index]: { "YYYY-MM-DD": true } } }
// -> [{ name, dates }] for copying into Log as yes/no trackers.
export function habitsToCopy(habitData) {
  const data = habitData || {};
  const names = Array.isArray(data.habits) ? data.habits : Object.values(data.habits || {});
  const history = data.history || {};
  return names
    .map((name, index) => ({
      name: typeof name === "string" ? name.trim() : "",
      dates: Object.entries(history[index] || {})
        .filter(([date, done]) => done && /^\d{4}-\d{2}-\d{2}$/.test(date))
        .map(([date]) => date)
        .sort(),
    }))
    .filter((habit) => habit.name);
}

export const noonOf = (dateKey) => {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0).getTime();
};

// "Push ups", "pushups" and "Pushup" are the same name.
const nameKey = (name) => String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").replace(/s$/, "");

// The tracker already using this name in `group` ("" for none), or anywhere
// when `group` is null.
export const findSame = (trackers, name, group = null, exceptId = null) =>
  trackers.find(
    (t) =>
      t.id !== exceptId &&
      !t.hidden &&
      nameKey(t.name) === nameKey(name) &&
      (group === null || t.group.toLowerCase() === group.toLowerCase())
  ) || null;

// Entries from the old hidden "Other" tracker become ordinary logs in the same
// group, keeping their time, minutes and note; nothing is deleted. Returns one atomic set of
// database writes (empty when there's nothing to move); `newId()` makes ids.
export function planFold(exercises, setsById, newId) {
  const writes = {};
  const logs = [...exercises];
  for (const other of exercises.filter((t) => t.hidden && t.name === "Other")) {
    if (other.folded) continue;
    const entries = setsById[other.id] || [];
    for (const entry of entries) {
      const what = String(entry.x?.what || "").trim() || "Workout";
      const minutes = Number(entry.x?.minutes) || 0;
      const note = entry.x?.note;
      // A yes/no log can take any entry; a timed one needs the minutes.
      const fits = (t) => t && (t.kind === "check" || (t.kind === "time" && minutes > 0));
      let name = what;
      let target = findSame(logs, name, other.group);
      if (target && !fits(target)) {
        name = `${what} (notes)`;
        target = findSame(logs, name, other.group);
      }
      if (!target) {
        const fields = {
          minutes: { type: "number", label: "Minutes", unit: "min", on: true, order: 0 },
          note: { type: "note", label: "Note", on: true, order: 1 },
        };
        const raw = { name, kind: "check", better: "more", group: other.group, createdAt: entry.at, fields };
        const id = newId();
        writes[`exercises/${id}`] = raw;
        target = { ...normalizeExercise(id, raw), made: true };
        logs.push(target);
      }
      if (!target.made) {
        if (target.archived) writes[`exercises/${target.id}/archived`] = null;
        for (const [key, value, type, label] of [["minutes", target.kind === "check" && minutes, "number", "Minutes"], ["note", note, "note", "Note"]]) {
          if (value && !target.fields.some((f) => f.id === key)) {
            writes[`exercises/${target.id}/fields/${key}`] = { type, label, on: true, order: target.fields.length + (key === "note" ? 1 : 0) };
          }
        }
      }
      const x = {};
      if (minutes && target.kind === "check") x.minutes = minutes;
      if (note) x.note = note;
      writes[`sets/${target.id}/${entry.id}`] = {
        at: entry.at,
        value: target.kind === "time" ? minutes * 60 : 1,
        ...(Object.keys(x).length ? { x } : {}),
      };
    }
    // The originals stay, unseen, as a backup; this stops a second copy.
    writes[`exercises/${other.id}/folded`] = true;
  }
  return writes;
}
