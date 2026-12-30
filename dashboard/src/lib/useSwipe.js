import { useRef } from "react";

const MIN_DISTANCE = 60;

// Horizontal swipe handlers for touch screens. Mostly-vertical moves (scrolling)
// and touches that start in a field or a horizontal scroller are ignored.
export function useSwipe({ onLeft, onRight, enabled = true }) {
  const start = useRef(null);

  if (!enabled) return {};

  return {
    onTouchStart: (event) => {
      const target = event.target;
      if (event.touches.length !== 1 || target.closest?.("input, textarea, select, [data-no-swipe]")) {
        start.current = null;
        return;
      }
      const touch = event.touches[0];
      start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchEnd: (event) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (dx < 0) onLeft?.();
      else onRight?.();
    },
  };
}
