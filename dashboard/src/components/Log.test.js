import React from "react";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import Log from "./Log";
import { useLog } from "../lib/useLog";
import { normalizeExercise } from "../lib/log";
import { resetExercises } from "../lib/exerciseDb";

jest.mock("../lib/useLog", () => ({ useLog: jest.fn() }));
jest.mock("../lib/capture/embed", () => ({
  ...jest.requireActual("../lib/capture/embed"),
  loadNeuralEncoder: jest.fn(() => Promise.reject(new Error("offline"))),
}));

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
// A workout group with every extra switched off.
const plain = { sets: 0, weight: "", timer: false, rest: 0, pace: false, weekly: 0 };
const option = (name) => within(screen.getByRole("group", { name: "Your exercises" })).getByRole("button", { name: new RegExp(`^${name}`) });
const upNext = () => within(screen.getByRole("group", { name: "Up next" }));
const pinned = () => within(screen.getByRole("region", { name: "Current exercise" }));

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
    patchGroup: jest.fn(),
    deleteGroup: jest.fn(),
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

  test("\"Group: name\" adds it into that group", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    fireEvent.change(screen.getByLabelText("Exercise name"), { target: { value: "workout: Situps" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(log.addExercise).toHaveBeenCalledWith({ name: "Situps", group: "Workout", kind: "count", better: "more", fields: [] });
  });

  test("+ New can make an empty group and opens it", () => {
    const log = mockLog({ exercises: [headache] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    fireEvent.click(screen.getByRole("button", { name: "Group" }));
    fireEvent.change(screen.getByLabelText("Group name"), { target: { value: "Coding" } });
    fireEvent.click(screen.getByRole("button", { name: "Make group" }));
    expect(log.patchGroup).toHaveBeenCalledWith("Coding", { name: "Coding", deleted: null, gone: null });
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
    await save("Done");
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
    await save("Done");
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
    fireEvent.click(sheet().getByRole("button", { name: "log earlier?" }));
    fireEvent.click(sheet().getByRole("button", { name: "1h ago" }));
    fireEvent.click(sheet().getByRole("button", { name: "Plus five" }));
    await save("Done");
    expect(Math.abs(Date.now() - 3600000 - log.logSet.mock.calls[0][2])).toBeLessThan(5000);
  });

  test("an ongoing tracker says so on its card and can be ended", () => {
    const ongoing = { ...headache, ongoing: true };
    const log = mockLog({ exercises: [ongoing], setsById: { h: [{ id: "a", at: Date.now() - 80 * 60000, value: 6 }] } });
    render(<Log user={user} />);
    expect(screen.getByText("Ongoing 1h 20m")).toBeInTheDocument();
    tap("Headache");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(log.endEntry).toHaveBeenCalledWith("h", "a", expect.any(Number));
  });
});

describe("details and settings", () => {
  const openSettings = (name) => {
    tap(name);
    fireEvent.click(screen.getByRole("button", { name: `${name} settings` }));
  };

  test("history and settings swap inside one popup; back returns to logging", () => {
    mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    tap("Pushups");
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByLabelText("Add an entry")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pushups settings" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  test("fields are added and switched off in settings", () => {
    const log = mockLog({ exercises: [run] });
    render(<Log user={user} />);
    openSettings("Run");
    fireEvent.click(screen.getByRole("switch", { name: "Show Distance" }));
    expect(log.patchField).toHaveBeenCalledWith("r", "d", { on: false });
    fireEvent.click(screen.getByRole("button", { name: "+ Add field" }));
    fireEvent.click(screen.getByRole("button", { name: "1–10" }));
    fireEvent.change(screen.getByLabelText("Field label"), { target: { value: "Effort" } });
    fireEvent.click(screen.getByRole("button", { name: "Add field" }));
    expect(log.addField).toHaveBeenCalledWith("r", expect.objectContaining({ type: "scale", label: "Effort", order: 1 }));
  });

  test("weekly goal and start/stop live in a tracker's settings", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    openSettings("Mile");
    fireEvent.click(within(screen.getByRole("group", { name: "Days per week" })).getByRole("button", { name: "4" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { weekly: 4 });
    fireEvent.click(screen.getByRole("switch", { name: "Start / stop" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { ongoing: true });
  });

  test("history edits the number and the day in place", () => {
    // Today, just after midnight, so "today" is what the row says whenever this runs.
    const when = new Date();
    when.setHours(0, 1, 0, 0);
    const at = when.getTime();
    const log = mockLog({ exercises: [pushups], setsById: { p: [{ id: "a", at, value: 20 }] } });
    render(<Log user={user} />);
    tap("Pushups");
    fireEvent.click(sheet().getByRole("button", { name: "History" }));
    fireEvent.click(sheet().getByRole("button", { name: /^Plus one: 20/ }));
    expect(log.editSet).toHaveBeenCalledWith("p", "a", 21, undefined, at);
    fireEvent.click(sheet().getByRole("button", { name: "20" }));
    const input = sheet().getByLabelText(/^Value for 20/);
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(log.editSet).toHaveBeenCalledWith("p", "a", 25, undefined, at);
    fireEvent.click(sheet().getByRole("button", { name: "today" }));
    const day = sheet().getByLabelText(/^Date for 20/);
    fireEvent.change(day, { target: { value: "dec 28" } });
    fireEvent.keyDown(day, { key: "Enter" });
    const dec28 = new Date(when);
    dec28.setMonth(11, 28);
    if (dec28 > when) dec28.setFullYear(dec28.getFullYear() - 1);
    expect(log.editSet).toHaveBeenCalledWith("p", "a", 20, undefined, dec28.getTime());
    fireEvent.click(sheet().getByRole("button", { name: /^Delete 20/ }));
    expect(log.deleteSet).toHaveBeenCalledWith("p", "a");
  });

  test("history adds a typed entry", async () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    tap("Pushups");
    fireEvent.click(sheet().getByRole("button", { name: "History" }));
    const input = sheet().getByLabelText("Add an entry");
    fireEvent.change(input, { target: { value: "15" } });
    await act(async () => {
      fireEvent.submit(input.closest("form"));
    });
    expect(log.logSet).toHaveBeenCalledWith("p", 15, expect.any(Number), {});

    // Tapping away saves too, and only once.
    fireEvent.change(input, { target: { value: "9" } });
    await act(async () => {
      fireEvent.blur(input);
    });
    await act(async () => {
      fireEvent.blur(input); // the field is empty by now
    });
    expect(log.logSet).toHaveBeenCalledTimes(2);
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

describe("grouping and start/stop", () => {
  // jsdom has no layout, so say what is under the finger.
  const dragOnto = (from, target) => {
    jest.useFakeTimers();
    document.elementFromPoint = () => document.querySelector(`[data-drop="${target}"]`);
    fireEvent.pointerDown(from, { button: 0 });
    act(() => jest.advanceTimersByTime(400));
    fireEvent.pointerUp(window);
    jest.useRealTimers();
    delete document.elementFromPoint;
  };
  const card = (name) => screen.getByRole("button", { name: new RegExp(`^${name}`) });

  test("holding a card and dragging it onto a group moves it in", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    dragOnto(card("Mile"), "g:Workout");
    expect(log.patchExercise).toHaveBeenCalledWith("m", { group: "Workout" });
  });

  test("holding starts edit mode: let go, then tap one and where it goes", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    dragOnto(card("Mile"), "nowhere");
    fireEvent.click(card("Mile")); // the click that ends the hold
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
    fireEvent.click(card("Mile"));
    fireEvent.click(card("Workout"));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { group: "Workout" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("button", { name: "+ New" })).toBeInTheDocument();
  });

  test("edit mode deletes a group but keeps its logs, with undo", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    dragOnto(card("Mile"), "nowhere");
    fireEvent.click(screen.getByRole("button", { name: "Delete Workout group" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { group: "", autoGrouped: true });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { group: "Workout" });
  });

  test("adding a name that exists opens it instead of making a twin", async () => {
    const log = mockLog({ exercises: [pushups] });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    fireEvent.change(screen.getByLabelText("Exercise name"), { target: { value: "push up" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add" }));
    });
    expect(log.addExercise).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pushups" })).toBeInTheDocument();
  });

  test("a log inside a group is removed in one tap, with undo", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), inWorkout(mile)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Remove Mile" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { archived: true });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { archived: null });
  });

  test("dropping one tracker on another names a new group", () => {
    const log = mockLog({ exercises: [pushups, mile] });
    render(<Log user={user} />);
    dragOnto(card("Mile"), "p");
    const name = screen.getByLabelText("New group name");
    fireEvent.change(name, { target: { value: "Morning" } });
    fireEvent.submit(name.closest("form"));
    expect(log.patchExercise).toHaveBeenCalledWith("m", { group: "Morning" });
    expect(log.patchExercise).toHaveBeenCalledWith("p", { group: "Morning" });
  });

  test("a start/stop tracker starts, and a timed one saves how long it ran", () => {
    const nap = { ...mile, ongoing: true };
    const log = mockLog({ exercises: [nap] });
    const { unmount } = render(<Log user={user} />);
    tap("Mile");
    fireEvent.click(sheet().getByRole("button", { name: "Start" }));
    expect(log.logSet).toHaveBeenCalledWith("m", 1, expect.any(Number), {});
    unmount();

    const at = Date.now() - 600000;
    const running = mockLog({ exercises: [nap], setsById: { m: [{ id: "a", at, value: 1 }] } });
    render(<Log user={user} />);
    tap("Mile");
    fireEvent.click(sheet().getByRole("button", { name: "Stop" }));
    expect(running.endEntry).toHaveBeenCalledWith("m", "a", expect.any(Number));
    expect(running.editSet).toHaveBeenCalledWith("m", "a", 600, undefined, at);
  });
});

test("recently deleted logs can be restored, or deleted forever after asking", () => {
  const gone = { ...pushups, archived: true };
  const log = mockLog({ exercises: [mile], allExercises: [mile, gone] });
  render(<Log user={user} />);
  fireEvent.click(screen.getByRole("button", { name: "Log options" }));
  expect(screen.getByText("Recently deleted")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Restore Pushups" }));
  expect(log.patchExercise).toHaveBeenCalledWith("p", { archived: null });
  fireEvent.click(screen.getByRole("button", { name: "Delete Pushups forever" }));
  expect(log.deleteExercise).not.toHaveBeenCalled();
  fireEvent.click(sheet().getByRole("button", { name: "Delete" }));
  expect(log.deleteExercise).toHaveBeenCalledWith("p");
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
    expect(screen.getByRole("button", { name: "Log" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Pushups/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Run/ })).toBeInTheDocument();
  });

  test("Log: typed text goes to matching logs, and makes the rest", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    log.addExercise.mockResolvedValue("new-id");
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    const input = sheet().getByLabelText("What you did");
    fireEvent.change(input, { target: { value: "20 push ups, wrestling 90 min" } });
    await act(async () => {
      fireEvent.submit(input.closest("form"));
    });
    expect(log.addExercise).toHaveBeenCalledTimes(1);
    expect(log.addExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "wrestling", kind: "time", group: "Workout" }));
    expect(log.logSet).toHaveBeenCalledWith("p", 20, expect.any(Number), {});
    expect(log.logSet).toHaveBeenCalledWith("new-id", 5400, expect.any(Number), {});
  });

  test("Start waits for you to pick; Finish sums up", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups), inWorkout(run)], groupSettings: { workout: plain } });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("region", { name: "Current exercise" })).toBeNull();
    expect(screen.getByText("Pick your first exercise")).toBeInTheDocument();
    fireEvent.click(option("Pushups"));
    expect(pinned().getByRole("heading", { name: "Pushups" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Plus five" }));
    await save("Done");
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

  test("weekly goal from the group settings", () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Workout settings" }));
    fireEvent.click(within(sheet().getByRole("group", { name: "Days per week" })).getByRole("button", { name: "3" }));
    expect(log.setGroupWeekly).toHaveBeenCalledWith("Workout", 3);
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

  test("a goal can be edited: target, starting point and date", () => {
    const log = mockLog({
      exercises: [inWorkout(run)],
      goals: [{ id: "g", type: "reach", trackerId: "r", target: 390, distance: 1, from: 474, start: "2026-12-30", end: "2027-12-31", createdAt: 1, group: "" }],
    });
    render(<Log user={user} />);
    fireEvent.click(screen.getByRole("button", { name: /Run 6:30/ }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edit goal" }));
    expect(dialog.getByLabelText("Target")).toHaveValue("630");
    expect(dialog.getByLabelText("Starting from")).toHaveValue("754");
    fireEvent.change(dialog.getByLabelText("Target"), { target: { value: "645" } });
    fireEvent.change(dialog.getByLabelText("Starting from"), { target: { value: "800" } });
    fireEvent.change(dialog.getByLabelText("By"), { target: { value: "2027-06-30" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    expect(log.patchGoal).toHaveBeenCalledWith("g", expect.objectContaining({ type: "reach", trackerId: "r", target: 405, distance: 1, from: 480, end: "2027-06-30" }));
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

describe("workout mode", () => {
  const settings = { weekly: 0, sets: 2, weight: "lb", timer: true, rest: 60, pace: true };
  const squats = inWorkout(normalizeExercise("s", { name: "Squats", kind: "count", createdAt: 2 }));
  const running = () => localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt: Date.now() - 1000, activeId: "p", bests: 0 }));

  afterEach(() => jest.useRealTimers());

  test("start a set, log reps and weight, rest, and the next set starts itself", async () => {
    jest.useFakeTimers();
    running();
    const log = mockLog({ exercises: [inWorkout(pushups), squats], groupSettings: { workout: settings } });
    render(<Log user={user} />);
    expect(screen.getByText("Set 1 of 2")).toBeInTheDocument();
    tap("Start set");
    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByLabelText("Set time")).toHaveTextContent("0:05");
    fireEvent.change(screen.getByLabelText("lb"), { target: { value: "25" } });
    await save("Done set");
    expect(log.logSet).toHaveBeenCalledWith("p", 10, expect.any(Number), { weight: 25 });
    expect(screen.getByRole("timer")).toHaveTextContent("1:00");
    act(() => jest.advanceTimersByTime(60000));
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Done set" })).toBeInTheDocument();
  });

  test("the last set moves on to what's queued", async () => {
    running();
    mockLog({
      exercises: [inWorkout(pushups), squats],
      setsById: { p: [{ id: "a", at: Date.now(), value: 10 }] },
      groupSettings: { workout: { ...settings, timer: false } },
    });
    render(<Log user={user} />);
    fireEvent.click(option("Squats"));
    expect(upNext().getByRole("button", { name: "Squats" })).toBeInTheDocument();
    await save("Done set");
    expect(pinned().getByRole("heading", { name: "Squats" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("next Squats");
  });

  test("with everything switched off, a workout counts reps as before", () => {
    running();
    mockLog({ exercises: [inWorkout(pushups)], groupSettings: { workout: plain } });
    render(<Log user={user} />);
    expect(screen.getByRole("button", { name: /tap to add one/ })).toBeInTheDocument();
  });

  test("group settings turn things on, and only workout groups offer them", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), { ...mile, group: "Chores" }] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Workout settings" }));
    fireEvent.click(sheet().getByRole("switch", { name: "Rest timer" }));
    expect(log.patchGroup).toHaveBeenCalledWith("Workout", { rest: 0 });
  });

  test("typing mid-workout previews, corrects in your casing, and pins it", async () => {
    resetExercises();
    const entry = { id: "Barbell_Squat", name: "Barbell Squat", category: "strength", primaryMuscles: ["quadriceps"], equipment: "barbell", instructions: [], images: [] };
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve([entry]) }));
    running();
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    const input = screen.getByLabelText("Add exercise");
    await act(async () => {
      fireEvent.focus(input);
    });
    fireEvent.change(input, { target: { value: "sqaut" } });
    expect(screen.getByRole("button", { name: /^barbell squat/ })).toBeInTheDocument();
    await act(async () => {
      fireEvent.submit(input.closest("form"));
    });
    expect(log.addExercise).toHaveBeenCalledWith({ name: "barbell squat", kind: "count", better: "more", fields: [], library: "Barbell_Squat", group: "Workout" });
    expect(input).toHaveValue("");
    delete global.fetch;
  });
});

describe("workout groups and single logs", () => {
  test('adding "Gym" makes an empty workout group instead of a log', () => {
    const log = mockLog();
    render(<Log user={user} />);
    fireEvent.change(screen.getByLabelText("Exercise name"), { target: { value: "Gym" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(log.patchGroup).toHaveBeenCalledWith("Gym", { name: "Gym", workout: true, deleted: null, gone: null });
    expect(log.addExercise).not.toHaveBeenCalled();
  });

  test("an empty group still has its page, with the search", () => {
    mockLog({ groupSettings: { gym: { name: "Gym", workout: true, weekly: 0 } } });
    render(<Log user={user} />);
    tap("Gym");
    expect(screen.getByLabelText("Add exercise")).toBeInTheDocument();
  });

  test("an existing Workout log moves into a group once, keeping its entries", () => {
    const solo = normalizeExercise("w", { name: "Workout", kind: "check", createdAt: 1 });
    const left = normalizeExercise("g", { name: "Gym", kind: "check", createdAt: 2, autoGrouped: true });
    const log = mockLog({ exercises: [solo, left] });
    render(<Log user={user} />);
    expect(log.patchExercise).toHaveBeenCalledWith("w", { group: "Workout", autoGrouped: true });
    expect(log.patchExercise).not.toHaveBeenCalledWith("g", expect.anything());
  });

  test("settings turn a group back into a single log, after asking", async () => {
    const log = mockLog({ exercises: [inWorkout(pushups), inWorkout(run)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Workout settings" }));
    fireEvent.click(sheet().getByRole("button", { name: "Make it a single log" }));
    expect(log.patchExercise).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(sheet().getByRole("button", { name: "Yes, make it a single log" }));
    });
    expect(log.patchExercise).toHaveBeenCalledWith("p", { group: "", archived: true, autoGrouped: true });
    expect(log.addExercise).toHaveBeenCalledWith({ name: "Workout", kind: "check", better: "more", autoGrouped: true });
    expect(log.deleteExercise).not.toHaveBeenCalled();
  });
});

describe("deleting a group", () => {
  test("from its settings, it goes to Recently deleted with its logs", () => {
    const log = mockLog({ exercises: [inWorkout(pushups), mile] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Workout settings" }));
    fireEvent.click(sheet().getByRole("button", { name: "Delete group" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { archived: true });
    expect(log.patchExercise).not.toHaveBeenCalledWith("m", expect.anything());
    expect(log.patchGroup).toHaveBeenCalledWith("Workout", { name: "Workout", deleted: true, gone: { p: true } });
    expect(log.deleteExercise).not.toHaveBeenCalled();
  });

  test("restoring brings back its logs; deleting forever removes them and the settings", () => {
    const log = mockLog({
      exercises: [mile],
      allExercises: [mile, { ...inWorkout(pushups), archived: true }],
      groupSettings: { workout: { name: "Workout", deleted: true, gone: ["p"], weekly: 3 } },
    });
    render(<Log user={user} />);
    expect(screen.queryByRole("button", { name: /^Workout/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Log options" }));
    expect(sheet().queryByRole("button", { name: "Restore Pushups" })).toBeNull();
    fireEvent.click(sheet().getByRole("button", { name: "Restore Workout" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { archived: null });
    expect(log.patchGroup).toHaveBeenCalledWith("Workout", { deleted: null, gone: null });
    fireEvent.click(sheet().getByRole("button", { name: "Delete Workout forever" }));
    fireEvent.click(sheet().getByRole("button", { name: "Delete" }));
    expect(log.deleteExercise).toHaveBeenCalledWith("p");
    expect(log.deleteGroup).toHaveBeenCalledWith("Workout");
  });
});

describe("adjusting a workout as it goes", () => {
  const squats = inWorkout(normalizeExercise("s", { name: "Squats", kind: "count", createdAt: 2 }));
  const start = (setsById = {}, settings = {}) => {
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt: Date.now() - 5000, activeId: "p", bests: 0 }));
    const log = mockLog({ exercises: [inWorkout(pushups), squats], setsById, groupSettings: { workout: { sets: 2, rest: 60, timer: false, weekly: 0, ...settings } } });
    render(<Log user={user} />);
    return log;
  };

  test("tapping a logged set deletes it, with undo", () => {
    const entry = { id: "a", at: Date.now(), value: 12 };
    const log = start({ p: [entry] });
    fireEvent.click(screen.getByRole("button", { name: "Delete set 1, 12" }));
    expect(log.deleteSet).toHaveBeenCalledWith("p", "a");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(log.restoreSet).toHaveBeenCalledWith("p", entry);
  });

  test("add a set, or leave early for what's queued", () => {
    start();
    fireEvent.click(screen.getByRole("button", { name: "Adjust sets and rest" }));
    fireEvent.click(sheet().getByRole("button", { name: "3" }));
    expect(screen.getByText("Set 1 of 3")).toBeInTheDocument();
    fireEvent.click(option("Squats"));
    fireEvent.click(screen.getByRole("button", { name: "Next exercise" }));
    expect(pinned().getByRole("heading", { name: "Squats" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done with this" }));
    expect(screen.queryByRole("region", { name: "Current exercise" })).toBeNull();
    fireEvent.click(option("Pushups"));
    expect(pinned().getByRole("heading", { name: "Pushups" })).toBeInTheDocument();
  });

  test("rest changes in place, and during the countdown", async () => {
    const log = start();
    fireEvent.click(screen.getByRole("button", { name: "Adjust sets and rest" }));
    fireEvent.click(sheet().getByRole("button", { name: "2:00" }));
    expect(log.patchGroup).toHaveBeenCalledWith("Workout", { rest: 120 });
    fireEvent.keyDown(window, { key: "Escape" });
    await save("Done set");
    fireEvent.click(screen.getByRole("button", { name: "−15s" }));
    expect(screen.getByRole("timer")).toHaveTextContent("0:45");
  });
});

describe("setting up a workout", () => {
  const squats = inWorkout(normalizeExercise("s", { name: "Squats", kind: "count", createdAt: 2 }));
  const standIn = inWorkout(normalizeExercise("w", { name: "Workout", kind: "check", createdAt: 1, autoGrouped: true }));

  test("it asks for the first exercise, and Start waits for one", () => {
    mockLog({ exercises: [standIn] });
    render(<Log user={user} />);
    tap("Workout");
    expect(screen.getByPlaceholderText("Type your first exercise")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Remove Workout" })).toBeNull();
  });

  test("queue exercises, drag them into order, or jump to one", () => {
    const lunges = inWorkout(normalizeExercise("l", { name: "Lunges", kind: "count", createdAt: 3 }));
    mockLog({ exercises: [inWorkout(pushups), squats, lunges] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    ["Pushups", "Squats", "Lunges"].forEach((name) => fireEvent.click(option(name)));
    const order = () => upNext().getAllByRole("button", { name: /^Reorder/ }).map((b) => b.getAttribute("aria-label"));
    expect(order()).toEqual(["Reorder Squats", "Reorder Lunges"]);
    fireEvent.keyDown(upNext().getByRole("button", { name: "Reorder Lunges" }), { key: "ArrowUp" });
    expect(order()).toEqual(["Reorder Lunges", "Reorder Squats"]);
    fireEvent.click(upNext().getByRole("button", { name: "Squats" }));
    expect(pinned().getByRole("heading", { name: "Squats" })).toBeInTheDocument();
    expect(order()).toEqual(["Reorder Pushups", "Reorder Lunges"]);
    fireEvent.click(screen.getByRole("button", { name: "Take Lunges off the queue" }));
    expect(upNext().queryByRole("button", { name: "Lunges" })).toBeNull();
    expect(upNext().getByRole("button", { name: "Pushups" })).toBeInTheDocument();
  });
});

describe("on a phone", () => {
  test("search offers your exercises at once, and closes with Cancel", async () => {
    resetExercises();
    global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    const input = screen.getByLabelText("Add exercise");
    await act(async () => {
      fireEvent.focus(input);
    });
    expect(within(input.closest("form")).getByRole("button", { name: "Pushups" })).toBeInTheDocument();
    fireEvent.click(within(input.closest("form")).getByRole("button", { name: "Cancel" }));
    expect(within(input.closest("form")).queryByRole("button", { name: "Cancel" })).toBeNull();
    delete global.fetch;
  });

  test("the current exercise can be deleted, with undo", () => {
    const log = mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Workout");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(option("Pushups"));
    fireEvent.click(pinned().getByRole("button", { name: "Delete Pushups" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { archived: true });
    expect(screen.queryByRole("region", { name: "Current exercise" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(log.patchExercise).toHaveBeenCalledWith("p", { archived: null });
  });
});

describe("pausing", () => {
  afterEach(() => jest.useRealTimers());

  test("freezes the set clock and the rest until resumed", async () => {
    jest.useFakeTimers();
    localStorage.setItem("logSession:u1", JSON.stringify({ group: "Workout", startedAt: Date.now(), activeId: "p", bests: 0 }));
    mockLog({ exercises: [inWorkout(pushups)] });
    render(<Log user={user} />);
    tap("Start set");
    act(() => jest.advanceTimersByTime(5000));
    fireEvent.click(screen.getByRole("button", { name: "Pause set" }));
    act(() => jest.advanceTimersByTime(60000));
    expect(screen.getByLabelText("Set time")).toHaveTextContent("0:05");
    fireEvent.click(screen.getByRole("button", { name: "Resume set" }));
    act(() => jest.advanceTimersByTime(2000));
    expect(screen.getByLabelText("Set time")).toHaveTextContent("0:07");
    await save("Done set");
    fireEvent.click(screen.getByRole("button", { name: "Pause rest" }));
    act(() => jest.advanceTimersByTime(600000));
    expect(screen.getByRole("timer")).toHaveTextContent("1:30");
  });
});
