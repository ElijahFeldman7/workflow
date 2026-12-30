import React, { useState } from "react";
import { bucketLabel, dayAmounts, daysWithEntries, eventStats, heatmapWeeks, weekStreak } from "../../lib/logStats";
import { fromDateKey } from "../../constants/work";
import { Sheet, WeeklyPicker } from "./Sheets";

const LEVELS = ["bg-muted", "bg-primary/25", "bg-primary/45", "bg-primary/70", "bg-primary"];

// Six months of days, a column per week, darker for more.
export const Heatmap = ({ trackers, setsById, weeks = 26, label = "Last 6 months" }) => {
  const columns = heatmapWeeks(dayAmounts(trackers, setsById), weeks);
  const months = columns.map((column, index) => {
    const first = fromDateKey(column[0].key);
    const previous = index ? fromDateKey(columns[index - 1][0].key) : null;
    return !previous || previous.getMonth() !== first.getMonth()
      ? first.toLocaleDateString("en-US", { month: "short" })
      : "";
  });
  const grid = { display: "grid", gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`, gap: "3px" };
  return (
    <figure aria-label={label} className="w-full">
      <div style={grid} className="text-[10px] text-muted-foreground h-3 mb-1">
        {months.map((month, index) => (
          <span key={index} className="whitespace-nowrap overflow-visible">{month}</span>
        ))}
      </div>
      <div style={grid}>
        {columns.map((column, index) => (
          <div key={index} className="flex flex-col gap-[3px]">
            {column.map((day) => (
              <span
                key={day.key}
                title={day.level >= 0 ? `${day.key}${day.amount ? `: ${Math.round(day.amount * 10) / 10}` : ""}` : ""}
                className={`block w-full aspect-square max-w-[14px] rounded-[3px] ${day.level < 0 ? "bg-transparent" : LEVELS[day.level]}`}
              />
            ))}
          </div>
        ))}
      </div>
    </figure>
  );
};

// "●●○○○○○ 2/3 this week · 🔥 6 wk"
export const StreakLine = ({ trackers, setsById, goal, compact = false }) => {
  if (!goal) return null;
  const s = weekStreak(daysWithEntries(trackers, setsById), goal);
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground" aria-label={`${s.current} of ${goal} days this week, ${s.streak} week streak`}>
      {!compact && (
        <span className="inline-flex gap-0.5" aria-hidden="true">
          {s.weekDays.map((day) => (
            <span
              key={day.key}
              className={`h-1.5 w-1.5 rounded-full ${day.done ? "bg-primary" : day.future ? "bg-muted" : "bg-muted-foreground/30"}`}
            />
          ))}
        </span>
      )}
      <span className={`tabular-nums ${s.metNow ? "text-primary font-medium" : ""}`}>
        {s.current}/{goal}
        {compact ? "" : " this week"}
      </span>
      {s.streak > 0 && <span className="tabular-nums text-foreground">🔥 {s.streak}</span>}
    </span>
  );
};

export const GroupSheet = ({ name, trackers, setsById, weekly, onWeekly, onClose }) => {
  const streak = weekly ? weekStreak(daysWithEntries(trackers, setsById), weekly) : null;
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="space-y-5">
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">Weekly goal: days with anything from {name.toLowerCase()} logged</p>
          <WeeklyPicker value={weekly} onChange={onWeekly} />
          {streak && (
            <p className="mt-2 text-sm text-foreground">
              🔥 {streak.streak} week{streak.streak === 1 ? "" : "s"} · best {streak.best} · {streak.current}/{weekly} this week
            </p>
          )}
        </div>
        <Heatmap trackers={trackers} setsById={setsById} />
      </div>
    </Sheet>
  );
};

// For things logged without a "better" (headaches): how often and when.
export const EventStats = ({ exercise, sets }) => {
  const stats = eventStats(exercise, sets);
  if (!stats) return null;
  const max = Math.max(...stats.buckets, 1);
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-lg bg-muted px-2.5 py-1.5">
          <span className="text-muted-foreground">last</span>{" "}
          <span className="font-semibold text-foreground">
            {stats.sinceLast === 0 ? "today" : `${stats.sinceLast} day${stats.sinceLast === 1 ? "" : "s"} ago`}
          </span>
        </span>
        <span className="rounded-lg bg-muted px-2.5 py-1.5">
          <span className="text-muted-foreground">this month</span>{" "}
          <span className="font-semibold text-foreground tabular-nums">{stats.thisMonth}</span>
          <span className="text-muted-foreground"> (last {stats.prevMonth})</span>
        </span>
        {stats.average !== null && (
          <span className="rounded-lg bg-muted px-2.5 py-1.5">
            <span className="text-muted-foreground">avg</span>{" "}
            <span className="font-semibold text-foreground tabular-nums">{Math.round(stats.average * 10) / 10}</span>
          </span>
        )}
      </div>
      {stats.total >= 3 && (
        <div>
          <p className="text-xs text-muted-foreground mb-1">
            Time of day · most often {bucketLabel(stats.peak)}
          </p>
          <div className="flex items-end gap-1 h-12" aria-hidden="true">
            {stats.buckets.map((count, index) => (
              <div key={index} className="flex-1 flex flex-col items-center gap-0.5">
                <div
                  className={`w-full rounded-sm ${index === stats.peak ? "bg-primary" : "bg-primary/40"}`}
                  style={{ height: `${Math.max(4, (count / max) * 40)}px` }}
                />
              </div>
            ))}
          </div>
          <div className="flex text-[10px] text-muted-foreground">
            {["12a", "3a", "6a", "9a", "12p", "3p", "6p", "9p"].map((label) => (
              <span key={label} className="flex-1 text-center">{label}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const useGroupSheet = () => useState(null);
