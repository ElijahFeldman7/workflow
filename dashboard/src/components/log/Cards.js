import React, { useState } from "react";
import { daysWithEntries, goalProgress, weekStreak, weeklyCounts } from "../../lib/logStats";
import { dateKeyOf, formatSpan, formatValue, lastSet, openEntry } from "../../lib/log";
import { todayKey, fromDateKey } from "../../constants/work";
import { Sheet } from "./Sheets";

const ago = (key, today = todayKey()) => {
  const days = Math.round((fromDateKey(today) - fromDateKey(key)) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return fromDateKey(key).toLocaleDateString("en-US", { weekday: "short" });
  return `${days} days ago`;
};

// Days logged per week for the last 8 weeks, with the weekly target as a line.
export const WeekChart = ({ trackers, setsById, target }) => {
  const weeks = weeklyCounts(daysWithEntries(trackers, setsById), 8);
  const top = Math.max(7, target);
  return (
    <div className="relative h-10 flex items-end gap-1" aria-hidden="true">
      {target > 0 && (
        <div
          className="absolute inset-x-0 border-t border-dashed border-muted-foreground/40"
          style={{ bottom: `${(target / top) * 100}%` }}
        />
      )}
      {weeks.map((week) => (
        <div key={week.start} className="flex-1 h-full flex items-end">
          <div
            className={`w-full rounded-sm ${
              week.current ? "bg-primary/50" : target && week.count >= target ? "bg-primary" : "bg-muted-foreground/30"
            }`}
            style={{ height: `${Math.max(week.count ? 8 : 3, (week.count / top) * 100)}%` }}
          />
        </div>
      ))}
    </div>
  );
};

// "3 of 5 this week · 4 week streak" in plain text.
export const weeklyText = (trackers, setsById, target, showStreak = true) => {
  const s = weekStreak(daysWithEntries(trackers, setsById), target);
  const parts = [`${s.current} of ${target} this week`];
  if (showStreak && s.streak) parts.push(`${s.streak} week streak`);
  return { text: parts.join(" · "), met: s.metNow };
};

export const GoalLine = ({ goal, trackers, setsById, onOpen, showSubject = false }) => {
  const p = goalProgress(goal, trackers, setsById);
  const details = [p.from && !p.done ? `from ${p.from}` : null, p.next, p.pace].filter(Boolean);
  return (
    <button onClick={onOpen} className="block w-full text-left">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className={`min-w-0 truncate ${p.done ? "text-primary font-medium" : "text-foreground"}`}>
          {showSubject && <span className="text-muted-foreground">{p.subject} · </span>}
          {p.title}
        </span>
        <span className="flex-shrink-0 text-xs tabular-nums text-muted-foreground">{p.done ? "done" : p.now}</span>
      </div>
      <div className="mt-1 h-1 rounded-full bg-muted overflow-hidden">
        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(p.fraction * 100)}%` }} />
      </div>
      {details.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">{details.join(" · ")}</p>}
    </button>
  );
};

// One line about a single tracker: ongoing, today's total, or when it was last logged.
export const trackerStatus = (exercise, sets) => {
  const open = openEntry(exercise, sets);
  if (open) return { text: `Ongoing ${formatSpan(Date.now() - open.at)}`, alert: true };
  const last = lastSet(sets);
  if (!last) return { text: "Nothing logged yet" };
  const key = dateKeyOf(last.at);
  if (exercise.kind === "count" && key === todayKey()) {
    const today = sets.filter((set) => dateKeyOf(set.at) === key).reduce((sum, set) => sum + set.value, 0);
    return { text: `${formatValue(exercise, today)} today` };
  }
  const value = exercise.kind === "check" ? "" : ` · ${formatValue(exercise, last.value)}`;
  return { text: `Last ${ago(key)}${value}` };
};

// A tile: one activity (a tracker or a group), its status and its goals.
export const ActivityCard = ({ title, status, weekly, goals, trackers, setsById, onOpen, onOpenGoal, showStreaks }) => {
  const week = weekly ? weeklyText(trackers, setsById, weekly, showStreaks) : null;
  return (
    <div className="bg-card shadow rounded-2xl p-4 flex flex-col gap-3">
      <button onClick={onOpen} className="text-left flex items-start justify-between gap-3 -m-1 p-1 rounded-xl active:bg-muted/60">
        <span className="min-w-0">
          <span className="block text-lg font-semibold text-foreground truncate">{title}</span>
          <span className={`block text-sm ${status?.alert ? "text-destructive font-medium" : week?.met ? "text-primary" : "text-muted-foreground"}`}>
            {status?.alert ? status.text : week ? week.text : status?.text}
          </span>
        </span>
        <span className="flex-shrink-0 mt-1 rounded-full bg-primary px-3 py-1 text-sm font-medium text-primary-foreground">Log</span>
      </button>
      {weekly > 0 && showStreaks && <WeekChart trackers={trackers} setsById={setsById} target={weekly} />}
      {goals.length > 0 && (
        <div className="space-y-2.5 border-t border-border pt-3">
          {goals.map((goal) => (
            <GoalLine key={goal.id} goal={goal} trackers={trackers} setsById={setsById} onOpen={() => onOpenGoal(goal)} showSubject={trackers.length > 1} />
          ))}
        </div>
      )}
    </div>
  );
};

const field =
  "w-full rounded-lg border border-border bg-background text-foreground px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-ring";

// Log a workout that isn't one of your exercises: wrestling practice, a hike.
export const QuickWorkoutSheet = ({ group, recent, onSave, onClose }) => {
  const [what, setWhat] = useState(recent[0] || "");
  const [minutes, setMinutes] = useState(0);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const pill = (on) => `px-3 py-1.5 rounded-full text-sm ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;
  const mins = custom ? Number(custom) || 0 : minutes;

  return (
    <Sheet title={`Log a ${group.toLowerCase()}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!what.trim()) return;
          onSave({ what: what.trim(), minutes: mins, note: note.trim() });
        }}
      >
        <div>
          <input autoFocus value={what} onChange={(event) => setWhat(event.target.value)} placeholder="Wrestling practice, hike…" aria-label="What" className={field} />
          {recent.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {recent.map((name) => (
                <button key={name} type="button" onClick={() => setWhat(name)} className={pill(what === name)}>
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">How long (optional)</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {[30, 60, 90, 120].map((n) => (
              <button key={n} type="button" onClick={() => { setCustom(""); setMinutes(minutes === n ? 0 : n); }} className={pill(!custom && minutes === n)}>
                {n < 60 ? `${n}m` : `${n / 60}h`}
              </button>
            ))}
            <input
              value={custom}
              onChange={(event) => setCustom(event.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              placeholder="min"
              aria-label="Minutes"
              className="w-20 rounded-full border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Note (optional)" aria-label="Note" className={field} />
        <button type="submit" disabled={!what.trim()} className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40">
          Save
        </button>
      </form>
    </Sheet>
  );
};
