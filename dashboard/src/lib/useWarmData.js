import { useEffect } from "react";
import { ref, onValue } from "firebase/database";
import { database } from "../firebase";

// The database drops a node from memory when its last listener leaves, so
// without these every tab switch would wait on the network again.
const NODES = [
  "work", "spaces", "tasks", "repeats", "captureMemory", "googleEvents",
  "googleCalendar", "exercises", "sets", "goals", "logGroups", "habitData",
  "notes", "quickLinks", "timer",
];

/** Keeps every tab's data loaded and current while the dashboard is open. */
export function useWarmData(uid) {
  useEffect(() => {
    if (!uid) return undefined;
    const stops = NODES.map((node) =>
      onValue(ref(database, `users/${uid}/${node}`), () => {}, () => {})
    );
    return () => stops.forEach((stop) => typeof stop === "function" && stop());
  }, [uid]);
}
