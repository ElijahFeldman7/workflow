import React, { useState } from "react";
import BottomSheet from "../BottomSheet";
import LinkedText from "../LinkedText";
import { minutesOf } from "../../lib/calendar";
import { LENGTH_CHOICES, rangeLabel, dayTitle, entryLength, kindOf, lengthLabel, timeOf, DAY_MINUTES } from "../../lib/timeGrid";
import { canWriteGoogle, createGoogleEvent, deleteGoogleEvent, isMovableGoogle, moveGoogleEvent, renameGoogleEvent } from "../../lib/googleWrite";

const chip = (on) =>
  `rounded-full px-3 py-1.5 text-sm transition active:scale-95 ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;

const KIND_TEXT = {
  google: "Google Calendar",
  event: "Event",
  block: "Block · time for a task",
};

const Lengths = ({ value, onChange, max }) => (
  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Length">
    {LENGTH_CHOICES.filter((m) => m <= max).map((m) => (
      <button key={m} type="button" onClick={() => onChange(m)} aria-pressed={value === m} className={chip(value === m)}>
        {lengthLabel(m)}
      </button>
    ))}
    {!LENGTH_CHOICES.includes(value) && <span className={chip(true)}>{lengthLabel(value)}</span>}
  </div>
);

const timeField =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-base tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring dark:[color-scheme:dark]";

// Any start and end, to the minute, beside the quick lengths.
const TimeRange = ({ start, end, onChange }) => {
  const set = (which, value) => {
    if (!value) return;
    const m = minutesOf(value);
    if (which === "start") onChange(m, Math.min(DAY_MINUTES, m + (end - start)));
    else onChange(start, m > start ? m : Math.min(DAY_MINUTES, start + 15));
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="block min-w-0">
        <span className="text-xs text-muted-foreground">Start</span>
        <input type="time" step={300} value={timeOf(start)} onChange={(e) => set("start", e.target.value)} aria-label="Start time" className={`${timeField} mt-1`} />
      </label>
      <label className="block min-w-0">
        <span className="text-xs text-muted-foreground">End</span>
        <input type="time" step={300} value={timeOf(end)} onChange={(e) => set("end", e.target.value)} aria-label="End time" className={`${timeField} mt-1`} />
      </label>
    </div>
  );
};

// Adding something at a time: a name, how long, and whether it's an event
// (goes to Google when that's connected) or a block only this app shows.
export const NewSheet = ({ draft, planner, user, onClose }) => {
  const [title, setTitle] = useState("");
  const [length, setLength] = useState(draft.end - draft.start);
  const [start, setStart] = useState(draft.start);
  const [kind, setKind] = useState("block");
  const end = Math.min(DAY_MINUTES, start + length);
  const googleOn = canWriteGoogle();

  const submit = (event) => {
    event.preventDefault();
    const name = title.trim();
    if (!name) return;
    if (kind === "event" && googleOn) createGoogleEvent(user.uid, { title: name, dateKey: draft.dateKey, start, end });
    else if (kind === "event") planner.addTodo({ title: name, mode: "event", date: draft.dateKey, time: timeOf(start), endTime: timeOf(end) }, draft.dateKey);
    else planner.addTodo({ title: name, mode: "due", date: "", time: timeOf(start) }, draft.dateKey, end - start);
    onClose();
  };

  return (
    <BottomSheet onClose={onClose} label="New">
      <form onSubmit={submit} className="space-y-4 px-5 sm:pt-5">
        <input
          autoFocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={kind === "block" ? "USACO, SciOly, reading…" : "Dentist, practice…"}
          aria-label="Title"
          enterKeyHint="done"
          className="w-full bg-transparent text-xl font-semibold text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
        />
        <p className="text-sm text-muted-foreground">
          {dayTitle(draft.dateKey)} · {rangeLabel(start, end)}
        </p>
        <Lengths value={length} onChange={setLength} max={DAY_MINUTES - start} />
        <TimeRange
          start={start}
          end={end}
          onChange={(a, b) => {
            setStart(a);
            setLength(b - a);
          }}
        />
        <div className="flex rounded-lg bg-muted p-0.5 text-sm" role="group" aria-label="Kind">
          {[
            ["block", "Block", "time for a task"],
            ["event", "Event", googleOn ? "on Google" : "plans, appointments"],
          ].map(([id, label, note]) => (
            <button
              key={id}
              type="button"
              onClick={() => setKind(id)}
              aria-pressed={kind === id}
              className={`flex-1 rounded-md px-3 py-1.5 transition ${kind === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
            >
              {label} <span className="text-xs text-muted-foreground">· {note}</span>
            </button>
          ))}
        </div>
        <button type="submit" disabled={!title.trim()} className="h-11 w-full rounded-lg bg-primary font-medium text-primary-foreground transition active:scale-[0.98] disabled:opacity-40">
          Add
        </button>
      </form>
    </BottomSheet>
  );
};

// One thing on the calendar: when it is, how long, and what you can do with it.
export const EntrySheet = ({ entry, planner, user, onClose }) => {
  const kind = kindOf(entry);
  const google = kind === "google";
  const editable = !google || isMovableGoogle(entry);
  const timed = kind === "block" ? Boolean(entry.plan?.time) : Boolean(entry.when?.time);
  const start = timed ? minutesOf(kind === "block" ? entry.plan.time : entry.when.time) : 0;
  const length = timed ? entryLength(entry) : 0;
  const dateKey = kind === "block" ? entry.plan?.date : entry.when?.date;
  const [title, setTitle] = useState(entry.title);
  const done = kind === "block" && planner.isDone(entry);

  const setTimes = (from, to) => {
    if (kind === "block") planner.plan(entry, { time: timeOf(from), minutes: to - from });
    else if (kind === "event") planner.patch(entry, { when: { ...entry.when, time: timeOf(from), endTime: timeOf(to) } });
    else moveGoogleEvent(user.uid, entry, dateKey, from, to);
  };

  const setLength = (minutes) => {
    const end = Math.min(DAY_MINUTES, start + minutes);
    if (kind === "block") planner.plan(entry, { minutes: end - start });
    else if (kind === "event") planner.patch(entry, { when: { ...entry.when, endTime: timeOf(end) } });
    else moveGoogleEvent(user.uid, entry, dateKey, start, end);
  };

  const rename = () => {
    const name = title.trim();
    if (!name || name === entry.title) return;
    if (google) renameGoogleEvent(user.uid, entry, name);
    else planner.patch(entry, { title: name });
  };

  return (
    <BottomSheet onClose={onClose} label={entry.title}>
      <div className="space-y-4 px-5 sm:pt-5">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{KIND_TEXT[kind]}</p>
          {editable ? (
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={rename}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
              aria-label="Title"
              className={`mt-0.5 w-full bg-transparent text-xl font-semibold text-foreground focus:outline-none ${done ? "line-through opacity-60" : ""}`}
            />
          ) : (
            <h3 className="mt-0.5 text-xl font-semibold text-foreground">{entry.title}</h3>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            {dateKey ? dayTitle(dateKey) : ""}
            {timed ? ` · ${rangeLabel(start, start + length)}` : " · all day"}
          </p>
        </div>

        {timed && editable && <Lengths value={length} onChange={setLength} max={DAY_MINUTES - start} />}
        {timed && editable && <TimeRange start={start} end={start + length} onChange={setTimes} />}

        {entry.location && (
          <p className="text-sm text-foreground">
            <LinkedText text={entry.location} />
          </p>
        )}
        {entry.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{entry.notes}</p>}
        {google && !editable && <p className="text-sm text-muted-foreground">From Google Calendar. Change it there.</p>}

        <div className="flex items-center gap-2 border-t border-border pt-3">
          {kind === "block" && (
            <button
              onClick={() => {
                planner.toggleDone(entry);
                onClose();
              }}
              className="h-10 flex-1 rounded-lg bg-primary text-sm font-medium text-primary-foreground transition active:scale-[0.98]"
            >
              {done ? "Not done" : "Done"}
            </button>
          )}
          {kind === "block" && (
            <button
              onClick={() => {
                planner.plan(entry, { time: "" });
                onClose();
              }}
              className="h-10 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted"
            >
              Back to list
            </button>
          )}
          {(kind === "event" || (google && editable)) && (
            <button
              onClick={() => {
                if (google) deleteGoogleEvent(user.uid, entry);
                else planner.deleteEntry(entry);
                onClose();
              }}
              className="ml-auto h-10 rounded-lg px-3 text-sm text-destructive hover:bg-destructive/10"
            >
              Delete
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
