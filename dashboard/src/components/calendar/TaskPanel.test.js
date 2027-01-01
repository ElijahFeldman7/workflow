import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import TaskPanel from "./TaskPanel";

const todo = (id, title, extra = {}) => ({ id: `task:${id}`, taskId: id, source: "task", title, done: false, when: { mode: "due", date: "", time: "", endTime: "" }, plan: { date: "", time: "", minutes: 0 }, ...extra });

const setup = () => {
  const planner = { isDone: (e) => e.done, toggleDone: jest.fn(), plan: jest.fn(), unplan: jest.fn(), addTodo: jest.fn() };
  const onTimeIt = jest.fn();
  const sheets = todo("s", "Sheets", { plan: { date: "2026-12-31", time: "", minutes: 0 } });
  const lab = todo("l", "Physics lab", { when: { mode: "due", date: "2027-01-02", time: "", endTime: "" } });
  const late = todo("o", "Old thing", { plan: { date: "2026-12-29", time: "", minutes: 0 } });
  render(
    <TaskPanel
      dayKey="2026-12-31"
      today="2026-12-31"
      list={[sheets]}
      timedCount={1}
      groups={[{ id: "later", label: "Later", items: [lab] }]}
      leftover={[late]}
      planner={planner}
      onTimeIt={onTimeIt}
    />
  );
  return { planner, onTimeIt, sheets, lab, late };
};

test("the day's list: time it, take it off, add one", () => {
  const { planner, onTimeIt, sheets } = setup();
  expect(screen.getByText("1 to time · 1 on the calendar")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Time Sheets" }));
  expect(onTimeIt).toHaveBeenCalledWith(sheets);
  fireEvent.click(screen.getByRole("button", { name: "Take Sheets off Today" }));
  expect(planner.unplan).toHaveBeenCalledWith(sheets);
  fireEvent.change(screen.getByLabelText("Add a to-do for Today"), { target: { value: "Email coach" } });
  fireEvent.submit(screen.getByLabelText("Add a to-do for Today"));
  expect(planner.addTodo).toHaveBeenCalledWith({ title: "Email coach", mode: "due", date: "", time: "" }, "2026-12-31");
});

test("all tasks: + puts one on the day; leftovers can move to today", () => {
  const { planner, lab, late } = setup();
  fireEvent.click(screen.getByRole("button", { name: "Add Physics lab to Today" }));
  expect(planner.plan).toHaveBeenCalledWith(lab, { date: "2026-12-31", time: "" });
  fireEvent.click(screen.getByRole("button", { name: "Move to today" }));
  expect(planner.plan).toHaveBeenCalledWith(late, { date: "2026-12-31", time: "" });
});
