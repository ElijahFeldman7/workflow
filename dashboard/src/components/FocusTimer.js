import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import BottomSheet from "./BottomSheet";
import { notificationsEnabled } from "../lib/notifications";
import { useWakeLock } from "../lib/useWakeLock";
import { dbRef, onValueRef, updateData } from "../firebaseHelpers";
import {
  durationOf,
  emptyTimer,
  foldTimer,
  normalizeTimer,
  remainingOf,
  statsOf,
} from "../lib/timerState";

const TICK_MS = 500;
const AUTOSAVE_MS = 20 * 1000;

const PRESETS = [
  { work: 25, break: 5 },
  { work: 50, break: 10 },
  { work: 90, break: 20 },
];
const MODES = [
  { id: "work", label: "Focus" },
  { id: "break", label: "Break" },
];
const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const askToNotify = () => {
  if (typeof Notification === "undefined" || !notificationsEnabled()) return;
  if (Notification.permission === "default" && Notification.requestPermission) {
    try {
      Notification.requestPermission();
    } catch (e) {
      /* older browsers reject the promise form */
    }
  }
};

const FocusTimer = ({ user }) => {
  const [state, setState] = useState(emptyTimer);
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState({ work: state.workDuration, break: state.breakDuration });
  const [, setTick] = useState(0);

  const stateRef = useRef(state);
  stateRef.current = state;

  const completing = useRef(false);

  const audioRef = useRef(null);
  if (audioRef.current === null) {
    try {
      audioRef.current = new Audio(
        "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3"
      );
    } catch (e) {
      audioRef.current = undefined;
    }
  }

  const persist = useCallback(
    (next) => {
      if (!user) return;
      const reference = dbRef(`users/${user.uid}/timer`);
      if (!reference) return;
      updateData(reference, {
        mode: next.mode,
        remaining: next.remaining,
        running: next.running,
        startedAt: next.startedAt,
        workDuration: next.workDuration,
        breakDuration: next.breakDuration,
        stats: next.stats,
        updatedAt: next.updatedAt,
      });
    },
    [user]
  );

  // Every change banks the time already run, then writes the whole truth.
  const apply = useCallback(
    (changes) => {
      const at = Date.now();
      const next = {
        ...foldTimer(stateRef.current, at),
        ...changes,
        updatedAt: at,
      };
      stateRef.current = next;
      setState(next);
      persist(next);
      return next;
    },
    [persist]
  );

  useLayoutEffect(() => {
    if (!user) {
      setState(emptyTimer());
      return undefined;
    }

    const reference = dbRef(`users/${user.uid}/timer`);
    if (!reference) return undefined;

    const unsubscribe = onValueRef(reference, (snapshot) => {
      const saved = normalizeTimer(snapshot && snapshot.val());
      // Ignore the echo of a write we already hold, and anything older than it.
      if (saved.updatedAt < stateRef.current.updatedAt) return;
      stateRef.current = saved;
      setState(saved);
      setDraft({ work: saved.workDuration, break: saved.breakDuration });
    });

    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [user]);

  // The clock is derived from timestamps, so this only forces a repaint.
  useEffect(() => {
    if (!state.running) return undefined;
    const interval = setInterval(() => setTick((value) => value + 1), TICK_MS);
    return () => clearInterval(interval);
  }, [state.running]);

  // Keep a running session durable even if the tab never gets closed cleanly.
  useEffect(() => {
    if (!state.running || !user) return undefined;
    const interval = setInterval(() => apply({}), AUTOSAVE_MS);
    return () => clearInterval(interval);
  }, [state.running, user, apply]);

  useEffect(() => {
    if (!user) return undefined;
    const save = () => {
      if (stateRef.current.running) apply({});
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
      save();
    };
  }, [user, apply]);

  const handleTimerComplete = useCallback(() => {
    try {
      const playResult =
        audioRef.current && audioRef.current.play && audioRef.current.play();
      if (playResult && typeof playResult.catch === "function")
        playResult.catch(() => {});
    } catch (e) {
      /* autoplay policy */
    }

    const finished = stateRef.current.mode;
    if (
      notificationsEnabled() &&
      typeof Notification === "function" &&
      Notification.permission === "granted"
    ) {
      try {
        new Notification(finished === "work" ? "Great job!" : "Break over!", {
          body:
            finished === "work"
              ? "Time to take a break."
              : "Time to get back to work.",
          icon: "/logo.png",
        });
      } catch (e) {
        /* notification constructor can throw on mobile */
      }
    }

    const nextMode = finished === "work" ? "break" : "work";
    apply({
      mode: nextMode,
      remaining: durationOf(stateRef.current, nextMode),
      running: false,
      startedAt: 0,
    });
  }, [apply]);

  const remaining = remainingOf(state);
  const stats = statsOf(state);

  useEffect(() => {
    if (!state.running || remaining > 0) {
      completing.current = false;
      return;
    }
    if (completing.current) return;
    completing.current = true;
    handleTimerComplete();
  }, [state.running, remaining, handleTimerComplete]);

  const toggleTimer = (e) => {
    e.stopPropagation();
    if (state.running) {
      apply({ running: false, startedAt: 0 });
      return;
    }
    // Starting from a spent clock rolls it back to a full interval.
    askToNotify();
    const current = stateRef.current;
    const changes = { running: true, startedAt: Date.now() };
    if (current.remaining <= 0) changes.remaining = durationOf(current);
    apply(changes);
  };

  const resetTimer = (e) => {
    e.stopPropagation();
    apply({
      running: false,
      startedAt: 0,
      remaining: durationOf(stateRef.current),
    });
  };

  const switchMode = (mode) => {
    if (mode === stateRef.current.mode) return;
    apply({
      mode,
      remaining: durationOf(stateRef.current, mode),
      running: false,
      startedAt: 0,
    });
  };

  const openSettings = () => {
    setDraft({ work: state.workDuration, break: state.breakDuration });
    setShowSettings(true);
  };

  const saveSettings = () => {
    setShowSettings(false);
    const workDuration = Math.max(1, Math.round(draft.work) || 1);
    const breakDuration = Math.max(1, Math.round(draft.break) || 1);
    apply({
      workDuration,
      breakDuration,
      mode: "work",
      remaining: workDuration * 60,
      running: false,
      startedAt: 0,
    });
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const formatStats = (totalSeconds) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    return `${hrs}h ${mins}m`;
  };

  useWakeLock(state.running);

  const { mode } = state;
  const isRunning = state.running;
  const total = durationOf(state);
  const left = total > 0 ? Math.min(1, remaining / total) : 0;
  const started = remaining < total;
  const tone = mode === "work" ? "text-primary" : "text-success";

  return (
    <div className="max-w-md mx-auto bg-card border border-border rounded-2xl shadow p-4 sm:p-6 flex flex-col items-center gap-4 sm:gap-6">
      <div className="w-full flex items-center gap-2">
        <div role="group" aria-label="Mode" className="flex-1 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {MODES.map((option) => (
            <button
              key={option.id}
              onClick={() => switchMode(option.id)}
              aria-pressed={mode === option.id}
              className={`rounded-lg py-2 text-sm font-medium ${
                mode === option.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button
          onClick={openSettings}
          aria-label="Timer settings"
          className="p-2.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M16 4v4M10 10v4M18 16v4" />
          </svg>
        </button>
      </div>

      {/* Sized by the screen's width and its height, so it never needs scrolling. */}
      <div className="relative aspect-square w-[min(68vw,20rem,max(9rem,calc(100dvh_-_22rem)))] lg:w-80">
        <svg className={`w-full h-full -rotate-90 ${tone}`} viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="5" className="stroke-muted" />
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - left)}
            opacity={left > 0 ? 1 : 0}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {/* Sized from the ring, so long sessions still fit inside it. */}
          <svg className="w-3/4 fill-current text-foreground" viewBox="0 0 100 32">
            <text x="50" y="27" textAnchor="middle" className="text-[30px] font-light tabular-nums">
              {formatTime(remaining)}
            </text>
          </svg>
          <span className={`text-xs sm:text-sm font-medium ${tone}`}>
            {mode === "work" ? "get back to work!" : "be chill"}
          </span>
        </div>
      </div>

      <div className="w-full grid grid-cols-[2fr_1fr] gap-3">
        <button
          onClick={toggleTimer}
          className={`min-h-[3.25rem] rounded-xl font-semibold ${
            isRunning
              ? "bg-muted text-foreground hover:bg-muted/70"
              : "bg-primary text-primary-foreground hover:bg-primary/85"
          }`}
        >
          {isRunning ? "Pause" : "Start"}
        </button>
        <button
          onClick={resetTimer}
          disabled={!isRunning && !started}
          className="min-h-[3.25rem] rounded-xl border border-border font-medium text-foreground hover:bg-muted/60 disabled:opacity-40"
        >
          Reset
        </button>
      </div>

      <dl className="w-full grid grid-cols-2 divide-x divide-border border-t border-border pt-3 text-center">
        {[
          ["Total focus", stats.work],
          ["Total break", stats.break],
        ].map(([label, seconds]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold text-foreground tabular-nums">{formatStats(seconds)}</dd>
          </div>
        ))}
      </dl>

      {showSettings && (
        <BottomSheet onClose={() => setShowSettings(false)} label="Timer settings">
          <div className="px-5 sm:pt-5 space-y-4">
            <h3 className="font-semibold">Timer settings</h3>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.work}
                  onClick={() => setDraft(preset)}
                  aria-pressed={draft.work === preset.work && draft.break === preset.break}
                  className="rounded-lg border border-border py-2 text-sm tabular-nums aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                >
                  {preset.work} / {preset.break}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ["work", "Work (min)"],
                ["break", "Break (min)"],
              ].map(([key, label]) => (
                <label key={key} className="block text-xs font-medium text-muted-foreground">
                  {label}
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={draft[key]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                    className="mt-1 w-full border border-border rounded-lg px-3 py-2 text-sm bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Saving restarts the timer.</p>
            <div className="flex gap-3">
              <button onClick={saveSettings} className="flex-1 rounded-lg bg-primary text-primary-foreground py-2.5 text-sm font-medium">
                Save
              </button>
              <button onClick={() => setShowSettings(false)} className="flex-1 rounded-lg bg-muted text-foreground py-2.5 text-sm font-medium">
                Cancel
              </button>
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
};

export default FocusTimer;
