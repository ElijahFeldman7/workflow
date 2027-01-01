import React, { useRef, useState } from "react";
import { useWorkPrefs } from "../lib/workPrefs";
import { ALL_TABS, FIXED_TABS, PRIMARY_COUNT, isTabShown, moveTab, splitTabs, tabShownChange } from "../lib/tabOrder";
import { Switch } from "./SettingsUI";

// Every tab in one list: drag the handle to reorder, switch to show or hide.
// The phone bar shows the first few that are on; the laptop header all of them.

const Grip = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="9" cy="6" r="1.6" />
    <circle cx="15" cy="6" r="1.6" />
    <circle cx="9" cy="12" r="1.6" />
    <circle cx="15" cy="12" r="1.6" />
    <circle cx="9" cy="18" r="1.6" />
    <circle cx="15" cy="18" r="1.6" />
  </svg>
);

const TabEditor = () => {
  const [prefs, setPref] = useWorkPrefs();
  const saved = splitTabs(ALL_TABS, prefs.tabOrder, Infinity).primary.map((tab) => tab.id);
  const [dragging, setDragging] = useState(null); // { id, ids }
  const ids = dragging ? dragging.ids : saved;
  const list = useRef(null);

  const barIds = ids.filter((id) => isTabShown(prefs, id)).slice(0, PRIMARY_COUNT);

  const startDrag = (id, event) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture?.(event.pointerId);
    let order = saved;
    setDragging({ id, ids: order });
    const move = (e) => {
      const over = document.elementFromPoint?.(e.clientX, e.clientY)?.closest("[data-tab-row]")?.getAttribute("data-tab-row");
      if (!over) return;
      const next = moveTab(order, id, over);
      if (next !== order) {
        order = next;
        try {
          navigator.vibrate?.(4);
        } catch (_) {
          // Not every browser lets a page vibrate.
        }
        setDragging({ id, ids: order });
      }
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setDragging(null);
      setPref("tabOrder", order);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  // Up and down keys on a handle move that tab, for keyboards.
  const nudge = (id, delta) => {
    const at = saved.indexOf(id);
    const to = saved[at + delta];
    if (to) setPref("tabOrder", moveTab(saved, id, to));
  };

  return (
    <div>
      <ul ref={list} className="divide-y divide-border" aria-label="Tabs">
        {ids.map((id) => {
          const tab = ALL_TABS.find((t) => t.id === id);
          const shown = isTabShown(prefs, id);
          const fixed = FIXED_TABS.includes(id);
          return (
            <li
              key={id}
              data-tab-row={id}
              className={`flex items-center gap-3 py-2.5 transition-colors ${dragging?.id === id ? "rounded-lg bg-muted" : ""}`}
            >
              <button
                type="button"
                onPointerDown={(event) => startDrag(id, event)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                    event.preventDefault();
                    nudge(id, event.key === "ArrowUp" ? -1 : 1);
                  }
                }}
                aria-label={`Move ${tab.label}`}
                className="-ml-1 flex h-8 w-8 flex-shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
              >
                <Grip />
              </button>
              <span className={`min-w-0 flex-1 text-sm ${shown ? "text-foreground" : "text-muted-foreground"}`}>
                {tab.label}
                {barIds.includes(id) && <span className="ml-2 text-[11px] text-muted-foreground lg:hidden">in bar</span>}
              </span>
              {fixed ? (
                <span className="pr-1 text-xs text-muted-foreground">always on</span>
              ) : (
                <Switch
                  on={shown}
                  onClick={() => setPref(...tabShownChange(prefs, id, !shown))}
                  label={`Show ${tab.label} tab`}
                />
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        <span className="lg:hidden">The first {PRIMARY_COUNT} that are on sit in the bottom bar; the rest go under More.</span>
        <span className="hidden lg:inline">Drag to reorder. You can also drag tabs in the top bar.</span>
      </p>
    </div>
  );
};

export default TabEditor;
