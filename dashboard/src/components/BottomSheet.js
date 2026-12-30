import React, { useCallback, useEffect, useRef, useState } from "react";

const CLOSE_DISTANCE = 110; // px dragged down that closes the sheet
const CLOSE_SPEED = 0.6; // px/ms flick that closes it regardless of distance
const DURATION = 220;

const reducedMotion = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

// A sheet that slides up from the bottom on phones (a centred card on wider
// screens). Drag the handle, or the sheet when it's scrolled to the top, down
// to dismiss; a short drag springs back.
const BottomSheet = ({ onClose, label, children, className = "", zIndex = "z-[60]", maxWidth = "sm:max-w-md", padBottom = "pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5", lockScroll = true }) => {
  const [shown, setShown] = useState(false);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const panel = useRef(null);
  const start = useRef(null);
  const closing = useRef(false);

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

  const onTouchStart = (event) => {
    const fromHandle = event.target.closest?.("[data-sheet-handle]");
    const atTop = (panel.current?.scrollTop || 0) <= 0;
    if (!fromHandle && (!atTop || event.target.closest?.("input, textarea, select, [data-no-drag]"))) return;
    start.current = { y: event.touches[0].clientY, t: Date.now() };
  };
  const onTouchMove = (event) => {
    if (!start.current) return;
    const dy = event.touches[0].clientY - start.current.y;
    if (dy <= 0) {
      if (dragging) setDrag(0);
      return;
    }
    setDragging(true);
    setDrag(dy);
  };
  const onTouchEnd = () => {
    if (!start.current) return;
    const speed = drag / Math.max(1, Date.now() - start.current.t);
    start.current = null;
    setDragging(false);
    if (drag > CLOSE_DISTANCE || (drag > 30 && speed > CLOSE_SPEED)) close();
    else setDrag(0);
  };

  const motion = reducedMotion() ? "" : dragging ? "" : `transition-transform duration-200 ease-out`;
  const offset = shown ? drag : null;

  return (
    <div
      className={`fixed inset-0 ${zIndex} flex items-end sm:items-center justify-center sm:p-4 transition-colors duration-200 ${
        shown ? "bg-black/40" : "bg-black/0"
      }`}
      onClick={close}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: offset === null ? "translateY(100%)" : `translateY(${offset}px)`,
          opacity: shown || dragging ? 1 : 0.98,
        }}
        className={`w-full ${maxWidth} max-h-[90dvh] overflow-y-auto overscroll-contain bg-card text-foreground rounded-t-2xl sm:rounded-2xl shadow-xl ${padBottom} sm:!transform-none ${motion} ${className}`}
      >
        <div data-sheet-handle className="sticky top-0 z-10 flex justify-center pt-2.5 pb-2 bg-card sm:hidden cursor-grab touch-none">
          <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
        </div>
        {children}
      </div>
    </div>
  );
};

export default BottomSheet;
