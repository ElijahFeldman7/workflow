import { ref, remove, set, update } from "firebase/database";
import { database } from "../firebase";
import { googleEventsPath, safeKey } from "./googleEvents";

// Changing Google Calendar from here. Not switched on: the app only reads
// Google (see googleCalendar.js for why writing was taken out), so the
// calendar shows Google's events as fixed unless this says otherwise.
//
// A demo can switch it on with window.__demoGoogleWrite. Then changes go
// straight into the cached copy, as if Google had taken them and the next
// pull had brought them back. Real two-way sync would send them to Google
// first, only for events you own, and let the pull fill the cache.

export const canWriteGoogle = () => typeof window !== "undefined" && Boolean(window.__demoGoogleWrite);

const isoAt = (dateKey, minutes) => {
  const d = new Date(`${dateKey}T00:00`);
  d.setMinutes(minutes);
  return d.toISOString();
};

// Entries are "gcal:<key>", and later days of a multi-day event "gcal:<key>@<date>".
const cacheKey = (entry) => String(entry.id).replace(/^gcal:/, "");
export const isMovableGoogle = (entry) => canWriteGoogle() && !cacheKey(entry).includes("@") && !entry.recurring;

export function moveGoogleEvent(uid, entry, dateKey, start, end) {
  return update(ref(database, `${googleEventsPath(uid)}/${cacheKey(entry)}`), {
    start: { dateTime: isoAt(dateKey, start) },
    end: { dateTime: isoAt(dateKey, end) },
  });
}

export function createGoogleEvent(uid, { title, dateKey, start, end, location = "" }) {
  const key = safeKey(`new${Date.now().toString(36)}`);
  return set(ref(database, `${googleEventsPath(uid)}/${key}`), {
    title,
    notes: "",
    location,
    recurring: false,
    start: { dateTime: isoAt(dateKey, start) },
    end: { dateTime: isoAt(dateKey, end) },
  });
}

export function renameGoogleEvent(uid, entry, title) {
  return update(ref(database, `${googleEventsPath(uid)}/${cacheKey(entry)}`), { title });
}

export function deleteGoogleEvent(uid, entry) {
  return remove(ref(database, `${googleEventsPath(uid)}/${cacheKey(entry)}`));
}
