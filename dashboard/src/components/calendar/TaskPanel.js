import React, { useState } from "react";
import { DoneBox } from "../InlineFields";
import { dueLabel, shortDay } from "../planner/shared";

// Planning, beside the calendar: everything you could do, the list for the
// day, and (by dragging onto the grid, or "Time it") when you'll do it.

const Clock = () => (
  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" strokeWidth={2} />
    <path strokeLinecap="round" strokeWidth={2} d="M12 7.5V12l3 2" />
  </svg>
);

const Row = ({ entry, done, onToggle, onDragStart, children }) => (
  <li
    data-task={entry.id}
    // Held and dragged onto the calendar, so not a swipe that closes the sheet.
    data-no-drag={onDragStart ? "" : undefined}
    onPointerDown={onDragStart ? (event) => onDragStart(entry, event) : undefined}
    className={`group flex select-none items-center gap-2 rounded-lg px-2 py-1.5 [-webkit-touch-callout:none] hover:bg-muted/60 ${onDragStart ? "cursor-grab" : ""}`}
  >
    <DoneBox done={done} onToggle={() => onToggle(entry)} label={`Mark ${entry.title} as done`} />
    <div className="min-w-0 flex-1">
      <p className={`truncate text-sm ${done ? "text-muted-foreground line-through" : "text-foreground"}`}>{entry.title}</p>
      {entry.when?.date && entry.when.mode !== "event" && <p className="text-[11px] text-muted-foreground">{dueLabel(entry)}</p>}
    </div>
    {children}
  </li>
);

const iconButton = "flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-90";

const TaskPanel = ({ dayKey, today, list, timedCount, groups, leftover, planner, onTimeIt, onDragStart }) => {
  const [text, setText] = useState("");
  const [showAll, setShowAll] = useState(true);
  const { isDone, toggleDone, plan, unplan } = planner;
  const dayName = dayKey === today ? "Today" : shortDay(dayKey, today);
  const open = list.filter((entry) => !isDone(entry));
  const finished = list.filter((entry) => isDone(entry));

  const add = (event) => {
    event.preventDefault();
    const title = text.trim();
    if (!title) return;
    planner.addTodo({ title, mode: "due", date: "", time: "" }, dayKey);
    setText("");
  };

  return (
    <div data-task-panel className="space-y-5">
      {leftover.length > 0 && dayKey === today && (
        <div className="rounded-xl bg-muted/50 p-3 text-sm">
          <p className="text-foreground">{leftover.length} unfinished from earlier</p>
          <div className="mt-1.5 flex gap-4 text-xs font-medium">
            <button onClick={() => leftover.forEach((entry) => plan(entry, { date: today, time: "" }))} className="text-primary">
              Move to today
            </button>
            <button onClick={() => leftover.forEach((entry) => unplan(entry))} className="text-muted-foreground">
              Back to all tasks
            </button>
          </div>
        </div>
      )}

      <section aria-label={`${dayName}'s list`}>
        <div className="mb-1 flex items-baseline justify-between px-2">
          <h3 className="text-base font-semibold text-foreground">{dayName}</h3>
          <span className="text-xs text-muted-foreground">
            {open.length ? `${open.length} to time` : "all timed"}
            {timedCount ? ` · ${timedCount} on the calendar` : ""}
          </span>
        </div>
        <form onSubmit={add} className="px-2">
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Add a to-do"
            aria-label={`Add a to-do for ${dayName}`}
            enterKeyHint="done"
            className="w-full rounded-lg bg-muted/50 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:bg-muted focus:outline-none"
          />
        </form>
        <ul className="mt-1">
          {open.map((entry) => (
            <Row key={entry.id} entry={entry} done={false} onToggle={toggleDone} onDragStart={onDragStart}>
              <button onClick={() => onTimeIt(entry)} aria-label={`Time ${entry.title}`} title="Time it" className={iconButton}>
                <Clock />
              </button>
              <button onClick={() => unplan(entry)} aria-label={`Take ${entry.title} off ${dayName}`} title="Off this day" className={`${iconButton} text-lg leading-none`}>
                ×
              </button>
            </Row>
          ))}
          {finished.map((entry) => (
            <Row key={entry.id} entry={entry} done onToggle={toggleDone} />
          ))}
        </ul>
        {list.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Nothing yet. Add one, or pick from below.</p>}
      </section>

      <section aria-label="All tasks">
        <button onClick={() => setShowAll(!showAll)} aria-expanded={showAll} className="mb-1 flex w-full items-baseline justify-between px-2 text-left">
          <h3 className="text-base font-semibold text-foreground">All tasks</h3>
          <span className="text-xs text-muted-foreground">{showAll ? "hide" : "show"}</span>
        </button>
        {showAll && (
          <div className="space-y-3">
            {groups.length === 0 && <p className="px-2 text-sm text-muted-foreground">Nothing left to plan.</p>}
            {groups.map((group) => (
              <div key={group.id}>
                <p className={`px-2 text-[11px] font-medium ${group.tone || "text-muted-foreground"}`}>{group.label}</p>
                <ul>
                  {group.items.map((entry) => (
                    <Row key={entry.id} entry={entry} done={false} onToggle={toggleDone} onDragStart={onDragStart}>
                      <button
                        onClick={() => plan(entry, { date: dayKey, time: "" })}
                        aria-label={`Add ${entry.title} to ${dayName}`}
                        title={`Add to ${dayName}`}
                        className={`${iconButton} text-lg leading-none`}
                      >
                        +
                      </button>
                    </Row>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default TaskPanel;
