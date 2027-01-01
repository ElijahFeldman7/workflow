import React, { useState } from "react";
import { goalProgress } from "../../lib/logStats";
import { digitsFromSeconds, distanceField, formatDuration, formatValue, isRun, secondsFromDigits } from "../../lib/log";
import { todayKey } from "../../constants/work";
import { Sheet } from "./Sheets";
import { Ring } from "./Cards";

const field =
  "w-full rounded-lg border border-border bg-background text-foreground px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-ring dark:[color-scheme:dark]";

const pill = (on) =>
  `px-3 py-1.5 rounded-full text-sm ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;

const endOfNextYear = () => `${Number(todayKey().slice(0, 4)) + (todayKey().slice(5) > "12-01" ? 1 : 0)}-12-31`;

// Pick what, which kind of goal, the target and the date. Given `initial`,
// it edits that goal instead: what it's for stays, the rest can change.
export const GoalSheet = ({ trackers, groups, onSave, onClose, currentBest = () => null, initial = null }) => {
  const subjects = initial
    ? [
        initial.trackerId
          ? { key: `t:${initial.trackerId}`, label: trackers.find((t) => t.id === initial.trackerId)?.name || "", tracker: trackers.find((t) => t.id === initial.trackerId) || null }
          : { key: `g:${initial.group}`, label: initial.group, group: initial.group },
      ]
    : [
        ...groups.map((name) => ({ key: `g:${name}`, label: name, group: name })),
        ...trackers.map((t) => ({ key: `t:${t.id}`, label: t.name, tracker: t })),
      ];
  const [subjectKey, setSubjectKey] = useState(subjects[0]?.key || "");
  const subject = subjects.find((s) => s.key === subjectKey) || null;
  const tracker = subject?.tracker || null;
  const canReach = Boolean(tracker) && tracker.better !== "none" && tracker.kind !== "check";
  const [type, setType] = useState(initial?.type || (canReach ? "reach" : "total"));
  const effectiveType = type === "reach" && !canReach ? "total" : type;
  const timedNow = (kind) => kind === "reach" && tracker && (tracker.kind === "time" || isRun(tracker));
  // Times are typed as digits (630 for 6:30), so show saved ones that way too.
  const asTyped = (value, kind) => (value ? (timedNow(kind) ? digitsFromSeconds(value) : String(value)) : "");
  const [target, setTarget] = useState(asTyped(initial?.target, initial?.type));
  const [distance, setDistance] = useState(initial?.distance || (tracker && isRun(tracker) ? distanceField(tracker).presets[0] : 1));
  const [start, setStart] = useState(initial?.start || todayKey());
  const [end, setEnd] = useState(initial?.end || endOfNextYear());
  const [startFrom, setStartFrom] = useState(asTyped(initial?.from, initial?.type));

  const timed = timedNow(effectiveType);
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

  // Where progress is measured from: your best now unless you type another.
  const bestNow = effectiveType === "reach" && tracker ? currentBest(tracker, Number(distance)) : null;
  const showValue = (v) => (timed ? formatDuration(v) : formatValue(tracker, v));
  const fromValue = startFrom.trim() ? (timed ? secondsFromDigits(startFrom) : Number(startFrom)) : null;

  const valid = subject && targetValue > 0 && (effectiveType !== "weekly" || targetValue <= 7) && (!end || end >= start);

  return (
    <Sheet title={initial ? "Edit goal" : "New goal"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onSave({
            type: effectiveType,
            ...(tracker ? { trackerId: tracker.id } : { group: subject.group }),
            target: targetValue,
            ...(timed && isRun(tracker) ? { distance: Number(distance) } : initial ? { distance: null } : {}),
            ...(effectiveType === "reach" && fromValue > 0 ? { from: fromValue } : initial ? { from: null } : {}),
            start,
            end,
          });
        }}
      >
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">For</p>
          {initial ? (
            <p className="text-base font-medium text-foreground">{subject?.label}</p>
          ) : (
          <div className="flex flex-wrap gap-1.5">
            {subjects.map((s) => (
              <button key={s.key} type="button" onClick={() => setSubjectKey(s.key)} aria-pressed={subjectKey === s.key} className={pill(subjectKey === s.key)}>
                {s.label}
              </button>
            ))}
          </div>
          )}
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
            {!initial && (
              <button type="button" onClick={() => setType("weekly")} aria-pressed={effectiveType === "weekly"} className={pill(effectiveType === "weekly")}>
                Every week
              </button>
            )}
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

        {effectiveType === "reach" && (
          <label className="block">
            <span className="text-xs text-muted-foreground">
              Starting from{bestNow !== null ? ` · your best now is ${showValue(bestNow)}` : " · optional"}
            </span>
            <input
              value={startFrom}
              onChange={(event) => setStartFrom(event.target.value)}
              inputMode={timed ? "numeric" : "decimal"}
              placeholder={bestNow !== null ? showValue(bestNow) : timed ? "e.g. 800 for 8:00" : "e.g. 20"}
              aria-label="Starting from"
              className={`${field} mt-1`}
            />
          </label>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block min-w-0">
            <span className="text-xs text-muted-foreground">From</span>
            <input type="date" value={start} onChange={(event) => setStart(event.target.value)} aria-label="From" className={`${field} mt-1`} />
          </label>
          <label className="block min-w-0">
            <span className="text-xs text-muted-foreground">By</span>
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} aria-label="By" className={`${field} mt-1`} />
          </label>
        </div>

        <button type="submit" disabled={!valid} className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40">
          {initial ? "Save" : "Add goal"}
        </button>
      </form>
    </Sheet>
  );
};

const Stat = ({ label, value }) => (
  <div>
    <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{value}</p>
  </div>
);

export const GoalDetail = ({ goal, trackers, setsById, onDelete, onClose, onEdit }) => {
  const progress = goalProgress(goal, trackers, setsById);
  const by = goal.end
    ? new Date(`${goal.end}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "no date";

  return (
    <Sheet title={`${progress.subject} · ${progress.target}`} onClose={onClose}>
      <div className="flex flex-col items-center">
        <Ring fraction={progress.fraction} size={140} stroke={12} className={progress.done ? "text-orange-500" : "text-primary"}>
          <span className="text-center">
            <span className="block text-3xl font-semibold tabular-nums text-foreground">{Math.round(progress.fraction * 100)}%</span>
            <span className="block text-xs text-muted-foreground">{progress.done ? "done" : `by ${by}`}</span>
          </span>
        </Ring>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3 text-center">
        <Stat label="Started" value={progress.from || "–"} />
        <Stat label="Now" value={progress.nowValue || "–"} />
        <Stat label="Goal" value={progress.target} />
      </div>

      {(progress.next || progress.pace) && (
        <p className="mt-4 text-center text-sm text-muted-foreground">{[progress.next, progress.pace].filter(Boolean).join(" · ")}</p>
      )}

      <div className="mt-6 flex items-center justify-between border-t border-border pt-3">
        {onEdit ? (
          <button onClick={onEdit} className="text-sm font-medium text-primary">
            Edit
          </button>
        ) : (
          <span />
        )}
        <button onClick={onDelete} className="text-sm text-destructive">
          Delete
        </button>
      </div>
    </Sheet>
  );
};
