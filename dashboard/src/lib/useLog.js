import { useCallback, useEffect, useMemo, useState } from "react";
import { ref, onValue, push, set, update, remove, get } from "firebase/database";
import { database } from "../firebase";
import { dateKeyOf, habitsToCopy, noonOf, normalizeExercise, normalizeSets, sortExercises } from "./log";
import { normalizeGoal } from "./logStats";

export function useLog(user) {
  const uid = user?.uid;
  const [rawExercises, setRawExercises] = useState(null);
  const [rawSets, setRawSets] = useState(null);
  const [rawGoals, setRawGoals] = useState({});
  const [rawGroups, setRawGroups] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!uid) return undefined;
    const fail = (err) => setError(err?.message || "Could not load your log");
    const offExercises = onValue(
      ref(database, `users/${uid}/exercises`),
      (snapshot) => setRawExercises(snapshot.val() || {}),
      fail
    );
    const offSets = onValue(
      ref(database, `users/${uid}/sets`),
      (snapshot) => setRawSets(snapshot.val() || {}),
      fail
    );
    const offGoals = onValue(ref(database, `users/${uid}/goals`), (snapshot) => setRawGoals(snapshot.val() || {}), fail);
    const offGroups = onValue(ref(database, `users/${uid}/logGroups`), (snapshot) => setRawGroups(snapshot.val() || {}), fail);
    return () => {
      offExercises();
      offSets();
      offGoals();
      offGroups();
    };
  }, [uid]);

  const setsById = useMemo(() => {
    const out = {};
    for (const [id, raw] of Object.entries(rawSets || {})) out[id] = normalizeSets(raw);
    return out;
  }, [rawSets]);

  const allExercises = useMemo(
    () =>
      Object.entries(rawExercises || {}).map(([id, raw]) => normalizeExercise(id, raw)),
    [rawExercises]
  );

  const exercises = useMemo(
    () => sortExercises(allExercises, setsById),
    [allExercises, setsById]
  );

  const goals = useMemo(
    () =>
      Object.entries(rawGoals || {})
        .map(([id, raw]) => normalizeGoal(id, raw))
        .filter(Boolean)
        .sort((a, b) => a.createdAt - b.createdAt),
    [rawGoals]
  );

  // Settings per group, keyed by lower-cased name: { weekly }.
  const groupSettings = useMemo(() => {
    const out = {};
    for (const [key, raw] of Object.entries(rawGroups || {})) {
      const weekly = Number(raw && raw.weekly);
      out[key] = { weekly: Number.isInteger(weekly) && weekly >= 1 && weekly <= 7 ? weekly : 0 };
    }
    return out;
  }, [rawGroups]);

  const run = useCallback(
    (promise) =>
      Promise.resolve(promise).catch((err) => {
        setError(err?.message || "Could not save");
        throw err;
      }),
    []
  );

  const addExercise = useCallback(
    async ({ name, kind, better, fields = [], group = "", hidden = false }) => {
      const node = push(ref(database, `users/${uid}/exercises`));
      const fieldMap = {};
      fields.forEach(({ id, ...field }, order) => {
        fieldMap[id || push(ref(database, `users/${uid}/exercises/${node.key}/fields`)).key] = { ...field, order };
      });
      const record = { name: name.trim(), kind, better, createdAt: Date.now(), fields: fieldMap };
      if (group) record.group = group;
      if (hidden) record.hidden = true;
      await run(set(node, record));
      return node.key;
    },
    [uid, run]
  );

  const patchExercise = useCallback(
    (id, changes) => run(update(ref(database, `users/${uid}/exercises/${id}`), changes)),
    [uid, run]
  );

  const addField = useCallback(
    (id, field) => run(set(push(ref(database, `users/${uid}/exercises/${id}/fields`)), field)),
    [uid, run]
  );

  const patchField = useCallback(
    (id, fieldId, changes) =>
      run(update(ref(database, `users/${uid}/exercises/${id}/fields/${fieldId}`), changes)),
    [uid, run]
  );

  const removeField = useCallback(
    (id, fieldId) => run(remove(ref(database, `users/${uid}/exercises/${id}/fields/${fieldId}`))),
    [uid, run]
  );

  const deleteExercise = useCallback(
    (id) =>
      run(
        update(ref(database, `users/${uid}`), {
          [`exercises/${id}`]: null,
          [`sets/${id}`]: null,
        })
      ),
    [uid, run]
  );

  const logSet = useCallback(
    async (exerciseId, value, at = Date.now(), extras = null) => {
      const node = push(ref(database, `users/${uid}/sets/${exerciseId}`));
      const entry = { at, value };
      if (extras && Object.keys(extras).length) entry.x = extras;
      await run(set(node, entry));
      return node.key;
    },
    [uid, run]
  );

  const editSet = useCallback(
    (exerciseId, setId, value, extras, at) =>
      run(
        update(ref(database, `users/${uid}/sets/${exerciseId}/${setId}`), {
          value,
          ...(at ? { at } : {}),
          ...(extras ? { x: Object.keys(extras).length ? extras : null } : {}),
        })
      ),
    [uid, run]
  );

  const deleteSet = useCallback(
    (exerciseId, setId) => run(remove(ref(database, `users/${uid}/sets/${exerciseId}/${setId}`))),
    [uid, run]
  );

  const restoreSet = useCallback(
    (exerciseId, entry) =>
      run(set(ref(database, `users/${uid}/sets/${exerciseId}/${entry.id}`), {
        at: entry.at,
        value: entry.value,
        ...(entry.x ? { x: entry.x } : {}),
        ...(entry.end ? { end: entry.end } : {}),
      })),
    [uid, run]
  );

  const groupKey = (name) => name.toLowerCase().replace(/[.#$/[\]]/g, "_");

  const setGroupWeekly = useCallback(
    (name, weekly) => run(update(ref(database, `users/${uid}/logGroups/${groupKey(name)}`), { weekly: weekly || null })),
    [uid, run]
  );

  const addGoal = useCallback(
    (goal) => run(set(push(ref(database, `users/${uid}/goals`)), { ...goal, createdAt: Date.now() })),
    [uid, run]
  );

  const patchGoal = useCallback(
    (id, changes) => run(update(ref(database, `users/${uid}/goals/${id}`), changes)),
    [uid, run]
  );

  const deleteGoal = useCallback(
    (id) => run(remove(ref(database, `users/${uid}/goals/${id}`))),
    [uid, run]
  );

  const endEntry = useCallback(
    (exerciseId, setId, end = Date.now()) =>
      run(update(ref(database, `users/${uid}/sets/${exerciseId}/${setId}`), { end })),
    [uid, run]
  );

  // Copy the old Habits tab into Log: a yes/no tracker per habit in a "Habits"
  // group, one entry per ticked day. Running it again only adds what's missing.
  const importHabits = useCallback(async () => {
    const snapshot = await get(ref(database, `users/${uid}/habitData`));
    const habits = habitsToCopy(snapshot.val());
    const writes = {};
    let added = 0;
    const existing = Object.entries(rawExercises || {}).map(([id, raw]) => normalizeExercise(id, raw));
    habits.forEach((habit, order) => {
      let tracker = existing.find(
        (t) => t.kind === "check" && t.group.toLowerCase() === "habits" && t.name.toLowerCase() === habit.name.toLowerCase()
      );
      let id = tracker?.id;
      if (!id) {
        id = push(ref(database, `users/${uid}/exercises`)).key;
        writes[`exercises/${id}`] = { name: habit.name, kind: "check", better: "more", group: "Habits", createdAt: Date.now() + order };
      }
      const have = new Set((setsById[id] || []).map((entry) => dateKeyOf(entry.at)));
      for (const date of habit.dates) {
        if (have.has(date)) continue;
        writes[`sets/${id}/${push(ref(database, `users/${uid}/sets/${id}`)).key}`] = { at: noonOf(date), value: 1 };
        added += 1;
      }
    });
    if (Object.keys(writes).length) await run(update(ref(database, `users/${uid}`), writes));
    return { habits: habits.length, added };
  }, [uid, rawExercises, setsById, run]);

  return {
    importHabits,
    goals,
    groupSettings,
    groupKey,
    setGroupWeekly,
    addGoal,
    patchGoal,
    deleteGoal,
    endEntry,
    isLoading: rawExercises === null || rawSets === null,
    error,
    clearError: () => setError(null),
    exercises,
    allExercises,
    setsById,
    addExercise,
    patchExercise,
    addField,
    patchField,
    removeField,
    deleteExercise,
    logSet,
    editSet,
    deleteSet,
    restoreSet,
  };
}
