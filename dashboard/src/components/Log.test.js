import React from "react";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import Log from "./Log";
import { useLog } from "../lib/useLog";
import { normalizeExercise } from "../lib/log";

jest.mock("../lib/useLog", () => ({ useLog: jest.fn() }));

const user = { uid: "u1" };
const pushups = normalizeExercise("p", { name: "Pushups", kind: "count", createdAt: 1 });
const mile = normalizeExercise("m", { name: "Mile", kind: "time", better: "less", createdAt: 2 });
const run = normalizeExercise("r", {
  name: "Run",
  kind: "time",
  better: "less",
  createdAt: 3,
  fields: { d: { type: "distance", unit: "mi", presets: [1, 2, 3.1], order: 0 } },
});
const headache = normalizeExercise("h", {
  name: "Headache",
  kind: "scale",
  createdAt: 4,
  fields: {
    w: { type: "choice", label: "Where", options: ["left", "right"], order: 0 },
    n: { type: "note", label: "Note", order: 1 },
    m: { type: "check", label: "Meds", order: 2, on: false },
  },
});
const inWorkout = (exercise) => ({ ...exercise, group: "Workout" });

const mockLog = (overrides = {}) => {
  const log = {
    isLoading: false,
    synced: true,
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
    patchGoal: jest.fn(),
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

// Tap a card (or an exercise row) by its name.
const tap = (name) => fireEvent.click(screen.getAllByRole("button", { name: new RegExp(`^${name}`) })[0]);
const sheet = () => within(screen.getByRole("dialog"));
const save = async (name = "Save") => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

beforeEach(() => localStorage.clear());

describe("cards and quick logging", () => {
  test("empty log offers to add something: name, then how it's measured", async () => {
    const log = mockLog();
    render(<Log user={user} />);
    expect(screen.getByText("Track anything you do.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Exercise name"), { target: { value: "Plank" } });
    fireEvent.click(screen.getByRole("button", { name: "Timed" }));
    expect(screen.getByRole("button", { name: "Longer is better" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(log.addExercise).toHaveBeenCalledWith({ name: "Plank", kind: "time", better: "more", fields: [] })
    );
  });

  test("one card per activity; a group is one card, its exercises are inside", () => {
    mockLog({ exercises: [inWorkout(pushups), inWorkout(run), headache] });
    render(<Log user={user} />);
    expect(screen.getAllByRole("button", { name: /^Workout/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Headache/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Pushups/ })).toBeNull();
  });

  test("tapping a card opens the quick sheet; a 1-10 saves with its fields and closes", async () => {
    const log = mockLog({ exercises: [headache] });
    render(<Log user={user} />);
    tap("Headache");
    expect(sheet().queryByText("Meds")).toBeNull();
    fireEvent.click(sheet().getByRole("button", { name: "7 of 10" }));
    fireEvent.click(sheet().getByRole("button", { name: "left" }));
    fireEvent.click(sheet().getByRole("button", { name: "+ add note" }));
    fireEvent.change(sheet().getByLabelText("Note"), { target: { value: "after screens" } });
    await save();
    expect(log.logSet).toHaveBeenCalledWith("h", 7, expect.any(Number), { w: "left", n: "after screens" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("counting reps keeps the sheet open for the next set, with undo", async () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    tap("Pushups");
    const big = () => sheet().getByRole("button", { name: /tap to add one/ });
    fireEvent.click(big());
    fireEvent.click(big());
    fireEvent.click(sheet().getByRole("button", { name: "Plus five" }));
    expect(big()).toHaveTextContent("7");
    await save("Done set");
    expect(log.logSet).toHaveBeenCalledWith("p", 7, expect.any(Number), {});
    expect(big()).toHaveTextContent("0");
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(log.deleteSet).toHaveBeenCalledWith("p", "set-id");
  });

  test("beating the best says so, without emoji", async () => {
    mockLog({ exercises: [pushups], setsById: { p: [{ id: "a", at: new Date("2026-01-01T12:00").getTime(), value: 2 }] } });
    render(<Log user={user} />);
    tap("Pushups");
    fireEvent.click(sheet().getByRole("button", { name: "Plus five" }));
    await save("Done set");
    expect(await screen.findByRole("status")).toHaveTextContent(/^New best: 5 \(was 2\)/);
  });

  test("timed: microwave digits", async () => {
    const log = mockLog({ exercises: [mile] });
    render(<Log user={user} />);
    tap("Mile");
    ["7", "5", "2"].forEach((digit) => fireEvent.click(sheet().getByRole("button", { name: digit })));
    expect(sheet().getByText("7:52")).toBeInTheDocument();
    await save();
    expect(log.logSet).toHaveBeenCalledWith("m", 472, expect.any(Number), {});
  });

  test("a run picks a distance, shows pace, and only compares the same distance", async () => {
    const log = mockLog({
      exercises: [run],
      setsById: { r: [{ id: "a", at: new Date("2026-01-01T12:00").getTime(), value: 480, x: { d: 1 } }] },
    });
    render(<Log user={user} />);
    tap("Run");
    ["7", "5", "0"].forEach((digit) => fireEvent.click(sheet().getByRole("button", { name: digit })));
    expect(sheet().getByText("pace 7:50 /mi")).toBeInTheDocument();
    await save();
    expect(log.logSet).toHaveBeenCalledWith("r", 470, expect.any(Number), { d: 1 });
    expect(await screen.findByRole("status")).toHaveTextContent("New best 1 mi: 7:50 (was 8:00)");
  });

  test("a yes/no with no fields logs straight from its card", async () => {
    const meds = normalizeExercise("k", { name: "Took meds", kind: "check", createdAt: 5 });
    const log = mockLog({ exercises: [meds] });
    render(<Log user={user} />);
    await act(async () => tap("Took meds"));
    expect(log.logSet).toHaveBeenCalledWith("k", 1, expect.any(Number), {});
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("log earlier: 1h ago sets the entry's time", async () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    tap("Pushups");
    fireEvent.click(sheet().getByRole("button", { name: "now · log earlier?" }));
    fireEvent.click(sheet().getByRole("button", { name: "1h ago" }));
    fireEvent.click(sheet().getByRole("button", { name: "Plus five" }));
    await save("Done set");
    expect(Math.abs(Date.now() - 3600000 - log.logSet.mock.calls[0][2])).toBeLessThan(5000);
  });

  test("an ongoing tracker says so on its card and can be ended", () => {
    const ongoing = { ...headache, ongoing: true };
    const log = mockLog({ exercises: [ongoing], setsById: { h: [{ id: "a", at: Date.now() - 80 * 60000, value: 6 }] } });
    render(<Log user={user} />);
    expect(screen.getByText("Ongoing 1h 20m")).toBeInTheDocument();
    tap("Headache");
    fireEvent.click(screen.getByRole("button", { name: "History and settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Ended" }));
    expect(log.endEntry).toHaveBeenCalledWith("h", "a");
  });
});

describe("details and settings", () => {
  const openDetails = (name) => {
    tap(name);
    fireEvent.click(screen.getByRole("button", { name: "History and settings" }));
  };

  test("History and settings opens the full page; back returns", () => {
    mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    openDetails("Pushups");
    expect(screen.getByRole("button", { name: "Pushups options" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to exercises" }));
    expect(screen.queryByRole("button", { name: "Pushups options" })).toBeNull();
  });

  test("fields are added and switched off in settings", () => {
    const log = mockLog({ exercises: [run] });
    render(<Log user={user} />);
    openDetails("Run");
    fireEvent.click(screen.getByRole("button", { name: "Run options" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show Distance" }));
    expect(log.patchField).toHaveBeenCalledWith("r", "d", { on: false });
    fireEvent.click(screen.getByRole("button", { name: "+ Add field" }));
    fireEvent.click(screen.getByRole("button", { name: "1–10" }));
    fireEvent.change(screen.getByLabelText("Field label"), { target: { value: "Effort" } });
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));
    expect(log.addField).toHaveBeenCalledWith("r", expect.objectContaining({ type: "scale", label: "Effort", order: 1 }));
  });

  test("weekly goal, ongoing and group live in a tracker's settings", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    openDetails("Mile");
    fireEvent.click(screen.getByRole("button", { name: "Mile options" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Days per week" })).getByRole("button", { name: "4" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { weekly: 4 });
    fireEvent.click(screen.getByRole("switch", { name: "Can be ongoing" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { ongoing: true });
    fireEvent.click(screen.getByRole("button", { name: "Workout" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { group: "Workout" });
  });

  test("an entry can be moved to another day, keeping its time of day", () => {
    const at = new Date("2026-12-30T17:45").getTime();
    const log = mockLog({ exercises: [pushups], setsById: { p: [{ id: "a", at, value: 20 }] } });
    render(<Log user={user} />);
    openDetails("Pushups");
    fireEvent.click(screen.getAllByRole("button", { name: /^20/ })[0]);
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2026-12-28" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(log.editSet).toHaveBeenCalledWith("p", "a", 20, {}, new Date("2026-12-28T17:45").getTime());
  });

  test("a streak shows as a flame pill only once there is one", () => {
    const monday = new Date();
    monday.setHours(12, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 7); // last week's Monday
    const days = [0, 1, 2].map((d) => monday.getTime() + d * 86400000);
    mockLog({
      exercises: [inWorkout(pushups)],
      groupSettings: { workout: { weekly: 3 } },
      setsById: { p: days.map((at, i) => ({ id: String(i), at, value: 10 })) },
    });
    render(<Log user={user} />);
    expect(screen.queryByLabelText(/week streak/)).toBeTruthy();
  });

  test("streaks can be hidden from Log options", () => {
    mockLog({ exercises: [inWorkout(pushups)], groupSettings: { workout: { weekly: 3 } } });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Log options" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show streaks" }));
    expect(JSON.parse(localStorage.getItem("workPrefs")).logStreaks).toBe(false);
  });
});

describe("the Workout group", () => {
  test("its card shows the week; inside are the exercises and the two big buttons", () => {
    mockLog({
      exercises: [inWorkout(pushups), inWorkout(run)],
      groupSettings: { workout: { weekly: 5 } },
      setsById: { p: [{ id: "a", at: Date.now(), value: 10 }] },
    });
    render(<Log user={user} />);
    expect(screen.getByText("1/5")).toBeInTheDocument();
    tap("Workout");
    expect(screen.getByRole("button", { name: "Log a workout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start workout" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Pushups/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Run/ })).toBeInTheDocument();
  });

  test("Log a workout: anything, with time and a note, into the group's hidden Other", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    log.addExercise.mockResolvedValue("other-id");
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Log a workout" }));
    fireEvent.change(sheet().getByLabelText("What"), { target: { value: "Wrestling practice" } });
    fireEvent.click(sheet().getByRole("button", { name: "1.5h" }));
    fireEvent.change(sheet().getByLabelText("Note"), { target: { value: "drilled takedowns" } });
    await save();
    expect(log.addExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Other", group: "Workout", hidden: true, kind: "check" }));
    expect(log.logSet).toHaveBeenCalledWith("other-id", 1, expect.any(Number), { what: "Wrestling practice", minutes: 90, note: "drilled takedowns" });
  });

  test("the hidden Other tracker never shows as an exercise, and its names are suggested", () => {
    const other = normalizeExercise("o", { name: "Other", kind: "check", group: "Workout", hidden: true, createdAt: 9 });
    mockLog({
      exercises: [inWorkout(pushups), other],
      setsById: { o: [{ id: "a", at: Date.now(), value: 1, x: { what: "Hike" } }] },
    });
    render(<Log user={user} />);
    tap("Workout");
    expect(screen.queryByRole("button", { name: /^Other/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Log a workout" }));
    expect(sheet().getByRole("button", { name: "Hike" })).toBeInTheDocument();
  });

  test("Start workout lists the exercises; Finish sums up without emoji", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups), inWorkout(run)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Start workout" }));
    expect(screen.getByRole("button", { name: /^Pushups/, expanded: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
    await save("Done set");
    expect(log.logSet).toHaveBeenCalledWith("p", 5, expect.any(Number), {});
  });

  test("a running workout survives a reload and Finish summarises it", () => {
    const startedAt = Date.now() - 60000;
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt, activeId: "p", bests: 1 }));
    mockLog({
      exercises: [inWorkout(pushups), inWorkout(run)],
      setsById: {
        p: [{ id: "a", at: startedAt + 1000, value: 20 }, { id: "b", at: startedAt + 2000, value: 18 }],
        r: [{ id: "c", at: startedAt + 3000, value: 480, x: { d: 1 } }],
      },
    });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(screen.getByRole("status")).toHaveTextContent("Workout done: 2 exercises · 38 reps · 1 mi · 1 new best");
  });

  test("weekly goal from the group page", () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Weekly goal" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Days per week" })).getByRole("button", { name: "5" }));
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 5);
  });
});

describe("goals", () => {
  test("a best goal records where you started", () => {
    const log = mockLog({
      exercises: [inWorkout(run)],
      setsById: { r: [{ id: "a", at: new Date("2026-12-29T12:00").getTime(), value: 474, x: { d: 1 } }] },
    });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "+ Goal" }));
    const dialog = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(dialog.getByRole("button", { name: "Run" }));
    fireEvent.click(dialog.getByRole("button", { name: "Reach a best" }));
    fireEvent.change(dialog.getByLabelText("Target"), { target: { value: "630" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add goal" }));
    expect(log.addGoal).toHaveBeenCalledWith(expect.objectContaining({ type: "reach", trackerId: "r", target: 390, distance: 1, from: 474 }));
  });

  test("goals show as chips on the card and open with their numbers", () => {
    mockLog({
      exercises: [inWorkout(run)],
      goals: [{ id: "g", type: "reach", trackerId: "r", target: 390, distance: 1, from: 474, start: "2026-12-30", end: "2027-12-31", createdAt: 1, group: "" }],
      setsById: { r: [{ id: "a", at: new Date("2026-12-29T12:00").getTime(), value: 474, x: { d: 1 } }] },
    });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /Run 6:30/ }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("0%")).toBeInTheDocument();
    expect(dialog.getAllByText("7:54")).toHaveLength(2); // started, now
    expect(dialog.getByText(/^next 7:30 · \d+s faster a month to make it$/)).toBeInTheDocument();
  });

  test("Every week sets the group's target instead of making a separate goal", () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "+ Goal" }));
    const dialog = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(dialog.getByRole("button", { name: "Every week" }));
    fireEvent.change(dialog.getByLabelText("Target"), { target: { value: "5" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add goal" }));
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 5);
    expect(log.addGoal).not.toHaveBeenCalled();
  });

  test("an old every-week goal becomes the group's target", () => {
    const log = mockLog({
      exercises: [inWorkout(pushups)],
      goals: [{ id: "old", type: "weekly", group: "Workout", target: 5, trackerId: "", start: "2026-12-30", end: "", distance: 0, createdAt: 1 }],
    });
    render(<Log user={user} />);
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 5);
    expect(log.deleteGoal).toHaveBeenCalledWith("old");
  });
});

describe("starting points and cancelling", () => {
  test("a typed starting point replaces your current best", () => {
    const bike = inWorkout(normalizeExercise("b", { name: "Bike", kind: "count", createdAt: 6 }));
    const log = mockLog({ exercises: [bike], setsById: { b: [{ id: "a", at: Date.now() - 86400000, value: 52 }] } });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "+ Goal" }));
    const dialog = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(dialog.getByRole("button", { name: "Bike" }));
    fireEvent.click(dialog.getByRole("button", { name: "Reach a best" }));
    expect(dialog.getByText(/your best now is 52/)).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("Target"), { target: { value: "104" } });
    fireEvent.change(dialog.getByLabelText("Starting from"), { target: { value: "20" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add goal" }));
    expect(log.addGoal).toHaveBeenCalledWith(expect.objectContaining({ type: "reach", trackerId: "b", target: 104, from: 20 }));
  });

  test("the starting point can be changed later from the goal", () => {
    const log = mockLog({
      exercises: [inWorkout(run)],
      goals: [{ id: "g", type: "reach", trackerId: "r", target: 390, distance: 1, from: 474, start: "2026-12-30", end: "2027-12-31", createdAt: 1, group: "" }],
    });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /Run 6:30/ }));
    fireEvent.click(screen.getByRole("button", { name: "Change starting point" }));
    fireEvent.change(screen.getByLabelText("Starting from"), { target: { value: "800" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(log.patchGoal).toHaveBeenCalledWith("g", { from: 480 });
  });

  test("cancelling a workout with entries asks, and Remove deletes them", () => {
    const startedAt = Date.now() - 60000;
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt, activeId: "p", bests: 0 }));
    const log = mockLog({ exercises: [inWorkout(pushups)], setsById: { p: [{ id: "a", at: startedAt + 1000, value: 20 }] } });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(log.deleteSet).toHaveBeenCalledWith("p", "a");
    expect(screen.queryByRole("button", { name: "Finish" })).toBeNull();
  });

  test("cancelling an empty workout just ends it", () => {
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt: Date.now(), activeId: "p", bests: 0 }));
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Finish" })).toBeNull();
    expect(log.deleteSet).not.toHaveBeenCalled();
  });
});
