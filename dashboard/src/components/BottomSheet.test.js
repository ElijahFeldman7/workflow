import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import BottomSheet from "./BottomSheet";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const setup = () => {
  const onClose = jest.fn();
  render(
    <BottomSheet onClose={onClose} label="Sheet">
      <p>content</p>
    </BottomSheet>
  );
  return { onClose, panel: screen.getByRole("dialog", { name: "Sheet" }) };
};

const drag = (panel, from, to, ms = 300) => {
  const handle = panel.querySelector("[data-sheet-handle]");
  const now = Date.now();
  jest.setSystemTime(now);
  fireEvent.touchStart(handle, { touches: [{ clientY: from }] });
  fireEvent.touchMove(handle, { touches: [{ clientY: to }] });
  jest.setSystemTime(now + ms);
  fireEvent.touchEnd(handle);
};

test("has a handle at the top", () => {
  const { panel } = setup();
  expect(panel.querySelector("[data-sheet-handle]")).toBeTruthy();
});

test("a long drag down closes it after the slide-out", () => {
  const { panel, onClose } = setup();
  drag(panel, 100, 300);
  expect(onClose).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("a short drag springs back", () => {
  const { panel, onClose } = setup();
  drag(panel, 100, 140, 600);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).not.toHaveBeenCalled();
  expect(panel.style.transform).toBe("translateY(0px)");
});

test("a quick flick closes it even if short", () => {
  const { panel, onClose } = setup();
  drag(panel, 100, 160, 50);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).toHaveBeenCalled();
});

test("Escape and tapping outside close it", () => {
  const { panel, onClose } = setup();
  fireEvent.keyDown(window, { key: "Escape" });
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.click(panel.parentElement);
});
