import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Counter from "./log/Counter";
import TimeEntry from "./log/TimeEntry";
import { CheckEntry, ScaleEntry } from "./log/QuickEntry";
import Fields from "./log/Fields";
import History from "./log/History";
import TrackerSheet from "./log/TrackerSheet";
import GroupLogSheet from "./log/GroupLogSheet";
import ExerciseSearch from "./log/ExerciseSearch";
import ReorderList from "./log/ReorderList";
import HowTo from "./log/HowTo";
import WorkoutSettings, { Chip } from "./log/WorkoutSettings";
import { RestBar, SetPanel } from "./log/SetFlow";
import { useVectors } from "../lib/useVectors";
import { meansWorkout, nextUnfinished, pause, readWorkout, REST_CHOICES, resume, saysWorkout, usesSets, WORKOUT_SEEDS, withWeight } from "../lib/workout";
import { TrashIcon } from "./Icons";
import { EditSet, ExerciseSettings, NewExercise, Sheet } from "./log/Sheets";
import { useHoldDrag } from "../lib/useHoldDrag";
import { ActivityCard, DayBars, GoalRow, StreakPill, trackerStatus, weeklyText } from "./log/Cards";
import { useWorkPrefs } from "../lib/workPrefs";
import { GoalDetail, GoalSheet } from "./log/Goals";
import { Heatmap, StreakLine } from "./log/Stats";
import { bestDayStreak, daysWithEntries, reachValue, toCsv, weekStreak } from "../lib/logStats";
import { useLog } from "../lib/useLog";
import { useWakeLock } from "../lib/useWakeLock";
import {
  activeFields,
  beatsBest,
  bestValue,
  cleanExtras,
  dateKeyOf,
  distanceField,
  formatDistance,
  formatDuration,
  formatPace,
  formatValue,
  hasBests,
  isRun,
  lastSet,
  nextTarget,
  findSame,
  formatSpan,
  earlierTimes,
  groupTrackers,
  openEntry,
  runBests,
  sameDistance,
  secondsFromDigits,
  sessionSummary,
  startingExtras,
} from "../lib/log";
import { todayKey } from "../constants/work";
import { onTabReselect } from "../lib/tabOrder";

const NO_SELECT = "select-none [-webkit-touch-callout:none] [&_input]:select-text";

const emptyDraft = (exercise) => (exercise.kind === "time" ? "" : 0);

// A workout in progress survives a reload for a few hours.
const SESSION_HOURS = 4;
const sessionKey = (uid) => `logSession:${uid}`;
const readSession = (uid) => {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionKey(uid)));
    if (saved && saved.group && Date.now() - saved.startedAt < SESSION_HOURS * 3600 * 1000) return saved;
  } catch {
    // Ignore unreadable storage.
  }
  return null;
};
const writeSession = (uid, value) => {
  try {
    if (value) localStorage.setItem(sessionKey(uid), JSON.stringify(value));
    else localStorage.removeItem(sessionKey(uid));
  } catch {
    // The session just won't survive a reload.
  }
};

// "Logged it earlier?" A quiet link under the save button that opens time chips.
const WhenPicker = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  const options = earlierTimes();
  const chosen = value ? options.find((option) => option.at === value) : null;
  if (!open && !value) {
    return (
      <button onClick={() => setOpen(true)} className="mx-auto block mt-2 text-xs text-muted-foreground hover:text-foreground">
        log earlier?
      </button>
    );
  }
  const chip = (on) =>
    `px-2.5 py-1 rounded-full text-xs ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
      <button onClick={() => { onChange(null); setOpen(false); }} className={chip(!value)}>now</button>
      {options.map((option) => (
        <button key={option.id} onClick={() => onChange(option.at)} className={chip(chosen?.id === option.id)}>
          {option.label}
        </button>
      ))}
      <input
        type="datetime-local"
        aria-label="Pick a time"
        onChange={(event) => event.target.value && onChange(new Date(event.target.value).getTime())}
        className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-foreground dark:[color-scheme:dark]"
      />
    </div>
  );
};

const download = (name, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const startTime = (ms) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

const useToast = () => {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  return [toast, setToast];
};

// One entry as short text: "22", "7:52 · 1 mi", "6 · left".
const entryText = (exercise, set) => {
  if (isRun(exercise)) {
    const unit = distanceField(exercise).unit;
    const distance = Number(set.x?.[distanceField(exercise).id]) || 0;
    return distance ? `${formatDistance(distance, unit)} in ${formatDuration(set.value)}` : formatDuration(set.value);
  }
  return formatValue(exercise, set.value);
};

// "best 1 mi 7:41" for runs (at the given distance), "best 25" otherwise.
const bestText = (exercise, sets, distance) => {
  if (!hasBests(exercise)) return null;
  if (isRun(exercise)) {
    const slot = runBests(exercise, sets).find((entry) => sameDistance(entry.distance, distance));
    return slot ? `${formatDistance(slot.distance, distanceField(exercise).unit)} ${formatDuration(slot.time)}` : null;
  }
  const best = bestValue(exercise, sets);
  return best === null ? null : formatValue(exercise, best);
};

// Time since the workout began, pauses aside.
const Elapsed = ({ since, pausedAt, pausedMs = 0 }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="tabular-nums">
      {formatDuration(((pausedAt || now) - since - pausedMs) / 1000)}
      {pausedAt ? " paused" : ""}
    </span>
  );
};

// One thing in Recently deleted. Deleting forever asks first.
const DeletedRow = ({ name, hint, asking, onAsk, onRestore, onPurge }) => (
  <div className="flex items-center gap-1 py-1">
    <span className="min-w-0 flex-1 truncate text-sm text-foreground">
      {name}
      {hint && <span className="ml-2 text-xs text-muted-foreground">{hint}</span>}
    </span>
    {asking ? (
      <>
        <span className="text-xs text-muted-foreground">Entries go too.</span>
        <button onClick={() => onAsk(false)} className="rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted">
          Cancel
        </button>
        <button onClick={onPurge} className="rounded-lg bg-destructive px-2 py-1.5 text-sm font-medium text-destructive-foreground">
          Delete
        </button>
      </>
    ) : (
      <>
        <button onClick={onRestore} aria-label={`Restore ${name}`} className="rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-muted">
          Restore
        </button>
        <button onClick={() => onAsk(true)} aria-label={`Delete ${name} forever`} className="rounded-lg px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10">
          Delete forever
        </button>
      </>
    )}
  </div>
);

// A small ❚❚, or ▶ once paused.
const PauseButton = ({ paused, what, large = false, onClick }) => (
  <button
    onClick={onClick}
    aria-label={`${paused ? "Resume" : "Pause"} ${what}`}
    className={`flex flex-shrink-0 items-center justify-center text-muted-foreground hover:bg-muted ${large ? "h-14 w-14 rounded-2xl bg-muted" : "h-10 w-10 rounded-lg"}`}
  >
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {paused ? <path d="M8 5v14l11-7z" /> : <path d="M7 5h4v14H7zM13 5h4v14h-4z" />}
    </svg>
  </button>
);

const ExerciseRow = ({ exercise, sets, active, onOpen }) => {
  const last = lastSet(sets);
  const open = openEntry(exercise, sets);
  const best = isRun(exercise)
    ? bestText(exercise, sets, Number(last?.x?.[distanceField(exercise).id]) || 0)
    : bestText(exercise, sets);
  return (
    <li>
      <button
        onClick={onOpen}
        aria-current={active ? "true" : undefined}
        className={`w-full flex items-center gap-3 rounded-xl px-3 py-3.5 text-left transition-colors ${
          active ? "bg-primary/10" : "hover:bg-muted/60 active:bg-muted"
        }`}
      >
        <span className={`min-w-0 flex-1 truncate text-base font-medium ${active ? "text-primary" : "text-foreground"}`}>
          {exercise.name}
        </span>
        {open ? (
          <span className="flex-shrink-0 text-sm font-medium text-destructive">ongoing {formatSpan(Date.now() - open.at)}</span>
        ) : last ? (
          <span className="flex-shrink-0 text-sm tabular-nums text-muted-foreground truncate max-w-[60%]">
            {exercise.kind === "check" ? (dateKeyOf(last.at) === todayKey() ? "✓ today" : "✓") : entryText(exercise, last)}
            {best && !isRun(exercise) && (
              <>
                <span className="mx-1.5 text-muted-foreground/40">·</span>
                <span className="text-foreground/80">best {best}</span>
              </>
            )}
          </span>
        ) : (
          <span className="flex-shrink-0 text-sm text-muted-foreground/60">new</span>
        )}
        <svg className="w-4 h-4 flex-shrink-0 text-muted-foreground/50 lg:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </li>
  );
};

const RemoveButton = ({ label, onClick }) => (
  <button
    data-remove
    onClick={onClick}
    aria-label={label}
    className="absolute -right-1 -top-1 z-10 h-7 w-7 rounded-full bg-destructive text-destructive-foreground text-base leading-none shadow"
  >
    ×
  </button>
);

const Log = ({ user }) => {
  const log = useLog(user);
  const { setsById } = log;

  const settingsOf = (name) => readWorkout(name ? log.groupSettings[log.groupKey(name)] : null);
  // Ask the model only about names the word list and the settings leave open.
  const unsure = [...new Set(log.exercises.map((t) => t.group).filter((g) => g && !saysWorkout(g) && settingsOf(g).workout === undefined))];
  const vectors = useVectors(unsure.length ? [...unsure.map((g) => g.toLowerCase()), ...WORKOUT_SEEDS] : []);
  const isWorkout = (name) => Boolean(name) && (settingsOf(name).workout ?? meansWorkout(name, vectors));
  const decorate = (t) => (isWorkout(t.group) ? withWeight(t, settingsOf(t.group)) : t);
  const exercises = log.exercises.map(decorate);
  const today = todayKey();

  const [drafts, setDrafts] = useState({});
  const [extraDrafts, setExtraDrafts] = useState({});
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(null); // two trackers waiting for a group name
  const [editing, setEditing] = useState(null);
  const [panel, setPanel] = useState("log"); // what the tracker popup shows
  const [toast, setToast] = useToast();
  const [whenDrafts, setWhenDrafts] = useState({});
  const [goalAdding, setGoalAdding] = useState(false);
  const [goalEditing, setGoalEditing] = useState(null);
  const [goalOpen, setGoalOpen] = useState(null);
  const [view, setView] = useState(null); // a group's page, by name
  useEffect(() => onTabReselect("log", () => setView(null)), []);
  const [quickId, setQuickId] = useState(null); // tracker open in the popup
  const [options, setOptions] = useState(false);
  const [purging, setPurging] = useState(null); // asked to delete forever
  const [quickWorkout, setQuickWorkout] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [tuning, setTuning] = useState(null); // group whose settings are open
  const [adjusting, setAdjusting] = useState(false); // sets and rest, mid-workout
  const [prefs, setPref] = useWorkPrefs();
  const [session, setSessionState] = useState(() => (user?.uid ? readSession(user.uid) : null));
  const setSession = useCallback(
    // Takes a value or, like a state setter, a function of the last one.
    (value) =>
      setSessionState((old) => {
        const next = typeof value === "function" ? value(old) : value;
        writeSession(user?.uid, next);
        return next;
      }),
    [user]
  );

  // Older "every week" goals become the weekly target they always meant.
  useEffect(() => {
    if (!log.synced) return;
    for (const goal of log.goals) {
      if (goal.type !== "weekly") continue;
      if (goal.group) {
        if (!log.groupSettings[log.groupKey(goal.group)]?.weekly) log.setGroupWeekly(goal.group, goal.target);
      } else if (goal.trackerId) {
        const tracker = log.allExercises.find((t) => t.id === goal.trackerId);
        if (tracker && !tracker.weekly) log.patchExercise(goal.trackerId, { weekly: goal.target });
      }
      log.deleteGoal(goal.id);
    }
  }, [log]);

  // A single log named like a workout becomes a workout group, once. Only by
  // its words: by meaning, "Deadlift" would become a group of its own.
  const moved = useRef(new Set()); // so a failed write isn't retried in a loop
  useEffect(() => {
    if (!log.synced) return;
    for (const t of log.allExercises) {
      if (t.group || t.hidden || t.archived || t.autoGrouped || moved.current.has(t.id) || !saysWorkout(t.name)) continue;
      moved.current.add(t.id);
      log.patchGroup(t.name, { name: t.name, workout: true });
      if (t.weekly) log.setGroupWeekly(t.name, t.weekly);
      log.patchExercise(t.id, { group: t.name, autoGrouped: true });
    }
  }, [log]);

  // The log a workout group was made from ("Workout" in Workout) isn't an
  // exercise: it isn't listed, though what was logged on it still counts.
  const exercisesIn = (trackers) =>
    trackers
      .filter((t) => !t.hidden && !(isWorkout(t.group) && t.group.toLowerCase() === t.name.toLowerCase()))
      .sort((a, b) => a.createdAt - b.createdAt);

  // A fixed order while working out, so rows don't jump as you log.
  const sessionTrackers = session ? exercisesIn(exercises.filter((t) => t.group.toLowerCase() === session.group.toLowerCase())) : [];
  const byId = (id) => exercises.find((exercise) => exercise.id === id) || null;
  const current = session
    ? sessionTrackers.find((exercise) => exercise.id === session.activeId) || null
    : byId(quickId);

  useWakeLock(Boolean(current) || Boolean(session));

  const sets = useMemo(() => (current ? setsById[current.id] || [] : []), [current, setsById]);
  const todaySets = sets.filter((set) => dateKeyOf(set.at) === today);
  const draft = current ? drafts[current.id] ?? emptyDraft(current) : 0;
  const extras = current ? extraDrafts[current.id] ?? startingExtras(current, sets) : {};
  const runField = current ? distanceField(current) : null;
  const runDistance = runField ? Number(extras[runField.id]) || 0 : 0;
  const target = current ? nextTarget(current, sets, today, runDistance) : null;
  const countBest = current?.kind === "count" ? bestValue(current, sets) : null;

  const setDraft = useCallback(
    (value) => current && setDrafts((all) => ({ ...all, [current.id]: value })),
    [current]
  );
  const setExtras = (value) => current && setExtraDrafts((all) => ({ ...all, [current.id]: value }));

  const save = useCallback(
    async (value, more = null) => {
      if (!current || !(value > 0)) return;
      const exercise = current;
      const clean = cleanExtras(exercise, more ? { ...extras, weight: undefined, ...more } : extras);
      if (session) {
        const previousBest = beatsBest(exercise, setsById[exercise.id] || [], value, clean);
        if (previousBest !== null) setSession((s) => s && { ...s, bests: (s.bests || 0) + 1 });
      }
      const previous = beatsBest(exercise, setsById[exercise.id] || [], value, clean);
      setDrafts((all) => ({ ...all, [exercise.id]: emptyDraft(exercise) }));
      // Distances and choices carry over to the next entry; the rest resets.
      setExtraDrafts((all) => {
        const keep = {};
        for (const field of activeFields(exercise)) {
          if ((field.repeats || ["distance", "choice", "multi"].includes(field.type)) && clean[field.id] !== undefined) keep[field.id] = clean[field.id];
        }
        return { ...all, [exercise.id]: keep };
      });
      navigator.vibrate?.(previous !== null ? [10, 60, 10] : 12);
      const entry = { value, x: clean };
      try {
        const when = whenDrafts[exercise.id] || Date.now();
        setWhenDrafts((all) => ({ ...all, [exercise.id]: null }));
        const id = await log.logSet(exercise.id, value, when, clean);
        const run = isRun(exercise) && clean[distanceField(exercise).id];
        const label = run
          ? `${formatDistance(clean[distanceField(exercise).id], distanceField(exercise).unit)} in ${formatDuration(value)}`
          : formatValue(exercise, value);
        setToast({
          text:
            previous !== null
              ? `New best${run ? ` ${formatDistance(clean[distanceField(exercise).id], distanceField(exercise).unit)}` : ""}: ${
                  run ? formatDuration(value) : formatValue(exercise, value)
                } (was ${run ? formatDuration(previous) : formatValue(exercise, previous)})`
              : `${exercise.name}: ${label}${run ? ` · ${formatPace(exercise, value / clean[distanceField(exercise).id])}` : ""}`,
          best: previous !== null,
          undo: () => log.deleteSet(exercise.id, id),
        });
        // One-off entries close the quick sheet; sets of reps keep it open.
        if (quickId === exercise.id && exercise.kind !== "count" && !exercise.ongoing) setQuickId(null);
      } catch {
        setDrafts((all) => ({ ...all, [exercise.id]: exercise.kind === "time" ? String(entry.value) : entry.value }));
      }
    },
    [current, extras, setsById, log, setToast, session, setSession, whenDrafts, quickId]
  );

  const grouped = groupTrackers(exercises);
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  for (const { name, deleted } of Object.values(log.groupSettings)) {
    if (name && !deleted && !grouped.groups.some((group) => sameName(group.name, name))) grouped.groups.push({ name, trackers: [] });
  }
    // A deleted group is one row; what went with it isn't listed again.
  const deletedGroups = Object.values(log.groupSettings).filter(
    (s) => s.deleted && !grouped.groups.some((g) => sameName(g.name, s.name))
  );
  const withGroup = new Set(deletedGroups.flatMap((s) => s.gone));
  const archived = log.allExercises.filter((exercise) => exercise.archived && !exercise.hidden && !withGroup.has(exercise.id));
  const groupWeekly = (name) => log.groupSettings[log.groupKey(name)]?.weekly || 0;
  const ongoing = current ? openEntry(current, sets) : null;
  const [, setTick] = useState(0);
  const running = Boolean(ongoing);
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [running]);

  // "Every week" is the same thing as a weekly target: set it there.
  const setWeekly = (goal) => {
    if (goal.group) log.setGroupWeekly(goal.group, goal.target);
    else if (goal.trackerId) log.patchExercise(goal.trackerId, { weekly: goal.target });
  };

  const startSession = (group) => {
    const first = exercisesIn(group.trackers)[0];
    // A workout starts with nothing chosen: you pick what to do, and what's after.
    const activeId = isWorkout(group.name) ? null : first?.id || null;
    setSession({ group: group.name, startedAt: Date.now(), activeId, queue: [], bests: 0 });
  };
  // Cancel a workout: nothing logged ends it; otherwise keep or discard what was.
  const sessionEntries = () =>
    session
      ? sessionTrackers.flatMap((t) => (setsById[t.id] || []).filter((set) => set.at >= session.startedAt).map((set) => [t.id, set]))
      : [];
  const cancelSession = (discard) => {
    const entries = sessionEntries();
    if (discard) entries.forEach(([trackerId, set]) => log.deleteSet(trackerId, set.id));
    setCancelling(false);
    setSession(null);
    if (discard && entries.length) {
      setToast({ text: `Session cancelled, ${entries.length} entr${entries.length === 1 ? "y" : "ies"} removed`, undo: () => entries.forEach(([trackerId, set]) => log.restoreSet(trackerId, set)) });
    }
  };

  const finishSession = () => {
    const done = sessionSummary(sessionTrackers, setsById, session.startedAt);
    const bits = [];
    if (done.used.length) bits.push(`${done.used.length} exercise${done.used.length === 1 ? "" : "s"}`);
    if (done.reps) bits.push(`${done.reps} reps`);
    if (done.distance) bits.push(formatDistance(done.distance, done.unit));
    if (session.bests) bits.push(`${session.bests} new best${session.bests === 1 ? "" : "s"}`);
    setToast({ text: done.entries ? `${session.group} done: ${bits.join(" · ")}` : `${session.group} ended, nothing logged` });
    setSession(null);
  };

  // The set-by-set screen: log it, rest, and move on once the sets are done.
  const sessionSettings = session ? settingsOf(session.group) : readWorkout();
  const inSets = (exercise) => Boolean(session) && isWorkout(session.group) && usesSets(exercise, sessionSettings);
  // Sets for one exercise today: the group's number, plus any added or dropped.
  const countOf = (t) => (session ? (setsById[t.id] || []).filter((set) => set.at >= session.startedAt).length : 0);
  const targetOf = (t) => (sessionSettings.sets ? sessionSettings.sets + (session?.extra?.[t.id] || 0) : 0);
  const isOver = (t, count = countOf(t)) => Boolean(session?.left?.[t.id]) || (targetOf(t) > 0 && count >= targetOf(t));
  // How many sets of the current one today.
  const planSets = (n) => setSession((s) => ({ ...s, extra: { ...s.extra, [current.id]: n - sessionSettings.sets } }));
  const queued = (session?.queue || []).map((id) => sessionTrackers.find((t) => t.id === id)).filter(Boolean);
  // Make `t` the current one. A finished one opens one more set.
  const open = (s, t) => {
    const extra = s.extra?.[t.id] || 0;
    const more = isOver(t) && sessionSettings.sets ? Math.max(extra, countOf(t) + 1 - sessionSettings.sets) : extra;
    return {
      ...s,
      activeId: t.id,
      queue: (s.queue || []).filter((id) => id !== t.id),
      extra: { ...s.extra, [t.id]: more },
      left: { ...s.left, [t.id]: false },
    };
  };
  // Do it now; what you were on waits at the front of the queue.
  const pin = (t) =>
    setSession((s) => {
      const back = current && current.id !== t.id && !isOver(current) ? [current.id] : [];
      const next = open(s, t);
      return { ...next, queue: [...back, ...next.queue.filter((id) => !back.includes(id))], live: null, rest: null };
    });
  // Picking an exercise: it starts now if nothing is on, else it waits its turn.
  const pick = (t) =>
    setSession((s) => {
      if (!s) return s;
      if (!sessionTrackers.some((other) => other.id === s.activeId)) return open(s, t);
      if (s.activeId === t.id || s.queue?.includes(t.id)) return s;
      return { ...s, queue: [...(s.queue || []), t.id] };
    });
  const advance = (s) => {
    const next = queued[0];
    return next ? open(s, next) : { ...s, activeId: null };
  };
  const leaveEarly = () => {
    if (!isWorkout(session.group)) {
      const next = nextUnfinished(sessionTrackers, current.id, (t) => isOver(t));
      setSession((s) => ({ ...s, left: { ...s.left, [current.id]: true }, activeId: next?.id || null, live: null, rest: null }));
      return;
    }
    setSession((s) => ({ ...advance({ ...s, left: { ...s.left, [s.activeId]: true } }), live: null, rest: null }));
  };
  // To Recently deleted (with Undo), and on to what's queued.
  const deleteCurrent = () => {
    removeLog(current);
    setSession((s) => {
      const rest = { ...s, live: null, rest: null };
      return isWorkout(s.group) ? advance(rest) : { ...rest, activeId: null };
    });
  };
  const logWorkoutSet = (value, more) => {
    const exercise = current;
    const { rest } = sessionSettings;
    const finished = isOver(exercise, countOf(exercise) + 1);
    save(value, more);
    setSession((s) => {
      if (!s) return s;
      const moved = finished ? advance(resume(s)) : resume(s);
      return { ...moved, live: null, rest: rest ? { until: Date.now() + rest * 1000, seconds: rest, next: moved.activeId } : null };
    });
  };
  const startSet = (id) => setSession((s) => s && { ...resume(s), rest: null, live: { id, at: Date.now() } });
  const togglePause = () => setSession((s) => s && (s.paused ? resume(s) : pause(s)));
  const endRest = useCallback(
    (late) =>
      setSession((s) => {
        if (!s?.rest) return s;
        const { pace, timer } = sessionSettings;
        const go = pace && timer && late < 5000 && s.activeId === s.rest.next;
        return { ...s, rest: null, live: go ? { id: s.rest.next, at: Date.now() } : s.live };
      }),
    [setSession, sessionSettings]
  );

  // Add from the library, or bring back one that was removed.
  const addToGroup = async (group, fields) => {
    const same = findSame(log.allExercises, fields.name, group);
    if (!same) return log.addExercise({ ...fields, group });
    if (same.archived) log.patchExercise(same.id, { archived: null });
    return same.id;
  };
  const pickInSession = async (row) => {
    if (row.tracker) return pick(row.tracker);
    const id = await addToGroup(session.group, row.fields);
    setSession((s) => {
      if (!s) return s;
      if (!sessionTrackers.some((other) => other.id === s.activeId)) return { ...s, activeId: id };
      return { ...s, queue: [...(s.queue || []).filter((other) => other !== id), id] };
    });
  };

  const openTracker = (id) => {
    setEditing(null);
    setPanel("log");
    setQuickId(id);
  };

  const addExercise = async (fields) => {
    // Typing an existing group's name in any case joins it.
    const typed = fields.group && grouped.groups.find((group) => group.name.toLowerCase() === fields.group.toLowerCase());
    const group = view || typed?.name || fields.group;
    setAdding(false);
    // Adding "Workout" or "Gym" makes a workout group, ready for exercises.
    if (!group && saysWorkout(fields.name) && !findSame(log.allExercises, fields.name, "")) {
      const existing = grouped.groups.find((g) => sameName(g.name, fields.name));
      if (!existing) log.patchGroup(fields.name, { name: fields.name, workout: true, deleted: null, gone: null });
      setView(existing?.name || fields.name);
      return;
    }
    // A name that's already there opens it rather than making a twin.
    const same = findSame(log.allExercises, fields.name, group || null);
    if (same) {
      if (same.archived) log.patchExercise(same.id, { archived: null });
      openTracker(same.id);
      setToast({ text: `${same.name} is already on your log` });
      return;
    }
    openTracker(await log.addExercise(group ? { ...fields, group } : fields));
  };

  // An empty group, opened so you can add its logs. A name that's taken opens that one.
  const addGroup = (name) => {
    const existing = grouped.groups.find((g) => sameName(g.name, name));
    setAdding(false);
    if (!existing) log.patchGroup(name, { name, deleted: null, gone: null, ...(saysWorkout(name) ? { workout: true } : {}) });
    setView(existing?.name || name);
  };

  // Hold and drag: onto a group to join it, onto a tracker to make a group of
  // the two, or out of the group being viewed.
  const moveTo = (ids, group) => {
    const moving = ids.map((id) => exercises.find((t) => t.id === id)).filter(Boolean);
    const clash = moving.find(
      (t, i) => findSame(log.allExercises, t.name, group, t.id) || (group && findSame(moving.slice(0, i), t.name))
    );
    if (clash) {
      setToast({ text: `${group || "Your log"} already has ${clash.name}` });
      return;
    }
    moving.forEach((t) => log.patchExercise(t.id, { group }));
  };

  // Deleting a group keeps what's in it; deleting a log hides it, so both can
  // be undone.
  const removeGroup = (group) => {
    const members = log.allExercises.filter((t) => sameName(t.group, group.name));
    const stored = log.groupSettings[log.groupKey(group.name)]?.name;
    // autoGrouped: a log that was let out of its group stays out.
    members.forEach((t) => log.patchExercise(t.id, { group: "", autoGrouped: true }));
    if (stored) log.patchGroup(group.name, { name: null });
    setToast({
      text: `${group.name} group deleted, its logs are kept`,
      undo: () => {
        members.forEach((t) => log.patchExercise(t.id, { group: t.group }));
        if (stored) log.patchGroup(group.name, { name: stored });
      },
    });
  };

  // Into Recently deleted whole: its settings stay saved under its name.
  const restoreGroup = ({ name, gone }) => {
    gone.forEach((id) => log.patchExercise(id, { archived: null }));
    log.patchGroup(name, { deleted: null, gone: null });
  };
  const deleteWholeGroup = (name) => {
    const members = membersOf(name);
    const stored = log.groupSettings[log.groupKey(name)]?.name || null;
    const gone = members.map((t) => t.id);
    setTuning(null);
    setView(null);
    if (session && sameName(session.group, name)) setSession(null);
    members.forEach((t) => log.patchExercise(t.id, { archived: true }));
    log.patchGroup(name, { name, deleted: true, gone: Object.fromEntries(gone.map((id) => [id, true])) });
    setToast({
      text: `${name} deleted`,
      undo: () => {
        restoreGroup({ name, gone });
        log.patchGroup(name, { name: stored });
      },
    });
  };
  const purgeGroup = ({ name, gone }) => {
    gone.forEach((id) => log.deleteExercise(id));
    log.deleteGroup(name);
    setPurging(null);
  };

  // The group as one log again. Its exercises move to Recently deleted with
  // their entries; a log already named like the group is the one that stays.
  const membersOf = (name) => log.allExercises.filter((t) => !t.hidden && !t.archived && sameName(t.group, name));
  const makeSingle = async (name) => {
    const members = membersOf(name);
    const main = members.find((t) => sameName(t.name, name));
    const before = log.groupSettings[log.groupKey(name)] || {};
    const others = members.filter((t) => t !== main);
    setTuning(null);
    setView(null);
    if (session && sameName(session.group, name)) setSession(null);
    others.forEach((t) => log.patchExercise(t.id, { group: "", archived: true, autoGrouped: true }));
    log.patchGroup(name, { name: null, workout: false });
    const weekly = before.weekly || main?.weekly || null;
    const kept = main || findSame(log.allExercises, name, "");
    let id = kept?.id;
    if (kept) log.patchExercise(id, { group: "", archived: null, autoGrouped: true, weekly });
    else {
      id = await log.addExercise({ name, kind: "check", better: "more", autoGrouped: true });
      if (weekly) log.patchExercise(id, { weekly });
    }
    setToast({
      text: `${name} is a single log now`,
      undo: () => {
        others.forEach((t) => log.patchExercise(t.id, { group: t.group, archived: null }));
        log.patchExercise(id, main ? { group: main.group } : { archived: true });
        log.patchGroup(name, { name: before.name || null, workout: before.workout ?? null });
      },
    });
  };
  const removeLog = (exercise) => {
    log.patchExercise(exercise.id, { archived: true });
    setToast({ text: `${exercise.name} deleted`, undo: () => log.patchExercise(exercise.id, { archived: null }) });
  };

  const { drag, editing: arranging, picked, done: stopArranging, handlers: dragHandlers, targetHandlers } = useHoldDrag((id, target) => {
    if (target === "out") moveTo([id], "");
    else if (target.startsWith("g:")) moveTo([id], target.slice(2));
    else setNaming([id, target]);
  });
  useEffect(() => stopArranging(), [view, stopArranging]);
  const nameGroup = (name) => {
    const typed = name.trim();
    const existing = grouped.groups.find((group) => group.name.toLowerCase() === typed.toLowerCase());
    if (typed) moveTo(naming, existing?.name || typed);
    setNaming(null);
  };

  // Goals belong to a tracker or a group; a group's card shows its trackers' goals too.
  const goalsFor = (trackers, group) =>
    log.goals.filter(
      (goal) =>
        goal.type !== "weekly" &&
        ((group && goal.group && goal.group.toLowerCase() === group.toLowerCase()) ||
          trackers.some((t) => t.id === goal.trackerId))
    );

  // Each typed part goes to its log, creating the ones that are new.
  const saveTyped = async (group, rows) => {
    setQuickWorkout(false);
    const made = {};
    const saved = [];
    for (const { item, tracker, target, entry } of rows) {
      let id = tracker?.id || made[target.name];
      if (!id) {
        const same = findSame(log.allExercises, target.name, group);
        if (same) {
          if (same.archived) log.patchExercise(same.id, { archived: null });
          id = same.id;
        }
      }
      if (!id) {
        id = await log.addExercise({ ...target, group });
        made[target.name] = id;
      }
      saved.push([id, await log.logSet(id, entry.value, item.at, entry.x)]);
    }
    setToast({
      text: `${group}: ${rows.map((row) => row.target.name).join(", ")} saved`,
      undo: () => saved.forEach(([id, setId]) => log.deleteSet(id, setId)),
    });
  };

  const openActivity = (exercise) => {
    if (exercise.kind === "check" && !exercise.ongoing && !activeFields(exercise).length) {
      log.logSet(exercise.id, 1, Date.now(), {}).then((id) =>
        setToast({ text: `${exercise.name} logged`, undo: () => log.deleteSet(exercise.id, id) })
      );
      return;
    }
    openTracker(exercise.id);
  };

  if (log.isLoading) {
    return <div className="text-muted-foreground text-center py-10 text-sm">loading your log…</div>;
  }

  const cards = [
    ...grouped.groups.map((group) => ({
      key: `g:${group.name}`,
      title: group.name,
      trackers: group.trackers,
      weekly: groupWeekly(group.name),
      goals: goalsFor(group.trackers, group.name),
      status: (() => {
        const last = group.trackers.flatMap((t) => setsById[t.id] || []).sort((a, b) => b.at - a.at)[0];
        return { text: last ? `Last ${dateKeyOf(last.at) === today ? "today" : new Date(last.at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}` : "Nothing logged yet" };
      })(),
      open: () => setView(group.name),
    })),
    ...grouped.loose
      .filter((exercise) => !exercise.hidden)
      .map((exercise) => ({
        key: exercise.id,
        title: exercise.name,
        trackers: [exercise],
        weekly: exercise.weekly,
        goals: goalsFor([exercise]),
        status: trackerStatus(exercise, setsById[exercise.id] || []),
        open: () => openActivity(exercise),
      })),
  ].sort((a, b) => Math.min(...a.trackers.map((t) => t.createdAt)) - Math.min(...b.trackers.map((t) => t.createdAt)) || 0);

  const home = (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-2xl font-semibold text-foreground">Log</h2>
        <div className="flex items-center gap-1">
          <button onClick={() => {
            setPurging(null);
            setOptions(true);
          }} aria-label="Log options" className="p-2 rounded-lg text-muted-foreground hover:bg-muted">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
          {arranging && (
            <button onClick={stopArranging} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
              Done
            </button>
          )}
          {!arranging && !adding && (
            <button onClick={() => setAdding(true)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-primary hover:bg-muted">
              + New
            </button>
          )}
        </div>
      </div>

      {(adding || cards.length === 0) && (
        <div className="bg-card shadow rounded-2xl p-4">
          {cards.length === 0 && !adding && (
            <>
              <p className="text-foreground font-medium">Track anything you do.</p>
              <p className="text-sm text-muted-foreground mt-1 mb-4">A workout, a headache, how you slept. Add one and log it in a tap.</p>
            </>
          )}
          <NewExercise onAdd={addExercise} onAddGroup={addGroup} onCancel={cards.length ? () => setAdding(false) : null} autoFocus={adding} />
        </div>
      )}

      {naming && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            nameGroup(event.currentTarget.elements.group.value);
          }}
        >
          <input
            name="group"
            autoFocus
            onBlur={(event) => nameGroup(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setNaming(null)}
            enterKeyHint="done"
            autoComplete="off"
            aria-label="New group name"
            placeholder="Name the group"
            className="w-full border-b border-primary bg-transparent px-1 py-2 text-base text-foreground focus:outline-none"
          />
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {cards.map((card) => {
          // Groups take drops; only loose trackers can be picked up.
          const loose = !card.key.startsWith("g:");
          return (
            <div
              key={card.key}
              data-drop={card.key}
              {...(loose ? dragHandlers(card.key, card.title) : targetHandlers(card.key))}
              className={`relative grid rounded-3xl ${
                drag?.over === card.key || picked === card.key
                  ? "ring-2 ring-primary"
                  : arranging && loose
                  ? "outline-dashed outline-1 outline-muted-foreground/50"
                  : ""
              } ${drag?.id === card.key ? "opacity-40" : ""}`}
            >
              <ActivityCard
                title={card.title}
                status={card.status}
                weekly={card.weekly}
                goals={card.goals}
                trackers={card.trackers}
                setsById={setsById}
                onOpen={card.open}
                onOpenGoal={setGoalOpen}
                showStreaks={prefs.logStreaks}
              />
              {arranging && (
                <RemoveButton
                  label={loose ? `Remove ${card.title}` : `Delete ${card.title} group`}
                  onClick={() => (loose ? removeLog(card.trackers[0]) : removeGroup({ name: card.title }))}
                />
              )}
            </div>
          );
        })}
      </div>
      {grouped.loose.length > 0 && cards.length > 1 && (
        <p className="px-1 text-xs text-muted-foreground">
          {arranging ? "Drag one onto another, or tap one and then where it goes." : "Hold one to group them."}
        </p>
      )}
    </div>
  );

  const pageGroup = view ? grouped.groups.find((group) => group.name === view) : null;
  const planned = pageGroup ? exercisesIn(pageGroup.trackers) : [];
  const building = pageGroup ? isWorkout(pageGroup.name) : false;
  const empty = building && planned.length === 0;
  const groupPage = pageGroup && (
    <div className={`space-y-4 ${NO_SELECT}`}>
      <div className="flex items-center gap-2 px-1">
        <button onClick={() => setView(null)} aria-label="Back to log" className="-ml-2 p-2 rounded-lg text-muted-foreground hover:bg-muted">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h2 className="min-w-0 flex-1 text-2xl font-semibold text-foreground truncate">{pageGroup.name}</h2>
        <button onClick={() => setTuning(pageGroup.name)} aria-label={`${pageGroup.name} settings`} className="p-2 rounded-lg text-muted-foreground hover:bg-muted">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />
          </svg>
        </button>
        {arranging && (
          <button onClick={stopArranging} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
            Done
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => startSession({ ...pageGroup, trackers: pageGroup.trackers.filter((t) => !t.hidden) })} disabled={empty} className="h-14 rounded-2xl bg-primary text-primary-foreground font-semibold active:scale-[0.98] transition disabled:opacity-30">
          Start
        </button>
        <button onClick={() => setQuickWorkout(true)} className="h-14 rounded-2xl bg-card shadow text-foreground font-semibold active:scale-[0.98] transition">
          Log
        </button>
      </div>

      {!empty && (
        <>
      <div className="bg-card shadow rounded-3xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">This week</p>
            <p className="mt-1 text-4xl font-semibold tabular-nums text-foreground">
              {weeklyText(pageGroup.trackers, setsById, groupWeekly(pageGroup.name) || 1).current}
              <span className="text-xl text-muted-foreground font-normal">
                {groupWeekly(pageGroup.name) ? ` of ${groupWeekly(pageGroup.name)}` : " days"}
              </span>
            </p>
          </div>
        </div>
        {groupWeekly(pageGroup.name) > 0 && prefs.logStreaks && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <StreakPill trackers={pageGroup.trackers} setsById={setsById} goal={groupWeekly(pageGroup.name)} />
            {weeklyText(pageGroup.trackers, setsById, groupWeekly(pageGroup.name)).best > 0 && (
              <span>best streak, in weeks: {weeklyText(pageGroup.trackers, setsById, groupWeekly(pageGroup.name)).best}</span>
            )}
          </div>
        )}
        <div className="mt-4">
          <DayBars trackers={pageGroup.trackers} setsById={setsById} />
        </div>
        <div className="mt-5">
          <Heatmap trackers={pageGroup.trackers} setsById={setsById} />
        </div>
      </div>

      <div className="bg-card shadow rounded-3xl p-5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold text-muted-foreground">Goals</h3>
          <button onClick={() => setGoalAdding(true)} className="text-sm font-medium text-primary">+ Goal</button>
        </div>
        {goalsFor(pageGroup.trackers, pageGroup.name).length > 0 && (
          <div className="mt-2 divide-y divide-border">
            {goalsFor(pageGroup.trackers, pageGroup.name).map((goal) => (
              <GoalRow key={goal.id} goal={goal} trackers={pageGroup.trackers} setsById={setsById} onOpen={() => setGoalOpen(goal)} />
            ))}
          </div>
        )}
      </div>

        </>
      )}
      <div className="bg-card shadow rounded-3xl p-2">
        <div>
          {planned.map((exercise) => (
              <div
                key={exercise.id}
                {...dragHandlers(exercise.id, exercise.name)}
                className={`flex items-center rounded-xl ${
                  picked === exercise.id ? "ring-2 ring-primary" : arranging ? "outline-dashed outline-1 outline-muted-foreground/50" : ""
                } ${drag?.id === exercise.id ? "opacity-40" : ""}`}
              >
                <ul className="min-w-0 flex-1">
                  <ExerciseRow exercise={exercise} sets={setsById[exercise.id] || []} onOpen={() => openActivity(exercise)} />
                </ul>
                <button
                  data-remove
                  onClick={() => removeLog(exercise)}
                  aria-label={`Remove ${exercise.name}`}
                  className="h-11 w-11 flex flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground/60 hover:bg-muted hover:text-destructive active:bg-muted"
                >
                  <TrashIcon />
                </button>
              </div>
          ))}
        </div>
        {arranging && (
          <button
            onClick={() => {
              removeGroup(pageGroup);
              stopArranging();
              setView(null);
            }}
            className="w-full py-2 text-sm text-destructive"
          >
            Delete group (keeps its logs)
          </button>
        )}
        {arranging && (
          <button
            data-drop="out"
            {...targetHandlers("out")}
            className={`m-1 w-[calc(100%-0.5rem)] rounded-xl border border-dashed py-4 text-center text-sm ${
              drag?.over === "out" || picked ? "border-primary text-primary" : "border-border text-muted-foreground"
            }`}
          >
            Remove from {pageGroup.name}
          </button>
        )}
        {adding ? (
          <div className="p-2">
            <NewExercise onAdd={addExercise} onCancel={() => setAdding(false)} />
          </div>
        ) : (
          isWorkout(pageGroup.name) ? (
            <ExerciseSearch
              key={pageGroup.name}
              trackers={planned}
              autoFocus={empty}
              first={empty}
              onPick={(row) => (row.tracker ? openActivity(row.tracker) : addToGroup(pageGroup.name, row.fields))}
            />
          ) : (
            <button onClick={() => setAdding(true)} className="w-full text-left px-3 py-3 text-sm font-medium text-primary">
              + Add log
            </button>
          )
        )}
      </div>
    </div>
  );

  const fields =
    current && activeFields(current).length ? (
      <Fields exercise={current} values={extras} onChange={setExtras} />
    ) : null;

  const start = () => {
    const at = whenDrafts[current.id] || Date.now();
    setWhenDrafts((all) => ({ ...all, [current.id]: null }));
    log.logSet(current.id, 1, at, cleanExtras(current, extras));
  };
  const stopOngoing = () => {
    const end = Date.now();
    log.endEntry(current.id, ongoing.id, end);
    // A timed one is worth however long it ran.
    if (current.kind === "time") log.editSet(current.id, ongoing.id, Math.max(1, Math.round((end - ongoing.at) / 1000)), undefined, ongoing.at);
  };
  const bigButton = "w-full h-20 rounded-2xl text-xl font-semibold active:scale-[0.98] transition";

  const seconds = current?.kind === "time" ? secondsFromDigits(draft) : 0;
  const entry = !current ? null : inSets(current) ? (
    <SetPanel
      key={`${current.id}:${(setsById[current.id] || []).length}`}
      exercise={current}
      sets={sets}
      since={session.startedAt}
      settings={{ ...sessionSettings, sets: targetOf(current) }}
      liveAt={session.live?.id === current.id ? session.live.at : null}
      pausedAt={session.paused}
      pauseButton={
        (session.live?.id === current.id || session.rest) && (
          <PauseButton large paused={Boolean(session.paused)} what={session.rest ? "rest" : "set"} onClick={togglePause} />
        )
      }
      onStart={() => startSet(current.id)}
      onLog={logWorkoutSet}
    />
  ) : ongoing ? (
    <div className="flex w-full flex-col items-center gap-4 py-4">
      <p className="text-6xl font-semibold tabular-nums text-foreground">{formatSpan(Date.now() - ongoing.at)}</p>
      <p className="text-sm text-muted-foreground">since {startTime(ongoing.at)}</p>
      <button onClick={stopOngoing} className={`${bigButton} bg-destructive text-destructive-foreground`}>
        Stop
      </button>
    </div>
  ) : current.ongoing && current.kind !== "scale" ? (
    <div className="w-full space-y-4 py-4">
      {fields}
      <button onClick={start} className={`${bigButton} bg-primary text-primary-foreground`}>
        Start
      </button>
    </div>
  ) : current.kind === "time" ? (
    <TimeEntry
      digits={draft}
      onChange={setDraft}
      onDone={() => save(seconds)}
      below={runDistance && seconds ? `pace ${formatPace(current, seconds / runDistance)}` : null}
    >
      {fields}
    </TimeEntry>
  ) : current.kind === "scale" ? (
    <ScaleEntry value={draft} onChange={setDraft} onDone={() => save(draft)} action={current.ongoing ? "Start" : "Save"}>
      {fields}
    </ScaleEntry>
  ) : current.kind === "check" ? (
    <CheckEntry onDone={() => save(1)} doneToday={todaySets.length}>
      {fields}
    </CheckEntry>
  ) : (
    <Counter value={draft} onChange={setDraft} onDone={() => save(draft)} best={countBest}>
      {fields}
    </Counter>
  );

  const nextText =
    target === null
      ? null
      : isRun(current)
      ? `beat ${formatDuration(target)} for ${formatDistance(runDistance, runField.unit)}`
      : current.kind === "count" && current.better === "more"
      ? `try ${target} in a set`
      : `beat ${formatValue(current, target)}`;

  const logPanel = current && (
    <>
      {entry}
      {current.library && <HowTo key={current.library} id={current.library} />}
      {!ongoing && <WhenPicker value={whenDrafts[current.id] || null} onChange={(at) => setWhenDrafts((all) => ({ ...all, [current.id]: at }))} />}
      {nextText && !current.ongoing && <p className="mt-2 text-center text-sm text-muted-foreground">next: {nextText}</p>}
    </>
  );

  // Weeks in a row when there's a weekly goal, days in a row otherwise.
  const streakUnit = current?.weekly > 0 ? "week" : "day";
  const bestStreak = !current
    ? 0
    : current.weekly > 0
    ? weekStreak(daysWithEntries([current], setsById), current.weekly).best
    : bestDayStreak(daysWithEntries([current], setsById));

  const removeSet = (removed) => {
    const exercise = current;
    log.deleteSet(exercise.id, removed.id);
    setEditing(null);
    setToast({ text: "Entry deleted", undo: () => log.restoreSet(exercise.id, removed) });
  };

  const addPast = async ({ value, x, at }) => {
    const exercise = current;
    const id = await log.logSet(exercise.id, value, at, cleanExtras(exercise, x));
    setToast({ text: `${exercise.name} added`, undo: () => log.deleteSet(exercise.id, id) });
  };

  const historyPanel = current && (
    <>
      {(bestStreak > 0 || current.weekly > 0) && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          {bestStreak > 0 ? (
            <span className="text-sm text-muted-foreground">
              best streak{" "}
              <span className="tabular-nums text-foreground font-medium">
                {bestStreak} {streakUnit}
                {bestStreak === 1 ? "" : "s"}
              </span>
            </span>
          ) : (
            <span />
          )}
          {current.weekly > 0 && <StreakLine trackers={[current]} setsById={setsById} goal={current.weekly} />}
        </div>
      )}
      <History
        exercise={current}
        sets={sets}
        onEditSet={setEditing}
        onChangeSet={(set, value, at) => log.editSet(current.id, set.id, value, undefined, at)}
        onDeleteSet={removeSet}
        onAdd={addPast}
      />
    </>
  );

  const doneIn = (exercise) => (setsById[exercise.id] || []).filter((set) => set.at >= session.startedAt);
  const setText = (exercise, set) => (set.x?.weight ? `${entryText(exercise, set)}×${set.x.weight}` : entryText(exercise, set));
  // The rest of the workout in order from here, finished ones last.
  const queue = () => {
    const from = sessionTrackers.findIndex((t) => t.id === current?.id);
    const order = [...sessionTrackers.slice(from + 1), ...sessionTrackers.slice(0, Math.max(0, from))];
    return [...order.filter((t) => !isOver(t)), ...order.filter((t) => isOver(t))].map((t) => [t, isOver(t)]);
  };

  const sessionView = session && (
    <div className={`space-y-3 ${NO_SELECT}`}>
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-foreground truncate">{session.group}</h2>
          <p className="text-xs text-muted-foreground">
            <Elapsed since={session.startedAt} pausedAt={session.paused} pausedMs={session.pausedMs} />
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
          <PauseButton paused={Boolean(session.paused)} what="workout" onClick={togglePause} />
          <button
            onClick={() => (sessionEntries().length ? setCancelling(true) : cancelSession(false))}
            className="rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            onClick={finishSession}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground active:scale-95 transition"
          >
            Finish
          </button>
        </div>
      </div>
      {cancelling && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm">
          <span className="text-foreground">
            Remove the {sessionEntries().length} entr{sessionEntries().length === 1 ? "y" : "ies"} from this session?
          </span>
          <span className="flex gap-1">
            <button onClick={() => cancelSession(false)} className="rounded-lg px-3 py-1.5 text-foreground hover:bg-background">
              Keep them
            </button>
            <button onClick={() => cancelSession(true)} className="rounded-lg bg-destructive px-3 py-1.5 font-medium text-destructive-foreground">
              Remove
            </button>
          </span>
        </div>
      )}

      {(current || session.rest) && (
        <div
          role="region"
          aria-label="Current exercise"
          className="sticky top-[calc(3.5rem+1px+env(safe-area-inset-top))] lg:top-[calc(4rem+1px)] z-20 max-h-[75dvh] overflow-y-auto rounded-2xl bg-card p-3 shadow-lg"
        >
          {current && (
            <>
              <div className="flex items-center gap-2">
                <h3 className="min-w-0 flex-1 truncate px-1 text-lg font-semibold text-foreground">{current.name}</h3>
                <button
                  onClick={deleteCurrent}
                  aria-label={`Delete ${current.name}`}
                  className="h-10 w-10 flex flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <TrashIcon />
                </button>
              </div>
              {doneIn(current).length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5 px-1">
                  {doneIn(current).map((set, i) => (
                    <button
                      key={set.id}
                      onClick={() => removeSet(set)}
                      aria-label={`Delete set ${i + 1}, ${setText(current, set)}`}
                      className="rounded-full bg-muted px-2.5 py-1 text-xs tabular-nums text-foreground hover:bg-destructive/10"
                    >
                      {setText(current, set)} <span className="text-muted-foreground">×</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {session.rest && (
            <RestBar
              rest={session.rest}
              pausedAt={session.paused}
              label={byId(session.rest.next)?.name}
              onAdd={(s) =>
                setSession((old) => {
                  if (!old?.rest) return old;
                  // Taking time off stops at now, so the next set still starts.
                  const until = Math.max(old.paused || Date.now(), old.rest.until + s * 1000);
                  return { ...old, rest: { ...old.rest, until, seconds: Math.max(1, old.rest.seconds + s) } };
                })
              }
              onEnd={endRest}
            />
          )}
          {entry}
          {current && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              {inSets(current) && (
                <button onClick={() => setAdjusting(true)} aria-haspopup="dialog" aria-label="Adjust sets and rest" className="rounded-lg px-1 py-2 tabular-nums hover:text-foreground">
                  {[targetOf(current) > 0 && `${targetOf(current)} sets`, `rest ${sessionSettings.rest ? formatDuration(sessionSettings.rest) : "off"}`].filter(Boolean).join(" · ")}
                </button>
              )}
              {current.library && <HowTo key={current.library} id={current.library} className="" />}
              <button onClick={leaveEarly} className="ml-auto rounded-lg px-1 py-2 text-sm font-medium text-primary">
                {isWorkout(session.group) && !queued.length ? "Done with this" : "Next exercise"}
              </button>
            </div>
          )}
          {current && target !== null && !inSets(current) && <p className="mt-3 text-center text-sm text-muted-foreground">next: {nextText}</p>}
        </div>
      )}

      {isWorkout(session.group) ? (
        <>
          {queued.length > 0 && (
            <div className="rounded-2xl bg-card p-2 shadow" role="group" aria-label="Up next">
              <p className="px-3 pt-1 text-xs font-semibold text-muted-foreground">Up next</p>
              <ReorderList items={queued} sortable onReorder={(ids) => setSession((old) => ({ ...old, queue: ids }))}>
                {(exercise) => (
                  <div className="flex items-center">
                    <button onClick={() => pin(exercise)} className="min-w-0 flex-1 truncate px-2 py-3 text-left text-base font-medium text-foreground">
                      {exercise.name}
                    </button>
                    <button
                      onClick={() => setSession((old) => ({ ...old, queue: old.queue.filter((id) => id !== exercise.id) }))}
                      aria-label={`Take ${exercise.name} off the queue`}
                      className="h-11 w-11 flex-shrink-0 rounded-lg text-lg text-muted-foreground/60 hover:bg-muted"
                    >
                      ×
                    </button>
                  </div>
                )}
              </ReorderList>
            </div>
          )}
          <div className="rounded-2xl bg-card p-2 shadow">
            {!current && (
              <p className="px-3 pt-1 text-sm text-muted-foreground">{sessionEntries().length ? "Pick your next exercise" : "Pick your first exercise"}</p>
            )}
            <div className="flex flex-wrap gap-1.5 px-2 pt-2" role="group" aria-label="Your exercises">
              {sessionTrackers
                .filter((t) => t.id !== current?.id && !queued.includes(t))
                .map((exercise) => (
                  <button
                    key={exercise.id}
                    onClick={() => pick(exercise)}
                    className="rounded-full bg-muted px-3 py-2 text-sm text-foreground active:scale-95 transition"
                  >
                    {exercise.name}
                    {doneIn(exercise).length > 0 && <span className="ml-1.5 text-xs text-muted-foreground">✓ {doneIn(exercise).length}</span>}
                  </button>
                ))}
            </div>
            <ExerciseSearch trackers={sessionTrackers} onPick={pickInSession} autoFocus={sessionTrackers.length === 0} />
          </div>
        </>
      ) : (
        <div className="rounded-2xl bg-card p-2 shadow">
          {!current && sessionTrackers.length > 0 && <p className="px-3 pt-2 text-sm text-muted-foreground">Tap one to do more, or finish.</p>}
          <ul className="divide-y divide-border">
            {queue().map(([exercise, over]) => (
              <li key={exercise.id}>
                <button onClick={() => pin(exercise)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                  <span className={`min-w-0 flex-1 truncate text-base ${over ? "text-muted-foreground line-through" : "font-medium text-foreground"}`}>
                    {exercise.name}
                  </span>
                  <span className="flex-shrink-0 max-w-[55%] truncate text-sm tabular-nums text-muted-foreground">
                    {doneIn(exercise).map((set) => setText(exercise, set)).join(" · ") || "—"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {sessionTrackers.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No exercises yet.</p>}
        </div>
      )}
    </div>
  );


  return (
    <div className="max-w-3xl mx-auto">
      {log.error && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-destructive/10 text-destructive p-3 rounded-md text-sm">
          <span>{log.error}</span>
          <button onClick={log.clearError} className="text-xs font-medium hover:underline">ok</button>
        </div>
      )}

      {session ? sessionView : groupPage || home}

      {drag && (
        <div
          className="pointer-events-none fixed z-[70] -translate-x-1/2 -translate-y-[130%] rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
          style={{ left: drag.x, top: drag.y }}
        >
          {drag.label}
        </div>
      )}

      {quickId && current && !session && (
        <TrackerSheet
          title={current.name}
          panel={editing ? "edit" : panel}
          onPanel={(next) => {
            setEditing(null);
            setPanel(next);
          }}
          onBack={() => (editing ? setEditing(null) : setPanel("log"))}
          onClose={() => {
            setQuickId(null);
            setEditing(null);
          }}
        >
          {editing ? (
            <EditSet
              key={editing.id}
              exercise={current}
              set={editing}
              onSave={(value, x, at) => {
                // Keep what's saved in fields that are switched off.
                const off = current.fields.filter((f) => !f.on && editing.x?.[f.id] !== undefined);
                log.editSet(current.id, editing.id, value, { ...Object.fromEntries(off.map((f) => [f.id, editing.x[f.id]])), ...x }, at);
                setEditing(null);
              }}
              onDelete={() => removeSet(editing)}
            />
          ) : panel === "settings" ? (
            <ExerciseSettings
              exercise={current}
              onRename={(name) => {
                if (findSame(log.allExercises, name, current.group, current.id)) setToast({ text: `${name} already exists` });
                else log.patchExercise(current.id, { name });
              }}
              onBetter={(better) => log.patchExercise(current.id, { better })}
              onWeekly={(weekly) => log.patchExercise(current.id, { weekly: weekly || null })}
              onOngoing={(on) => log.patchExercise(current.id, { ongoing: on || null })}
              onExport={() => download(`${current.name.toLowerCase().replace(/\W+/g, "-")}.csv`, toCsv(current, setsById[current.id] || []))}
              onAddField={(field) => log.addField(current.id, field)}
              onPatchField={(fieldId, changes) => log.patchField(current.id, fieldId, changes)}
              onRemoveField={(fieldId) => log.removeField(current.id, fieldId)}
              onMakeGroup={
                !current.group && saysWorkout(current.name)
                  ? () => {
                      log.patchGroup(current.name, { name: current.name, workout: true });
                      log.patchExercise(current.id, { group: current.name, autoGrouped: true });
                      setQuickId(null);
                      setView(current.name);
                    }
                  : undefined
              }
              onDelete={() => {
                removeLog(current);
                setQuickId(null);
              }}
            />
          ) : panel === "history" ? (
            historyPanel
          ) : (
            logPanel
          )}
        </TrackerSheet>
      )}

      {quickWorkout && pageGroup && (
        <GroupLogSheet
          group={pageGroup.name}
          workout={isWorkout(pageGroup.name)}
          trackers={exercisesIn(pageGroup.trackers)}
          onClose={() => setQuickWorkout(false)}
          onSave={(rows) => saveTyped(pageGroup.name, rows)}
        />
      )}

      {adjusting && current && inSets(current) && (
        <Sheet title="Sets and rest" onClose={() => setAdjusting(false)}>
          <div className={`space-y-4 ${NO_SELECT}`}>
            {targetOf(current) > 0 && (
              <div role="group" aria-label="Sets today">
                <p className="mb-1.5 text-sm text-foreground">Sets of {current.name} today</p>
                <div className="flex flex-wrap gap-1.5">
                  {[...new Set([1, 2, 3, 4, 5, 6, targetOf(current)])].sort((a, b) => a - b).map((n) => (
                    <Chip key={n} on={targetOf(current) === n} disabled={n <= countOf(current)} onClick={() => planSets(n)}>
                      {n}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            <div role="group" aria-label="Rest">
              <p className="mb-1.5 text-sm text-foreground">Rest between sets</p>
              <div className="flex flex-wrap gap-1.5">
                {[0, ...REST_CHOICES].map((seconds) => (
                  <Chip key={seconds} on={sessionSettings.rest === seconds} onClick={() => log.patchGroup(session.group, { rest: seconds })}>
                    {seconds ? formatDuration(seconds) : "Off"}
                  </Chip>
                ))}
              </div>
            </div>
          </div>
        </Sheet>
      )}

      {tuning && (
        <WorkoutSettings
          group={tuning}
          enabled={isWorkout(tuning)}
          settings={settingsOf(tuning)}
          weekly={groupWeekly(tuning)}
          onWeekly={(n) => log.setGroupWeekly(tuning, n)}
          others={membersOf(tuning).filter((t) => !sameName(t.name, tuning)).length}
          onChange={(changes) => log.patchGroup(tuning, changes)}
          onSingle={() => makeSingle(tuning)}
          onDelete={() => deleteWholeGroup(tuning)}
          onClose={() => setTuning(null)}
        />
      )}

      {options && (
        <Sheet title="Log options" onClose={() => setOptions(false)}>
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm text-foreground">Show streaks</span>
              <span className="block text-xs text-muted-foreground">Weekly charts and streak counts on your cards</span>
            </span>
            <button
              role="switch"
              aria-checked={prefs.logStreaks}
              aria-label="Show streaks"
              onClick={() => setPref("logStreaks", !prefs.logStreaks)}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${prefs.logStreaks ? "bg-primary" : "bg-muted-foreground/40"}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${prefs.logStreaks ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </label>
          {(archived.length > 0 || deletedGroups.length > 0) && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="text-xs text-muted-foreground mb-1">Recently deleted</p>
              {deletedGroups.map((group) => (
                <DeletedRow
                  key={`g:${group.name}`}
                  name={group.name}
                  hint={`group · ${group.gone.length} log${group.gone.length === 1 ? "" : "s"}`}
                  asking={purging === `g:${group.name}`}
                  onAsk={(on) => setPurging(on ? `g:${group.name}` : null)}
                  onRestore={() => restoreGroup(group)}
                  onPurge={() => purgeGroup(group)}
                />
              ))}
              {archived.map((exercise) => (
                <DeletedRow
                  key={exercise.id}
                  name={exercise.name}
                  asking={purging === exercise.id}
                  onAsk={(on) => setPurging(on ? exercise.id : null)}
                  onRestore={() => log.patchExercise(exercise.id, { archived: null })}
                  onPurge={() => {
                    log.deleteExercise(exercise.id);
                    setPurging(null);
                  }}
                />
              ))}
            </div>
          )}
        </Sheet>
      )}

      {goalAdding && (
        <GoalSheet
          trackers={pageGroup ? pageGroup.trackers.filter((t) => !t.hidden) : exercises.filter((t) => !t.hidden)}
          groups={pageGroup ? [pageGroup.name] : grouped.groups.map((group) => group.name)}
          currentBest={(tracker, distance) => reachValue({ distance }, tracker, setsById[tracker.id] || [])}
          onClose={() => setGoalAdding(false)}
          onSave={(goal) => {
            if (goal.type === "weekly") setWeekly(goal);
            else if (goal.type === "reach") {
              // Remember where you started (your best now, unless you typed one).
              const tracker = byId(goal.trackerId);
              const from = goal.from || (tracker ? reachValue(goal, tracker, setsById[tracker.id] || []) : null);
              log.addGoal(from ? { ...goal, from } : goal);
            } else log.addGoal(goal);
            setGoalAdding(false);
          }}
        />
      )}

      {goalEditing && (
        <GoalSheet
          initial={goalEditing}
          trackers={log.allExercises}
          groups={[]}
          currentBest={(tracker, distance) => reachValue({ distance }, tracker, setsById[tracker.id] || [])}
          onClose={() => setGoalEditing(null)}
          onSave={(changes) => {
            log.patchGoal(goalEditing.id, changes);
            setGoalEditing(null);
          }}
        />
      )}

      {goalOpen && (
        <GoalDetail
          goal={goalOpen}
          trackers={log.allExercises}
          setsById={setsById}
          onClose={() => setGoalOpen(null)}
          onEdit={() => {
            setGoalEditing(goalOpen);
            setGoalOpen(null);
          }}
          onDelete={() => {
            log.deleteGoal(goalOpen.id);
            setGoalOpen(null);
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed inset-x-3 sm:inset-x-auto sm:right-6 z-[65] ${
            quickId ? "top-[calc(0.75rem+env(safe-area-inset-top))]" : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6"
          } flex items-center gap-4 rounded-xl bg-foreground text-background px-4 py-3 shadow-lg sm:min-w-[18rem]`}
        >
          <span className={`flex-1 text-sm ${toast.best ? "font-semibold" : ""}`}>
            {toast.text}
          </span>
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo();
                setToast(null);
              }}
              className="text-sm font-semibold text-primary underline-offset-2 hover:underline"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default Log;
