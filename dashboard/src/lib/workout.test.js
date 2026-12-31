import { meansWorkout, nextUnfinished, pause, readWorkout, resume, startingSet, usesSets, withWeight } from "./workout";
import { bestMatch, matchCase, searchExercises, suggest, trackerFrom } from "./exerciseDb";
import { normalizeExercise } from "./log";

const bench = normalizeExercise("b", { name: "Bench", kind: "count" });

test("a group means workout by its words, or else by the model", () => {
  expect(meansWorkout("Push day", null)).toBe(true);
  expect(meansWorkout("Homework", null)).toBe(false);
  expect(meansWorkout("Iron", null)).toBe(false);
  expect(meansWorkout("Iron", { iron: [1, 0], gym: [1, 0] })).toBe(true);
  expect(meansWorkout("Iron", { iron: [1, 0], gym: [0, 1] })).toBe(false);
});

test("settings default to the timed flow, and off stays off", () => {
  expect(readWorkout()).toEqual({ sets: 3, weight: "lb", timer: true, rest: 90, pace: true });
  const off = { sets: 0, weight: "", timer: false, rest: 0, pace: false };
  expect(readWorkout(off)).toEqual(off);
  expect(readWorkout({ workout: false, sets: 99, weight: "kg", rest: 60 })).toMatchObject({ workout: false, sets: 10, weight: "kg", rest: 60 });
});

test("weight is added to counted logs, and only shown when the group has it on", () => {
  expect(withWeight(bench, readWorkout({ weight: "kg" })).fields[0]).toMatchObject({ id: "weight", unit: "kg", on: true });
  expect(withWeight(bench, readWorkout({ weight: "" })).fields[0].on).toBe(false);
  const run = normalizeExercise("r", { name: "Run", kind: "time" });
  expect(withWeight(run, readWorkout({ weight: "lb" }))).toBe(run);
});

test("sets are only for counted or plain timed logs with something turned on", () => {
  expect(usesSets(bench, readWorkout({ sets: 0, weight: "", timer: false, rest: 0 }))).toBe(false);
  expect(usesSets(bench, readWorkout())).toBe(true);
  const run = normalizeExercise("r", { name: "Run", kind: "time", fields: { d: { type: "distance" } } });
  expect(usesSets(run, readWorkout({ sets: 3 }))).toBe(false);
});

test("a set starts from this workout's last set, else last time's matching one", () => {
  const field = withWeight(bench, readWorkout({ weight: "lb" }));
  const old = [{ at: 1000, value: 8, x: { weight: 135 } }, { at: 2000, value: 6, x: { weight: 145 } }];
  expect(startingSet(field, old, 1e12)).toMatchObject({ reps: 8, weight: 135 });
  expect(startingSet(field, [...old, { at: 1e12 + 1, value: 5, x: { weight: 155 } }], 1e12)).toMatchObject({ reps: 5, weight: 155, previous: old[1] });
  expect(startingSet(field, [], 0)).toMatchObject({ reps: 10, weight: 0 });
});

test("the next unfinished log wraps around", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }];
  expect(nextUnfinished(list, "b", (t) => t.id !== "a").id).toBe("a");
  expect(nextUnfinished(list, "a", () => true)).toBe(null);
});

test("the library search ignores hyphens and plurals, and filters by muscle", () => {
  const list = [
    { id: "1", name: "Incline Push-Up", primaryMuscles: ["chest"], equipment: "body only", category: "strength" },
    { id: "2", name: "Pushups", primaryMuscles: ["chest"], equipment: "body only", category: "strength" },
    { id: "3", name: "Barbell Squat", primaryMuscles: ["quadriceps"], equipment: "barbell", category: "strength" },
  ];
  expect(searchExercises(list, "push ups").map((e) => e.id)).toEqual(["2", "1"]);
  expect(searchExercises(list, "barbell quad").map((e) => e.id)).toEqual(["3"]);
  expect(searchExercises(list, "", "Legs").map((e) => e.id)).toEqual(["3"]);
  expect(trackerFrom({ id: "p", name: "Plank", force: "static", category: "strength" })).toMatchObject({ kind: "time", library: "p" });
});

const item = (name) => ({ id: name, name, primaryMuscles: ["chest"], equipment: "barbell", category: "strength" });
const library = ["Barbell Bench Press - Medium Grip", "Bench Press - Powerlifting", "Pushups", "Incline Push-Up", "Leg Press"].map(item);

test("typos and short names are corrected, vague words are not", () => {
  expect(bestMatch(library, "bench").name).toBe("Barbell Bench Press - Medium Grip");
  expect(bestMatch(library, "puhsups").name).toBe("Pushups");
  expect(bestMatch(library, "leg pres").name).toBe("Leg Press");
  expect(bestMatch(library, "press")).toBe(null);
  expect(bestMatch(library, "wrestling")).toBe(null);
});

test("a corrected name keeps your casing", () => {
  expect(matchCase("push ups", "Pushups")).toBe("push ups");
  expect(matchCase("puhsups", "Pushups")).toBe("pushups");
  expect(matchCase("BENCH", "Leg Press")).toBe("LEG PRESS");
  expect(matchCase("Bnech", "Leg Press")).toBe("Leg Press");
});

test("the preview leads with what Enter will take", () => {
  expect(suggest(library, "bench", [])[0].name).toBe("barbell bench press - medium grip");
  expect(suggest(library, "Sled drag", [])[0]).toMatchObject({ id: "typed", name: "Sled drag" });
  const mine = { id: "p", name: "Pushups" };
  expect(suggest(library, "pushups", [mine])[0].tracker).toBe(mine);
});

test("a pause doesn't count towards the set, the rest or the workout", () => {
  const session = { live: { id: "a", at: 1000 }, rest: { until: 5000, seconds: 4 } };
  const paused = pause(session, 2000);
  expect(pause(paused, 9000).paused).toBe(2000);
  expect(resume(paused, 12000)).toMatchObject({ paused: null, pausedMs: 10000, live: { at: 11000 }, rest: { until: 15000 } });
  expect(resume(session, 12000)).toBe(session);
});
