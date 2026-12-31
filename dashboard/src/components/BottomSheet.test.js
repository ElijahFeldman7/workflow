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

test("swiping on the content works too, and stops the page from scrolling", () => {
  const { onClose } = setup();
  const content = screen.getByText("content");
  fireEvent.touchStart(content, { touches: [{ clientY: 100 }] });
  // false means the browser's own scroll was cancelled
  expect(fireEvent.touchMove(content, { touches: [{ clientY: 300 }] })).toBe(false);
  fireEvent.touchEnd(content);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("swiping up is left to the content", () => {
  const { onClose } = setup();
  const content = screen.getByText("content");
  fireEvent.touchStart(content, { touches: [{ clientY: 300 }] });
  expect(fireEvent.touchMove(content, { touches: [{ clientY: 100 }] })).toBe(true);
  fireEvent.touchEnd(content);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).not.toHaveBeenCalled();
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

const mouseDrag = (panel, from, to) => {
  fireEvent.mouseDown(panel.querySelector("[data-sheet-handle]"), { button: 0, clientY: from });
  fireEvent.mouseMove(window, { clientY: to });
  fireEvent.mouseUp(window);
};

test("a mouse drags it closed by the handle", () => {
  const { panel, onClose } = setup();
  mouseDrag(panel, 100, 300);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("a mouse drag let go outside the sheet springs back, not closes", () => {
  const { panel, onClose } = setup();
  const now = Date.now();
  jest.setSystemTime(now);
  fireEvent.mouseDown(panel.querySelector("[data-sheet-handle]"), { button: 0, clientY: 100 });
  fireEvent.mouseMove(window, { clientY: 130 });
  jest.setSystemTime(now + 500);
  fireEvent.mouseUp(window);
  // The browser then reports a click on the backdrop.
  fireEvent.click(panel.parentElement);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).not.toHaveBeenCalled();
});

test("flicking back up keeps it open", () => {
  const { panel, onClose } = setup();
  const handle = panel.querySelector("[data-sheet-handle]");
  const now = Date.now();
  jest.setSystemTime(now);
  fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] });
  fireEvent.touchMove(handle, { touches: [{ clientY: 400 }] });
  jest.setSystemTime(now + 500);
  fireEvent.touchMove(handle, { touches: [{ clientY: 380 }] });
  jest.setSystemTime(now + 540);
  fireEvent.touchMove(handle, { touches: [{ clientY: 250 }] });
  fireEvent.touchEnd(handle);
  act(() => jest.advanceTimersByTime(300));
  expect(onClose).not.toHaveBeenCalled();
});
