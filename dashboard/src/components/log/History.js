import React from "react";
import {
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
} from "../../lib/log";
import { todayKey } from "../../constants/work";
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

const History = ({ exercise, sets, onEditSet }) => {
  const today = todayKey();
  const run = isRun(exercise);
  const days = groupByDay(exercise, sets).filter((day) => day.date !== today);
  const noteField = exercise.fields.find((field) => field.type === "note");

  return (
    <div>
      {sets.length > 0 && (
        <div className="mb-4">
          <Heatmap trackers={[exercise]} setsById={{ [exercise.id]: sets }} />
        </div>
      )}
      {!hasBests(exercise) && <EventStats exercise={exercise} sets={sets} />}
      {run && <RunBests exercise={exercise} sets={sets} />}
      {days.length > 0 && <Sparkline exercise={exercise} sets={sets} />}
      {days.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {days.slice(0, 30).map((day) => (
            <li key={day.date} className="flex items-baseline gap-3 py-2 text-sm">
              <span className="w-24 flex-shrink-0 text-muted-foreground">{shortDay(day.date, today)}</span>
              <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                <span className="flex flex-wrap gap-x-2 tabular-nums text-foreground">
                  {day.sets.map((set) => {
                    const extra = describeExtras(exercise, set);
                    return (
                      <button
                        key={set.id}
                        onClick={() => onEditSet(set)}
                        className={`rounded px-0.5 text-left hover:bg-muted ${
                          !run && day.best !== null && set.value === day.best ? "font-semibold" : ""
                        }`}
                      >
                        {exercise.kind === "check" ? "✓" : formatValue(exercise, set.value)}
                        {extra && <span className="ml-1 text-xs text-muted-foreground">{extra}</span>}
                        {set.end && <span className="ml-1 text-xs text-muted-foreground">· {formatSpan(set.end - set.at)}</span>}
                      </button>
                    );
                  })}
                </span>
                {noteField &&
                  day.sets
                    .filter((set) => set.x?.[noteField.id])
                    .map((set) => (
                      <span key={`note-${set.id}`} className="text-xs italic text-muted-foreground">
                        “{set.x[noteField.id]}”
                      </span>
                    ))}
              </span>
              {exercise.kind === "count" && day.sets.length > 1 && (
                <span className="flex-shrink-0 text-xs text-muted-foreground tabular-nums">{day.total}</span>
              )}
              {run && day.total > 0 && day.sets.length > 1 && (
                <span className="flex-shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatDistance(day.total, distanceField(exercise).unit)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default History;
