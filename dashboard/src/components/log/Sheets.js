import React, { useEffect, useRef, useState } from "react";
import { activeFields, cleanExtras, dateKeyOf, formatDuration, guessBetter, newField, secondsFromDigits } from "../../lib/log";
import { todayKey } from "../../constants/work";
import Fields from "./Fields";

const field =
  "w-full rounded-lg border border-border bg-background text-foreground px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-ring";

const segment = (on) =>
  `flex-1 px-2 py-2 text-sm transition-colors ${
    on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
  }`;

const Segments = ({ label, options, value, onChange }) => (
  <div className="flex rounded-lg overflow-hidden border border-border" role="group" aria-label={label}>
    {options.map(([id, text]) => (
      <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={value === id} className={segment(value === id)}>
        {text}
      </button>
    ))}
  </div>
);

const Switch = ({ on, onClick, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onClick}
    className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
      on ? "bg-primary" : "bg-muted-foreground/40"
    }`}
  >
    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
  </button>
);

export const WeeklyPicker = ({ value, onChange }) => (
  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days per week">
    {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
      <button
        key={n}
        type="button"
        onClick={() => onChange(n)}
        aria-pressed={value === n}
        className={`h-9 min-w-[2.25rem] px-2 rounded-lg text-sm tabular-nums ${
          value === n ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
        }`}
      >
        {n === 0 ? "Off" : n}
      </button>
    ))}
  </div>
);

// Bottom sheet on phones, centred card on wider screens.
export const Sheet = ({ title, onClose, children }) => {
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto bg-card text-foreground rounded-t-2xl sm:rounded-2xl shadow-lg p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5"
      >
        <h3 className="text-base font-semibold mb-4">{title}</h3>
        {children}
      </div>
    </div>
  );
};

const KIND_OPTIONS = [
  ["count", "Counted"],
  ["time", "Timed"],
  ["scale", "1–10"],
  ["check", "Yes/no"],
];

export const BetterToggle = ({ kind, value, onChange }) => (
  <Segments
    label="Which is better"
    value={value}
    onChange={onChange}
    options={
      kind === "time"
        ? [["less", "Faster is better"], ["more", "Longer is better"], ["none", "Neither"]]
        : [["more", "More is better"], ["less", "Less is better"], ["none", "Neither"]]
    }
  />
);

// Name and how it's measured. Timed things can also track distance (a run).
export const NewExercise = ({ onAdd, onCancel, autoFocus = true }) => {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("count");
  const [better, setBetter] = useState(null);
  const [distance, setDistance] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const guessedDistance = /run|jog|walk|bike|cycl|swim|row|hike|mile|5k|10k/i.test(name);
  const withDistance = kind === "time" && (distance || (guessedDistance && distance !== "off"));

  const submit = (event) => {
    event.preventDefault();
    if (!name.trim()) return;
    const chosen =
      better ||
      (kind === "time" ? (withDistance ? "less" : guessBetter(name)) : kind === "scale" ? "none" : "more");
    onAdd({
      name: name.trim(),
      kind,
      better: chosen,
      fields: withDistance ? [newField("distance")] : [],
    });
    setName("");
    setKind("count");
    setBetter(null);
    setDistance(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <input
        ref={input}
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Pushups, run, headache…"
        aria-label="Exercise name"
        className={field}
      />
      <Segments label="How it is measured" options={KIND_OPTIONS} value={kind} onChange={(next) => { setKind(next); setBetter(null); }} />
      {kind === "time" && (
        <label className="flex items-center justify-between gap-3 text-sm text-foreground">
          <span>Track distance too (pace, best mile, 5K)</span>
          <Switch on={withDistance} label="Track distance" onClick={() => setDistance(withDistance ? "off" : true)} />
        </label>
      )}
      {kind === "time" && !withDistance && (
        <BetterToggle kind="time" value={better || guessBetter(name)} onChange={setBetter} />
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!name.trim()}
          className="flex-1 h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40"
        >
          Add
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-11 px-4 rounded-lg text-muted-foreground hover:bg-muted">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
};

export const EditSetSheet = ({ exercise, set, onSave, onDelete, onClose }) => {
  const timed = exercise.kind === "time";
  const [text, setText] = useState(timed ? formatDuration(set.value) : String(set.value));
  const [extras, setExtras] = useState(set.x || {});
  const [day, setDay] = useState(dateKeyOf(set.at));
  // Moving an entry to another day keeps its time of day.
  const movedAt = () => {
    if (day === dateKeyOf(set.at)) return set.at;
    const original = new Date(set.at);
    const [y, m, d] = day.split("-").map(Number);
    return new Date(y, m - 1, d, original.getHours(), original.getMinutes(), original.getSeconds()).getTime();
  };
  const value = timed ? secondsFromDigits(text) : Math.round((Number(text) || 0) * 100) / 100;
  const when = new Date(set.at).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <Sheet title={`${exercise.name} · ${when}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value > 0) onSave(value, cleanExtras(exercise, extras), movedAt());
        }}
        className="space-y-3"
      >
        {exercise.kind !== "check" && (
          <input
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputMode="decimal"
            aria-label={timed ? "Time" : "Value"}
            className={`${field} text-2xl text-center tabular-nums`}
          />
        )}
        {timed && value > 0 && (
          <p className="text-xs text-muted-foreground text-center">{formatDuration(value)}</p>
        )}
        {activeFields(exercise).length > 0 && (
          <Fields exercise={exercise} values={extras} onChange={setExtras} />
        )}
        <label className="flex items-center gap-2">
          <span className="w-20 flex-shrink-0 text-xs text-muted-foreground">Day</span>
          <input
            type="date"
            value={day}
            max={todayKey()}
            onChange={(event) => event.target.value && setDay(event.target.value)}
            aria-label="Day"
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground dark:[color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={!value} className="flex-1 h-11 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-40">
            Save
          </button>
          <button type="button" onClick={onDelete} className="h-11 px-4 rounded-lg text-destructive hover:bg-destructive/10">
            Delete
          </button>
        </div>
      </form>
    </Sheet>
  );
};

const FIELD_CHOICES = [
  ["choice", "Choice"],
  ["multi", "Multi-choice"],
  ["scale", "1–10"],
  ["number", "Number"],
  ["check", "Yes/no"],
  ["note", "Note"],
  ["distance", "Distance"],
];

const splitOptions = (text) =>
  text
    .split(",")
    .map((option) => option.trim())
    .filter(Boolean);

const FieldEditor = ({ initial, kind, onSave, onCancel, onDelete }) => {
  const [type, setType] = useState(initial?.type || "choice");
  const [label, setLabel] = useState(initial?.label || "");
  const [options, setOptions] = useState((initial?.options || []).join(", "));
  const [unit, setUnit] = useState(initial?.unit || (type === "distance" ? "mi" : ""));
  const choices = FIELD_CHOICES.filter(([id]) => id !== "distance" || kind === "time");
  const needsLabel = type !== "distance" && type !== "note";

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      {!initial && (
        <div className="flex flex-wrap gap-1.5">
          {choices.map(([id, text]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setType(id);
                setUnit(id === "distance" ? "mi" : "");
              }}
              aria-pressed={type === id}
              className={`px-2.5 py-1 rounded-full text-xs ${type === id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <input
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        placeholder={type === "distance" ? "Distance" : type === "note" ? "Note" : "Label, e.g. Where"}
        aria-label="Field label"
        className={field}
      />
      {(type === "choice" || type === "multi") && (
        <input
          value={options}
          onChange={(event) => setOptions(event.target.value)}
          placeholder="Options, comma separated: left, right, both"
          aria-label="Options"
          className={field}
        />
      )}
      {type === "number" && (
        <input value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="Unit (optional): mg, kg, cups" aria-label="Unit" className={field} />
      )}
      {type === "distance" && (
        <Segments label="Unit" options={[["mi", "Miles"], ["km", "Kilometres"]]} value={unit || "mi"} onChange={setUnit} />
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={(needsLabel && !label.trim()) || ((type === "choice" || type === "multi") && !splitOptions(options).length)}
          onClick={() => {
            const base = initial ? { ...initial } : newField(type, label);
            delete base.id;
            const next = { ...base, label: label.trim() || base.label };
            if (type === "choice" || type === "multi") next.options = splitOptions(options);
            if (type === "number") next.unit = unit.trim();
            if (type === "distance" && unit !== base.unit) {
              next.unit = unit;
              next.presets = unit === "km" ? [1, 5, 10] : [1, 2, 3.1];
            }
            onSave(next);
          }}
          className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-40"
        >
          {initial ? "Save" : "Add field"}
        </button>
        <button type="button" onClick={onCancel} className="h-9 px-3 rounded-lg text-sm text-muted-foreground hover:bg-muted">
          Cancel
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className="ml-auto h-9 px-3 rounded-lg text-sm text-destructive hover:bg-destructive/10">
            Remove
          </button>
        )}
      </div>
    </div>
  );
};

const fieldSummary = (f) =>
  f.type === "distance"
    ? f.unit
    : f.options?.length
    ? f.options.join(", ")
    : { scale: "1–10", check: "yes/no", note: "text", number: f.unit || "number" }[f.type] || "";

const GroupPicker = ({ value, groups, onChange }) => {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const pill = (on) =>
    `px-3 py-1.5 rounded-full text-sm ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`;
  const all = Array.from(new Set([...groups, ...(value ? [value] : [])]));
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => onChange("")} aria-pressed={!value} className={pill(!value)}>
        None
      </button>
      {all.map((group) => (
        <button key={group} type="button" onClick={() => onChange(group)} aria-pressed={value === group} className={pill(value === group)}>
          {group}
        </button>
      ))}
      {typing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) onChange(text.trim());
            setTyping(false);
            setText("");
          }}
        >
          <input
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => {
              if (text.trim()) onChange(text.trim());
              setTyping(false);
              setText("");
            }}
            placeholder="Workout"
            aria-label="New group name"
            className="w-28 rounded-full border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </form>
      ) : (
        <button type="button" onClick={() => setTyping(true)} className={pill(false)}>
          + new
        </button>
      )}
    </div>
  );
};

export const ExerciseSheet = ({ exercise, groups = [], onGroup, onRename, onBetter, onWeekly, onOngoing, onExport, onAddField, onPatchField, onRemoveField, onArchive, onDelete, onClose }) => {
  const [name, setName] = useState(exercise.name);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(null);

  return (
    <Sheet title={exercise.name} onClose={onClose}>
      <div className="space-y-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && name.trim() !== exercise.name) onRename(name.trim());
          }}
          className="flex gap-2"
        >
          <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" className={field} />
          <button type="submit" className="px-4 rounded-lg bg-muted text-foreground font-medium">
            Save
          </button>
        </form>

        {onGroup && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Group (log them together, e.g. Workout)</p>
            <GroupPicker value={exercise.group} groups={groups} onChange={onGroup} />
          </div>
        )}

        {exercise.kind !== "check" && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Bests and targets</p>
            <BetterToggle kind={exercise.kind} value={exercise.better} onChange={onBetter} />
          </div>
        )}

        <div>
          <p className="text-xs text-muted-foreground mb-1.5">Extra fields when logging</p>
          <ul className="space-y-1">
            {exercise.fields.map((f) =>
              editing === f.id ? (
                <li key={f.id}>
                  <FieldEditor
                    initial={f}
                    kind={exercise.kind}
                    onCancel={() => setEditing(null)}
                    onSave={(changes) => {
                      onPatchField(f.id, changes);
                      setEditing(null);
                    }}
                    onDelete={() => {
                      onRemoveField(f.id);
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <li key={f.id} className="flex items-center gap-3 py-1.5">
                  <Switch on={f.on} label={`Show ${f.label}`} onClick={() => onPatchField(f.id, { on: !f.on })} />
                  <button type="button" onClick={() => setEditing(f.id)} className="min-w-0 flex-1 text-left">
                    <span className={`block text-sm ${f.on ? "text-foreground" : "text-muted-foreground"}`}>{f.label}</span>
                    <span className="block text-xs text-muted-foreground truncate">{fieldSummary(f)}</span>
                  </button>
                </li>
              )
            )}
          </ul>
          {editing === "new" ? (
            <FieldEditor
              kind={exercise.kind}
              onCancel={() => setEditing(null)}
              onSave={(next) => {
                onAddField({ ...next, order: exercise.fields.length });
                setEditing(null);
              }}
            />
          ) : (
            <button type="button" onClick={() => setEditing("new")} className="mt-1 text-sm font-medium text-primary hover:underline">
              + Add field
            </button>
          )}
        </div>

        {onWeekly && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Weekly streak: days a week to aim for</p>
            <WeeklyPicker value={exercise.weekly} onChange={onWeekly} />
          </div>
        )}

        {onOngoing && (
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm text-foreground">Can be ongoing</span>
              <span className="block text-xs text-muted-foreground">Log when it starts, tap “ended” later (headaches)</span>
            </span>
            <Switch on={exercise.ongoing} label="Can be ongoing" onClick={() => onOngoing(!exercise.ongoing)} />
          </label>
        )}

        {onExport && (
          <button type="button" onClick={onExport} className="text-sm font-medium text-primary hover:underline">
            Export as CSV
          </button>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-border">
          <button onClick={onArchive} className="text-sm text-muted-foreground hover:text-foreground py-2">
            Hide from list
          </button>
          {confirming ? (
            <button onClick={onDelete} className="text-sm font-medium text-destructive py-2">
              Delete it and everything logged
            </button>
          ) : (
            <button onClick={() => setConfirming(true)} className="text-sm text-destructive py-2">
              Delete…
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
};
