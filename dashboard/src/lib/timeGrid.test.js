import { daysFor, dragResult, rangeLabel, selectionRange, shiftAnchor, clockLabel, lengthLabel, dayContents, kindOf } from "./timeGrid";

describe("time grid", () => {
  test("days on screen for each view", () => {
    expect(daysFor("day", "2026-12-31")).toEqual(["2026-12-31"]);
    expect(daysFor("3day", "2026-12-31")).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
    const week = daysFor("week", "2026-12-31");
    expect(week).toHaveLength(7);
    expect(week[0]).toBe("2026-12-27");
    expect(shiftAnchor("3day", "2026-12-31", 1)).toBe("2027-01-03");
    expect(shiftAnchor("week", "2026-12-31", -1)).toBe("2026-12-24");
    const month = daysFor("month", "2026-12-31");
    expect(month).toHaveLength(42);
    expect(month[0]).toBe("2026-11-29");
    expect(shiftAnchor("month", "2026-12-31", 1)).toBe("2027-01-01");
  });

  test("labels", () => {
    expect(clockLabel(13 * 60)).toBe("1 PM");
    expect(clockLabel(8 * 60 + 40)).toBe("8:40 AM");
    expect(rangeLabel(12 * 60 + 40, 14 * 60 + 10)).toBe("12:40 – 2:10 PM");
    expect(rangeLabel(10 * 60, 13 * 60)).toBe("10 AM – 1 PM");
    expect(lengthLabel(240)).toBe("4h");
    expect(lengthLabel(90)).toBe("1h 30m");
  });

  test("a move snaps to 15 minutes, keeps the length and stays in the day", () => {
    expect(dragResult({ start: 600, end: 660 }, "move", 53)).toEqual({ dayDelta: 0, start: 660, end: 720 });
    expect(dragResult({ start: 600, end: 660 }, "move", 7, 1)).toEqual({ dayDelta: 1, start: 600, end: 660 });
    expect(dragResult({ start: 1380, end: 1440 }, "move", 120)).toEqual({ dayDelta: 0, start: 1380, end: 1440 });
  });

  test("a resize keeps the start and can't go under 15 minutes", () => {
    expect(dragResult({ start: 600, end: 660 }, "resize", 121)).toEqual({ dayDelta: 0, start: 600, end: 780 });
    expect(dragResult({ start: 600, end: 660 }, "resize", -300)).toEqual({ dayDelta: 0, start: 600, end: 615 });
  });

  test("dragging on empty time works either way up", () => {
    expect(selectionRange(900, 780)).toEqual({ start: 780, end: 900 });
    expect(selectionRange(600, 602)).toEqual({ start: 600, end: 615 });
  });

  test("a day: Google's events and planned blocks side by side, untimed ones in the list", () => {
    const google = { id: "gcal:a", source: "google", title: "APUSH", when: { mode: "event", date: "2026-12-31", time: "12:40", endTime: "14:10" } };
    const block = { id: "task:t", source: "task", title: "USACO", done: false, when: { mode: "due", date: "", time: "", endTime: "" }, plan: { date: "2026-12-31", time: "13:00", minutes: 240 } };
    const tray = { id: "task:s", source: "task", title: "Sheets", done: false, when: { mode: "due", date: "", time: "", endTime: "" }, plan: { date: "2026-12-31", time: "", minutes: 0 } };
    const { allDay, blocks, tray: list } = dayContents([google, block, tray], "2026-12-31");
    expect(allDay).toEqual([]);
    expect(list.map((e) => e.title)).toEqual(["Sheets"]);
    expect(blocks.map((b) => [b.item.title, b.kind, b.start, b.end, b.columns])).toEqual([
      ["APUSH", "google", 760, 850, 2],
      ["USACO", "block", 780, 1020, 2],
    ]);
    expect(kindOf({ source: "task", when: { mode: "event" } })).toBe("event");
  });
});
