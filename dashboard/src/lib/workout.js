// Workout mode for a Log group. A group gets it when its name means "workout"
// or when switched on by hand. Out of the box: 3 sets, lb, a clock per set,
// 90s rest and the next set starting by itself. Each can be changed or switched
// off per group:
//
//   users/{uid}/logGroups/{key}
//     { workout?: bool, sets?: 1-10, weight?: "lb"|"kg", timer?: bool,
//       rest?: seconds, pace?: bool }
//
// Weights are saved on each entry as x.weight.

import { cosine } from "./capture/embed";

const WORDS = /\b(work ?outs?|gym|lift(s|ing)?|weights?|strength|exercises?|training|fitness|calisthenics|cardio|conditioning|push day|pull day|leg day|arm day|(upper|lower) body)\b/i;

// Measured with all-MiniLM-L6-v2 against these: "Athletics" is 0.64,
// "Work" 0.56, "School" 0.55.
export const WORKOUT_SEEDS = ["workout", "gym", "exercise", "weightlifting", "fitness training"];
const MEANING = 0.62;

export const saysWorkout = (name) => WORDS.test(String(name || ""));

export function meansWorkout(name, vectors) {
  if (saysWorkout(name)) return true;
  if (!vectors) return false;
  return WORKOUT_SEEDS.some((seed) => cosine(vectors[name.toLowerCase()], vectors[seed]) >= MEANING);
}

export const REST_CHOICES = [30, 60, 90, 120, 180];

// Saved settings over the defaults. Off is saved as 0, "" or false, since the
// database drops nulls and a missing one means the default.
export function readWorkout(raw) {
  const data = raw || {};
  const number = (value, fallback, max) => {
    if (value === undefined || value === null) return fallback;
    const n = Math.round(Number(value));
    return n >= 1 ? Math.min(max, n) : 0;
  };
  return {
    ...(typeof data.workout === "boolean" ? { workout: data.workout } : {}),
    sets: number(data.sets, 3, 10),
    weight: data.weight === undefined || data.weight === null ? "lb" : data.weight === "lb" || data.weight === "kg" ? data.weight : "",
    timer: data.timer !== false,
    rest: number(data.rest, 90, 600),
    pace: data.pace !== false,
  };
}

// Adds the weight field to a counted log in a workout group. It isn't stored on
// the log: the group's setting decides whether it shows, and when off, weights
// already logged still read correctly.
export function withWeight(exercise, settings) {
  if (exercise.kind !== "count") return exercise;
  const own = exercise.fields.find((f) => f.type === "number" && /^weight$/i.test(f.label));
  if (own) return exercise;
  const field = {
    id: "weight",
    type: "number",
    label: "Weight",
    unit: settings.weight || "lb",
    on: Boolean(settings.weight),
    order: -1,
    repeats: true,
    virtual: true,
  };
  return { ...exercise, fields: [field, ...exercise.fields] };
}

export const weightField = (exercise) =>
  exercise.fields.find((f) => f.on && f.type === "number" && /^weight$/i.test(f.label)) || null;

// Whether a log uses the set-by-set screen during a workout.
export function usesSets(exercise, settings) {
  const { sets, weight, timer, rest } = settings;
  if (exercise.ongoing) return false;
  if (exercise.kind === "count") return Boolean(sets || weight || timer || rest);
  if (exercise.kind === "time") return Boolean(sets || timer || rest) && !exercise.fields.some((f) => f.type === "distance" && f.on);
  return false;
}

// The next log not yet finished, looking forward from `id` and wrapping.
export function nextUnfinished(trackers, id, isOver) {
  const from = trackers.findIndex((t) => t.id === id);
  const order = [...trackers.slice(from + 1), ...trackers.slice(0, from)];
  return order.find((t) => !isOver(t)) || null;
}

// What to fill in before a set: what you just did, else the matching set from
// the last workout.
export function startingSet(exercise, sets, since) {
  const now = sets.filter((s) => s.at >= since);
  const earlier = sets.filter((s) => s.at < since);
  const lastDay = earlier.length ? new Date(earlier[earlier.length - 1].at).toDateString() : "";
  const last = earlier.filter((s) => new Date(s.at).toDateString() === lastDay);
  const guide = now[now.length - 1] || last[0] || null;
  const field = weightField(exercise);
  return {
    reps: guide ? guide.value : 10,
    weight: field && guide ? Number(guide.x?.[field.id]) || 0 : 0,
    previous: last[Math.min(now.length, last.length - 1)] || null,
  };
}

// Pausing freezes the workout clock, a running set and a rest. Resuming moves
// the set and rest along by however long that was.
export const pause = (session, now = Date.now()) => (session.paused ? session : { ...session, paused: now });

export function resume(session, now = Date.now()) {
  if (!session.paused) return session;
  const gap = now - session.paused;
  return {
    ...session,
    paused: null,
    pausedMs: (session.pausedMs || 0) + gap,
    live: session.live && { ...session.live, at: session.live.at + gap },
    rest: session.rest && { ...session.rest, until: session.rest.until + gap },
  };
}
