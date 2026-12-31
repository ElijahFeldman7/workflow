import React, { useEffect, useRef, useState } from "react";
import { formatDuration, formatValue } from "../../lib/log";
import { startingSet, weightField } from "../../lib/workout";
import { beep, primeSound } from "../../lib/sound";

const useClock = (on) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [on]);
  return now;
};

// "− 10 +", with what it counts underneath.
const Stepper = ({ label, value, step, onChange }) => {
  const button = "h-10 w-10 flex-shrink-0 rounded-full text-xl text-muted-foreground hover:bg-muted active:scale-95";
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center">
      <div className="flex w-full items-center">
        <button onClick={() => onChange(Math.max(0, value - step))} aria-label={`Less ${label}`} className={button}>−</button>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          value={value || ""}
          placeholder="0"
          aria-label={label}
          onChange={(event) => onChange(Math.max(0, Number(event.target.value) || 0))}
          className="w-full min-w-0 bg-transparent text-center text-3xl font-semibold tabular-nums text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button onClick={() => onChange(value + step)} aria-label={`More ${label}`} className={button}>+</button>
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
};

// One set at a time: optionally start it, then log reps and weight (or time).
export const SetPanel = ({ exercise, sets, since, settings, liveAt, pausedAt, pauseButton, onStart, onLog }) => {
  const done = sets.filter((s) => s.at >= since).length;
  const field = weightField(exercise);
  const timed = exercise.kind === "time";
  const [draft, setDraft] = useState(() => startingSet(exercise, sets, since));
  const previous = startingSet(exercise, sets, since).previous;
  const clock = useClock(Boolean(liveAt) && !pausedAt);
  const now = pausedAt || clock;
  const elapsed = liveAt ? Math.max(0, Math.round((now - liveAt) / 1000)) : 0;
  const needsStart = (timed || settings.timer) && !liveAt;

  const log = () => {
    primeSound();
    const value = timed ? Math.max(1, elapsed) : draft.reps;
    if (!(value > 0)) return;
    onLog(value, field && draft.weight ? { [field.id]: draft.weight } : {});
  };

  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <p className="text-sm text-muted-foreground">
        Set {done + 1}
        {settings.sets ? ` of ${settings.sets}` : ""}
        {previous && ` · last time ${formatValue(exercise, previous.value)}${field && previous.x?.[field.id] ? ` × ${previous.x[field.id]} ${field.unit}` : ""}`}
      </p>
      {liveAt && <p className={`font-semibold tabular-nums text-foreground ${timed ? "text-6xl" : "text-2xl"}`} aria-label="Set time">{formatDuration(elapsed)}</p>}
      {!timed && (
        <div className="flex w-full max-w-xs gap-3">
          {field && <Stepper label={field.unit} value={draft.weight} step={field.unit === "kg" ? 2.5 : 5} onChange={(weight) => setDraft((d) => ({ ...d, weight }))} />}
          <Stepper label="reps" value={draft.reps} step={1} onChange={(reps) => setDraft((d) => ({ ...d, reps }))} />
        </div>
      )}
      <div className="flex w-full max-w-xs items-center gap-2">
        {pauseButton}
        {needsStart ? (
          <button onClick={() => { primeSound(); onStart(); }} className="h-14 min-w-0 flex-1 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground active:scale-[0.98]">
            Start set
          </button>
        ) : (
          <button onClick={log} disabled={!timed && !draft.reps} className="h-14 min-w-0 flex-1 rounded-2xl bg-primary text-lg font-semibold text-primary-foreground disabled:opacity-30 active:scale-[0.98]">
            Done set
          </button>
        )}
      </div>
    </div>
  );
};

// The countdown between sets. `onEnd(late)` is told how long ago it ran out, so
// a workout left in the background doesn't start a set by itself.
export const RestBar = ({ rest, label, pausedAt, onAdd, onEnd }) => {
  const clock = useClock(!pausedAt);
  const now = pausedAt || clock;
  const left = Math.ceil((rest.until - now) / 1000);
  const ended = useRef(null);

  useEffect(() => {
    if (pausedAt || left > 0 || ended.current === rest.until) return;
    ended.current = rest.until;
    const late = Date.now() - rest.until;
    if (late < 5000) beep();
    onEnd(late);
  }, [pausedAt, left, rest.until, onEnd]);

  return (
    <div role="timer" aria-label="Rest" className="mt-3 overflow-hidden rounded-xl bg-muted">
      <div className="flex items-center gap-3 px-3 py-2">
        <span className="text-2xl font-semibold tabular-nums text-foreground">{formatDuration(Math.max(0, left))}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">rest{pausedAt ? " paused" : ""}{label ? ` · next ${label}` : ""}</span>
        <button onClick={() => onAdd(-15)} className="rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-background">−15s</button>
        <button onClick={() => onAdd(15)} className="rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-background">+15s</button>
        <button onClick={() => onEnd(Infinity)} className="rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-background">Skip</button>
      </div>
      <div className="h-1 bg-primary transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, (left / rest.seconds) * 100))}%` }} />
    </div>
  );
};
