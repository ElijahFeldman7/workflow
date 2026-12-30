import React, { useState } from "react";
import { daysWithEntries, goalProgress, weekStreak } from "../../lib/logStats";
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

// A progress ring with something in the middle.
export const Ring = ({ fraction, size = 56, stroke = 6, className = "text-primary", children }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction || 0));
  return (
    <span className="relative inline-flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        {f > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * f} ${c}`}
            className={`stroke-current ${className} transition-all duration-500`}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </span>
  );
};

const Flame = ({ className = "w-3.5 h-3.5" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2c.6 3.1-1 5-2.6 6.8C7.8 10.6 6 12.5 6 15.5 6 19 8.7 22 12 22s6-2.8 6-6.3c0-2.6-1.3-4.4-2.6-5.8-.3 1.6-1.1 2.7-2.2 3.2.4-2.9-.2-6.6-1.2-11.1z" />
  </svg>
);

// A flame and the number of weeks in a row the weekly target was hit.
// Nothing until there is a streak.
export const StreakPill = ({ trackers, setsById, goal, showStreak = true }) => {
  const s = weekStreak(daysWithEntries(trackers, setsById), goal);
  if (!showStreak || !s.streak) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-1 text-xs font-medium tabular-nums text-orange-500" aria-label={`${s.streak} week streak`}>
      <Flame />
      {s.streak} week{s.streak === 1 ? "" : "s"}
    </span>
  );
};

export const weeklyText = (trackers, setsById, target) => {
  const s = weekStreak(daysWithEntries(trackers, setsById), target);
  return { current: s.current, met: s.metNow, streak: s.streak, best: s.best };
};

// This week, Monday to Sunday: a bar per day for how much was logged.
export const DayBars = ({ trackers, setsById }) => {
  const s = weekStreak(daysWithEntries(trackers, setsById), 1);
  const counts = s.weekDays.map((day) =>
    trackers.reduce((sum, t) => sum + (setsById[t.id] || []).filter((set) => dateKeyOf(set.at) === day.key).length, 0)
  );
  const max = Math.max(1, ...counts);
  const today = todayKey();
  return (
    <div className="flex items-end gap-2 h-24" aria-hidden="true">
      {s.weekDays.map((day, i) => (
        <div key={day.key} className="flex-1 h-full flex flex-col items-center justify-end gap-1.5">
          <div
            className={`w-full max-w-[2.25rem] rounded-md ${counts[i] ? "bg-primary" : "bg-muted"} transition-all duration-500`}
            style={{ height: counts[i] ? `${Math.max(14, (counts[i] / max) * 72)}px` : "6px" }}
          />
          <span className={`text-xs ${day.key === today ? "text-foreground font-semibold" : day.future ? "text-muted-foreground/40" : "text-muted-foreground"}`}>
            {"MTWTFSS"[i]}
          </span>
        </div>
      ))}
    </div>
  );
};

// A goal as a small chip with a mini ring; the numbers are a tap away.
export const GoalChip = ({ goal, trackers, setsById, onOpen }) => {
  const p = goalProgress(goal, trackers, setsById);
  return (
    <button onClick={onOpen} className="inline-flex items-center gap-2 rounded-full bg-muted pl-1 pr-3 py-1 text-sm text-foreground active:scale-95 transition">
      <Ring fraction={p.fraction} size={24} stroke={3.5} className={p.done ? "text-orange-500" : "text-primary"} />
      <span className="truncate">{p.short}</span>
    </button>
  );
};

// A goal as a roomy row on an activity's page.
export const GoalRow = ({ goal, trackers, setsById, onOpen }) => {
  const p = goalProgress(goal, trackers, setsById);
  return (
    <button onClick={onOpen} className="w-full flex items-center gap-4 py-2 text-left">
      <Ring fraction={p.fraction} size={52} stroke={5} className={p.done ? "text-orange-500" : "text-primary"}>
        <span className="text-xs font-semibold tabular-nums text-foreground">{Math.round(p.fraction * 100)}%</span>
      </Ring>
      <span className="min-w-0">
        <span className="block text-base font-medium text-foreground truncate">{p.subject} · {p.target}</span>
        <span className="block text-sm text-muted-foreground">{p.done ? "Done" : p.now}</span>
      </span>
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

// A tile: one activity (a tracker or a group). Name, one line, a ring for the
// week, and its goals as chips. Tap anywhere to log.
export const ActivityCard = ({ title, status, weekly, goals, trackers, setsById, onOpen, onOpenGoal, showStreaks }) => {
  const week = weekly ? weekStreak(daysWithEntries(trackers, setsById), weekly) : null;
  return (
    <div className="bg-card shadow rounded-3xl p-5 flex flex-col gap-4">
      <button onClick={onOpen} className="text-left flex items-center justify-between gap-4 rounded-2xl active:scale-[0.99] transition">
        <span className="min-w-0">
          <span className="block text-xl font-semibold text-foreground truncate">{title}</span>
          <span className={`mt-0.5 block text-sm ${status?.alert ? "text-destructive font-medium" : "text-muted-foreground"}`}>{status?.text}</span>
          {week && week.streak > 0 && showStreaks && (
            <span className="mt-2 block">
              <StreakPill trackers={trackers} setsById={setsById} goal={weekly} showStreak={showStreaks} />
            </span>
          )}
        </span>
        {week ? (
          <Ring fraction={week.current / weekly} size={64} stroke={7} className={week.metNow ? "text-orange-500" : "text-primary"}>
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {week.current}/{weekly}
            </span>
          </Ring>
        ) : (
          <span className="flex-shrink-0 h-12 w-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl leading-none">+</span>
        )}
      </button>
      {goals.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {goals.map((goal) => (
            <GoalChip key={goal.id} goal={goal} trackers={trackers} setsById={setsById} onOpen={() => onOpenGoal(goal)} />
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
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 px-4 rounded-lg text-muted-foreground hover:bg-muted">
            Cancel
          </button>
          <button type="submit" disabled={!what.trim()} className="flex-1 h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40">
            Save
          </button>
        </div>
      </form>
    </Sheet>
  );
};
