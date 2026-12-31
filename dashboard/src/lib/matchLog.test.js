import { entryFor, matchTracker, newTracker, parseLines } from "./matchLog";
import { normalizeExercise } from "./log";

const now = new Date(2026, 11, 30, 10, 0);
const make = (name, extra) => normalizeExercise(name, { name, kind: "count", ...extra });
const trackers = [make("Pushups"), make("Pull ups"), make("Bench press"), make("Run", { kind: "time" }), make("Cycling", { kind: "time" })];
const match = (phrase, vectors) => matchTracker(phrase, trackers, vectors)?.name || null;

test("reads several entries with their numbers and day", () => {
  const [a, b] = parseLines("20 pushups, ran 1mi 8:30 yesterday", now);
  expect(a).toMatchObject({ name: "pushups", number: 20, at: now.getTime() });
  expect(b).toMatchObject({ name: "ran", distance: 1, seconds: 510, at: new Date(2026, 11, 29, 10, 0).getTime() });
});

test("spelling: plurals, spacing, typos and part of a name", () => {
  expect(match("push up")).toBe("Pushups");
  expect(match("pushps")).toBe("Pushups");
  expect(match("pullups")).toBe("Pull ups");
  expect(match("bench")).toBe("Bench press");
  expect(match("ran")).toBe("Run");
  expect(match("sit ups")).toBeNull();
});

test("meaning is a fallback, and never joins siblings", () => {
  const vectors = { jog: [1, 0], Run: [1, 0], "sit ups": [0, 1], "Pull ups": [0, 1], Pushups: [0, 0], "Bench press": [0, 0], Cycling: [0, 0] };
  expect(match("jog", vectors)).toBe("Run");
  expect(match("sit ups", vectors)).toBeNull();
});

test("a value fits the log's kind, and a new log takes its shape from the text", () => {
  const [run] = parseLines("run 30 min", now);
  expect(entryFor(run, trackers[3])).toEqual({ value: 1800, x: {} });
  expect(entryFor(run, trackers[0])).toBeNull();
  expect(newTracker(parseLines("wrestling practice 90 min", now)[0])).toMatchObject({ name: "wrestling practice", kind: "time" });
  expect(newTracker(parseLines("12 dips", now)[0])).toMatchObject({ name: "dips", kind: "count" });
  expect(newTracker(parseLines("stretching", now)[0])).toMatchObject({ kind: "check" });
  ["3 sets of 10 pushups", "pushups 3x10"].forEach((text) => expect(entryFor(parseLines(text, now)[0], trackers[0])).toBeNull());
});
