import { parseNew, parseWhen } from "./parseWhen";
import { normalizeExercise } from "./log";

const now = new Date(2026, 11, 30, 10, 0); // a Wednesday
const from = new Date(2026, 11, 20, 8, 15).getTime();
const at = (...args) => new Date(...args).getTime();

test.each([
  ["today", at(2026, 11, 30, 8, 15)],
  ["yesterday", at(2026, 11, 29, 8, 15)],
  ["friday", at(2026, 11, 25, 8, 15)],
  ["last friday 5pm", at(2026, 11, 25, 17, 0)],
  ["dec 28", at(2026, 11, 28, 8, 15)],
  ["jan 5", at(2026, 0, 5, 8, 15)],
  ["Tue, Dec 29", at(2026, 11, 29, 8, 15)],
  ["6pm", at(2026, 11, 20, 18, 0)],
])("%s", (text, when) => {
  expect(parseWhen(text, from, now)).toBe(when);
});

test("unreadable or future input changes nothing", () => {
  ["", "bananas", "yesterday bananas", "tomorrow", "today 11pm"].forEach((text) => expect(parseWhen(text, from, now)).toBeNull());
});

test("a new entry is the number, then optionally when", () => {
  const reps = normalizeExercise("p", { name: "Pushups", kind: "count" });
  const run = normalizeExercise("r", { name: "Run", kind: "time", fields: { d: { type: "distance", unit: "mi", order: 0 } } });
  expect(parseNew(reps, "20", now)).toEqual({ value: 20, x: {}, at: now.getTime() });
  expect(parseNew(reps, "20 yesterday", now)).toEqual({ value: 20, x: {}, at: at(2026, 11, 29, 10, 0) });
  expect(parseNew(run, "7:52 1mi friday", now)).toEqual({ value: 472, x: { d: 1 }, at: at(2026, 11, 25, 10, 0) });
  expect(parseNew(reps, "yesterday 20", now)).toEqual(parseNew(reps, "20 yesterday", now));
  expect(parseNew(reps, "dec 28 20", now)).toEqual({ value: 20, x: {}, at: at(2026, 11, 28, 10, 0) });
  expect(parseNew(run, "friday 1mi 7:52", now)).toEqual(parseNew(run, "7:52 1mi friday", now));
  ["", "yesterday", "dec 28", "20 bananas"].forEach((text) => expect(parseNew(reps, text, now)).toBeNull());
});
