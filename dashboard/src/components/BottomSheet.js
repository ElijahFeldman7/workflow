import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSwipeDown } from "../lib/useSwipeDown";

const DURATION = 220;

const reducedMotion = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

// A sheet that slides up from the bottom on phones (a centred card on wider
// screens). Drag the handle down to dismiss, by finger or mouse (on a phone, the
// sheet itself too when it's scrolled to the top); a short drag springs back.
// `faded` hides it for a moment without closing it, e.g. while something
// picked up inside it is dragged onto the page underneath.
const BottomSheet = ({ onClose, label, children, className = "", zIndex = "z-[60]", maxWidth = "sm:max-w-md", padBottom = "pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5", lockScroll = true, faded = false }) => {
  const [shown, setShown] = useState(false);
  const closing = useRef(false);
  const pressedInside = useRef(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    setTimeout(onClose, reducedMotion() ? 0 : DURATION);
  }, [onClose]);

  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      if (lockScroll) document.body.style.overflow = previous;
    };
  }, [close, lockScroll]);

  const { ref: swipeRef, drag, dragging } = useSwipeDown(close);

  const motion = reducedMotion() ? "" : dragging ? "" : `transition-transform duration-200 ease-out`;
  const offset = shown ? drag : null;

  return (
    <div
      className={`fixed inset-0 ${zIndex} flex items-end sm:items-center justify-center sm:p-4 transition-[background-color,opacity] duration-200 ${
        shown ? "bg-black/40" : "bg-black/0"
      } ${faded ? "pointer-events-none opacity-0" : ""}`}
      // A drag or text selection that ends outside the sheet isn't a tap there.
      onMouseDown={(event) => (pressedInside.current = event.target !== event.currentTarget)}
      onClick={() => {
        if (!pressedInside.current) close();
        pressedInside.current = false;
      }}
      // The dimming fades as the sheet is pulled away.
      style={drag ? { backgroundColor: `rgba(0,0,0,${0.4 * Math.max(0, 1 - drag / 400)})` } : undefined}
    >
      <div
        ref={swipeRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
        style={{
          transform: offset === null ? "translateY(100%)" : `translateY(${offset}px)`,
          opacity: shown || dragging ? 1 : 0.98,
        }}
        className={`w-full ${maxWidth} max-h-[90dvh] overflow-y-auto overscroll-contain bg-card text-foreground rounded-t-2xl sm:rounded-2xl shadow-xl ${padBottom} ${drag ? "" : "sm:!transform-none"} ${motion} ${className}`}
      >
        <div data-sheet-handle className="group sticky top-0 z-10 flex justify-center pt-3 pb-5 sm:pt-2 sm:pb-1 bg-card cursor-grab active:cursor-grabbing touch-none select-none">
          <span className="h-1.5 w-12 rounded-full bg-muted-foreground/30 group-hover:bg-muted-foreground/60" />
        </div>
        {children}
      </div>
    </div>
  );
};

export default BottomSheet;
