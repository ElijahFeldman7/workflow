import React from "react";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import BottomNav, { splitTabs } from "./BottomNav";

const navItems = [
  { id: "work", label: "Work" },
  { id: "plan", label: "Plan" },
  { id: "notes", label: "Knowledge" },
  { id: "calendar", label: "Calendar" },
  { id: "focus", label: "Focus" },
  { id: "habits", label: "Habits" },
  { id: "links", label: "Links" },
];

const setup = (overrides = {}) => {
  const props = {
    navItems,
    activeTab: "plan",
    setActiveTab: jest.fn(),
    onOpenSettings: jest.fn(),
    onSignOut: jest.fn(),
    ...overrides,
  };
  render(<BottomNav {...props} />);
  return props;
};

const bar = () => screen.getByRole("navigation", { name: "Tabs" });

describe("splitTabs", () => {
  test("puts the planner first and tops up from the remaining tabs in order", () => {
    const { primary, rest } = splitTabs(navItems);
    expect(primary.map((item) => item.id)).toEqual(["plan", "work", "calendar", "focus"]);
    expect(rest.map((item) => item.id)).toEqual(["notes", "habits", "links"]);
  });

  test("includes grades when it is turned on", () => {
    const withGrades = [...navItems, { id: "grades", label: "Grades" }];
    expect(splitTabs(withGrades).primary.map((item) => item.id)).toEqual([
      "plan", "work", "calendar", "grades",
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
  expect(within(bar()).getByRole("button", { name: "Plan" })).toHaveAttribute("aria-current", "page");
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
