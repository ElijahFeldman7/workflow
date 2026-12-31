import { useCallback, useEffect, useRef, useState } from "react";

const HOLD_MS = 350;
const EDGE = 90; // px from the top or bottom where a drag scrolls the page

const targetAt = (x, y) => document.elementFromPoint?.(x, y)?.closest("[data-drop]")?.getAttribute("data-drop") || null;

// Holding something starts edit mode, like the bottom bar. The same finger can
// carry it straight away, or you can let go: then drag anything without holding,
// or tap one thing and then where it goes. Outside edit mode, moving scrolls and
// a tap stays a tap.
export function useHoldDrag(onDrop) {
  const [drag, setDrag] = useState(null); // { id, label, x, y, over }
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState(null);
  const stop = useRef(null);
  const skipClick = useRef(false);
  const drop = useRef(onDrop);
  drop.current = onDrop;

  const done = useCallback(() => {
    stop.current?.();
    setEditing(false);
    setPicked(null);
  }, []);

  useEffect(() => () => stop.current?.(), []);
  useEffect(() => {
    if (!editing) return undefined;
    const onKey = (event) => event.key === "Escape" && done();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, done]);

  const press = (id, label, event) => {
    if (event.button > 0 || stop.current || event.target.closest?.("[data-remove]")) return;
    skipClick.current = false;
    let { clientX: x, clientY: y } = event;
    const startX = x;
    const startY = y;
    let dragging = false;
    let timer = null;

    const over = () => {
      const target = targetAt(x, y);
      return target === id ? null : target;
    };
    const lift = () => {
      dragging = true;
      skipClick.current = true;
      setPicked(null);
      setDrag({ id, label, x, y, over: null });
    };
    const move = (e) => {
      x = e.clientX;
      y = e.clientY;
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) <= 8) return;
        if (!editing) return end();
        lift();
      }
      if (y < EDGE) window.scrollBy?.(0, -12);
      else if (y > window.innerHeight - EDGE) window.scrollBy?.(0, 12);
      setDrag({ id, label, x, y, over: over() });
    };
    // Once something is lifted, the finger moves it instead of the page.
    const holdStill = (e) => dragging && e.preventDefault();
    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchmove", holdStill);
      stop.current = null;
      setDrag(null);
    };
    const up = () => {
      const target = dragging ? over() : null;
      end();
      if (target) drop.current(id, target);
    };

    if (!editing) {
      timer = setTimeout(() => {
        navigator.vibrate?.(10);
        setEditing(true);
        lift();
      }, HOLD_MS);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    window.addEventListener("touchmove", holdStill, { passive: false });
    stop.current = end;
  };

  const swallow = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  // While editing a tap never opens anything: it puts the picked thing here.
  const place = (target) => {
    if (picked && picked !== target) {
      drop.current(picked, target);
      setPicked(null);
      return true;
    }
    return false;
  };

  // Something that can be moved (it may be a destination too).
  const handlers = (id, label) => ({
    onPointerDown: (event) => press(id, label, event),
    onContextMenu: (event) => event.preventDefault(),
    onClickCapture: (event) => {
      if (event.target.closest?.("[data-remove]")) return;
      if (skipClick.current) {
        skipClick.current = false;
        swallow(event);
      } else if (editing) {
        swallow(event);
        if (!place(id)) setPicked(picked === id ? null : id);
      }
    },
    style: {
      WebkitTouchCallout: "none",
      WebkitUserSelect: "none",
      userSelect: "none",
      ...(editing ? { touchAction: "none" } : {}),
    },
  });

  // A destination that can't itself be moved.
  const targetHandlers = (target) => ({
    onClickCapture: (event) => {
      if (!editing || event.target.closest?.("[data-remove]")) return;
      swallow(event);
      place(target);
    },
  });

  return { drag, editing, picked, done, handlers, targetHandlers };
}
