import { normalizeExercise } from "./log";
import {
  bucketLabel,
  dayAmounts,
  eventStats,
  goalProgress,
  heatmapWeeks,
  milestones,
  weeklyCounts,
  normalizeGoal,
  toCsv,
  weekStart,
  weekStreak,
} from "./logStats";

const at = (date, hour = 12) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00`).getTime();
// Wed Dec 30 2026.
const TODAY = "2026-12-30";

test("weeks start on Monday", () => {
  expect(weekStart("2026-12-30")).toBe("2026-12-28");
  expect(weekStart("2026-12-28")).toBe("2026-12-28");
  expect(weekStart("2027-01-03")).toBe("2026-12-28"); // Sunday
});

describe("weekStreak", () => {
  const days = new Set([
    // week of Dec 14: 3 days
    "2026-12-14", "2026-12-16", "2026-12-18",
    // week of Dec 21: 3 days
    "2026-12-21", "2026-12-23", "2026-12-26",
    // this week so far: 1 day
    "2026-12-29",
  ]);

  test("counts finished weeks that hit the goal; this week is in progress", () => {
    const result = weekStreak(days, 3, TODAY);
    expect(result).toMatchObject({ current: 1, goal: 3, streak: 2, metNow: false, best: 2 });
    expect(result.weekDays.map((d) => d.done)).toEqual([false, true, false, false, false, false, false]);
    expect(result.weekDays[3].future).toBe(true);
  });

  test("this week counts as soon as it's hit", () => {
    const more = new Set([...days, "2026-12-28", "2026-12-30"]);
    expect(weekStreak(more, 3, TODAY)).toMatchObject({ current: 3, streak: 3, metNow: true });
  });

  test("a missed week resets it but best is kept", () => {
    const gap = new Set(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(weekStreak(gap, 3, TODAY)).toMatchObject({ streak: 1, best: 1 });
  });
});

test("heatmap: weeks of days with levels, future days marked", () => {
  const amounts = new Map([["2026-12-28", 10], ["2026-12-29", 40]]);
  const weeks = heatmapWeeks(amounts, 2, TODAY);
  expect(weeks).toHaveLength(2);
  expect(weeks[1][0]).toMatchObject({ key: "2026-12-28", level: 1 });
  expect(weeks[1][1]).toMatchObject({ key: "2026-12-29", level: 4 });
  expect(weeks[1][2].level).toBe(0);
  expect(weeks[1][3].level).toBe(-1);
});

const pushups = normalizeExercise("p", { name: "Pushups", kind: "count", group: "Workout" });
const run = normalizeExercise("r", {
  name: "Run",
  kind: "time",
  group: "Workout",
  fields: { d: { type: "distance", unit: "mi" } },
});
const headache = normalizeExercise("h", { name: "Headache", kind: "scale" });

test("day amounts: reps add up, scales take the max", () => {
  const setsById = {
    p: [{ id: "1", at: at("2026-12-29"), value: 20 }, { id: "2", at: at("2026-12-29", 13), value: 15 }],
    h: [{ id: "3", at: at("2026-12-29"), value: 4 }, { id: "4", at: at("2026-12-29", 18), value: 7 }],
  };
  expect(dayAmounts([pushups], setsById).get("2026-12-29")).toBe(35);
  expect(dayAmounts([headache], setsById).get("2026-12-29")).toBe(7);
});

describe("goals", () => {
  const setsById = {
    p: [
      { id: "1", at: at("2027-01-05"), value: 18 },
      { id: "2", at: at("2027-01-12"), value: 22 },
      { id: "0", at: at("2026-12-01"), value: 10 }, // before the goal started
    ],
    r: [
      { id: "a", at: at("2026-12-29"), value: 474, x: { d: 1 } }, // 7:54, before the goal
      { id: "3", at: at("2027-01-06"), value: 460, x: { d: 1 } }, // 7:40
      { id: "4", at: at("2027-01-09"), value: 1500, x: { d: 3 } },
    ],
  };
  const trackers = [pushups, run];

  test("normalizeGoal drops junk and keeps a starting point", () => {
    expect(normalizeGoal("g", { type: "nope", target: 3 })).toBeNull();
    expect(normalizeGoal("g", { type: "total", target: 0 })).toBeNull();
    expect(normalizeGoal("g", { type: "reach", target: 5, trackerId: "p", from: 3 })).toMatchObject({ target: 5, from: 3 });
  });

  test("a faster-is-better goal measures from where you started, not from zero", () => {
    // 6:30 mile set on Dec 30 when the best was 7:54.
    const goal = normalizeGoal("g", { type: "reach", trackerId: "r", target: 390, distance: 1, start: "2026-12-30", end: "2027-12-31" });
    const before = goalProgress(goal, trackers, { r: setsById.r.slice(0, 1) }, "2026-12-30");
    expect(before).toMatchObject({ done: false, fraction: 0, now: "now 7:54", from: "7:54", title: "1 mi in 6:30" });

    const after = goalProgress(goal, trackers, setsById, "2027-01-15");
    expect(after.now).toBe("now 7:40");
    expect(after.fraction).toBeCloseTo(14 / 84);
    expect(after.next).toBe("next 7:30");
    expect(after.pace).toMatch(/^\d+s faster a month to make it$/);
  });

  test("a more-is-better goal measures from the best before it started", () => {
    const goal = normalizeGoal("g", { type: "reach", trackerId: "p", target: 30, start: "2027-01-01", end: "2027-12-31" });
    const progress = goalProgress(goal, trackers, setsById, "2027-01-15");
    expect(progress).toMatchObject({ done: false, now: "now 22", from: "10" });
    expect(progress.fraction).toBeCloseTo(12 / 20);
  });

  test("no data at all: nothing to show yet", () => {
    const bike = normalizeExercise("b", { name: "Bike", kind: "count" });
    const goal = normalizeGoal("g", { type: "reach", trackerId: "b", target: 104, start: "2026-12-30", end: "2027-12-31" });
    expect(goalProgress(goal, [bike], {}, "2026-12-30")).toMatchObject({ now: "no attempt yet", fraction: 0, next: "next 26" });
  });

  test("done when the target is met", () => {
    const goal = normalizeGoal("g", { type: "reach", trackerId: "r", target: 465, distance: 1, start: "2027-01-01" });
    expect(goalProgress(goal, trackers, setsById, "2027-01-15")).toMatchObject({ done: true, fraction: 1, next: null });
  });

  test("milestones read well", () => {
    expect(milestones(474, 390, true)).toEqual([450, 435, 405, 390]);
    expect(milestones(0, 104, false)).toEqual([26, 52, 78, 104]);
  });

  test("total: miles add up with the weekly pace needed", () => {
    const goal = normalizeGoal("g", { type: "total", trackerId: "r", target: 100, start: "2027-01-01", end: "2027-12-31" });
    const progress = goalProgress(goal, trackers, setsById, "2027-01-15");
    expect(progress.now).toBe("4 so far");
    expect(progress.pace).toMatch(/a week to make it$/);
  });

  test("total for a group counts days with anything logged", () => {
    const goal = normalizeGoal("g", { type: "total", group: "Workout", target: 200, start: "2027-01-01", end: "2027-12-31" });
    expect(goalProgress(goal, trackers, setsById, "2027-01-15").now).toBe("4 so far");
  });
});

test("weekly counts for the chart", () => {
  const days = new Set(["2026-12-21", "2026-12-22", "2026-12-29"]);
  expect(weeklyCounts(days, 3, TODAY)).toEqual([
    { start: "2026-12-14", count: 0, current: false },
    { start: "2026-12-21", count: 2, current: false },
    { start: "2026-12-28", count: 1, current: true },
  ]);
});

test("event stats: days since last, this vs last month, busiest time", () => {
  const sets = [
    { id: "1", at: at("2026-11-20", 15), value: 5 },
    { id: "2", at: at("2026-12-10", 16), value: 7 },
    { id: "3", at: at("2026-12-27", 9), value: 3 },
  ];
  const stats = eventStats(headache, sets, TODAY);
  expect(stats).toMatchObject({ sinceLast: 3, thisMonth: 2, prevMonth: 1, peak: 5, total: 3 });
  expect(stats.average).toBe(5);
  expect(bucketLabel(5)).toBe("3pm–6pm");
});

test("CSV has a header and one row per entry, quoting where needed", () => {
  const tracker = normalizeExercise("h", {
    name: "Headache",
    kind: "scale",
    fields: { w: { type: "multi", label: "Triggers", options: ["a", "b"] }, n: { type: "note", label: "Note" } },
  });
  const csv = toCsv(tracker, [{ id: "1", at: at("2026-12-29", 15), value: 6, x: { w: ["screen", "sleep"], n: 'said "ow", then slept' } }]);
  expect(csv.split("\n")).toEqual([
    "date,time,value,Triggers,Note",
    '2026-12-29,15:00,6,screen; sleep,"said ""ow"", then slept"',
  ]);
});
