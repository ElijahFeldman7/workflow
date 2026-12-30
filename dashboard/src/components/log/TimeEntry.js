import React, { useEffect } from "react";
import { formatDuration, secondsFromDigits } from "../../lib/log";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];

// Microwave-style time entry: digits fill from the right, "752" reads 7:52.
const TimeEntry = ({ digits, onChange, onDone, below, children }) => {
  const seconds = secondsFromDigits(digits);

  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.("input, textarea, select, [role=dialog]")) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^\d$/.test(event.key)) onChange((digits + event.key).replace(/^0+/, "").slice(0, 6));
      else if (event.key === "Backspace") onChange(digits.slice(0, -1));
      else if (event.key === "Enter" && seconds > 0) {
        event.preventDefault();
        onDone();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [digits, seconds, onChange, onDone]);

  const press = (key) => {
    navigator.vibrate?.(8);
    if (key === "⌫") onChange(digits.slice(0, -1));
    else if (key) onChange((digits + key).replace(/^0+/, "").slice(0, 6));
  };

  return (
    <div className="flex flex-col items-center">
      <div
        aria-live="polite"
        className={`py-6 sm:py-8 text-7xl sm:text-8xl font-semibold tabular-nums leading-none ${
          seconds ? "text-foreground" : "text-muted-foreground/40"
        }`}
      >
        {formatDuration(seconds)}
      </div>
      {below && <div className="-mt-3 mb-3 text-sm text-muted-foreground tabular-nums">{below}</div>}

      <div className="grid grid-cols-3 gap-2 w-full max-w-[16rem]">
        {KEYS.map((key, index) =>
          key ? (
            <button
              key={key}
              onClick={() => press(key)}
              aria-label={key === "⌫" ? "Delete digit" : key}
              className="h-14 rounded-xl bg-muted text-foreground text-xl font-medium active:scale-95 transition"
            >
              {key}
            </button>
          ) : (
            <span key={`blank-${index}`} />
          )
        )}
      </div>

      {children && <div className="mt-5 w-full">{children}</div>}

      <button
        onClick={onDone}
        disabled={seconds === 0}
        className="mt-6 w-full max-w-xs h-14 rounded-xl bg-primary text-primary-foreground text-lg font-semibold disabled:opacity-30 active:scale-[0.98] transition"
      >
        Save
      </button>
      <p className="hidden lg:block mt-3 text-xs text-muted-foreground/70">type the digits · enter saves</p>
    </div>
  );
};

export default TimeEntry;
