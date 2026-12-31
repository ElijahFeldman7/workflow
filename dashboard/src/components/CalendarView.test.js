import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { get, onValue, ref } from "firebase/database";
import CalendarView from "./CalendarView";
import { longDayLabel } from "../lib/calendar";
import { todayKey } from "../constants/work";

// CRA resets mock implementations between tests, so re-arm the ones we need.
beforeEach(() => {
  localStorage.clear();
  ref.mockImplementation((db, path) => ({ path }));
  onValue.mockImplementation((query, callback) => {
    callback({ val: () => null });
    return () => {};
  });
  get.mockResolvedValue({ exists: () => false, val: () => null });
});

test("clicking the selected day again unselects it", () => {
  render(<CalendarView user={{ uid: "u1" }} />);
  const day = screen.getByRole("button", { name: longDayLabel(todayKey()) });
  expect(day).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("nothing on this day.")).toBeInTheDocument();

  fireEvent.click(day);
  expect(day).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByText("nothing on this day.")).not.toBeInTheDocument();

  fireEvent.click(day);
  expect(day).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("nothing on this day.")).toBeInTheDocument();
});
