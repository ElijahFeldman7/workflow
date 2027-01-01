import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePlanner } from "../../lib/usePlanner";
import { useGoogleSync } from "../../lib/useGoogleSync";
import { backlogGroups, carryOver } from "../../lib/planner";
import BottomSheet from "../BottomSheet";
import TaskPanel from "./TaskPanel";
import MonthGrid from "./MonthGrid";
import { useNowMinutes } from "../../lib/useNow";
import {
  VIEWS,
  clamp,
  clockLabel,
  rangeLabel,
  dayContents,
  daysFor,
  dragResult,
  rangeTitle,
  selectionRange,
  shiftAnchor,
  timeOf,
  todayKeyNow,
  DAY_MINUTES,
} from "../../lib/timeGrid";
import { isMovableGoogle, moveGoogleEvent } from "../../lib/googleWrite";
import { EntrySheet, NewSheet } from "./CalendarSheets";

// A calendar in the style of Notion Calendar: a time grid of one, three or
// seven days. Drag on empty time (or tap, on a phone) to add; drag a block to
// move it, its bottom edge to change its length; swipe or use the arrows to
// change days. Google's events, your own events and planned work share it.

const HOUR = 52;
const PX = HOUR / 60;
const HOLD_MS = 280;
const SLOP = 8;
const SNAP_MIN = 15;

const KIND_STYLE = {
  google: "bg-sky-500/20 border-sky-500 text-foreground",
  event: "bg-violet-500/20 border-violet-500 text-foreground",
  block: "bg-emerald-500/15 border-emerald-500 text-foreground",
};

const buzz = (ms = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch (_) {
    // Not every browser lets a page vibrate.
  }
};

const isPhone = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(max-width: 639px)")?.matches);

const readView = () => {
  const saved = typeof localStorage !== "undefined" && localStorage.getItem("calendarView");
  if (VIEWS.some((v) => v.id === saved)) return saved;
  return isPhone() ? "3day" : "week";
};

// Eases a new view in rather than swapping it in one frame.
const FadeIn = ({ children, className = "" }) => {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div className={`transition-[opacity,transform] duration-200 ease-out ${shown ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"} ${className}`}>{children}</div>
  );
};

const TimeCalendar = ({ user }) => {
  const today = todayKeyNow();
  const [view, setViewState] = useState(readView);
  const [anchor, setAnchor] = useState(today);
  const days = useMemo(() => daysFor(view, anchor), [view, anchor]);
  const planner = usePlanner(user, days);
  const { entries, isDone } = planner;
  // Mounted here so Google's events stay current.
  const gcal = useGoogleSync(user);
  const now = useNowMinutes();
  const [focusDay, setFocusDay] = useState(today);
  const dayKey = days.includes(focusDay) ? focusDay : days.includes(today) ? today : days[0];
  const [placing, setPlacing] = useState(null); // a task waiting for a time: tap (or drop) on the grid
  const [hover, setHover] = useState(null); // where it would go: { dayIndex, start }
  const [listOpen, setListOpen] = useState(false);
  const [draggingOut, setDraggingOut] = useState(false); // a task held in the phone sheet, over the grid

  const [creating, setCreating] = useState(null); // { dateKey, start, end }
  const [openId, setOpenId] = useState(null);
  const [drag, setDrag] = useState(null); // live drag: { id, mode, dayIndex, start, end, kind, title }
  const [selecting, setSelecting] = useState(null); // { dayIndex, start, end }
  const [swipeX, setSwipeX] = useState(0);
  const [overrides, setOverrides] = useState({}); // where a dropped block shows until the save comes back

  const scroller = useRef(null);
  const columns = useRef(null);
  const gesture = useRef(null);
  // A tap's own click comes after pointerup. Opening a sheet before it would
  // put the sheet's backdrop under that click, which closes it again.
  const afterClick = useRef(null);
  const later = (fn) => {
    afterClick.current = fn;
    setTimeout(() => {
      if (afterClick.current === fn) {
        afterClick.current = null;
        fn();
      }
    }, 350);
  };
  const onClick = () => {
    const fn = afterClick.current;
    afterClick.current = null;
    fn?.();
  };

  const isMonth = view === "month";
  // The days view to go back to from the month.
  const lastDays = useRef(view === "month" ? (isPhone() ? "3day" : "week") : view);
  const setView = (next) => {
    if (next !== "month") lastDays.current = next;
    setViewState(next);
    localStorage.setItem("calendarView", next);
  };
  const openDay = (key) => {
    setAnchor(key);
    setFocusDay(key);
    setView(lastDays.current === "week" ? "week" : lastDays.current);
  };

  // What the database says replaces what a drop showed early.
  useEffect(() => setOverrides({}), [entries]);

  // Open on the current time, with an hour of the morning above it.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, (now - 90) * PX);
    // Only on opening the days: scrolling later is yours.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMonth]);

  const contents = useMemo(
    () =>
      days.map((key) => {
        const day = dayContents(entries, key);
        return { key, ...day };
      }),
    [days, entries]
  );
  const focused = contents.find((day) => day.key === dayKey) || contents[0];
  const groups = useMemo(() => backlogGroups(entries, [dayKey], isDone), [entries, dayKey, isDone]);
  const leftover = useMemo(() => carryOver(entries, today, isDone), [entries, today, isDone]);
  const toTime = focused.tray.filter((entry) => !isDone(entry)).length;
  const allDayRows = Math.max(0, ...contents.map((day) => day.allDay.length));
  const opened = openId ? entries.find((entry) => entry.id === openId) : null;

  const go = useCallback((direction) => setAnchor((a) => (direction === 0 ? todayKeyNow() : shiftAnchor(view, a, direction))), [view]);

  // T for today, arrows or J/K to move, D / 3 / W for the view, M for the month.
  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable) return;
      if (creating || openId || listOpen) return;
      const k = event.key.toLowerCase();
      if (k === "escape" && placing) {
        setPlacing(null);
        setHover(null);
        return;
      }
      if (k === "t") go(0);
      else if (k === "arrowleft" || k === "k") go(-1);
      else if (k === "arrowright" || k === "j") go(1);
      else if (k === "d" || k === "1") setView("day");
      else if (k === "3") setView("3day");
      else if (k === "w" || k === "7") setView("week");
      else if (k === "m") setView("month");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, creating, openId, listOpen, placing]);

  // While something is being dragged on a touch screen, the page mustn't scroll.
  useEffect(() => {
    const hold = (event) => {
      const g = gesture.current;
      if (g && (g.type === "move" || g.type === "resize" || g.type === "select" || g.type === "swipe")) event.preventDefault();
    };
    // On the grid itself: browsers treat page-wide touch listeners as passive.
    const el = columns.current;
    el?.addEventListener("touchmove", hold, { passive: false });
    return () => el?.removeEventListener("touchmove", hold);
  }, [isMonth]);

  const pointAt = (event) => {
    const rect = columns.current.getBoundingClientRect();
    const width = rect.width / days.length;
    return {
      dayIndex: clamp(Math.floor((event.clientX - rect.left) / width), 0, days.length - 1),
      minutes: clamp((event.clientY - rect.top) / PX, 0, DAY_MINUTES),
      width,
    };
  };

  const lengthOf = (entry) => entry.plan?.minutes || 60;
  const hoverAt = (entry, at) => ({ dayIndex: at.dayIndex, start: clamp(Math.floor(at.minutes / SNAP_MIN) * SNAP_MIN, 0, DAY_MINUTES - lengthOf(entry)) });

  // Give a task from the list a time where it was dropped or tapped.
  const place = (entry, at) => {
    const { dayIndex, start } = hoverAt(entry, at);
    const minutes = lengthOf(entry);
    setOverrides((o) => ({ ...o, [entry.id]: { dayIndex, start, end: start + minutes } }));
    planner.plan(entry, { date: days[dayIndex], time: timeOf(start), minutes });
    setPlacing(null);
    setHover(null);
    buzz(10);
  };

  // Dragging a task from the list onto the grid. A mouse drags straight away;
  // a finger holds first (so the list still scrolls), then the sheet fades
  // out of the way while the task is carried to a time.
  const startListDrag = (entry, event) => {
    if ((event.pointerType === "mouse" && event.button !== 0) || event.target.closest("button, input")) return;
    const x0 = event.clientX;
    const y0 = event.clientY;
    const over = (e) => {
      const rect = columns.current?.getBoundingClientRect();
      return rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= Math.max(rect.top, scroller.current.getBoundingClientRect().top) && e.clientY <= rect.bottom;
    };
    if (event.pointerType !== "mouse") {
      const row = event.currentTarget;
      let armed = false;
      const holdStill = (e) => {
        if (!armed) return;
        e.preventDefault();
        e.stopPropagation();
      };
      const cleanup = () => {
        clearTimeout(timer);
        row.removeEventListener("touchmove", holdStill);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
      };
      const timer = setTimeout(() => {
        armed = true;
        buzz(12);
        setPlacing(entry);
        setDraggingOut(true);
      }, HOLD_MS);
      const move = (e) => {
        if (e.pointerId !== event.pointerId) return;
        if (!armed) {
          if (Math.hypot(e.clientX - x0, e.clientY - y0) > SLOP) cleanup(); // scrolling the list
          return;
        }
        setHover(over(e) ? hoverAt(entry, pointAt(e)) : null);
      };
      const up = (e) => {
        if (e.pointerId !== event.pointerId) return;
        cleanup();
        if (!armed) return;
        setDraggingOut(false);
        if (over(e)) {
          place(entry, pointAt(e));
          setListOpen(false);
        } else {
          setPlacing(null);
          setHover(null);
        }
      };
      const cancel = () => {
        cleanup();
        if (!armed) return;
        setDraggingOut(false);
        setPlacing(null);
        setHover(null);
      };
      row.addEventListener("touchmove", holdStill, { passive: false });
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      return;
    }
    let dragging = false;
    const move = (e) => {
      if (!dragging && Math.hypot(e.clientX - x0, e.clientY - y0) > 5) {
        dragging = true;
        setPlacing(entry);
      }
      if (dragging) setHover(over(e) ? hoverAt(entry, pointAt(e)) : null);
    };
    const up = (e) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragging) return;
      if (over(e)) place(entry, pointAt(e));
      else {
        setPlacing(null);
        setHover(null);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const canMove = (block) => block.kind !== "google" || isMovableGoogle(block.item);

  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    const touch = event.pointerType !== "mouse";
    const blockEl = event.target.closest("[data-block]");
    const at = pointAt(event);
    const base = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, touch, at };

    // Choosing a time for a task from the list: a tap puts it there.
    if (placing) {
      gesture.current = { ...base, type: "place" };
      return;
    }

    if (blockEl) {
      const dayIndex = Number(blockEl.dataset.day);
      const block = contents[dayIndex].blocks.find((b) => b.item.id === blockEl.dataset.block);
      if (!block) return;
      const shown = overrides[block.item.id] || block;
      const resizing = Boolean(event.target.closest("[data-resize]"));
      const g = { ...base, type: "tap", block: { ...block, start: shown.start, end: shown.end }, dayIndex };
      if (canMove(block)) {
        if (resizing) {
          g.type = "resize";
          buzz();
        } else if (touch) {
          g.timer = setTimeout(() => {
            if (gesture.current === g) {
              g.type = "move";
              buzz(12);
              setDrag({ id: block.item.id, mode: "move", dayIndex, start: g.block.start, end: g.block.end, kind: block.kind, title: block.item.title });
            }
          }, HOLD_MS);
        } else g.type = "press"; // becomes a move once the mouse travels
      }
      gesture.current = g;
      if (g.type === "resize") setDrag({ id: block.item.id, mode: "resize", dayIndex, start: g.block.start, end: g.block.end, kind: block.kind, title: block.item.title });
      if (!touch) event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    // Empty time: a mouse drags out a range; a finger taps or swipes.
    gesture.current = { ...base, type: touch ? "tapEmpty" : "select" };
    if (!touch) {
      const range = selectionRange(at.minutes, at.minutes);
      setSelecting({ dayIndex: at.dayIndex, ...range });
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  };

  const onPointerMove = (event) => {
    const g = gesture.current;
    if (!g && placing && event.pointerType === "mouse") setHover(hoverAt(placing, pointAt(event)));
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    const far = Math.hypot(dx, dy) > SLOP;
    if (g.type === "place") {
      if (far) gesture.current = null; // a scroll, not a tap
      return;
    }

    if (g.type === "tap" || g.type === "tapEmpty") {
      if (!far) return;
      clearTimeout(g.timer);
      // A sideways flick on a finger changes days; anything else is a scroll.
      if (g.touch && Math.abs(dx) > Math.abs(dy) * 1.5) {
        g.type = "swipe";
        if (!g.touch) event.currentTarget.setPointerCapture?.(event.pointerId);
      } else {
        gesture.current = null;
        return;
      }
    }
    if (g.type === "press" && far) {
      g.type = "move";
      setDrag({ id: g.block.item.id, mode: "move", dayIndex: g.dayIndex, start: g.block.start, end: g.block.end, kind: g.block.kind, title: g.block.item.title });
    }

    if (g.type === "swipe") {
      setSwipeX(dx);
      return;
    }
    if (g.type === "select") {
      const at = pointAt(event);
      setSelecting({ dayIndex: g.at.dayIndex, ...selectionRange(g.at.minutes, at.minutes) });
      return;
    }
    if (g.type === "move" || g.type === "resize") {
      const at = pointAt(event);
      const dayDelta = g.type === "move" ? at.dayIndex - g.dayIndex : 0;
      const next = dragResult(g.block, g.type, dy / PX, dayDelta);
      setDrag((current) => {
        if (current && (current.start !== next.start || current.end !== next.end || current.dayIndex !== g.dayIndex + next.dayDelta)) buzz(4);
        return current && { ...current, dayIndex: g.dayIndex + next.dayDelta, start: next.start, end: next.end };
      });
    }
  };

  const save = (block, dayIndex, start, end) => {
    const entry = block.item;
    const dateKey = days[dayIndex];
    setOverrides((o) => ({ ...o, [entry.id]: { dayIndex, start, end } }));
    if (block.kind === "block") planner.plan(entry, { date: dateKey, time: timeOf(start), minutes: end - start });
    else if (block.kind === "event") planner.patch(entry, { when: { ...entry.when, date: dateKey, time: timeOf(start), endTime: timeOf(end) } });
    else moveGoogleEvent(user.uid, entry, dateKey, start, end);
  };

  const onPointerUp = (event) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.pointerId !== event.pointerId) return;
    clearTimeout(g.timer);

    if (g.type === "place") place(placing, g.at);
    else if (g.type === "tap" || g.type === "press") later(() => setOpenId(g.block.item.id));
    else if (g.type === "tapEmpty") {
      const start = clamp(Math.floor(g.at.minutes / 30) * 30, 0, DAY_MINUTES - 60);
      later(() => setCreating({ dateKey: days[g.at.dayIndex], start, end: start + 60 }));
    } else if (g.type === "select") {
      setSelecting(null);
      const at = pointAt(event);
      const moved = Math.abs(at.minutes - g.at.minutes) >= 10;
      const range = moved ? selectionRange(g.at.minutes, at.minutes) : (() => {
        const start = clamp(Math.floor(g.at.minutes / 15) * 15, 0, DAY_MINUTES - 60);
        return { start, end: start + 60 };
      })();
      later(() => setCreating({ dateKey: days[g.at.dayIndex], ...range }));
    } else if (g.type === "swipe") {
      const width = columns.current?.getBoundingClientRect().width || 300;
      const dx = event.clientX - g.x;
      setSwipeX(0);
      if (Math.abs(dx) > Math.min(80, width / 4)) {
        buzz();
        go(dx < 0 ? 1 : -1);
      }
    } else if ((g.type === "move" || g.type === "resize") && drag) {
      const { dayIndex, start, end } = drag;
      // Dropped on the list: back to the day's list, without a time.
      const onList = g.type === "move" && g.block.kind === "block" && document.elementFromPoint?.(event.clientX, event.clientY)?.closest("[data-task-panel]");
      if (onList) planner.plan(g.block.item, { time: "" });
      else if (dayIndex !== g.dayIndex || start !== g.block.start || end !== g.block.end) save(g.block, dayIndex, start, end);
      setDrag(null);
    }
  };

  const onPointerCancel = () => {
    const g = gesture.current;
    if (g) clearTimeout(g.timer);
    gesture.current = null;
    setDrag(null);
    setSelecting(null);
    setSwipeX(0);
  };

  const narrow = days.length === 7;

  return (
    <div data-testid="calendar-view" className="flex h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-6.5rem)] flex-col select-none">
      <header className="flex flex-wrap items-center gap-2 pb-3">
        <h2 className="mr-auto text-xl font-semibold text-foreground">{rangeTitle(days, view, anchor)}</h2>
        {gcal.connected && !gcal.needsAuth && (
          <button
            onClick={gcal.syncNow}
            disabled={gcal.status === "syncing"}
            aria-label="Sync Google Calendar"
            title="Sync Google Calendar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted active:scale-95"
          >
            <svg className={`h-4 w-4 ${gcal.status === "syncing" ? "animate-spin" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h5M20 20v-5h-5M5.5 15a7 7 0 0011.9 2.5M18.5 9A7 7 0 006.6 6.5" />
            </svg>
          </button>
        )}
        <div className="flex items-center">
          <button onClick={() => go(-1)} aria-label="Back" className="h-9 w-9 rounded-lg text-lg text-muted-foreground hover:bg-muted active:scale-95 transition">
            ‹
          </button>
          <button onClick={() => go(0)} className="h-9 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-muted active:scale-95 transition">
            Today
          </button>
          <button onClick={() => go(1)} aria-label="Forward" className="h-9 w-9 rounded-lg text-lg text-muted-foreground hover:bg-muted active:scale-95 transition">
            ›
          </button>
        </div>
        <div className="flex rounded-lg bg-muted p-0.5 text-sm" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              aria-pressed={view === v.id}
              className={`rounded-md px-2.5 py-1 transition ${view === v.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </header>

      {gcal.connected && (gcal.needsAuth || (gcal.status === "error" && gcal.message)) && (
        <div role="alert" className="mb-3 flex items-center gap-3 rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-foreground">
          <span className="min-w-0 flex-1">{gcal.needsAuth ? "Google Calendar isn't updating. Reconnect to see new events." : gcal.message}</span>
          {gcal.needsAuth && (
            <button onClick={gcal.connectGoogle} className="flex-shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
              Reconnect
            </button>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-card shadow">
        {placing && (
          <div role="status" className="absolute inset-x-3 top-2 z-40 flex items-center gap-3 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground shadow-lg">
            <span className="min-w-0 flex-1 truncate">
              {hover ? "Let go to put " : "Tap a time for "}
              <span className="font-semibold">{placing.title}</span>
            </span>
            <button
              onClick={() => {
                setPlacing(null);
                setHover(null);
              }}
              className="rounded-md bg-white/15 px-2 py-1 text-xs font-medium hover:bg-white/25"
            >
              Cancel
            </button>
          </div>
        )}
        {isMonth ? (
          <FadeIn key="month" className="flex min-h-0 flex-1 flex-col">
            <MonthGrid
              days={days}
              month={Number(anchor.slice(5, 7)) - 1}
              contents={contents}
              today={today}
              isDone={isDone}
              onOpenDay={openDay}
              onOpenEntry={setOpenId}
              onSwipe={go}
            />
          </FadeIn>
        ) : (
        <FadeIn key="days" className="flex min-h-0 flex-1 flex-col">
        {/* Day names, and the all-day row under them. */}
        <div className="flex border-b border-border" style={swipeX ? { transform: `translateX(${swipeX * 0.4}px)` } : undefined}>
          <div className="w-12 flex-shrink-0" />
          {days.map((key) => {
            const d = new Date(`${key}T12:00`);
            const isToday = key === today;
            return (
              <button
                key={key}
                onClick={() => setFocusDay(key)}
                aria-label={`Plan ${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`}
                aria-pressed={key === dayKey}
                className={`min-w-0 flex-1 py-2 text-center transition-colors ${key === dayKey && days.length > 1 ? "bg-muted/60" : ""}`}
              >
                <p className={`text-[11px] font-medium uppercase ${isToday ? "text-primary" : "text-muted-foreground"}`}>
                  {d.toLocaleDateString("en-US", { weekday: narrow ? "narrow" : "short" })}
                </p>
                <p
                  className={`mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
                    isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                  }`}
                >
                  {d.getDate()}
                </p>
              </button>
            );
          })}
        </div>
        {allDayRows > 0 && (
          <div className="flex border-b border-border py-1">
            <div className="w-12 flex-shrink-0 pr-1 pt-1 text-right text-[10px] text-muted-foreground">all-day</div>
            {contents.map((day) => (
              <div key={day.key} className="min-w-0 flex-1 space-y-0.5 px-0.5">
                {day.allDay.map((entry) => (
                  <button
                    key={entry.id}
                    onClick={() => setOpenId(entry.id)}
                    className={`block w-full truncate rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-xs ${KIND_STYLE[entry.source === "google" ? "google" : "block"]}`}
                  >
                    {entry.title}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="relative flex" style={{ height: DAY_MINUTES * PX }}>
            {/* Hours down the side. */}
            <div className="relative w-12 flex-shrink-0">
              {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
                <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground" style={{ top: h * HOUR }}>
                  {clockLabel(h * 60).replace(":00", "")}
                </span>
              ))}
            </div>

            <div
              ref={columns}
              data-testid="time-grid"
              className="relative flex flex-1 touch-pan-y"
              style={swipeX ? { transform: `translateX(${swipeX * 0.4}px)` } : undefined}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onClick={onClick}
            >
              {/* Hour lines. */}
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/60" style={{ top: h * HOUR }} />
              ))}

              {contents.map((day, dayIndex) => (
                <div key={day.key} className={`relative min-w-0 flex-1 border-l border-border/60 ${day.key === today ? "bg-primary/[0.03]" : ""}`}>
                  {day.blocks.map((block) => {
                    const shown = overrides[block.item.id];
                    if (shown && shown.dayIndex !== dayIndex) return null;
                    // Stays while dragged, faded: removing the element under a
                    // finger would lose the touch, and the page would scroll.
                    const lifted = drag?.id === block.item.id;
                    const start = shown ? shown.start : block.start;
                    const end = shown ? shown.end : block.end;
                    const width = 100 / block.columns;
                    const done = block.kind === "block" && isDone(block.item);
                    const short = end - start < 45;
                    return (
                      <div
                        key={block.item.id}
                        data-block={block.item.id}
                        data-day={dayIndex}
                        role="button"
                        aria-label={`${block.item.title}, ${clockLabel(start)} to ${clockLabel(end)}`}
                        className={`group absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-xs leading-tight shadow-sm transition-shadow hover:shadow ${KIND_STYLE[block.kind]} ${
                          lifted ? "opacity-30" : done ? "opacity-50" : ""
                        } ${canMove(block) ? "cursor-grab" : "cursor-pointer"}`}
                        style={{
                          top: start * PX + 1,
                          height: Math.max(18, (end - start) * PX - 2),
                          left: `calc(${block.column * width}% + 2px)`,
                          width: `calc(${width}% - 4px)`,
                        }}
                      >
                        <p className={`truncate font-medium ${done ? "line-through" : ""}`}>{block.item.title}</p>
                        {!short && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            {rangeLabel(start, end)}
                          </p>
                        )}
                        {canMove(block) && (
                          <div data-resize className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize">
                            <div className="mx-auto mt-1 h-0.5 w-6 rounded-full bg-current opacity-0 transition-opacity group-hover:opacity-40" />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {placing && hover && hover.dayIndex === dayIndex && (
                    <div
                      className={`pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-l-[3px] px-1.5 py-0.5 text-xs shadow-lg ring-2 ring-primary/60 ${KIND_STYLE.block}`}
                      style={{ top: hover.start * PX + 1, height: Math.max(18, lengthOf(placing) * PX - 2) }}
                    >
                      <p className="truncate font-medium">{placing.title}</p>
                      <p className="truncate text-[11px] font-medium text-primary">{rangeLabel(hover.start, hover.start + lengthOf(placing))}</p>
                    </div>
                  )}

                  {drag && drag.dayIndex === dayIndex && (
                    <div
                      className={`pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-l-[3px] px-1.5 py-0.5 text-xs shadow-lg ring-2 ring-primary/60 ${KIND_STYLE[drag.kind]}`}
                      style={{ top: drag.start * PX + 1, height: Math.max(18, (drag.end - drag.start) * PX - 2), transform: drag.mode === "move" ? "scale(1.02)" : undefined }}
                    >
                      <p className="truncate font-medium">{drag.title}</p>
                      <p className="truncate text-[11px] font-medium text-primary">
                        {rangeLabel(drag.start, drag.end)}
                      </p>
                    </div>
                  )}

                  {selecting && selecting.dayIndex === dayIndex && (
                    <div
                      className="pointer-events-none absolute inset-x-0.5 z-10 rounded-md bg-primary/25 px-1.5 py-0.5 text-[11px] font-medium text-primary"
                      style={{ top: selecting.start * PX, height: (selecting.end - selecting.start) * PX }}
                    >
                      {rangeLabel(selecting.start, selecting.end)}
                    </div>
                  )}

                  {day.key === today && (
                    <div className="pointer-events-none absolute inset-x-0 z-30" style={{ top: now * PX }}>
                      <div className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-red-500" />
                      <div className="h-0.5 bg-red-500" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        </FadeIn>
        )}
      </div>

      <aside className="hidden w-80 flex-shrink-0 overflow-y-auto rounded-2xl bg-card p-3 shadow lg:block">
        <TaskPanel
          dayKey={dayKey}
          today={today}
          list={focused.tray}
          timedCount={focused.blocks.filter((b) => b.kind === "block").length}
          groups={groups}
          leftover={leftover}
          planner={planner}
          onTimeIt={(entry) => setPlacing(entry)}
          onDragStart={startListDrag}
        />
      </aside>
      </div>

      <button
        onClick={() => setListOpen(true)}
        className="mt-2 flex items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left shadow transition active:scale-[0.99] lg:hidden"
      >
        <span className="text-sm font-semibold text-foreground">{dayKey === today ? "Today" : new Date(`${dayKey}T12:00`).toLocaleDateString("en-US", { weekday: "long" })}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {toTime ? `${toTime} to time · ${focused.tray.filter((e) => !isDone(e)).map((e) => e.title).join(", ")}` : "Plan your day"}
        </span>
        <span className="text-muted-foreground" aria-hidden="true">⌃</span>
      </button>
      {listOpen && (
        <BottomSheet onClose={() => setListOpen(false)} label="Plan" faded={draggingOut}>
          <div className="px-3">
            <TaskPanel
              dayKey={dayKey}
              today={today}
              list={focused.tray}
              timedCount={focused.blocks.filter((b) => b.kind === "block").length}
              groups={groups}
              leftover={leftover}
              planner={planner}
              onTimeIt={(entry) => {
                setListOpen(false);
                setPlacing(entry);
              }}
              onDragStart={startListDrag}
            />
          </div>
        </BottomSheet>
      )}

      {creating && (
        <NewSheet
          draft={creating}
          onClose={() => setCreating(null)}
          planner={planner}
          user={user}
        />
      )}
      {opened && <EntrySheet entry={opened} planner={planner} user={user} onClose={() => setOpenId(null)} />}
    </div>
  );
};

export default TimeCalendar;
