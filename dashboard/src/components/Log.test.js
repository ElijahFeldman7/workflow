import React from "react";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import Log from "./Log";
import { useLog } from "../lib/useLog";
import { normalizeExercise } from "../lib/log";

jest.mock("../lib/useLog", () => ({ useLog: jest.fn() }));

const user = { uid: "u1" };
const pushups = normalizeExercise("p", { name: "Pushups", kind: "count", createdAt: 1 });
const mile = normalizeExercise("m", { name: "Mile", kind: "time", better: "less", createdAt: 2 });

const mockLog = (overrides = {}) => {
  const log = {
    isLoading: false,
    error: null,
    clearError: jest.fn(),
    exercises: [],
    allExercises: [],
    setsById: {},
    addExercise: jest.fn(() => Promise.resolve("new-id")),
    patchExercise: jest.fn(),
    goals: [],
    groupSettings: {},
    groupKey: (name) => name.toLowerCase(),
    setGroupWeekly: jest.fn(),
    addGoal: jest.fn(),
    deleteGoal: jest.fn(),
    endEntry: jest.fn(),
    addField: jest.fn(),
    patchField: jest.fn(),
    removeField: jest.fn(),
    deleteExercise: jest.fn(),
    logSet: jest.fn(() => Promise.resolve("set-id")),
    editSet: jest.fn(),
    deleteSet: jest.fn(),
    restoreSet: jest.fn(),
    ...overrides,
  };
  if (!overrides.allExercises) log.allExercises = log.exercises;
  useLog.mockReturnValue(log);
  return log;
};

test("empty log offers to add an exercise: name, then counted or timed", async () => {
  const log = mockLog();
  render(<Log user={user} />);

  expect(screen.getByText("Track anything you do.")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Exercise name"), { target: { value: "Plank" } });
  fireEvent.click(screen.getByRole("button", { name: "Timed" }));
  // A hold guesses "longer is better".
  expect(screen.getByRole("button", { name: "Longer is better" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));

  await waitFor(() =>
    expect(log.addExercise).toHaveBeenCalledWith({ name: "Plank", kind: "time", better: "more", fields: [] })
  );
});

test("tapping the number counts reps, Done set saves them and offers undo", async () => {
  const log = mockLog({ exercises: [pushups] });
  render(<Log user={user} />);

  fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
  const big = () => screen.getByRole("button", { name: /tap to add one/ });
  fireEvent.click(big());
  fireEvent.click(big());
  fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
  expect(big()).toHaveTextContent("7");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Done set" }));
  });
  expect(log.logSet).toHaveBeenCalledWith("p", 7, expect.any(Number), {});
  expect(big()).toHaveTextContent("0");

  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(log.deleteSet).toHaveBeenCalledWith("p", "set-id");
});

test("beating the best says so", async () => {
  mockLog({
    exercises: [pushups],
    setsById: { p: [{ id: "a", at: new Date("2026-01-01T12:00").getTime(), value: 2 }] },
  });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
  fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Done set" }));
  });
  expect(await screen.findByRole("status")).toHaveTextContent("New best: 5 (was 2)");
});

test("timed exercises take digits like a microwave", async () => {
  const log = mockLog({ exercises: [mile] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Mile/ }));
  ["7", "5", "2"].forEach((digit) => fireEvent.click(screen.getByRole("button", { name: digit })));
  expect(screen.getByText("7:52")).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
  expect(log.logSet).toHaveBeenCalledWith("m", 472, expect.any(Number), {});
});

test("the back arrow returns to the list on a phone", () => {
  mockLog({ exercises: [pushups] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
  fireEvent.click(screen.getByRole("button", { name: "Back to exercises" }));
  expect(screen.queryByRole("button", { name: "Done set" })).toBeNull();
});

const run = normalizeExercise("r", {
  name: "Run",
  kind: "time",
  better: "less",
  createdAt: 3,
  fields: { d: { type: "distance", unit: "mi", presets: [1, 2, 3.1], order: 0 } },
});

test("a run picks a distance, shows pace, and saves both", async () => {
  const log = mockLog({ exercises: [run] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Run/ }));

  fireEvent.click(screen.getByRole("button", { name: "2 mi" }));
  ["1", "6", "0", "0"].forEach((digit) => fireEvent.click(screen.getByRole("button", { name: digit })));
  expect(screen.getByText("pace 8:00 /mi")).toBeInTheDocument();

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
  expect(log.logSet).toHaveBeenCalledWith("r", 960, expect.any(Number), { d: 2 });
});

test("a faster run at the same distance is a new best; other distances aren't compared", async () => {
  mockLog({
    exercises: [run],
    setsById: { r: [{ id: "a", at: new Date("2026-01-01T12:00").getTime(), value: 480, x: { d: 1 } }] },
  });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Run/ }));
  // Starts on the distance used last time.
  expect(screen.getByText("1 mi 8:00")).toBeInTheDocument();
  ["7", "5", "0"].forEach((digit) => fireEvent.click(screen.getByRole("button", { name: digit })));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
  expect(await screen.findByRole("status")).toHaveTextContent("New best 1 mi: 7:50 (was 8:00)");
});

test("a 1-10 tracker with choice and note fields saves them; turned-off fields are hidden", async () => {
  const headache = normalizeExercise("h", {
    name: "Headache",
    kind: "scale",
    fields: {
      w: { type: "choice", label: "Where", options: ["left", "right"], order: 0 },
      n: { type: "note", label: "Note", order: 1 },
      m: { type: "check", label: "Meds", order: 2, on: false },
    },
  });
  const log = mockLog({ exercises: [headache] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Headache/ }));

  expect(screen.queryByText("Meds")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "7 of 10" }));
  fireEvent.click(screen.getByRole("button", { name: "left" }));
  fireEvent.click(screen.getByRole("button", { name: "+ add note" }));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "after screens" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
  expect(log.logSet).toHaveBeenCalledWith("h", 7, expect.any(Number), { w: "left", n: "after screens" });
  // No bests for a scale with no direction.
  expect(screen.queryByText(/^best/)).toBeNull();
});

test("fields can be added and switched off from the tracker's settings", () => {
  const log = mockLog({ exercises: [run] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Run/ }));
  fireEvent.click(screen.getByRole("button", { name: "Run options" }));

  fireEvent.click(screen.getByRole("switch", { name: "Show Distance" }));
  expect(log.patchField).toHaveBeenCalledWith("r", "d", { on: false });

  fireEvent.click(screen.getByRole("button", { name: "+ Add field" }));
  fireEvent.click(screen.getByRole("button", { name: "1–10" }));
  fireEvent.change(screen.getByLabelText("Field label"), { target: { value: "Effort" } });
  fireEvent.click(screen.getByRole("button", { name: "Add field" }));
  expect(log.addField).toHaveBeenCalledWith("r", expect.objectContaining({ type: "scale", label: "Effort", on: true, order: 1 }));
});

test("an entry can be moved to another day, keeping its time of day", () => {
  const at = new Date("2026-12-30T17:45").getTime();
  const log = mockLog({ exercises: [pushups], setsById: { p: [{ id: "a", at, value: 20 }] } });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
  // Today's entry, when today is Dec 30 in the test clock or not: open it from wherever it shows.
  fireEvent.click(screen.getAllByRole("button", { name: /^20/ })[0]);
  fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-12-28" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(log.editSet).toHaveBeenCalledWith("p", "a", 20, {}, new Date("2026-12-28T17:45").getTime());
});

describe("workout groups", () => {
  beforeEach(() => localStorage.clear());
  const inGroup = (exercise) => ({ ...exercise, group: "Workout" });

  test("grouped trackers sit under their group with a Log button that opens every exercise", async () => {
    const log = mockLog({ exercises: [inGroup(pushups), inGroup(run), mile] });
    render(<Log user={user} />);

    expect(screen.getByRole("heading", { name: "Workout" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Other" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Log workout" }));

    // Both exercises listed, the first one open with its counter.
    expect(screen.getByRole("button", { name: /^Pushups/, expanded: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Run/, expanded: false })).toBeInTheDocument();
    const workout = within(screen.getByRole("button", { name: "Finish" }).closest(".bg-card"));
    expect(workout.queryByRole("button", { name: /^Mile/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Done set" }));
    });
    expect(log.logSet).toHaveBeenCalledWith("p", 5, expect.any(Number), {});

    // Switch to the run inside the same screen.
    fireEvent.click(screen.getByRole("button", { name: /^Run/, expanded: false }));
    expect(screen.getByRole("button", { name: "1 mi" })).toBeInTheDocument();
  });

  test("Finish sums up what was logged since the start", () => {
    const startedAt = Date.now() - 60 * 1000;
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt, activeId: "p", bests: 1 }));
    mockLog({
      exercises: [inGroup(pushups), inGroup(run)],
      setsById: {
        p: [
          { id: "old", at: startedAt - 86400000, value: 50 },
          { id: "a", at: startedAt + 1000, value: 20 },
          { id: "b", at: startedAt + 2000, value: 18 },
        ],
        r: [{ id: "c", at: startedAt + 3000, value: 480, x: { d: 1 } }],
      },
    });
    render(<Log user={user} />);

    // The session survived a "reload".
    expect(screen.getByRole("button", { name: "Finish" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(screen.getByRole("status")).toHaveTextContent("Workout done: 2 exercises · 38 reps · 1 mi · 1 new best 🎉");
    expect(localStorage.getItem("logSession:u1")).toBeNull();
  });

  test("a tracker's group is set from its settings", () => {
    const log = mockLog({ exercises: [inGroup(pushups), mile] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /^Mile/ }));
    fireEvent.click(screen.getByRole("button", { name: "Mile options" }));
    fireEvent.click(screen.getByRole("button", { name: "Workout" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { group: "Workout" });
  });
});

describe("streaks, goals, ongoing and earlier times", () => {
  beforeEach(() => localStorage.clear());

  test("a group's weekly goal is set from its header and shows a streak", () => {
    const log = mockLog({ exercises: [{ ...pushups, group: "Workout" }] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Workout streak and settings" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Days per week" })).getByRole("button", { name: "3" }));
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 3);
  });

  test("with a weekly goal the header shows this week's progress", () => {
    const now = Date.now();
    mockLog({
      exercises: [{ ...pushups, group: "Workout" }],
      groupSettings: { workout: { weekly: 3 } },
      setsById: { p: [{ id: "a", at: now, value: 10 }] },
    });
    render(<Log user={user} />);
    expect(screen.getByLabelText(/1 of 3 days this week/)).toBeInTheDocument();
  });

  test("goals: pick a tracker, kind, target and date", () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Goal" }));
    const sheet = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(sheet.getByRole("button", { name: "Reach a best" }));
    fireEvent.change(sheet.getByLabelText("Target"), { target: { value: "30" } });
    fireEvent.change(sheet.getByLabelText("By"), { target: { value: "2027-12-31" } });
    fireEvent.click(sheet.getByRole("button", { name: "Add goal" }));
    expect(log.addGoal).toHaveBeenCalledWith(
      expect.objectContaining({ type: "reach", trackerId: "p", target: 30, end: "2027-12-31" })
    );
  });

  test("goals show progress bars", () => {
    mockLog({
      exercises: [pushups],
      goals: [{ id: "g", type: "reach", trackerId: "p", target: 30, start: "2000-01-01", end: "2999-12-31", distance: 0, createdAt: 1, group: "" }],
      setsById: { p: [{ id: "a", at: Date.now(), value: 15 }] },
    });
    render(<Log user={user} />);
    expect(screen.getByText("Pushups · 30 in one go")).toBeInTheDocument();
    expect(screen.getAllByText("now 15").length).toBeGreaterThan(0);
  });

  test("an ongoing tracker shows what's open and ends it", () => {
    const headache = normalizeExercise("h", { name: "Headache", kind: "scale", ongoing: true });
    const started = Date.now() - 80 * 60 * 1000;
    const log = mockLog({ exercises: [headache], setsById: { h: [{ id: "a", at: started, value: 6 }] } });
    render(<Log user={user} />);
    expect(screen.getByText("ongoing 1h 20m")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Headache/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ended" }));
    expect(log.endEntry).toHaveBeenCalledWith("h", "a");
  });

  test("log earlier: pick 1h ago and the entry gets that time", async () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
    fireEvent.click(screen.getByRole("button", { name: "now · log earlier?" }));
    fireEvent.click(screen.getByRole("button", { name: "1h ago" }));
    fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Done set" }));
    });
    const at = log.logSet.mock.calls[0][2];
    expect(Math.abs(Date.now() - 3600000 - at)).toBeLessThan(5000);
  });

  test("a tracker's weekly goal and ongoing switch live in its settings", () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /^Pushups/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pushups options" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Days per week" })).getByRole("button", { name: "4" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { weekly: 4 });
    fireEvent.click(screen.getByRole("switch", { name: "Can be ongoing" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { ongoing: true });
  });
});

describe("weekly targets are goals too", () => {
  beforeEach(() => localStorage.clear());

  test("a group's weekly target is listed with the goals", () => {
    mockLog({ exercises: [{ ...pushups, group: "Workout" }], groupSettings: { workout: { weekly: 5 } } });
    render(<Log user={user} />);
    expect(screen.getByText("Workout 5× a week")).toBeInTheDocument();
    expect(screen.getByText("0/5 this week")).toBeInTheDocument();
  });

  test("+ Goal → Every week sets the group's target instead of a separate goal", () => {
    const log = mockLog({ exercises: [{ ...pushups, group: "Workout" }] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Goal" }));
    const sheet = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(sheet.getByRole("button", { name: "Every week" }));
    fireEvent.change(sheet.getByLabelText("Target"), { target: { value: "5" } });
    fireEvent.click(sheet.getByRole("button", { name: "Add goal" }));
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 5);
    expect(log.addGoal).not.toHaveBeenCalled();
  });

  test("an old every-week goal is turned into the group's target and removed", () => {
    const log = mockLog({
      exercises: [{ ...pushups, group: "Workout" }],
      goals: [{ id: "old", type: "weekly", group: "Workout", target: 5, trackerId: "", start: "2026-12-30", end: "", distance: 0, createdAt: 1 }],
    });
    render(<Log user={user} />);
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 5);
    expect(log.deleteGoal).toHaveBeenCalledWith("old");
  });
});
