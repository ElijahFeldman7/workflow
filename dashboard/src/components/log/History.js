import React, { useState } from "react";
import { InlineText } from "../InlineFields";
import { IconButton, PencilIcon, TrashIcon } from "../Icons";
import {
  activeFields,
  chartPoints,
  describeExtras,
  distanceField,
  formatDistance,
  formatDuration,
  formatSpan,
  formatValue,
  groupByDay,
  hasBests,
  isRun,
  longestRun,
  runBests,
  secondsFromDigits,
} from "../../lib/log";
import { todayKey } from "../../constants/work";
import { parseNew, parseWhen } from "../../lib/parseWhen";
import { shortDay } from "../planner/shared";
import { EventStats, Heatmap } from "./Stats";

const W = 320;
const H = 72;

// Best per day as a line, scaled so "better" is always up.
export const Sparkline = ({ exercise, sets }) => {
  const points = chartPoints(exercise, sets);
  if (points.length < 2) return null;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const flip = exercise.better === "less";
  const xy = points.map((point, index) => {
    const x = (index / (points.length - 1)) * (W - 8) + 4;
    const t = (point.value - min) / span;
    const y = 4 + (flip ? t : 1 - t) * (H - 8);
    return [x, y];
  });
  const path = xy.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lastX, lastY] = xy[xy.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-16 text-primary"
      role="img"
      aria-label={`${isRun(exercise) ? "Best pace" : "Best"} per day over the last ${points.length} days logged`}
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastX} cy={lastY} r="3.5" fill="currentColor" />
    </svg>
  );
};

const RunBests = ({ exercise, sets }) => {
  const unit = distanceField(exercise).unit;
  const bests = runBests(exercise, sets);
  if (!bests.length) return null;
  const longest = longestRun(exercise, sets);
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {bests.map((entry) => (
        <span key={entry.distance} className="rounded-lg bg-muted px-2.5 py-1.5 text-sm">
          <span className="text-muted-foreground">{formatDistance(entry.distance, unit)}</span>{" "}
          <span className="font-semibold tabular-nums text-foreground">{formatDuration(entry.time)}</span>
        </span>
      ))}
      <span className="rounded-lg bg-muted px-2.5 py-1.5 text-sm">
        <span className="text-muted-foreground">longest</span>{" "}
        <span className="font-semibold tabular-nums text-foreground">{formatDistance(longest, unit)}</span>
      </span>
    </div>
  );
};

const History = ({ exercise, sets, onEditSet, onChangeSet, onDeleteSet, onAdd }) => {
  const [text, setText] = useState("");
  const [unread, setUnread] = useState(false);
  const today = todayKey();
  const run = isRun(exercise);
  const [showAll, setShowAll] = useState(false);
  const days = groupByDay(exercise, sets);
  const noteField = exercise.fields.find((field) => field.type === "note");

  // The day is typed ("yesterday", "dec 28 5pm"); unreadable text changes nothing.
  const move = (set, text) => {
    const at = parseWhen(text, set.at);
    if (at !== null && at !== set.at) onChangeSet(set, set.value, at);
  };
  const add = (event) => {
    event.preventDefault?.();
    const entry = parseNew(exercise, text);
    setUnread(!entry && Boolean(text.trim()));
    if (!entry) return;
    setText("");
    onAdd(entry);
  };
  const retype = (set, text) => {
    const value = exercise.kind === "time" ? secondsFromDigits(text) : Math.round((Number(text) || 0) * 100) / 100;
    if (value > 0 && (exercise.kind !== "scale" || value <= 10)) onChangeSet(set, value, set.at);
  };

  return (
    <div>
      {sets.length > 0 && (
        <div className="mb-4">
          <Heatmap trackers={[exercise]} setsById={{ [exercise.id]: sets }} />
        </div>
      )}
      <form onSubmit={add} className="mb-4">
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setUnread(false);
          }}
          onBlur={add} // tapping away saves it too, like the fields below
          enterKeyHint="done"
          autoComplete="off"
          aria-label="Add an entry"
          aria-invalid={unread}
          placeholder={exercise.kind === "check" ? "yesterday" : exercise.kind === "time" ? "7:52 yesterday" : exercise.kind === "scale" ? "6 yesterday" : "20 yesterday"}
          className={`w-full border-b bg-transparent px-2 py-2 text-base text-foreground focus:outline-none ${
            unread ? "border-destructive" : "border-border focus:border-primary"
          }`}
        />
      </form>
      {days.length > 0 && (
        <div className="mb-4">
          <h4 className="text-xs font-semibold text-muted-foreground">Recent</h4>
          <ul className="divide-y divide-border">
            {days.slice(0, showAll ? 30 : 5).map((day) => (
              <li key={day.date} className="py-1">
                {day.sets.map((set, index) => {
                  const extra = describeExtras(exercise, set);
                  const note = noteField && set.x?.[noteField.id];
                  const raw = exercise.kind === "time" ? formatDuration(set.value) : String(set.value);
                  const label = `${formatValue(exercise, set.value)} on ${shortDay(day.date, today)}`;
                  // Counts and 1-10s can be nudged without typing.
                  const steps = exercise.kind === "count" || exercise.kind === "scale";
                  const nudge = (by) => (
                    <button
                      onClick={() => onChangeSet(set, set.value + by, set.at)}
                      disabled={set.value + by <= 0 || (exercise.kind === "scale" && set.value + by > 10)}
                      aria-label={`${by > 0 ? "Plus" : "Minus"} one: ${label}`}
                      className="h-9 w-8 flex-shrink-0 rounded-full text-lg text-muted-foreground hover:bg-muted active:bg-muted disabled:opacity-30"
                    >
                      {by > 0 ? "+" : "−"}
                    </button>
                  );
                  return (
                    <div key={set.id} className="py-1 text-sm">
                      <div className="flex items-center gap-1">
                        <span className="w-24 flex-shrink-0">
                          <InlineText
                            key={set.at}
                            value={shortDay(day.date, today)}
                            onChange={(text) => move(set, text)}
                            label={`Date for ${label}`}
                            className="!bg-transparent text-base sm:text-sm text-muted-foreground"
                          />
                        </span>
                        <span className="min-w-0 flex-1 flex items-center justify-center gap-1">
                          {steps && nudge(-1)}
                          <span className="w-16 flex-shrink-0 text-center tabular-nums">
                            {exercise.kind === "check" ? (
                              "✓"
                            ) : (
                              <InlineText
                                key={raw}
                                value={raw}
                                onChange={(text) => retype(set, text)}
                                label={`Value for ${label}`}
                                className={`!mx-0 !px-0 !bg-transparent text-center text-base text-foreground ${!run && day.best !== null && set.value === day.best ? "font-semibold" : ""}`}
                              />
                            )}
                          </span>
                          {steps && nudge(1)}
                        </span>
                        <span className="w-24 flex flex-shrink-0 items-center justify-end">
                          {activeFields(exercise).length > 0 && (
                            <IconButton label={`Edit details of ${label}`} onClick={() => onEditSet(set)}>
                              <PencilIcon />
                            </IconButton>
                          )}
                          <IconButton label={`Delete ${label}`} onClick={() => onDeleteSet(set)}>
                            <TrashIcon />
                          </IconButton>
                        </span>
                      </div>
                      {(extra || note || set.end) && (
                        <p className="text-center text-xs text-muted-foreground">
                          {extra}
                          {set.end && <span className="ml-1">({formatSpan(set.end - set.at)})</span>}
                          {note && <span className="ml-1 italic">“{note}”</span>}
                        </p>
                      )}
                    </div>
                  );
                })}
              </li>
            ))}
        </ul>
          {!showAll && days.length > 5 && (
            <button onClick={() => setShowAll(true)} className="w-full py-2 text-sm font-medium text-primary">
              Show more
            </button>
          )}
        </div>
      )}
      {!hasBests(exercise) && <EventStats exercise={exercise} sets={sets} />}
      {run && <RunBests exercise={exercise} sets={sets} />}
      {days.length > 0 && <Sparkline exercise={exercise} sets={sets} />}
    </div>
  );
};

export default History;
