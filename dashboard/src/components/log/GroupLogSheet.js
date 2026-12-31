import React, { useEffect, useMemo, useState } from "react";
import BottomSheet from "../BottomSheet";
import { bestMatch, loadExercises, matchCase } from "../../lib/exerciseDb";
import { useVectors } from "../../lib/useVectors";
import { entryFor, matchTracker, newTracker, parseLines } from "../../lib/matchLog";
import { dateKeyOf, formatDuration, formatValue } from "../../lib/log";
import { todayKey } from "../../constants/work";
import { shortDay } from "../planner/shared";

const NEW = "new";

// "20 pushups, 8:30 run", made from the group's own logs.
const example = (trackers) =>
  trackers
    .slice(0, 2)
    .map((t) => `${t.kind === "time" ? "8:30 " : t.kind === "check" ? "" : t.kind === "scale" ? "6 " : "20 "}${t.name.toLowerCase()}`)
    .join(", ") || "What you did";

// Type what you did; each part is matched to one of the group's logs, or
// becomes a new one.
const GroupLogSheet = ({ group, trackers, workout = false, onSave, onClose }) => {
  const [text, setText] = useState("");
  const [picks, setPicks] = useState({}); // name -> tracker id or NEW, chosen by hand
  const items = useMemo(() => parseLines(text), [text]);
  const vectors = useVectors(items.length ? [...items.map((item) => item.name), ...trackers.map((t) => t.name)] : []);
  const today = todayKey();
  // In a workout group, new names are corrected to the exercise they mean.
  const [library, setLibrary] = useState([]);
  useEffect(() => {
    if (workout) loadExercises().then(setLibrary, () => {});
  }, [workout]);
  const fresh = (item) => {
    const made = newTracker(item);
    const match = bestMatch(library, item.name);
    return match ? { ...made, name: matchCase(item.name, match.name), library: match.id } : made;
  };

  const rows = items.map((item) => {
    const picked = picks[item.name];
    const tracker =
      picked === NEW ? null : trackers.find((t) => t.id === picked) || matchTracker(item.name, trackers, vectors);
    const target = tracker || fresh(item);
    const entry = entryFor(item, target);
    return { item, tracker, target, entry };
  });
  const ready = rows.length > 0 && rows.every((row) => row.entry);

  return (
    <BottomSheet onClose={onClose} label={`Log ${group}`} className="max-sm:!max-h-[75dvh]">
      <form
        className="px-5 sm:pt-4 min-h-[min(28rem,60dvh)]"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onSave(rows);
        }}
      >
        <h3 className="text-base font-semibold mb-3">Log {group}</h3>
        <input
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          enterKeyHint="done"
          autoComplete="off"
          aria-label="What you did"
          placeholder={example(trackers)}
          className="w-full border-b border-border bg-transparent px-1 py-2 text-base text-foreground focus:border-primary focus:outline-none"
        />
        <ul className="mt-2 divide-y divide-border">
          {rows.map(({ item, tracker, target, entry }, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center gap-3 py-2 text-sm">
              <select
                value={tracker ? tracker.id : NEW}
                onChange={(event) => setPicks((all) => ({ ...all, [item.name]: event.target.value }))}
                aria-label={`Log for ${item.name}`}
                className="min-w-0 flex-1 bg-transparent py-1 text-base text-foreground focus:outline-none"
              >
                {trackers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                <option value={NEW}>New: {fresh(item).name}</option>
              </select>
              <span className={`flex-shrink-0 tabular-nums ${entry ? "text-foreground" : "text-destructive"}`}>
                {!entry
                  ? item.unclear
                    ? "one number each"
                    : target.kind === "time"
                    ? "add a time"
                    : "add a number"
                  : target.kind === "check"
                  ? "✓"
                  : target.kind === "time"
                  ? formatDuration(entry.value)
                  : formatValue(target, entry.value)}
              </span>
              <span className="flex-shrink-0 text-muted-foreground">{shortDay(dateKeyOf(item.at), today)}</span>
            </li>
          ))}
        </ul>
        <button type="submit" disabled={!ready} className="mt-4 w-full h-12 rounded-xl bg-primary text-primary-foreground font-semibold disabled:opacity-30">
          Done
        </button>
      </form>
    </BottomSheet>
  );
};

export default GroupLogSheet;
