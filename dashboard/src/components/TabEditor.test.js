import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import TabEditor from "./TabEditor";
import { readPrefs } from "../lib/workPrefs";
import { isTabShown, tabShownChange } from "../lib/tabOrder";

beforeEach(() => localStorage.clear());

const rows = () => screen.getAllByRole("listitem").map((li) => li.getAttribute("data-tab-row"));

test("lists every tab in the saved order; Work can't be switched off", () => {
  localStorage.setItem("workPrefs", JSON.stringify({ tabOrder: ["focus", "work"] }));
  render(<TabEditor />);
  expect(rows().slice(0, 3)).toEqual(["focus", "work", "calendar"]);
  expect(screen.queryByRole("switch", { name: "Show Work tab" })).toBeNull();
  expect(screen.getByText("always on")).toBeInTheDocument();
});

test("switches hide and show tabs, using the old prefs for Log, Grades and Habits", () => {
  render(<TabEditor />);
  fireEvent.click(screen.getByRole("switch", { name: "Show Links tab" }));
  expect(readPrefs().hiddenTabs).toEqual(["links"]);
  fireEvent.click(screen.getByRole("switch", { name: "Show Log tab" }));
  expect(readPrefs().showLog).toBe(true);
  fireEvent.click(screen.getByRole("switch", { name: "Show Habits tab" }));
  expect(readPrefs().hideHabits).toBe(true);
  fireEvent.click(screen.getByRole("switch", { name: "Show Links tab" }));
  expect(readPrefs().hiddenTabs).toEqual([]);
});

test("arrow keys on a handle move that tab", () => {
  render(<TabEditor />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Move Calendar" }), { key: "ArrowUp" });
  expect(readPrefs().tabOrder.slice(0, 2)).toEqual(["calendar", "work"]);
});

test("visibility helpers", () => {
  expect(isTabShown({}, "work")).toBe(true);
  expect(isTabShown({ hiddenTabs: ["notes"] }, "notes")).toBe(false);
  expect(isTabShown({ showGrades: false }, "grades")).toBe(false);
  expect(tabShownChange({ hiddenTabs: ["focus"] }, "focus", true)).toEqual(["hiddenTabs", []]);
});

test("re-tapping a tab tells that tab, and only that tab", async () => {
  const { onTabReselect, TAB_RESELECT } = await import("../lib/tabOrder");
  const grades = jest.fn();
  const stop = onTabReselect("grades", grades);
  window.dispatchEvent(new CustomEvent(TAB_RESELECT, { detail: "log" }));
  expect(grades).not.toHaveBeenCalled();
  window.dispatchEvent(new CustomEvent(TAB_RESELECT, { detail: "grades" }));
  expect(grades).toHaveBeenCalledTimes(1);
  stop();
  window.dispatchEvent(new CustomEvent(TAB_RESELECT, { detail: "grades" }));
  expect(grades).toHaveBeenCalledTimes(1);
});
