import React from "react";
import { render, screen, fireEvent, within, waitFor, act } from "@testing-library/react";
import BottomNav, { splitTabs, swapTabs, openTabEditor } from "./BottomNav";

const navItems = [
  { id: "work", label: "Work" },
  { id: "log", label: "Log" },
  { id: "notes", label: "Knowledge" },
  { id: "calendar", label: "Calendar" },
  { id: "focus", label: "Focus" },
  { id: "habits", label: "Habits" },
  { id: "links", label: "Links" },
];

const setup = (overrides = {}) => {
  const props = {
    navItems,
    activeTab: "log",
    setActiveTab: jest.fn(),
    onOpenSettings: jest.fn(),
    onSignOut: jest.fn(),
    ...overrides,
  };
  render(<BottomNav {...props} />);
  return props;
};

const bar = () => screen.getByRole("navigation", { name: "Tabs" });
const barLabels = () =>
  within(bar()).getAllByRole("button").map((button) => button.textContent);
const pointer = (target, type, x = 0, y = 0) =>
  fireEvent(target, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));

beforeEach(() => localStorage.clear());

describe("splitTabs", () => {
  test("puts work first, then the calendar and tops up from the remaining tabs in order", () => {
    const { primary, rest } = splitTabs(navItems);
    expect(primary.map((item) => item.id)).toEqual(["work", "calendar", "log", "focus"]);
    expect(rest.map((item) => item.id)).toEqual(["notes", "habits", "links"]);
  });

  test("includes grades when it is turned on", () => {
    const withGrades = [...navItems, { id: "grades", label: "Grades" }];
    expect(splitTabs(withGrades).primary.map((item) => item.id)).toEqual([
      "work", "calendar", "log", "grades",
    ]);
  });

  test("works with fewer tabs than slots", () => {
    const { primary, rest } = splitTabs(navItems.slice(0, 2));
    expect(primary).toHaveLength(2);
    expect(rest).toHaveLength(0);
  });
});

test("the bar is phone-only, clears the home indicator, and marks the open tab", () => {
  setup();
  expect(bar().className).toContain("lg:hidden");
  expect(bar().className).toContain("safe-area-inset-bottom");
  expect(within(bar()).getByRole("button", { name: "Log" })).toHaveAttribute("aria-current", "page");
});

test("tapping a tab switches to it", () => {
  const props = setup();
  fireEvent.click(within(bar()).getByRole("button", { name: "Calendar" }));
  expect(props.setActiveTab).toHaveBeenCalledWith("calendar");
});

test("More holds the other tabs, settings and sign out", () => {
  const props = setup();
  fireEvent.click(screen.getByRole("button", { name: "More" }));

  const sheet = screen.getByRole("dialog", { name: "More" });
  ["Knowledge", "Habits", "Links", "Settings", "Sign out"].forEach((label) =>
    expect(within(sheet).getByRole("button", { name: label })).toBeInTheDocument()
  );
  expect(document.body.style.overflow).toBe("hidden");

  fireEvent.click(within(sheet).getByRole("button", { name: "Habits" }));
  expect(props.setActiveTab).toHaveBeenCalledWith("habits");
  expect(screen.queryByRole("dialog", { name: "More" })).toBeNull();
  expect(document.body.style.overflow).not.toBe("hidden");
});

test("settings and sign out from the sheet", () => {
  const props = setup();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(props.onOpenSettings).toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(props.onSignOut).toHaveBeenCalled();
});

test("More is highlighted when a tab inside it is open", () => {
  setup({ activeTab: "links" });
  expect(screen.getByRole("button", { name: "More" }).className).toContain("text-primary");
});

test("escape and tapping outside close the sheet after it slides away", async () => {
  setup();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "More" })).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("dialog", { name: "More" }).parentElement);
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "More" })).toBeNull());
});

test("a saved order wins, and hidden tabs in it are skipped", () => {
  const { primary } = splitTabs(navItems, ["links", "plan", "log"]);
  expect(primary.map((item) => item.id)).toEqual(["links", "log", "work", "calendar"]);
});

test("swapping trades places in the bar or brings a tab in", () => {
  expect(swapTabs(["a", "b"], "a", "b")).toEqual(["b", "a"]);
  expect(swapTabs(["a", "b"], "c", "b")).toEqual(["a", "c"]);
  expect(swapTabs(["a", "b"], "c", "d")).toEqual(["a", "b"]);
});

test("tapping two tabs while editing swaps them and remembers it", () => {
  const props = setup();
  act(() => openTabEditor());
  const editor = screen.getByRole("dialog", { name: "Edit tabs" });

  fireEvent.click(within(editor).getByRole("button", { name: "Links" }));
  fireEvent.click(within(bar()).getByRole("button", { name: "Calendar" }));

  expect(barLabels()).toEqual(["Work", "Links", "Log", "Focus", "More"]);
  expect(JSON.parse(localStorage.getItem("workPrefs")).tabOrder).toEqual(["work", "links", "log", "focus"]);
  expect(props.setActiveTab).not.toHaveBeenCalled();

  fireEvent.click(within(editor).getByRole("button", { name: "Done" }));
  expect(screen.queryByRole("dialog", { name: "Edit tabs" })).toBeNull();
});

test("swiping the editor down closes it, but not from the tiles", () => {
  setup();
  act(() => openTabEditor());
  const editor = screen.getByRole("dialog", { name: "Edit tabs" });
  const swipe = (target) => {
    fireEvent.touchStart(target, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(target, { touches: [{ clientY: 300 }] });
    fireEvent.touchEnd(target);
  };

  swipe(within(editor).getByRole("button", { name: "Links" }));
  expect(screen.getByRole("dialog", { name: "Edit tabs" })).toBeInTheDocument();

  swipe(within(editor).getByText("Edit tabs"));
  expect(screen.queryByRole("dialog", { name: "Edit tabs" })).toBeNull();
});

test("holding a tab opens the editor, and dragging it onto another swaps them", () => {
  jest.useFakeTimers();
  const props = setup();
  const work = within(bar()).getByRole("button", { name: "Work" });
  const log = within(bar()).getByRole("button", { name: "Log" });
  document.elementFromPoint = () => log;

  pointer(work, "pointerdown");
  act(() => jest.advanceTimersByTime(500));
  expect(screen.getByRole("dialog", { name: "Edit tabs" })).toBeInTheDocument();

  pointer(window, "pointermove", 90, 0);
  pointer(window, "pointerup", 90, 0);
  fireEvent.click(work);

  expect(barLabels().slice(0, 3)).toEqual(["Log", "Calendar", "Work"]);
  expect(props.setActiveTab).not.toHaveBeenCalled();
  delete document.elementFromPoint;
  jest.useRealTimers();
});
