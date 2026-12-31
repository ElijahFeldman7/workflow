import { useMemo, useState } from "react";
import { normalizeItem, normalizeSpace } from "../constants/work";
import { useCachedValue } from "./useCachedValue";

export function useWorkData(user) {
  const [error, setError] = useState(null);
  const spacesNode = useCachedValue(user?.uid, "spaces", (err) =>
    setError(err?.message || "Failed to load classes")
  );
  const itemsNode = useCachedValue(user?.uid, "work", (err) =>
    setError(err?.message || "Failed to load work")
  );
  const rawSpaces = spacesNode.value;
  const rawItems = itemsNode.value;
  const synced = spacesNode.synced && itemsNode.synced;
  const isLoading = rawItems === undefined && !error;

  const spaces = useMemo(
    () =>
      Object.entries(rawSpaces || {})
        .map(([key, value]) => normalizeSpace(key, value))
        .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt),
    [rawSpaces]
  );

  const items = useMemo(
    () =>
      Object.entries(rawItems || {}).map(([key, value]) => normalizeItem(key, value)),
    [rawItems]
  );

  const spaceById = useMemo(() => {
    const map = new Map();
    spaces.forEach((space) => map.set(space.id, space));
    return map;
  }, [spaces]);

  const activeSpaces = useMemo(
    () => spaces.filter((space) => !space.archived),
    [spaces]
  );

  return { spaces, activeSpaces, spaceById, items, isLoading, synced, error, setError };
}
