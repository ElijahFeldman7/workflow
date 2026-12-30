import React, { useState } from "react";
import { activeFields, formatDistance } from "../../lib/log";

const chip = (on) =>
  `px-3 py-1.5 rounded-full text-sm transition-colors active:scale-95 ${
    on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"
  }`;

const Label = ({ children }) => (
  <span className="w-20 flex-shrink-0 pt-1.5 text-xs text-muted-foreground">{children}</span>
);

const DistanceInput = ({ field, value, onChange }) => {
  const [custom, setCustom] = useState(false);
  const isPreset = field.presets.some((preset) => Math.abs(preset - value) < 0.001);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {field.presets.map((preset) => (
        <button key={preset} type="button" onClick={() => { setCustom(false); onChange(preset); }} className={chip(!custom && Math.abs(preset - value) < 0.001)}>
          {formatDistance(preset, field.unit)}
        </button>
      ))}
      {custom || (!isPreset && value) ? (
        <span className="flex items-center gap-1">
          <input
            autoFocus={custom}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={value || ""}
            onChange={(event) => onChange(Number(event.target.value) || 0)}
            aria-label={`${field.label} in ${field.unit}`}
            className="w-20 rounded-full border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <span className="text-sm text-muted-foreground">{field.unit}</span>
        </span>
      ) : (
        <button type="button" onClick={() => setCustom(true)} className={chip(false)}>
          other
        </button>
      )}
    </div>
  );
};

const NoteInput = ({ field, value, onChange }) => {
  const [open, setOpen] = useState(Boolean(value));
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="pt-1 text-sm text-muted-foreground hover:text-foreground">
        + add {field.label.toLowerCase()}
      </button>
    );
  }
  return (
    <textarea
      autoFocus
      rows={2}
      value={value || ""}
      onChange={(event) => onChange(event.target.value)}
      aria-label={field.label}
      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
    />
  );
};

// Inputs for a tracker's switched-on extra fields. Everything is optional.
const Fields = ({ exercise, values, onChange }) => {
  const fields = activeFields(exercise);
  if (!fields.length) return null;
  const set = (id, value) => onChange({ ...values, [id]: value });

  return (
    <div className="space-y-2.5">
      {fields.map((field) => {
        const value = values[field.id];
        let input = null;
        if (field.type === "distance") input = <DistanceInput field={field} value={value} onChange={(v) => set(field.id, v)} />;
        else if (field.type === "choice")
          input = (
            <div className="flex flex-wrap gap-1.5">
              {field.options.map((option) => (
                <button key={option} type="button" onClick={() => set(field.id, value === option ? "" : option)} className={chip(value === option)}>
                  {option}
                </button>
              ))}
            </div>
          );
        else if (field.type === "multi") {
          const picked = [].concat(value || []);
          input = (
            <div className="flex flex-wrap gap-1.5">
              {field.options.map((option) => {
                const on = picked.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set(field.id, on ? picked.filter((o) => o !== option) : [...picked, option])}
                    className={chip(on)}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          );
        } else if (field.type === "scale")
          input = (
            <div className="grid grid-cols-10 gap-1 w-full max-w-sm">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => set(field.id, value === n ? "" : n)} aria-label={`${field.label} ${n}`} className={`h-8 rounded-md text-sm tabular-nums ${value === n ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
                  {n}
                </button>
              ))}
            </div>
          );
        else if (field.type === "check")
          input = (
            <button type="button" aria-pressed={!!value} onClick={() => set(field.id, !value)} className={chip(!!value)}>
              {value ? "✓ yes" : "no"}
            </button>
          );
        else if (field.type === "number")
          input = (
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                value={value ?? ""}
                onChange={(event) => set(field.id, event.target.value === "" ? "" : Number(event.target.value))}
                aria-label={field.label}
                className="w-24 rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {field.unit && <span className="text-sm text-muted-foreground">{field.unit}</span>}
            </span>
          );
        else if (field.type === "note") input = <NoteInput field={field} value={value} onChange={(v) => set(field.id, v)} />;

        return (
          <div key={field.id} className="flex items-start gap-2">
            <Label>{field.label}</Label>
            <div className="min-w-0 flex-1">{input}</div>
          </div>
        );
      })}
    </div>
  );
};

export default Fields;
