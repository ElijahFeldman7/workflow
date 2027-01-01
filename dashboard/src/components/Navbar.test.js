import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import Navbar, { moveTab } from "./Navbar";
import { DarkModeProvider } from "../context/DarkModeContext";

const user = { uid: "u1", displayName: "Test User", email: "t@example.com" };

const navItems = [
  { id: "work", label: "Work" },
  { id: "plan", label: "Plan" },
  { id: "calendar", label: "Calendar" },
];

const setup = (overrides = {}) => {
  const props = {
    activeTab: "work",
    setActiveTab: jest.fn(),
    navItems,
    user,
    onOpenSettings: jest.fn(),
    ...overrides,
  };
  render(
    <DarkModeProvider>
      <Navbar {...props} />
    </DarkModeProvider>
  );
  return props;
};

test("desktop tabs live in the header, and phones get no hamburger", () => {
  const props = setup();

  expect(screen.queryByRole("button", { name: "Open navigation" })).toBeNull();
  const desktop = screen.getByRole("button", { name: "Calendar" }).closest("nav");
  expect(desktop.className).toContain("hidden lg:flex");

  fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
  expect(props.setActiveTab).toHaveBeenCalledWith("calendar");
});

test("the header clears the phone's status bar", () => {
  setup();
  expect(document.querySelector("header").className).toContain("safe-area-inset-top");
});

test("settings opens from the profile menu", () => {
  const props = setup();
  fireEvent.click(screen.getByRole("button", { name: /Test User/ }));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(props.onOpenSettings).toHaveBeenCalled();
});

test("tabs follow the saved order, and moveTab reorders them", () => {
  localStorage.setItem("workPrefs", JSON.stringify({ tabOrder: ["calendar", "work"] }));
  setup();
  const labels = [...screen.getByRole("button", { name: "Calendar" }).closest("nav").querySelectorAll("button")].map((b) => b.textContent.trim());
  expect(labels).toEqual(["Calendar", "Work", "Plan"]);
  localStorage.clear();
  expect(moveTab(["a", "b", "c", "d"], "a", "c")).toEqual(["b", "c", "a", "d"]);
  expect(moveTab(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
});
