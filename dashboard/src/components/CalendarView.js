import React, { useState, useMemo, useEffect } from "react";
import LinkedText from "./LinkedText";
import QuickAdd from "./QuickAdd";
import WorkList from "./WorkList";
import WeekGrid from "./WeekGrid";
import { DayChip } from "./InlineFields";
import { useWorkData } from "../lib/useWorkData";
import { useWorkWrites } from "../lib/useWorkWrites";
import { useWorkPrefs } from "../lib/workPrefs";
import { useCaptureMemory } from "../lib/useCaptureMemory";
import { useTaskData } from "../lib/useTaskData";
import { useTaskWrites } from "../lib/useTaskWrites";
import { useAgenda, routedWrites, SOURCES } from "../lib/useAgenda";
import {
  useGoogleSync,
  PULL_AHEAD_DAYS,
  PULL_BEHIND_DAYS,
} from "../lib/useGoogleSync";
import { useGoogleEvents } from "../lib/googleEvents";
import { migrateSchedule } from "../lib/migrateSchedule";
import {
  WEEKDAY_LABELS,
  monthMatrix,
  monthLabel,
  addMonths,
  weekMatrix,
  weekLabel,
  shiftWeek,
  longDayLabel,
  byDate,
} from "../lib/calendar";
import {
  NEUTRAL_CHIP,
  colorOf,
  formatTime,
  addDaysKey,
  fromDateKey,
  priorityOf,
  toDateKey,
  todayKey,
} from "../constants/work";

const CHIPS_PER_CELL = 3;

const CalendarView = ({ user }) => {
  const { activeSpaces, spaceById, items, isLoading, error, setError } =
    useWorkData(user);
  const { tasks, isLoading: tasksLoading } = useTaskData(user);
  // Every source on by default. The chips above the grid turn them off.
  const [sources, setSources] = useState(SOURCES.map((entry) => entry.id));
  const [prefs, setPref] = useWorkPrefs();
  const { memory, learn } = useCaptureMemory(user);
  const workWrites = useWorkWrites(user, activeSpaces, setError, memory);
  const taskWrites = useTaskWrites(user, setError, memory);
  const { addItem } = workWrites;

  const { isDone, toggleDone, patch, rename, deleteItem } = routedWrites(
    workWrites,
    taskWrites
  );

  const today = todayKey();
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [expandedId, setExpandedId] = useState(null);
  const [migrated, setMigrated] = useState(0);

  const isWeek = prefs.calendarView === "week";

  const gcal = useGoogleSync(user);
  const googleEvents = useGoogleEvents(user);

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    migrateSchedule(user)
      .then((result) => {
        if (alive && result.status === "done" && result.created > 0) {
          setMigrated(result.created);
        }
      })
      .catch(() => {
      });
    return () => {
      alive = false;
    };
  }, [user]);

  const anchorDate = useMemo(() => fromDateKey(anchor), [anchor]);
  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();

  const weeks = useMemo(() => monthMatrix(year, month), [year, month]);
  const weekDays = useMemo(() => weekMatrix(anchor), [anchor]);
  const agenda = useAgenda(items, tasks, sources, googleEvents);
  const itemsByDate = useMemo(() => byDate(agenda), [agenda]);

  // Memoised because the empty fallback would otherwise be a fresh array on
  // every render, recomputing everything downstream of it.
  const selectedItems = useMemo(
    () => itemsByDate.get(selected) || [],
    [itemsByDate, selected]
  );

  const editableItems = useMemo(
    () => selectedItems.filter((entry) => entry.source !== "google"),
    [selectedItems]
  );
  const googleForDay = useMemo(
    () => selectedItems.filter((entry) => entry.source === "google"),
    [selectedItems]
  );

  const dayGroups = useMemo(
    () => [{ id: "day", label: "", tone: "", items: editableItems }],
    [editableItems]
  );

  const step = (delta) => {
    if (isWeek) {
      setAnchor((prev) => shiftWeek(prev, delta));
      return;
    }
    setAnchor((prev) => {
      const date = fromDateKey(prev);
      const next = addMonths(date.getFullYear(), date.getMonth(), delta);
      return toDateKey(new Date(next.year, next.month, 1));
    });
  };

  const goToToday = () => {
    setAnchor(today);
    setSelected(today);
  };

  const pickDay = (key) => {
    setSelected(key);
    setAnchor(key);
  };

  // Clicking the selected day again puts its list away.
  const toggleDay = (key) => {
    if (key === selected) setSelected("");
    else pickDay(key);
  };

  const onToday = isWeek
    ? weekDays.some((day) => day.key === today)
    : year === fromDateKey(today).getFullYear() &&
      month === fromDateKey(today).getMonth();

  const dotClass = (item) => {
    const space = spaceById.get(item.spaceId);
    if (isDone(item)) return "bg-muted-foreground/30";
    if (space && prefs.colors) return colorOf(space.color).dot;
    if (item.origin === "google" || item.id?.startsWith?.("gcal:")) return "bg-muted-foreground";
    return "bg-primary";
  };

  const chipClass = (item) => {
    const space = spaceById.get(item.spaceId);
    if (isDone(item)) return "bg-muted text-muted-foreground line-through";
    if (space && prefs.colors) return colorOf(space.color).chip;
    if (item.priority === "insane") return priorityOf("insane").chip;
    return NEUTRAL_CHIP;
  };

  // Google is only read for a stretch around today, so a day outside it has
  // no events to show rather than none on the calendar.
  const outsideGoogleWindow =
    gcal.connected &&
    sources.includes("google") &&
    (selected < addDaysKey(today, -PULL_BEHIND_DAYS) ||
      selected >= addDaysKey(today, PULL_AHEAD_DAYS));

  const overdueByDate = useMemo(() => {
    const map = new Map();
    agenda.forEach((item) => {
      if (item.done || item.when.mode !== "due" || !item.when.date) return;
      if (item.when.date >= today) return;
      map.set(item.when.date, (map.get(item.when.date) || 0) + 1);
    });
    return map;
  }, [agenda, today]);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="bg-card shadow rounded-md p-3 sm:p-6 transition-colors duration-200">
        <div className="flex items-center justify-between gap-2 pb-3 sm:pb-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => step(-1)}
              className="p-1.5 rounded text-muted-foreground hover:bg-muted/60 transition-colors"
              aria-label={isWeek ? "Previous week" : "Previous month"}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h2 className="text-lg sm:text-xl font-semibold text-foreground whitespace-nowrap">
              {isWeek ? weekLabel(weekDays) : monthLabel(year, month)}
            </h2>
            <button
              onClick={() => step(1)}
              className="p-1.5 rounded text-muted-foreground hover:bg-muted/60 transition-colors"
              aria-label={isWeek ? "Next week" : "Next month"}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

            {!onToday && (
              <button
                onClick={goToToday}
                className="ml-auto text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded"
              >
                today
              </button>
            )}
        </div>

        {error && (
          <div className="bg-destructive/10 text-destructive p-3 rounded-md mb-4 text-sm">
            {error}
          </div>
        )}

        {gcal.connected && gcal.status === "error" && gcal.message && (
          <div className="flex items-center justify-between gap-3 bg-destructive/10 text-destructive p-3 rounded-md mb-4 text-sm">
            <span>{gcal.message}</span>
            {gcal.needsAuth && (
              <button
                onClick={gcal.connectGoogle}
                className="text-xs font-medium hover:underline flex-shrink-0"
              >
                Reconnect
              </button>
            )}
          </div>
        )}

        {migrated > 0 && (
          <div className="flex items-center justify-between gap-3 bg-muted/40 text-muted-foreground p-3 rounded-md mb-4 text-sm">
            <span>
              Moved {migrated} entr{migrated === 1 ? "y" : "ies"} from your old
              schedule into the calendar as events.
            </span>
            <button
              onClick={() => setMigrated(0)}
              className="text-xs hover:text-foreground flex-shrink-0"
            >
              ok
            </button>
          </div>
        )}

        {isLoading && (
          <div className="text-muted-foreground text-center py-6 text-sm">
            loading calendar...
          </div>
        )}

        {!isLoading && !tasksLoading && isWeek && (
          <div className="overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0">
          <WeekGrid
            days={weekDays}
            itemsByDate={itemsByDate}
            spaceById={spaceById}
            colors={prefs.colors}
            isDone={isDone}
            onToggleDone={toggleDone}
            today={today}
            selected={selected}
            onSelectDay={setSelected}
            onToggleDay={(key) => setSelected(key === selected ? "" : key)}
          />
          </div>
        )}

        {!isLoading && !tasksLoading && !isWeek && (
          <>
            <div className="grid grid-cols-7 gap-px mb-px">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="text-xs text-muted-foreground text-center py-1"
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-px bg-border rounded overflow-hidden">
              {weeks.flat().map((day) => {
                const dayItems = itemsByDate.get(day.key) || [];
                const shown = dayItems.slice(0, CHIPS_PER_CELL);
                const extra = dayItems.length - shown.length;
                const isToday = day.key === today;
                const isSelected = day.key === selected;
                const overdue = overdueByDate.get(day.key) || 0;

                return (
                  <div
                    key={day.key}
                    onClick={() => toggleDay(day.key)}
                    className={`min-w-0 min-h-[3.25rem] sm:min-h-[5.5rem] p-1 sm:p-1.5 text-left align-top cursor-pointer transition-colors ${
                      day.inMonth ? "bg-card" : "bg-muted/30"
                    } ${isSelected ? "ring-1 ring-inset ring-ring" : "hover:bg-muted/40"}`}
                  >
                    <div className="flex items-center justify-center sm:justify-between mb-1">
                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleDay(day.key);
                        }}
                        aria-label={longDayLabel(day.key)}
                        aria-pressed={isSelected}
                        className={`text-sm sm:text-xs w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded-full ${
                          isToday
                            ? "bg-primary text-primary-foreground font-medium"
                            : day.inMonth
                            ? "text-foreground"
                            : "text-muted-foreground/50"
                        }`}
                      >
                        {day.dayOfMonth}
                      </button>
                      {overdue > 0 && (
                        <span
                          className="hidden sm:block h-1.5 w-1.5 rounded-full bg-destructive"
                          title={`${overdue} overdue`}
                        />
                      )}
                    </div>

                    {/* Phones: a dot per item; the list under the calendar has the details. */}
                    <div className="sm:hidden flex flex-wrap justify-center gap-0.5" aria-hidden="true">
                      {overdue > 0 && <span className="h-1.5 w-1.5 rounded-full bg-destructive" />}
                      {dayItems.slice(0, 4).map((item) => (
                        <span key={item.id} className={`h-1.5 w-1.5 rounded-full ${dotClass(item)}`} />
                      ))}
                    </div>

                    <div className="hidden sm:block space-y-0.5">
                      {shown.map((item) => (
                        <DayChip
                          key={item.id}
                          label={item.title}
                          time={
                            item.when.time
                              ? formatTime(item.when.time).replace(":00", "")
                              : ""
                          }
                          done={isDone(item)}
                          onToggle={
                            item.when.mode === "due"
                              ? () => toggleDone(item)
                              : undefined
                          }
                          onSelect={() => pickDay(day.key)}
                          className={chipClass(item)}
                        />
                      ))}
                      {extra > 0 && (
                        <div className="text-[11px] text-muted-foreground px-1">
                          +{extra} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            <div className="flex rounded overflow-hidden border border-border">
              {SOURCES.map((source) => (
                <button
                  key={source.id}
                  onClick={() =>
                    setSources((current) =>
                      current.includes(source.id)
                        ? current.filter((id) => id !== source.id)
                        : [...current, source.id]
                    )
                  }
                  aria-pressed={sources.includes(source.id)}
                  className={`px-2.5 py-1 text-xs transition-colors ${
                    sources.includes(source.id)
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  {source.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 ml-auto">
            {gcal.connected && (
              <button
                onClick={gcal.needsAuth ? gcal.connectGoogle : gcal.syncNow}
                disabled={gcal.status === "syncing"}
                title={
                  gcal.needsAuth
                    ? "Reconnect Google Calendar"
                    : `Sync with ${gcal.config.calendarName || "Google Calendar"}`
                }
                aria-label="Sync with Google Calendar"
                className={`p-1.5 rounded transition-colors ${
                  gcal.status === "error"
                    ? "text-destructive hover:bg-muted/60"
                    : "text-muted-foreground hover:bg-muted/60"
                }`}
              >
                <svg
                  className={`w-4 h-4 ${
                    gcal.status === "syncing" ? "animate-spin" : ""
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
              </button>
            )}
            <div className="flex rounded overflow-hidden border border-border">
              {["month", "week"].map((view) => (
                <button
                  key={view}
                  onClick={() => setPref("calendarView", view)}
                  aria-pressed={prefs.calendarView === view}
                  className={`px-2.5 py-1 text-xs transition-colors ${
                    prefs.calendarView === view
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  {view}
                </button>
              ))}
            </div>
            </div>
        </div>
      </div>

      {!isLoading && selected && (
        <div className="bg-card shadow rounded-md p-4 sm:p-6 transition-colors duration-200">
          <div className="flex items-baseline justify-between pb-4">
            <h3 className="text-sm font-medium text-foreground">
              {selected === today ? "Today" : longDayLabel(selected)}
            </h3>
            {selectedItems.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {selectedItems.length} item
                {selectedItems.length === 1 ? "" : "s"}
              </span>
            )}
          </div>

          <QuickAdd
            spaces={activeSpaces}
            onSubmit={addItem}
            memory={memory}
            onLearn={learn}
            defaultDate={selected}
            placeholder={`Add to ${
              selected === today ? "today" : longDayLabel(selected)
            }`}
          />

          {outsideGoogleWindow && (
            <p className="text-xs text-muted-foreground mt-3">
              Google Calendar is only read from {PULL_BEHIND_DAYS} days back to{" "}
              {PULL_AHEAD_DAYS} days ahead, so its events are not shown for this
              day.
            </p>
          )}

          {selectedItems.length === 0 && (
            <p className="text-sm text-muted-foreground py-8 mt-4 text-center bg-muted/40 rounded-md border border-dashed border-border">
              nothing on this day.
            </p>
          )}

          {editableItems.length > 0 && (
            <div className={prefs.table ? "mt-6" : "mt-2"}>
              <WorkList
                groups={dayGroups}
                spaces={activeSpaces}
                spaceById={spaceById}
                prefs={prefs}
                isDone={isDone}
                onToggleDone={toggleDone}
                onPatch={patch}
                onRename={rename}
                onDelete={deleteItem}
                expandedId={expandedId}
                onExpand={setExpandedId}
              />
            </div>
          )}

          {/* Google's events, listed apart because nothing here can edit them. */}
          {googleForDay.length > 0 && (
            <div className="mt-4 pt-3 border-t border-border">
              <p className="text-xs text-muted-foreground mb-2">
                From {gcal.config.calendarName || "Google Calendar"}
              </p>
              <ul className="space-y-1">
                {googleForDay.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-baseline gap-3 text-sm text-muted-foreground"
                  >
                    <span className="tabular-nums text-xs w-[7.5rem] whitespace-nowrap flex-shrink-0">
                      {entry.when.time
                        ? `${formatTime(entry.when.time)}${
                            entry.when.endTime
                              ? `–${formatTime(entry.when.endTime)}`
                              : ""
                          }`
                        : "all day"}
                    </span>
                    <span className="truncate">{entry.title}</span>
                    {entry.location && (
                      <span className="text-xs truncate">@ <LinkedText text={entry.location} /></span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CalendarView;
