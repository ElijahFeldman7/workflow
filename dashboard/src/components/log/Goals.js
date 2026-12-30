import React, { useState } from "react";
import { goalProgress } from "../../lib/logStats";
import { distanceField, isRun, secondsFromDigits } from "../../lib/log";
import { todayKey } from "../../constants/work";
import { Sheet } from "./Sheets";

const field =
  "w-full rounded-lg border border-border bg-background text-foreground px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-ring dark:[color-scheme:dark]";

const pill = (on) =>
  `px-3 py-1.5 rounded-full text-sm ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;

const endOfNextYear = () => `${Number(todayKey().slice(0, 4)) + (todayKey().slice(5) > "12-01" ? 1 : 0)}-12-31`;

// Pick what, which kind of goal, the target and the date.
export const GoalSheet = ({ trackers, groups, onSave, onClose }) => {
  const subjects = [
    ...groups.map((name) => ({ key: `g:${name}`, label: name, group: name })),
    ...trackers.map((t) => ({ key: `t:${t.id}`, label: t.name, tracker: t })),
  ];
  const [subjectKey, setSubjectKey] = useState(subjects[0]?.key || "");
  const subject = subjects.find((s) => s.key === subjectKey) || null;
  const tracker = subject?.tracker || null;
  const canReach = Boolean(tracker) && tracker.better !== "none" && tracker.kind !== "check";
  const [type, setType] = useState(canReach ? "reach" : "total");
  const effectiveType = type === "reach" && !canReach ? "total" : type;
  const [target, setTarget] = useState("");
  const [distance, setDistance] = useState(tracker && isRun(tracker) ? distanceField(tracker).presets[0] : 1);
  const [start, setStart] = useState(todayKey());
  const [end, setEnd] = useState(endOfNextYear());

  const timed = effectiveType === "reach" && tracker && (tracker.kind === "time" || isRun(tracker));
  const targetValue = timed ? secondsFromDigits(target) : Number(target);
  const unitHint =
    effectiveType === "weekly"
      ? "days a week (1–7)"
      : effectiveType === "total"
      ? tracker
        ? isRun(tracker)
          ? `total ${distanceField(tracker).unit}`
          : tracker.kind === "count"
          ? "total reps"
          : "times logged"
        : "days with anything logged"
      : timed
      ? "time, e.g. 730 for 7:30"
      : "in one go";

  const valid = subject && targetValue > 0 && (effectiveType !== "weekly" || targetValue <= 7) && (!end || end >= start);

  return (
    <Sheet title="New goal" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onSave({
            type: effectiveType,
            ...(tracker ? { trackerId: tracker.id } : { group: subject.group }),
            target: targetValue,
            ...(timed && isRun(tracker) ? { distance: Number(distance) } : {}),
            start,
            end,
          });
        }}
      >
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">For</p>
          <div className="flex flex-wrap gap-1.5">
            {subjects.map((s) => (
              <button key={s.key} type="button" onClick={() => setSubjectKey(s.key)} aria-pressed={subjectKey === s.key} className={pill(subjectKey === s.key)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs text-muted-foreground mb-1.5">Kind</p>
          <div className="flex flex-wrap gap-1.5">
            {canReach && (
              <button type="button" onClick={() => setType("reach")} aria-pressed={effectiveType === "reach"} className={pill(effectiveType === "reach")}>
                Reach a best
              </button>
            )}
            <button type="button" onClick={() => setType("total")} aria-pressed={effectiveType === "total"} className={pill(effectiveType === "total")}>
              Total
            </button>
            <button type="button" onClick={() => setType("weekly")} aria-pressed={effectiveType === "weekly"} className={pill(effectiveType === "weekly")}>
              Every week
            </button>
          </div>
        </div>

        {timed && isRun(tracker) && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Distance</p>
            <div className="flex flex-wrap gap-1.5">
              {distanceField(tracker).presets.map((preset) => (
                <button key={preset} type="button" onClick={() => setDistance(preset)} aria-pressed={distance === preset} className={pill(distance === preset)}>
                  {preset === 3.1 ? "5K" : `${preset} ${distanceField(tracker).unit}`}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="block">
          <span className="text-xs text-muted-foreground">Target · {unitHint}</span>
          <input
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            inputMode={timed ? "numeric" : "decimal"}
            aria-label="Target"
            className={`${field} mt-1`}
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs text-muted-foreground">From</span>
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} aria-label="From" className={`${field} mt-1`} />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">By</span>
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} aria-label="By" className={`${field} mt-1`} />
          </label>
        </div>

        <button type="submit" disabled={!valid} className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40">
          Add goal
        </button>
      </form>
    </Sheet>
  );
};

export const GoalDetail = ({ goal, trackers, setsById, onDelete, onClose }) => {
  const progress = goalProgress(goal, trackers, setsById);
  return (
    <Sheet title={`${progress.subject} · ${progress.title}`} onClose={onClose}>
      <p className="text-sm text-foreground">{progress.done ? "Done" : progress.now}</p>
      <div className="mt-2 h-2 rounded-full bg-muted overflow-hidden">
        <div className="h-full bg-primary" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {goal.start} → {goal.end || "no end"}
        {progress.from ? ` · from ${progress.from}` : ""}
        {progress.pace ? ` · ${progress.pace}` : ""}
      </p>
      <button onClick={onDelete} className="mt-5 text-sm text-destructive">
        Delete goal
      </button>
    </Sheet>
  );
};
