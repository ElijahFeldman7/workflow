import { useEffect, useRef, useState } from "react";

const CLOSE_DISTANCE = 110; // px dragged down that closes it
const CLOSE_SPEED = 0.6; // px/ms flick that closes it regardless of distance

// True when something between the finger and the popup can still scroll up.
const scrolled = (target, root) => {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === root) break;
  }
  return false;
};

/**
 * Swipe a popup down to dismiss it. Starts from its handle, or anywhere on it
 * that isn't scrolled, a field, or marked data-no-drag.
 *
 * Returns a ref for the popup, how far it has been dragged and whether a finger
 * is dragging it now.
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

    const onStart = (event) => {
      const { target } = event;
      const fromHandle = target.closest?.("[data-sheet-handle]");
      if (!fromHandle && (target.closest?.("input, textarea, select, [data-no-drag]") || scrolled(target, node))) return;
      const touch = event.touches[0];
      start = { x: touch.clientX || 0, y: touch.clientY, t: Date.now(), dy: 0, engaged: false };
    };

    const onMove = (event) => {
      if (!start) return;
      const touch = event.touches[0];
      const dx = (touch.clientX || 0) - start.x;
      const dy = touch.clientY - start.y;
      if (!start.engaged) {
        if (dx === 0 && dy === 0) return;
        // Scrolling up or sideways is the content's business.
        if (dy <= 0 || Math.abs(dx) > dy) {
          start = null;
          return;
        }
        start.engaged = true;
        setDragging(true);
      }
      // Without this the browser scrolls or refreshes the page instead, and
      // cancels the swipe. React's own touch listeners can't call it.
      if (event.cancelable) event.preventDefault();
      start.dy = Math.max(0, dy);
      setDrag(start.dy);
    };

    const onEnd = () => {
      if (!start) return;
      const { dy, t } = start;
      const speed = dy / Math.max(1, Date.now() - t);
      if (dy > CLOSE_DISTANCE || (dy > 30 && speed > CLOSE_SPEED)) {
        start = null;
        setDragging(false);
        close.current();
      } else reset();
    };

    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", onEnd);
    node.addEventListener("touchcancel", reset);
    return () => {
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", onEnd);
      node.removeEventListener("touchcancel", reset);
      setDrag(0);
      setDragging(false);
    };
  }, [node]);

  return { ref: setNode, drag, dragging };
}
