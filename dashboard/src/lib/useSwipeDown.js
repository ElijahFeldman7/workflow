import { useEffect, useRef, useState } from "react";

const CLOSE_DISTANCE = 90; // px dragged down that closes it
const CLOSE_PART = 0.25; // or this much of a short popup
const FLICK_SPEED = 0.45; // px/ms flick that closes it regardless of distance
const FLICK_WINDOW = 100; // ms before letting go that count towards a flick

// True when something between the finger and the popup can still scroll up.
const scrolled = (target, root) => {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === root) break;
  }
  return false;
};

/**
 * Drag a popup down to dismiss it. A finger can start from its handle, or
 * anywhere on it that isn't scrolled, a field, or marked data-no-drag. A mouse
 * drags it by the handle only, so clicking and selecting text still work.
 *
 * Returns a ref for the popup, how far it has been dragged and whether it is
 * being dragged now.
 */
export function useSwipeDown(onClose) {
  const [node, setNode] = useState(null);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!node) return undefined;
    let start = null;

    const reset = () => {
      start = null;
      setDragging(false);
      setDrag(0);
    };

    const begin = (point) => {
      const at = { x: point.clientX || 0, y: point.clientY, t: Date.now() };
      start = { ...at, dy: 0, engaged: false, trail: [at] };
    };

    // False when the movement isn't a drag of the popup.
    const move = (point) => {
      const dx = (point.clientX || 0) - start.x;
      const dy = point.clientY - start.y;
      if (!start.engaged) {
        if (dx === 0 && dy === 0) return false;
        // Scrolling up or sideways is the content's business.
        if (dy <= 0 || Math.abs(dx) > dy) {
          start = null;
          return false;
        }
        start.engaged = true;
        setDragging(true);
      }
      start.dy = Math.max(0, dy);
      start.trail = [...start.trail.slice(-8), { y: point.clientY, t: Date.now() }];
      setDrag(start.dy);
      return true;
    };

    const end = () => {
      if (!start) return;
      const { dy, trail } = start;
      // Speed as you let go: holding still first is not a flick.
      const now = Date.now();
      const last = trail[trail.length - 1];
      const from = trail.find((sample) => now - sample.t <= FLICK_WINDOW) || last;
      const speed = (last.y - from.y) / Math.max(1, now - from.t);
      const far = dy > Math.min(CLOSE_DISTANCE, node.offsetHeight * CLOSE_PART || CLOSE_DISTANCE);
      // Flicking back up changes your mind, however far down it is.
      if (speed > -FLICK_SPEED / 2 && (far || (dy > 24 && speed > FLICK_SPEED))) {
        start = null;
        setDragging(false);
        close.current();
      } else reset();
    };

    const onStart = (event) => {
      const { target } = event;
      const fromHandle = target.closest?.("[data-sheet-handle]");
      if (!fromHandle && (target.closest?.("input, textarea, select, [data-no-drag]") || scrolled(target, node))) return;
      begin(event.touches[0]);
    };

    const onMove = (event) => {
      if (!start || !move(event.touches[0])) return;
      // Without this the browser scrolls or refreshes the page instead, and
      // cancels the swipe. React's own touch listeners can't call it.
      if (event.cancelable) event.preventDefault();
    };

    const onMouseMove = (event) => start && move(event);
    const stopMouse = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
    const onMouseUp = () => {
      stopMouse();
      end();
    };
    const onMouseDown = (event) => {
      if (event.button !== 0 || !event.target.closest?.("[data-sheet-handle]")) return;
      event.preventDefault(); // No text selection while dragging.
      begin(event);
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    };

    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("mousedown", onMouseDown);
    node.addEventListener("touchcancel", reset);
    return () => {
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", end);
      node.removeEventListener("mousedown", onMouseDown);
      stopMouse();
      node.removeEventListener("touchcancel", reset);
      setDrag(0);
      setDragging(false);
    };
  }, [node]);

  return { ref: setNode, drag, dragging };
}
