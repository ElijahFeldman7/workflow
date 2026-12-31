import { normalizeExercise, planFold } from "./log";

const make = (id, extra) => normalizeExercise(id, { name: id, group: "Workout", ...extra });
const other = make("o", { name: "Other", kind: "check", hidden: true });
const entry = (id, what, x = {}) => ({ id, at: 1000, value: 1, x: { what, ...x } });

test("Other entries are copied into logs in the group; originals stay", () => {
  let n = 0;
  const writes = planFold([other], { o: [entry("a", "Hike", { minutes: 60, note: "hills" }), entry("b", "hike")] }, () => `new${(n += 1)}`);
  expect(n).toBe(1);
  expect(writes["exercises/new1"]).toMatchObject({ name: "Hike", kind: "check", group: "Workout" });
  expect(writes["sets/new1/a"]).toEqual({ at: 1000, value: 1, x: { minutes: 60, note: "hills" } });
  expect(writes["sets/new1/b"]).toEqual({ at: 1000, value: 1 });
  expect(writes["exercises/o/folded"]).toBe(true);
  expect(Object.values(writes)).not.toContain(null);
  expect(planFold([{ ...other, folded: true }], { o: [entry("a", "Hike")] }, () => "x")).toEqual({});
});

test("a matching log takes them only if it can hold them without inventing numbers", () => {
  const run = make("Run", { kind: "time" });
  const pushups = make("Pushups", { kind: "count" });
  const writes = planFold([other, run, pushups], { o: [entry("a", "run", { minutes: 30 }), entry("b", "pushups")] }, () => "new");
  expect(writes["sets/Run/a"]).toEqual({ at: 1000, value: 1800 });
  expect(writes["sets/Pushups/b"]).toBeUndefined();
  expect(writes["exercises/new"]).toMatchObject({ name: "pushups (notes)" });
});

test("nothing to move, nothing written", () => {
  expect(planFold([make("Run", { kind: "time" })], {}, () => "x")).toEqual({});
});
