import React, { useCallback, useEffect, useMemo, useState } from "react";
import Counter from "./log/Counter";
import TimeEntry from "./log/TimeEntry";
import { CheckEntry, ScaleEntry } from "./log/QuickEntry";
import Fields from "./log/Fields";
import History from "./log/History";
import { EditSetSheet, ExerciseSheet, NewExercise } from "./log/Sheets";
import { GoalDetail, GoalList, GoalSheet } from "./log/Goals";
import { GroupSheet, StreakLine } from "./log/Stats";
import { toCsv } from "../lib/logStats";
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
  todaySummary,
} from "../lib/log";
import { todayKey } from "../constants/work";

const isWide = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(min-width: 1024px)")?.matches);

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
  const [wide, setWide] = useState(isWide);
  const [session, setSessionState] = useState(() => (user?.uid ? readSession(user.uid) : null));
  const setSession = useCallback(
    (value) => {
      setSessionState(value);
      writeSession(user?.uid, value);
    },
    [user]
  );

  useEffect(() => {
    const query = window.matchMedia?.("(min-width: 1024px)");
    if (!query?.addEventListener) return undefined;
    const onChange = () => setWide(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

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

  // On a wide screen something is always open; on a phone the list comes first.
  // A fixed order while working out, so rows don't jump as you log.
  const sessionTrackers = session
    ? exercises
        .filter((exercise) => exercise.group.toLowerCase() === session.group.toLowerCase())
        .sort((a, b) => a.createdAt - b.createdAt)
    : [];
  const current = session
    ? sessionTrackers.find((exercise) => exercise.id === session.activeId) || null
    : exercises.find((exercise) => exercise.id === chosenId) || (wide ? exercises[0] : null) || null;

  useWakeLock(Boolean(current) || Boolean(session));

  const sets = useMemo(() => (current ? setsById[current.id] || [] : []), [current, setsById]);
  const todaySets = sets.filter((set) => dateKeyOf(set.at) === today);
  const summary = todaySummary(exercises, setsById, today);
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
      } catch {
        setDrafts((all) => ({ ...all, [exercise.id]: exercise.kind === "time" ? String(entry.value) : entry.value }));
      }
    },
    [current, extras, setsById, log, setToast, session, setSession, whenDrafts]
  );

  const grouped = groupTrackers(exercises);
  const groupWeekly = (name) => log.groupSettings[log.groupKey(name)]?.weekly || 0;
  const ongoing = current ? openEntry(current, sets) : null;

  // Weekly targets (streaks) set on groups and trackers, listed with the goals.
  const weeklyTargets = [
    ...grouped.groups
      .filter((group) => groupWeekly(group.name))
      .map((group) => ({ key: `g:${group.name}`, name: group.name, group: group.name, weekly: groupWeekly(group.name), trackers: group.trackers })),
    ...exercises
      .filter((exercise) => exercise.weekly)
      .map((exercise) => ({ key: `t:${exercise.id}`, name: exercise.name, weekly: exercise.weekly, trackers: [exercise] })),
  ];

  // "Every week" is the same thing as a weekly target: set it there.
  const setWeekly = (goal) => {
    if (goal.group) log.setGroupWeekly(goal.group, goal.target);
    else if (goal.trackerId) log.patchExercise(goal.trackerId, { weekly: goal.target });
  };

  const startSession = (group) => {
    const first = [...group.trackers].sort((a, b) => a.createdAt - b.createdAt)[0];
    setSession({ group: group.name, startedAt: Date.now(), activeId: first?.id || null, bests: 0 });
  };
  const openTracker = (id) => {
    if (session) return setSession({ ...session, activeId: id });
    setChosenId(id);
  };
  const finishSession = () => {
    const done = sessionSummary(sessionTrackers, setsById, session.startedAt);
    const bits = [];
    if (done.used.length) bits.push(`${done.used.length} exercise${done.used.length === 1 ? "" : "s"}`);
    if (done.reps) bits.push(`${done.reps} reps`);
    if (done.distance) bits.push(formatDistance(done.distance, done.unit));
    if (session.bests) bits.push(`${session.bests} new best${session.bests === 1 ? "" : "s"} 🎉`);
    setToast({ text: done.entries ? `${session.group} done: ${bits.join(" · ")}` : `${session.group} ended, nothing logged` });
    setSession(null);
    setChosenId(null);
  };

  const index = current ? exercises.findIndex((exercise) => exercise.id === current.id) : -1;
  const swipe = useSwipe({
    enabled: Boolean(current) && !session && exercises.length > 1,
    onLeft: () => setChosenId(exercises[(index + 1) % exercises.length].id),
    onRight: () => setChosenId(exercises[(index - 1 + exercises.length) % exercises.length].id),
  });

  const addExercise = async (fields) => {
    const id = await log.addExercise(fields);
    setAdding(false);
    setChosenId(id);
  };

  if (log.isLoading) {
    return <div className="text-muted-foreground text-center py-10 text-sm">loading your log…</div>;
  }

  const list = (
    <div className="bg-card shadow rounded-2xl p-3 sm:p-4">
      <div className="flex items-baseline justify-between px-2 pt-1 pb-2">
        <h2 className="text-xl font-semibold text-foreground">Log</h2>
        {exercises.length > 0 && !adding && (
          <button onClick={() => setAdding(true)} className="text-sm font-medium text-primary hover:underline">
            + New
          </button>
        )}
      </div>

      {summary.length > 0 && (
        <p className="px-2 pb-2 text-sm text-muted-foreground">
          <span className="text-foreground font-medium">Today</span>
          {summary.map(({ exercise, text }) => (
            <span key={exercise.id}>
              <span className="mx-1.5 text-muted-foreground/40">·</span>
              {exercise.name} <span className="tabular-nums text-foreground">{text}</span>
            </span>
          ))}
        </p>
      )}

      {exercises.length > 0 && (
        <div className="mb-2 border-b border-border pb-3">
          <GoalList
            goals={log.goals}
            weeklyTargets={weeklyTargets}
            trackers={log.allExercises}
            setsById={setsById}
            onAdd={() => setGoalAdding(true)}
            onOpen={setGoalOpen}
            onOpenWeekly={(target) => (target.group ? setGroupOpen(target.group) : openTracker(target.trackers[0].id))}
          />
        </div>
      )}

      {exercises.length === 0 && !adding && (
        <div className="px-2 py-6">
          <p className="text-foreground font-medium">Track anything you do.</p>
          <p className="text-sm text-muted-foreground mt-1 mb-4">
            Pushups, a run, how you slept. Add one and log it in a tap.
          </p>
          <NewExercise onAdd={addExercise} autoFocus={false} />
        </div>
      )}

      {adding && (
        <div className="px-2 py-3">
          <NewExercise onAdd={addExercise} onCancel={() => setAdding(false)} />
        </div>
      )}

      {grouped.groups.map((group) => (
        <section key={group.name} className="mt-2">
          <div className="flex items-center justify-between gap-2 px-2 pt-2 pb-1">
            <button onClick={() => setGroupOpen(group.name)} className="min-w-0 flex items-center gap-2 text-left" aria-label={`${group.name} streak and settings`}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.name}</h3>
              {groupWeekly(group.name) ? (
                <StreakLine trackers={group.trackers} setsById={setsById} goal={groupWeekly(group.name)} compact />
              ) : (
                <span className="text-[11px] text-muted-foreground/60">weekly goal…</span>
              )}
            </button>
            <button
              onClick={() => startSession(group)}
              className="rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground active:scale-95 transition"
            >
              Log {group.name.toLowerCase()}
            </button>
          </div>
          <ul className="space-y-0.5">
            {group.trackers.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                sets={setsById[exercise.id] || []}
                active={wide && !session && current?.id === exercise.id}
                onOpen={() => openTracker(exercise.id)}
              />
            ))}
          </ul>
        </section>
      ))}

      {grouped.loose.length > 0 && (
        <section className={grouped.groups.length ? "mt-2" : ""}>
          {grouped.groups.length > 0 && (
            <h3 className="px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Other</h3>
          )}
          <ul className="space-y-0.5">
            {grouped.loose.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                sets={setsById[exercise.id] || []}
                active={wide && !session && current?.id === exercise.id}
                onOpen={() => openTracker(exercise.id)}
              />
            ))}
          </ul>
        </section>
      )}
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
        <button
          onClick={finishSession}
          className="flex-shrink-0 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground active:scale-95 transition"
        >
          Finish
        </button>
      </div>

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
                <span
                  className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                    done.length ? "bg-primary" : "border border-muted-foreground/40"
                  }`}
                />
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
    <div className="max-w-5xl mx-auto">
      {log.error && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-destructive/10 text-destructive p-3 rounded-md text-sm">
          <span>{log.error}</span>
          <button onClick={log.clearError} className="text-xs font-medium hover:underline">ok</button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] items-start">
        <div className={current || session ? "hidden lg:block" : ""}>{list}</div>
        {session ? sessionView : current ? logger : wide && <div className="hidden lg:block" />}
      </div>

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
          trackers={exercises}
          groups={grouped.groups.map((group) => group.name)}
          onClose={() => setGoalAdding(false)}
          onSave={(goal) => {
            if (goal.type === "weekly") setWeekly(goal);
            else log.addGoal(goal);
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
            {toast.best ? "🎉 " : ""}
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
