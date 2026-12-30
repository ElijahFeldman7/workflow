import {
  beatsBest,
  bestValue,
  chartPoints,
  digitsFromSeconds,
  formatDuration,
  groupByDay,
  guessBetter,
  nextTarget,
  normalizeExercise,
  normalizeSets,
  secondsFromDigits,
  sortExercises,
  todaySummary,
  isRun,
  runBests,
  longestRun,
  describeExtras,
  formatDistance,
  startingExtras,
  cleanExtras,
  newField,
} from "./log";

const at = (date, hour = 12) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00`).getTime();
const pushups = normalizeExercise("p", { name: "Pushups", kind: "count" });
const mile = normalizeExercise("m", { name: "Mile", kind: "time", better: "less" });
const plank = normalizeExercise("k", { name: "Plank", kind: "time", better: "more" });

describe("normalize", () => {
  test("exercises default to counted, more is better; timed defaults to less", () => {
    expect(normalizeExercise("a", {})).toMatchObject({ name: "Untitled", kind: "count", better: "more" });
    expect(normalizeExercise("b", { name: " Run ", kind: "time" })).toMatchObject({ name: "Run", better: "less" });
  });

  test("sets drop junk and sort by time", () => {
    const sets = normalizeSets({
      b: { at: 20, value: 5 },
      a: { at: 10, value: 3 },
      bad: { at: 0, value: 4 },
      zero: { at: 30, value: 0 },
      nan: { at: 40, value: "x" },
    });
    expect(sets.map((set) => set.id)).toEqual(["a", "b"]);
    expect(normalizeSets(null)).toEqual([]);
  });
});

describe("time entry", () => {
  test("digits read like a microwave", () => {
    expect(secondsFromDigits("752")).toBe(7 * 60 + 52);
    expect(secondsFromDigits("13000")).toBe(3600 + 30 * 60);
    expect(secondsFromDigits("45")).toBe(45);
    expect(secondsFromDigits("7:52")).toBe(472);
    expect(secondsFromDigits("")).toBe(0);
  });

  test("formats and round-trips", () => {
    expect(formatDuration(472)).toBe("7:52");
    expect(formatDuration(5400)).toBe("1:30:00");
    expect(formatDuration(5)).toBe("0:05");
    expect(secondsFromDigits(digitsFromSeconds(472))).toBe(472);
  });
});

describe("bests", () => {
  const reps = [
    { id: "1", at: at("2026-12-28"), value: 20 },
    { id: "2", at: at("2026-12-28", 13), value: 22 },
    { id: "3", at: at("2026-12-29"), value: 18 },
  ];
  const miles = [
    { id: "1", at: at("2026-12-20"), value: 480 },
    { id: "2", at: at("2026-12-27"), value: 465 },
  ];

  test("best respects which way is better", () => {
    expect(bestValue(pushups, reps)).toBe(22);
    expect(bestValue(mile, miles)).toBe(465);
    expect(bestValue(pushups, [])).toBeNull();
  });

  test("beatsBest returns the old best only when it is beaten", () => {
    expect(beatsBest(pushups, reps, 23)).toBe(22);
    expect(beatsBest(pushups, reps, 22)).toBeNull();
    expect(beatsBest(mile, miles, 460)).toBe(465);
    expect(beatsBest(mile, miles, 470)).toBeNull();
    expect(beatsBest(pushups, [], 10)).toBeNull();
  });

  test("days group newest first with best and total", () => {
    const days = groupByDay(pushups, reps);
    expect(days.map((day) => day.date)).toEqual(["2026-12-29", "2026-12-28"]);
    expect(days[1]).toMatchObject({ best: 22, total: 42 });
  });

  test("next target: one more than the last day's best set, or the time to beat", () => {
    expect(nextTarget(pushups, reps, "2026-12-30")).toBe(19);
    expect(nextTarget(mile, miles, "2026-12-30")).toBe(465);
    expect(nextTarget(pushups, [], "2026-12-30")).toBeNull();
  });

  test("today's sets don't count toward the target", () => {
    const withToday = [...reps, { id: "4", at: at("2026-12-30"), value: 40 }];
    expect(nextTarget(pushups, withToday, "2026-12-30")).toBe(19);
  });

  test("chart is oldest first, one point per day", () => {
    expect(chartPoints(pushups, reps)).toEqual([
      { date: "2026-12-28", value: 22 },
      { date: "2026-12-29", value: 18 },
    ]);
  });
});

test("most recently used exercises come first, hidden ones are left out", () => {
  const hidden = normalizeExercise("h", { name: "Old", archived: true });
  const fresh = normalizeExercise("f", { name: "New", createdAt: 5 });
  const sorted = sortExercises([pushups, mile, hidden, fresh], {
    p: [{ id: "1", at: 100, value: 1 }],
    m: [{ id: "1", at: 200, value: 1 }],
  });
  expect(sorted.map((exercise) => exercise.id)).toEqual(["m", "p", "f"]);
});

test("today's summary totals counts and takes the best time", () => {
  const summary = todaySummary(
    [pushups, mile, plank],
    {
      p: [
        { id: "1", at: at("2026-12-30"), value: 20 },
        { id: "2", at: at("2026-12-30", 13), value: 18 },
        { id: "3", at: at("2026-12-29"), value: 50 },
      ],
      m: [
        { id: "1", at: at("2026-12-30"), value: 480 },
        { id: "2", at: at("2026-12-30", 14), value: 470 },
      ],
    },
    "2026-12-30"
  );
  expect(summary.map(({ exercise, value, count }) => [exercise.id, value, count])).toEqual([
    ["p", 38, 2],
    ["m", 470, 2],
  ]);
});

test("guessBetter: holds are longer-is-better, everything else faster", () => {
  expect(guessBetter("Plank")).toBe("more");
  expect(guessBetter("dead hang")).toBe("more");
  expect(guessBetter("Mile")).toBe("less");
});

describe("runs", () => {
  const run = normalizeExercise("r", {
    name: "Run",
    kind: "time",
    fields: { d: { type: "distance", unit: "mi", order: 0 } },
  });
  const sets = [
    { id: "1", at: at("2026-12-20"), value: 480, x: { d: 1 } },
    { id: "2", at: at("2026-12-22"), value: 1000, x: { d: 2 } },
    { id: "3", at: at("2026-12-27"), value: 465, x: { d: 1 } },
    { id: "4", at: at("2026-12-28"), value: 300 }, // no distance: not a run result
  ];

  test("a timed tracker with distance is a run; best is pace", () => {
    expect(isRun(run)).toBe(true);
    expect(isRun(mile)).toBe(false);
    expect(bestValue(run, sets)).toBe(465);
  });

  test("bests per distance and longest", () => {
    expect(runBests(run, sets).map(({ distance, time }) => [distance, time])).toEqual([[1, 465], [2, 1000]]);
    expect(longestRun(run, sets)).toBe(2);
  });

  test("new best only against the same distance", () => {
    expect(beatsBest(run, sets, 460, { d: 1 })).toBe(465);
    expect(beatsBest(run, sets, 470, { d: 1 })).toBeNull();
    expect(beatsBest(run, sets, 100, { d: 3 })).toBeNull();
  });

  test("target is the time to beat at that distance", () => {
    expect(nextTarget(run, sets, "2026-12-30", 1)).toBe(465);
    expect(nextTarget(run, sets, "2026-12-30", 5)).toBeNull();
  });

  test("extras text shows distance and pace", () => {
    expect(describeExtras(run, sets[1])).toBe("2 mi · 8:20 /mi");
    expect(formatDistance(3.1)).toBe("5K");
  });

  test("starting extras repeat the last distance", () => {
    expect(startingExtras(run, sets.slice(0, 2))).toEqual({ d: 2 });
    expect(startingExtras(run, [])).toEqual({ d: 1 });
  });
});

describe("fields", () => {
  const tracker = normalizeExercise("h", {
    kind: "scale",
    fields: {
      a: { type: "choice", label: "Where", options: ["left", "right"], order: 1 },
      b: { type: "multi", label: "Triggers", options: { 0: "screen", 1: "sleep" }, order: 2 },
      c: { type: "check", label: "Meds", order: 0, on: false },
      bad: { type: "nope" },
    },
  });

  test("normalizes, orders and drops unknown types; scale has no bests", () => {
    expect(tracker.fields.map((f) => f.id)).toEqual(["c", "a", "b"]);
    expect(tracker.fields[2].options).toEqual(["screen", "sleep"]);
    expect(tracker.better).toBe("none");
    expect(bestValue(tracker, [{ id: "1", at: 1, value: 5 }])).toBeNull();
  });

  test("cleanExtras keeps only switched-on, non-empty values", () => {
    expect(cleanExtras(tracker, { a: "left", b: [], c: true, z: 1 })).toEqual({ a: "left" });
  });

  test("starting extras remember choices", () => {
    expect(startingExtras(tracker, [{ id: "1", at: 1, value: 4, x: { a: "right", b: ["screen"] } }])).toEqual({
      a: "right",
      b: ["screen"],
    });
  });

  test("newField gives defaults per type", () => {
    expect(newField("distance")).toMatchObject({ type: "distance", unit: "mi", presets: [1, 2, 3.1], on: true });
    expect(newField("choice", "Where")).toMatchObject({ options: [], label: "Where" });
  });
});

describe("copying old habits", () => {
  const { habitsToCopy, noonOf } = require("./log");

  test("each habit with its ticked days, in order", () => {
    expect(
      habitsToCopy({
        habits: ["Workout", "Read", ""],
        history: { 0: { "2026-12-01": true, "2026-11-30": true, "2026-12-02": false }, 1: { bad: true } },
      })
    ).toEqual([
      { name: "Workout", dates: ["2026-11-30", "2026-12-01"] },
      { name: "Read", dates: [] },
    ]);
    expect(habitsToCopy(null)).toEqual([]);
  });

  test("entries land at noon so time zones can't move them a day", () => {
    expect(new Date(noonOf("2026-12-01")).getHours()).toBe(12);
  });
});
