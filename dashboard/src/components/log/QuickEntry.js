import React, { useEffect } from "react";

const saveButton =
  "mt-6 w-full max-w-xs h-14 rounded-xl bg-primary text-primary-foreground text-lg font-semibold disabled:opacity-30 active:scale-[0.98] transition";

// 1-10: tap a number, then save (so extra fields can be filled in first).
export const ScaleEntry = ({ value, onChange, onDone, action = "Save", children }) => {
  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.("input, textarea, select, [role=dialog]")) return;
      if (/^\d$/.test(event.key)) onChange(event.key === "0" ? 10 : Number(event.key));
      else if (event.key === "Enter" && value) {
        event.preventDefault();
        onDone();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [value, onChange, onDone]);

  return (
    <div className="flex flex-col items-center">
      <div className={`py-4 text-8xl font-semibold tabular-nums leading-none ${value ? "text-foreground" : "text-muted-foreground/40"}`}>
        {value || "–"}
      </div>
      <div className="mt-3 grid grid-cols-5 gap-2 w-full max-w-xs">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            onClick={() => {
              navigator.vibrate?.(8);
              onChange(n);
            }}
            aria-label={`${n} of 10`}
            aria-pressed={value === n}
            className={`h-12 rounded-xl text-lg font-medium tabular-nums active:scale-95 transition ${
              value === n ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      {children && <div className="mt-5 w-full">{children}</div>}
      <button onClick={onDone} disabled={!value} className={saveButton}>
        {action}
      </button>
    </div>
  );
};

// Yes/no trackers: one tap logs it.
export const CheckEntry = ({ onDone, doneToday, children }) => (
  <div className="flex flex-col items-center py-6">
    {children && <div className="mb-6 w-full">{children}</div>}
    <button
      onClick={onDone}
      className="h-32 w-32 rounded-full bg-primary text-primary-foreground text-5xl shadow-lg active:scale-95 transition"
      aria-label="Log it"
    >
      ✓
    </button>
    <p className="mt-4 text-sm text-muted-foreground">
      {doneToday ? `logged ${doneToday}× today · tap to log again` : "tap to log it"}
    </p>
  </div>
);
