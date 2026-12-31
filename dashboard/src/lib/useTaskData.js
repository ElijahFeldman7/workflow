import { useMemo, useState } from "react";
import { normalizeTask } from "../constants/task";
import { useCachedValue } from "./useCachedValue";

export function useTaskData(user) {
  const [error, setError] = useState(null);
  const { value, synced } = useCachedValue(user?.uid, "tasks", (err) =>
    setError(err?.message || "Failed to load tasks")
  );

  const tasks = useMemo(
    () =>
      Object.entries(value || {}).map(([key, raw]) => normalizeTask(key, raw)),
    [value]
  );

  return { tasks, isLoading: value === undefined && !error, synced, error, setError };
}
