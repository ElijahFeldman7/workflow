import React, { useCallback, useEffect, useMemo, useState } from "react";
import Counter from "./log/Counter";
import TimeEntry from "./log/TimeEntry";
import { CheckEntry, ScaleEntry } from "./log/QuickEntry";
import Fields from "./log/Fields";
import History from "./log/History";
import { EditSetSheet, ExerciseSheet, NewExercise, Sheet } from "./log/Sheets";
import { ActivityCard, DayBars, GoalRow, QuickWorkoutSheet, StreakPill, trackerStatus, weeklyText } from "./log/Cards";
import { useWorkPrefs } from "../lib/workPrefs";
import { GoalDetail, GoalSheet } from "./log/Goals";
import { GroupSheet, StreakLine } from "./log/Stats";
import { reachValue, toCsv } from "../lib/logStats";
import { useLog } from "../lib/useLog";
import { useWakeLock } from "../lib/useWakeLock";
import { useSwipe } from "../lib/useSwipe";
import {
  activeFields,
  beatsBest,
  bestValue,
  cleanExtras,
  dateKeyOf,
  describeExtras,
  distanceField,
  formatDistance,
  formatDuration,
  formatPace,
  formatValue,
  hasBests,
  isRun,
  lastSet,
  nextTarget,
  earlierTimes,
  formatSpan,
  groupTrackers,
  openEntry,
  runBests,
  sameDistance,
  secondsFromDigits,
  sessionSummary,
  startingExtras,
} from "../lib/log";
import { todayKey } from "../constants/work";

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
        now · log earlier?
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

const Log = ({ user }) => {
  const log = useLog(user);
  const { exercises, setsById } = log;
  const today = todayKey();

  const [chosenId, setChosenId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [extraDrafts, setExtraDrafts] = useState({});
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [managing, setManaging] = useState(false);
  const [toast, setToast] = useToast();
  const [whenDrafts, setWhenDrafts] = useState({});
  const [goalAdding, setGoalAdding] = useState(false);
  const [goalOpen, setGoalOpen] = useState(null);
  const [groupOpen, setGroupOpen] = useState(null);
  const [view, setView] = useState(null); // a group's page, by name
  const [quickId, setQuickId] = useState(null); // tracker open in the quick sheet
  const [options, setOptions] = useState(false);
  const [quickWorkout, setQuickWorkout] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [prefs, setPref] = useWorkPrefs();
  const [session, setSessionState] = useState(() => (user?.uid ? readSession(user.uid) : null));
  const setSession = useCallback(
    (value) => {
      setSessionState(value);
      writeSession(user?.uid, value);
    },
    [user]
  );

  // Older "every week" goals become the weekly target they always meant.
  useEffect(() => {
    if (log.isLoading) return;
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

  // A fixed order while working out, so rows don't jump as you log.
  const sessionTrackers = session
    ? exercises
        .filter((exercise) => !exercise.hidden && exercise.group.toLowerCase() === session.group.toLowerCase())
        .sort((a, b) => a.createdAt - b.createdAt)
    : [];
  const byId = (id) => exercises.find((exercise) => exercise.id === id) || null;
  const current = session
    ? sessionTrackers.find((exercise) => exercise.id === session.activeId) || null
    : byId(quickId) || byId(chosenId);

  useWakeLock(Boolean(current) || Boolean(session));

  const sets = useMemo(() => (current ? setsById[current.id] || [] : []), [current, setsById]);
  const todaySets = sets.filter((set) => dateKeyOf(set.at) === today);
  const draft = current ? drafts[current.id] ?? emptyDraft(current) : 0;
  const extras = current ? extraDrafts[current.id] ?? startingExtras(current, sets) : {};
  const runField = current ? distanceField(current) : null;
  const runDistance = runField ? Number(extras[runField.id]) || 0 : 0;
  const best = current ? bestText(current, sets, runDistance) : null;
  const target = current ? nextTarget(current, sets, today, runDistance) : null;
  const countBest = current?.kind === "count" ? bestValue(current, sets) : null;

  const setDraft = useCallback(
    (value) => current && setDrafts((all) => ({ ...all, [current.id]: value })),
    [current]
  );
  const setExtras = (value) => current && setExtraDrafts((all) => ({ ...all, [current.id]: value }));

  const save = useCallback(
    async (value) => {
      if (!current || !(value > 0)) return;
      const exercise = current;
      const clean = cleanExtras(exercise, extras);
      if (session) {
        const previousBest = beatsBest(exercise, setsById[exercise.id] || [], value, clean);
        if (previousBest !== null) setSession({ ...session, bests: (session.bests || 0) + 1 });
      }
      const previous = beatsBest(exercise, setsById[exercise.id] || [], value, clean);
      setDrafts((all) => ({ ...all, [exercise.id]: emptyDraft(exercise) }));
      // Distances and choices carry over to the next entry; the rest resets.
      setExtraDrafts((all) => {
        const keep = {};
        for (const field of activeFields(exercise)) {
          if (["distance", "choice", "multi"].includes(field.type) && clean[field.id] !== undefined) keep[field.id] = clean[field.id];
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
        if (quickId === exercise.id && exercise.kind !== "count") setQuickId(null);
      } catch {
        setDrafts((all) => ({ ...all, [exercise.id]: exercise.kind === "time" ? String(entry.value) : entry.value }));
      }
    },
    [current, extras, setsById, log, setToast, session, setSession, whenDrafts, quickId]
  );

  const grouped = groupTrackers(exercises);
  const groupWeekly = (name) => log.groupSettings[log.groupKey(name)]?.weekly || 0;
  const ongoing = current ? openEntry(current, sets) : null;

  // "Every week" is the same thing as a weekly target: set it there.
  const setWeekly = (goal) => {
    if (goal.group) log.setGroupWeekly(goal.group, goal.target);
    else if (goal.trackerId) log.patchExercise(goal.trackerId, { weekly: goal.target });
  };

  const startSession = (group) => {
    const first = [...group.trackers].sort((a, b) => a.createdAt - b.createdAt)[0];
    setSession({ group: group.name, startedAt: Date.now(), activeId: first?.id || null, bests: 0 });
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
    setChosenId(null);
    if (discard && entries.length) {
      setToast({ text: `Workout cancelled, ${entries.length} entr${entries.length === 1 ? "y" : "ies"} removed`, undo: () => entries.forEach(([trackerId, set]) => log.restoreSet(trackerId, set)) });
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
    setChosenId(null);
  };

  const index = current ? exercises.findIndex((exercise) => exercise.id === current.id) : -1;
  const swipe = useSwipe({
    enabled: false,
    onLeft: () => setChosenId(exercises[(index + 1) % exercises.length].id),
    onRight: () => setChosenId(exercises[(index - 1 + exercises.length) % exercises.length].id),
  });

  const addExercise = async (fields) => {
    const id = await log.addExercise(view ? { ...fields, group: view } : fields);
    setAdding(false);
    setQuickId(id);
  };

  // Goals belong to a tracker or a group; a group's card shows its trackers' goals too.
  const goalsFor = (trackers, group) =>
    log.goals.filter(
      (goal) =>
        goal.type !== "weekly" &&
        ((group && goal.group && goal.group.toLowerCase() === group.toLowerCase()) ||
          trackers.some((t) => t.id === goal.trackerId))
    );

  // The hidden "Other" tracker in a group holds workouts that aren't one of your exercises.
  const otherIn = (group) => exercises.find((e) => e.hidden && e.group.toLowerCase() === group.toLowerCase()) || null;
  const recentOther = (group) => {
    const other = otherIn(group);
    const names = [];
    for (const set of [...(other ? setsById[other.id] || [] : [])].reverse()) {
      const what = set.x?.what;
      if (what && !names.includes(what)) names.push(what);
      if (names.length >= 5) break;
    }
    return names;
  };
  const saveOther = async (group, { what, minutes, note }) => {
    let other = otherIn(group);
    const id =
      other?.id ||
      (await log.addExercise({
        name: "Other",
        kind: "check",
        better: "more",
        group,
        hidden: true,
        fields: [
          { id: "what", type: "note", label: "What" },
          { id: "minutes", type: "number", label: "Minutes", unit: "min" },
          { id: "note", type: "note", label: "Note" },
        ],
      }));
    const x = { what };
    if (minutes) x.minutes = minutes;
    if (note) x.note = note;
    const setId = await log.logSet(id, 1, Date.now(), x);
    setQuickWorkout(false);
    setToast({ text: `${group}: ${what}${minutes ? `, ${minutes} min` : ""} saved`, undo: () => log.deleteSet(id, setId) });
  };

  const openActivity = (exercise) => {
    if (exercise.kind === "check" && !activeFields(exercise).length) {
      log.logSet(exercise.id, 1, Date.now(), {}).then((id) =>
        setToast({ text: `${exercise.name} logged`, undo: () => log.deleteSet(exercise.id, id) })
      );
      return;
    }
    setQuickId(exercise.id);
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
  ].sort((a, b) => Math.min(...a.trackers.map((t) => t.createdAt)) - Math.min(...b.trackers.map((t) => t.createdAt)));

  const home = (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-2xl font-semibold text-foreground">Log</h2>
        <div className="flex items-center gap-1">
          <button onClick={() => setOptions(true)} aria-label="Log options" className="p-2 rounded-lg text-muted-foreground hover:bg-muted">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
          {!adding && (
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
          <NewExercise onAdd={addExercise} onCancel={cards.length ? () => setAdding(false) : null} autoFocus={adding} />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {cards.map((card) => (
          <ActivityCard
            key={card.key}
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
        ))}
      </div>
    </div>
  );

  const pageGroup = view ? grouped.groups.find((group) => group.name === view) : null;
  const groupPage = pageGroup && (
    <div className="space-y-4">
      <div className="flex items-center gap-2 px-1">
        <button onClick={() => setView(null)} aria-label="Back to log" className="-ml-2 p-2 rounded-lg text-muted-foreground hover:bg-muted">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h2 className="min-w-0 flex-1 text-2xl font-semibold text-foreground truncate">{pageGroup.name}</h2>
        <button onClick={() => setGroupOpen(pageGroup.name)} className="text-sm text-muted-foreground hover:text-foreground px-2 py-1">
          Weekly goal
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => setQuickWorkout(true)} className="h-14 rounded-2xl bg-primary text-primary-foreground font-semibold active:scale-[0.98] transition">
          Log a {pageGroup.name.toLowerCase()}
        </button>
        <button onClick={() => startSession({ ...pageGroup, trackers: pageGroup.trackers.filter((t) => !t.hidden) })} className="h-14 rounded-2xl bg-card shadow text-foreground font-semibold active:scale-[0.98] transition">
          Start {pageGroup.name.toLowerCase()}
        </button>
      </div>

      <div className="bg-card shadow rounded-3xl p-5">
        {groupWeekly(pageGroup.name) > 0 ? (
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">This week</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums text-foreground">
                {weeklyText(pageGroup.trackers, setsById, groupWeekly(pageGroup.name)).current}
                <span className="text-xl text-muted-foreground font-normal"> of {groupWeekly(pageGroup.name)}</span>
              </p>
            </div>
            <StreakPill trackers={pageGroup.trackers} setsById={setsById} goal={groupWeekly(pageGroup.name)} showStreak={prefs.logStreaks} />
          </div>
        ) : (
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">This week</p>
        )}
        <div className="mt-4">
          <DayBars trackers={pageGroup.trackers} setsById={setsById} />
        </div>
      </div>

      <div className="bg-card shadow rounded-3xl p-5">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Goals</h3>
          <button onClick={() => setGoalAdding(true)} className="text-sm font-medium text-primary">+ Goal</button>
        </div>
        {goalsFor(pageGroup.trackers, pageGroup.name).length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">A best to reach, like a 6:30 mile.</p>
        ) : (
          <div className="mt-2 divide-y divide-border">
            {goalsFor(pageGroup.trackers, pageGroup.name).map((goal) => (
              <GoalRow key={goal.id} goal={goal} trackers={pageGroup.trackers} setsById={setsById} onOpen={() => setGoalOpen(goal)} />
            ))}
          </div>
        )}
      </div>

      <div className="bg-card shadow rounded-3xl p-2">
        <div className="flex items-center justify-between px-2 pt-1 pb-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Exercises</h3>
        </div>
        <ul>
          {pageGroup.trackers
            .filter((t) => !t.hidden)
            .sort((a, b) => a.createdAt - b.createdAt)
            .map((exercise) => (
              <ExerciseRow key={exercise.id} exercise={exercise} sets={setsById[exercise.id] || []} onOpen={() => openActivity(exercise)} />
            ))}
        </ul>
        {adding ? (
          <div className="p-2">
            <NewExercise onAdd={addExercise} onCancel={() => setAdding(false)} />
          </div>
        ) : (
          <button onClick={() => setAdding(true)} className="w-full text-left px-3 py-3 text-sm font-medium text-primary">
            + Add exercise
          </button>
        )}
        {(() => {
          const other = otherIn(pageGroup.name);
          const recent = other ? [...(setsById[other.id] || [])].slice(-3).reverse() : [];
          return recent.length ? (
            <div className="border-t border-border px-3 py-2">
              <p className="text-xs text-muted-foreground mb-1">Other workouts</p>
              {recent.map((set) => (
                <p key={set.id} className="text-sm text-foreground">
                  {set.x?.what}
                  <span className="text-muted-foreground"> · {new Date(set.at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}{set.x?.minutes ? ` · ${set.x.minutes} min` : ""}</span>
                </p>
              ))}
            </div>
          ) : null;
        })()}
      </div>
    </div>
  );

  const fields =
    current && activeFields(current).length ? (
      <Fields exercise={current} values={extras} onChange={setExtras} />
    ) : null;

  const seconds = current?.kind === "time" ? secondsFromDigits(draft) : 0;
  const entry = !current ? null : current.kind === "time" ? (
    <TimeEntry
      digits={draft}
      onChange={setDraft}
      onDone={() => save(seconds)}
      below={runDistance && seconds ? `pace ${formatPace(current, seconds / runDistance)}` : null}
    >
      {fields}
    </TimeEntry>
  ) : current.kind === "scale" ? (
    <ScaleEntry value={draft} onChange={setDraft} onDone={() => save(draft)}>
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

  const logger = current && (
    <div className="bg-card shadow rounded-2xl p-4 sm:p-6" {...swipe}>
      <div className="flex items-center gap-2">
        <button
          onClick={() => setChosenId(null)}
          aria-label="Back to exercises"
          className="lg:hidden -ml-2 p-2 rounded-lg text-muted-foreground hover:bg-muted"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <button onClick={() => setManaging(true)} className="min-w-0 flex-1 text-left group" aria-label={`${current.name} options`}>
          <h2 className="text-xl font-semibold text-foreground truncate">
            {current.name}
            <span className="ml-2 text-sm font-normal text-muted-foreground/60 group-hover:text-muted-foreground">edit</span>
          </h2>
        </button>
        {best && (
          <span className="flex-shrink-0 text-sm text-muted-foreground">
            best <span className="tabular-nums text-foreground font-medium">{best}</span>
          </span>
        )}
      </div>

      {current.weekly > 0 && (
        <div className="mt-1">
          <StreakLine trackers={[current]} setsById={setsById} goal={current.weekly} />
        </div>
      )}

      {ongoing && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3">
          <span className="text-sm text-foreground">
            Ongoing since {startTime(ongoing.at)} · <span className="tabular-nums">{formatSpan(Date.now() - ongoing.at)}</span>
          </span>
          <button
            onClick={() => log.endEntry(current.id, ongoing.id)}
            className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-semibold text-destructive-foreground"
          >
            Ended
          </button>
        </div>
      )}

      <div className="py-4">
        {entry}
        <WhenPicker value={whenDrafts[current.id] || null} onChange={(at) => setWhenDrafts((all) => ({ ...all, [current.id]: at }))} />
      </div>

      <div className="space-y-2 text-sm border-t border-border pt-4">
        <div className="flex items-baseline gap-3">
          <span className="w-12 flex-shrink-0 text-muted-foreground">today</span>
          {todaySets.length ? (
            <span className="flex flex-wrap items-baseline gap-x-1 gap-y-1 tabular-nums text-foreground">
              {todaySets.map((set, i) => (
                <React.Fragment key={set.id}>
                  {i > 0 && <span className="text-muted-foreground/40">·</span>}
                  <button onClick={() => setEditing(set)} className="rounded px-1 hover:bg-muted text-left">
                    {entryText(current, set)}
                    {!isRun(current) && describeExtras(current, set) && (
                      <span className="ml-1 text-xs text-muted-foreground">{describeExtras(current, set)}</span>
                    )}
                  </button>
                </React.Fragment>
              ))}
              {current.kind === "count" && todaySets.length > 1 && (
                <span className="ml-2 text-muted-foreground">
                  = {todaySets.reduce((sum, set) => sum + set.value, 0)}
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground/60">nothing yet</span>
          )}
        </div>
        {target !== null && (
          <div className="flex items-baseline gap-3">
            <span className="w-12 flex-shrink-0 text-muted-foreground">next</span>
            <span className="text-foreground">
              {isRun(current)
                ? `beat ${formatDuration(target)} for ${formatDistance(runDistance, runField.unit)}`
                : current.kind === "count" && current.better === "more"
                ? `try ${target} in a set`
                : `beat ${formatValue(current, target)}`}
            </span>
          </div>
        )}
      </div>

      <div className="mt-6">
        <History exercise={current} sets={sets} onEditSet={setEditing} />
      </div>
    </div>
  );

  const sessionView = session && (
    <div className="bg-card shadow rounded-2xl p-3 sm:p-5">
      <div className="flex items-center justify-between gap-3 px-1 pb-3 border-b border-border">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-foreground truncate">{session.group}</h2>
          <p className="text-xs text-muted-foreground">started {startTime(session.startedAt)}</p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1">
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
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2.5 text-sm">
          <span className="text-foreground">
            Remove the {sessionEntries().length} entr{sessionEntries().length === 1 ? "y" : "ies"} from this workout?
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

      <ul className="divide-y divide-border">
        {sessionTrackers.map((exercise) => {
          const open = current?.id === exercise.id;
          const done = (setsById[exercise.id] || []).filter((set) => set.at >= session.startedAt);
          return (
            <li key={exercise.id}>
              <button
                onClick={() => setSession({ ...session, activeId: open ? null : exercise.id })}
                aria-expanded={open}
                className="w-full flex items-center gap-3 px-1 py-3.5 text-left"
              >
                <span className={`min-w-0 flex-1 truncate text-base font-medium ${open ? "text-primary" : "text-foreground"}`}>
                  {exercise.name}
                </span>
                <span className="flex-shrink-0 text-sm tabular-nums text-muted-foreground truncate max-w-[55%]">
                  {done.length
                    ? done.map((set) => entryText(exercise, set)).join(" · ")
                    : "—"}
                </span>
              </button>
              {open && (
                <div className="pb-5">
                  {entry}
                  {target !== null && (
                    <p className="mt-3 text-center text-sm text-muted-foreground">
                      next:{" "}
                      {isRun(current)
                        ? `beat ${formatDuration(target)} for ${formatDistance(runDistance, runField.unit)}`
                        : current.kind === "count" && current.better === "more"
                        ? `try ${target} in a set`
                        : `beat ${formatValue(current, target)}`}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {sessionTrackers.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">Nothing is in this group anymore.</p>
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

      {session ? sessionView : chosenId && current && !quickId ? logger : groupPage || home}

      {quickId && current && !session && (
        <Sheet title={current.name} onClose={() => setQuickId(null)}>
          {entry}
          <WhenPicker value={whenDrafts[current.id] || null} onChange={(at) => setWhenDrafts((all) => ({ ...all, [current.id]: at }))} />
          {todaySets.length > 0 && (
            <p className="mt-4 text-sm text-muted-foreground text-center tabular-nums">
              today {todaySets.map((set) => entryText(current, set)).join(" · ")}
            </p>
          )}
          <button
            onClick={() => {
              setChosenId(current.id);
              setQuickId(null);
            }}
            className="mt-4 mx-auto block text-sm font-medium text-primary hover:underline"
          >
            History and settings
          </button>
        </Sheet>
      )}

      {quickWorkout && pageGroup && (
        <QuickWorkoutSheet
          group={pageGroup.name}
          recent={recentOther(pageGroup.name)}
          onClose={() => setQuickWorkout(false)}
          onSave={(values) => saveOther(pageGroup.name, values)}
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
        </Sheet>
      )}

      {editing && current && (
        <EditSetSheet
          exercise={current}
          set={editing}
          onClose={() => setEditing(null)}
          onSave={(value, x, at) => {
            log.editSet(current.id, editing.id, value, x, at);
            setEditing(null);
          }}
          onDelete={() => {
            const removed = editing;
            const exercise = current;
            log.deleteSet(exercise.id, removed.id);
            setEditing(null);
            setToast({ text: "Entry deleted", undo: () => log.restoreSet(exercise.id, removed) });
          }}
        />
      )}

      {managing && current && (
        <ExerciseSheet
          exercise={current}
          onClose={() => setManaging(false)}
          groups={grouped.groups.map((group) => group.name)}
          onGroup={(group) => log.patchExercise(current.id, { group })}
          onRename={(name) => log.patchExercise(current.id, { name })}
          onBetter={(better) => log.patchExercise(current.id, { better })}
          onWeekly={(weekly) => log.patchExercise(current.id, { weekly: weekly || null })}
          onOngoing={(on) => log.patchExercise(current.id, { ongoing: on || null })}
          onExport={() => download(`${current.name.toLowerCase().replace(/\W+/g, "-")}.csv`, toCsv(current, setsById[current.id] || []))}
          onAddField={(field) => log.addField(current.id, field)}
          onPatchField={(fieldId, changes) => log.patchField(current.id, fieldId, changes)}
          onRemoveField={(fieldId) => log.removeField(current.id, fieldId)}
          onArchive={() => {
            log.patchExercise(current.id, { archived: true });
            setManaging(false);
            setChosenId(null);
          }}
          onDelete={() => {
            log.deleteExercise(current.id);
            setManaging(false);
            setChosenId(null);
          }}
        />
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

      {goalOpen && (
        <GoalDetail
          goal={goalOpen}
          trackers={log.allExercises}
          setsById={setsById}
          onClose={() => setGoalOpen(null)}
          onChangeFrom={(from) => {
            log.patchGoal(goalOpen.id, { from });
            setGoalOpen(null);
          }}
          onDelete={() => {
            log.deleteGoal(goalOpen.id);
            setGoalOpen(null);
          }}
        />
      )}

      {groupOpen && (
        <GroupSheet
          name={groupOpen}
          trackers={grouped.groups.find((group) => group.name === groupOpen)?.trackers || []}
          setsById={setsById}
          weekly={groupWeekly(groupOpen)}
          onWeekly={(n) => log.setGroupWeekly(groupOpen, n)}
          onClose={() => setGroupOpen(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-3 sm:inset-x-auto sm:right-6 z-[55] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 flex items-center gap-4 rounded-xl bg-foreground text-background px-4 py-3 shadow-lg sm:min-w-[18rem]"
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
