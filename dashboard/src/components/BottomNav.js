import React, { useEffect, useRef, useState } from "react";
import BottomSheet from "./BottomSheet";
import { useWorkPrefs } from "../lib/workPrefs";
import { useSwipeDown } from "../lib/useSwipeDown";

// Phone-only tab bar. The first few tabs sit at the bottom within thumb
// reach; everything else, plus settings and sign out, is under "More".
// Holding the bar (or Settings > Edit bottom bar) lets you drag to rearrange.

const PRIMARY_ORDER = ["work", "plan", "log", "calendar", "grades", "focus"];
export const PRIMARY_COUNT = 4;
const HOLD_MS = 450;
const EDIT_EVENT = "edittabbar";

export const openTabEditor = () => window.dispatchEvent(new Event(EDIT_EVENT));

const ICON_PATHS = {
  plan: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
  work: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  notes: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253",
  calendar: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  grades: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  focus: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  log: "M13 10V3L4 14h7v7l9-11h-7z",
  habits: "M5 13l4 4L19 7",
  links: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1",
  settings: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  more: "M4 6h16M4 12h16M4 18h16",
};

const TabIcon = ({ id, className = "w-6 h-6" }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={ICON_PATHS[id] || ICON_PATHS.more} />
  </svg>
);

// The chosen tabs first, then the default priority, topped up from the rest.
export function splitTabs(navItems, order = [], count = PRIMARY_COUNT) {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const ids = new Set([...order, ...PRIMARY_ORDER, ...byId.keys()]);
  const primary = [...ids].map((id) => byId.get(id)).filter(Boolean).slice(0, count);
  return { primary, rest: navItems.filter((item) => !primary.includes(item)) };
}

// Two bar tabs trade places; a tab from outside takes over the bar slot.
export function swapTabs(barIds, a, b) {
  if (a === b || (!barIds.includes(a) && !barIds.includes(b))) return barIds;
  return barIds.map((id) => (id === a ? b : id === b ? a : id));
}

const slotAt = (x, y) =>
  document.elementFromPoint?.(x, y)?.closest("[data-slot-id]")?.getAttribute("data-slot-id") || null;

const BottomNav = ({ navItems, activeTab, setActiveTab, onOpenSettings, onSignOut }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState(null);
  const [drag, setDrag] = useState(null); // { id, x, y, over }
  const [prefs, setPref] = useWorkPrefs();
  const { primary, rest } = splitTabs(navItems, prefs.tabOrder);
  const moreActive = activeTab === "settings" || rest.some((item) => item.id === activeTab);

  const tray = useSwipeDown(() => stopEditing());
  const endPress = useRef(null);
  const skipClick = useRef(false);
  const swapRef = useRef(null);
  swapRef.current = (a, b) => {
    const barIds = primary.map((item) => item.id);
    const next = swapTabs(barIds, a, b);
    if (next !== barIds) setPref("tabOrder", next);
  };

  const startEditing = () => {
    setMoreOpen(false);
    setPicked(null);
    setEditing(true);
  };

  const stopEditing = () => {
    endPress.current?.();
    skipClick.current = false;
    setEditing(false);
    setPicked(null);
  };

  useEffect(() => {
    window.addEventListener(EDIT_EVENT, startEditing);
    return () => {
      window.removeEventListener(EDIT_EVENT, startEditing);
      endPress.current?.();
    };
  }, []);

  // The More sheet handles its own Escape and scroll lock.
  useEffect(() => {
    if (!editing) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") stopEditing();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editing]);

  // Hold to start editing, and keep the same finger down to drag. Once
  // editing, any movement drags straight away.
  const press = (id, event) => {
    if (event.button > 0 || endPress.current) return;
    skipClick.current = false;
    const { pointerId, clientX: startX, clientY: startY } = event;
    let x = startX;
    let y = startY;
    let dragging = false;
    let timer = null;

    const lift = () => {
      dragging = true;
      skipClick.current = true;
      setPicked(null);
      setDrag({ id, x, y, over: null });
    };

    const move = (e) => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (dragging) {
        setDrag({ id, x, y, over: slotAt(x, y) });
      } else if (Math.hypot(x - startX, y - startY) > 8) {
        if (editing) lift();
        else end();
      }
    };

    const end = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      endPress.current = null;
      setDrag(null);
    };

    const up = (e) => {
      if (e.pointerId !== pointerId) return;
      const target = dragging ? slotAt(e.clientX, e.clientY) : null;
      end();
      if (target) swapRef.current(id, target);
    };

    const cancel = (e) => {
      if (e.pointerId === pointerId) end();
    };

    if (!editing) {
      timer = setTimeout(() => {
        navigator.vibrate?.(10);
        startEditing();
        lift();
      }, HOLD_MS);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    endPress.current = end;
  };

  const pick = (id) => {
    setActiveTab(id);
    setMoreOpen(false);
    window.scrollTo?.({ top: 0 });
  };

  // While editing, tapping one tab and then another swaps them.
  const tap = (id) => {
    if (skipClick.current) {
      skipClick.current = false;
    } else if (!editing) {
      pick(id);
    } else if (picked === null || picked === id) {
      setPicked(picked === id ? null : id);
    } else {
      swapRef.current(picked, id);
      setPicked(null);
    }
  };

  const slotProps = (id) => ({
    "data-slot-id": id,
    onClick: () => tap(id),
    onPointerDown: (event) => press(id, event),
    onContextMenu: (event) => event.preventDefault(),
    "aria-pressed": editing ? picked === id : undefined,
  });

  const slotState = (id) => {
    if (drag?.id === id) return "opacity-30";
    if (picked === id || drag?.over === id) return "bg-primary/15 text-primary scale-105";
    return "";
  };

  // Icons wobble while editing, like the iOS home screen.
  const face = (item, index) => (
    <span
      className={`flex flex-col items-center gap-0.5 max-w-full pointer-events-none ${editing ? "tab-jiggle" : ""}`}
      style={editing ? { animationDelay: `${index * -70}ms` } : undefined}
    >
      <TabIcon id={item.id} />
      <span className="truncate max-w-full">{item.label}</span>
    </span>
  );

  const tabClass = (on) =>
    `flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[3.25rem] text-[11px] font-medium transition-[color,background-color,transform,opacity] ${
      on ? "text-primary" : "text-muted-foreground active:text-foreground"
    }`;

  const dragged = drag && navItems.find((item) => item.id === drag.id);

  return (
    <>
      {moreOpen && (
        <BottomSheet
          onClose={() => setMoreOpen(false)}
          label="More"
          zIndex="z-40"
          maxWidth=""
          padBottom="pb-[calc(4.5rem+env(safe-area-inset-bottom))]"
        >
          <div>
            <nav className="grid grid-cols-3 gap-1 p-3">
              {rest.map((item) => (
                <button
                  key={item.id}
                  onClick={() => pick(item.id)}
                  aria-current={activeTab === item.id ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 rounded-lg py-3 text-sm ${
                    activeTab === item.id ? "bg-primary/15 text-primary" : "text-foreground active:bg-muted"
                  }`}
                >
                  <TabIcon id={item.id} />
                  {item.label}
                </button>
              ))}
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSettings();
                }}
                aria-current={activeTab === "settings" ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-lg py-3 text-sm ${
                  activeTab === "settings" ? "bg-primary/15 text-primary" : "text-foreground active:bg-muted"
                }`}
              >
                <TabIcon id="settings" />
                Settings
              </button>
            </nav>
            <div className="border-t border-border px-3 pt-2">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="w-full text-left px-3 py-3 rounded-md text-sm font-medium text-red-500 dark:text-red-400 active:bg-muted"
              >
                Sign out
              </button>
            </div>
          </div>
        </BottomSheet>
      )}

      {editing && (
        <div className="lg:hidden fixed inset-0 z-40 flex items-end bg-black/40 backdrop-blur-sm" onClick={stopEditing}>
          <div
            ref={tray.ref}
            style={{ transform: tray.drag ? `translateY(${tray.drag}px)` : undefined }}
            role="dialog"
            aria-label="Edit tabs"
            className="tab-tray w-full px-3 pb-[calc(4.25rem+env(safe-area-inset-bottom))] select-none"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="rounded-2xl bg-card text-foreground shadow-lg p-3">
              <div data-sheet-handle className="-mt-3 flex justify-center pt-3 pb-3 touch-none">
                <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
              </div>
              <div className="flex items-center justify-between px-1">
                <button onClick={() => setPref("tabOrder", [])} className="py-1 text-sm text-muted-foreground">
                  Reset
                </button>
                <h2 className="text-sm font-semibold">Edit tabs</h2>
                <button onClick={stopEditing} className="py-1 text-sm font-semibold text-primary">
                  Done
                </button>
              </div>
              <p className="mt-1 mb-2 text-center text-xs text-muted-foreground">
                Drag a tab onto another to swap them, or tap one and then the other.
              </p>
              <div data-no-drag className="grid grid-cols-4 gap-1">
                {rest.map((item, index) => (
                  <button
                    key={item.id}
                    {...slotProps(item.id)}
                    className={`touch-none [-webkit-touch-callout:none] flex min-w-0 flex-col items-center rounded-xl py-3 text-[11px] font-medium transition ${slotState(item.id)}`}
                  >
                    {face(item, index + 1)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {dragged && (
        <div
          aria-hidden="true"
          className="lg:hidden pointer-events-none fixed z-[60] flex w-20 -translate-x-1/2 -translate-y-3/4 scale-110 flex-col items-center gap-0.5 rounded-2xl bg-card py-2 text-[11px] font-medium text-primary shadow-2xl ring-1 ring-border"
          style={{ left: drag.x, top: drag.y }}
        >
          <TabIcon id={dragged.id} />
          <span className="truncate max-w-full">{dragged.label}</span>
        </div>
      )}

      <nav
        aria-label="Tabs"
        className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-card/95 backdrop-blur border-t border-border pb-[env(safe-area-inset-bottom)] select-none [-webkit-touch-callout:none]"
      >
        <div className="flex px-1">
          {primary.map((item, index) => (
            <button
              key={item.id}
              {...slotProps(item.id)}
              aria-current={activeTab === item.id ? "page" : undefined}
              className={`touch-none rounded-xl ${tabClass(!editing && activeTab === item.id)} ${slotState(item.id)}`}
            >
              {face(item, index)}
            </button>
          ))}
          <button
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-label={moreOpen ? "Close more" : "More"}
            disabled={editing}
            className={`${tabClass(!editing && (moreOpen || moreActive))} disabled:opacity-40`}
          >
            <TabIcon id="more" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default BottomNav;
