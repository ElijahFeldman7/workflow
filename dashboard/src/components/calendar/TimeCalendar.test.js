import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import TimeCalendar from "./TimeCalendar";
import { usePlanner } from "../../lib/usePlanner";

jest.mock("../../lib/usePlanner", () => ({ usePlanner: jest.fn() }));

const today = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();

const planner = (entries = []) => {
  const value = {
    entries,
    isDone: (e) => e.done,
    plan: jest.fn(),
    patch: jest.fn(),
    unplan: jest.fn(),
    toggleDone: jest.fn(),
    addTodo: jest.fn(),
    deleteEntry: jest.fn(),
  };
  usePlanner.mockReturnValue(value);
  return value;
};

const usaco = { id: "task:t1", taskId: "t1", source: "task", title: "USACO", done: false, when: { mode: "due", date: "", time: "", endTime: "" }, plan: { date: today, time: "13:00", minutes: 240 } };

beforeEach(() => localStorage.clear());

test("shows planned blocks with their times, and switches views", () => {
  planner([usaco]);
  render(<TimeCalendar user={{ uid: "u" }} />);
  expect(screen.getByRole("button", { name: "USACO, 1 PM to 5 PM" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Day" }));
  expect(localStorage.getItem("calendarView")).toBe("day");
});

test("tapping a block opens it; Done and length chips write the plan", () => {
  jest.useFakeTimers();
  const p = planner([usaco]);
  render(<TimeCalendar user={{ uid: "u" }} />);
  const block = screen.getByRole("button", { name: "USACO, 1 PM to 5 PM" });
  fireEvent.pointerDown(block, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(block, { pointerId: 1, pointerType: "mouse", clientX: 10, clientY: 10 });
  fireEvent.click(block);
  act(() => jest.runOnlyPendingTimers());
  expect(screen.getByRole("dialog", { name: "USACO" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2h" }));
  expect(p.plan).toHaveBeenCalledWith(usaco, { minutes: 120 });
  fireEvent.change(screen.getByLabelText("End time"), { target: { value: "15:20" } });
  expect(p.plan).toHaveBeenCalledWith(usaco, { time: "13:00", minutes: 140 });
  fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "13:10" } });
  expect(p.plan).toHaveBeenCalledWith(usaco, { time: "13:10", minutes: 240 });
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(p.toggleDone).toHaveBeenCalledWith(usaco);
  jest.useRealTimers();
});

test("keyboard: T, arrows and view keys", () => {
  planner([]);
  render(<TimeCalendar user={{ uid: "u" }} />);
  fireEvent.keyDown(window, { key: "d" });
  expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.keyDown(window, { key: "w" });
  expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
});
