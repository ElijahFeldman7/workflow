import React, { useEffect, useRef, useState } from "react";

const buzz = () => navigator.vibrate?.(8);

// Count reps as you go: tap the big number, or the buttons, then "Done set".
// Keyboard: space or up +1, down -1, digits type a number, enter saves.
const Counter = ({ value, onChange, onDone, best, children }) => {
  const [typing, setTyping] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (typing) input.current?.select();
  }, [typing]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.("input, textarea, select, [role=dialog]")) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === " " || event.key === "ArrowUp" || event.key === "+") {
        event.preventDefault();
        onChange(value + 1);
      } else if (event.key === "ArrowDown" || event.key === "-") {
        event.preventDefault();
        onChange(Math.max(0, value - 1));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (value > 0) onDone();
      } else if (event.key === "Backspace") {
        onChange(Math.floor(value / 10));
      } else if (/^\d$/.test(event.key)) {
        onChange(Math.min(9999, value * 10 + Number(event.key)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [value, onChange, onDone]);

  const step = (delta) => {
    buzz();
    onChange(Math.max(0, value + delta));
  };

  const beating = best !== null && value > best;

  return (
    <div className="flex flex-col items-center">
      {typing ? (
        <input
          ref={input}
          type="number"
          inputMode="numeric"
          min="0"
          aria-label="Reps"
          value={value || ""}
          onChange={(event) => onChange(Math.max(0, Math.min(9999, Number(event.target.value) || 0)))}
          onBlur={() => setTyping(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              setTyping(false);
              if (value > 0) onDone();
            }
          }}
          className="w-48 text-center text-7xl sm:text-8xl font-semibold tabular-nums bg-transparent text-foreground border-b-2 border-primary focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
      ) : (
        <button
          onClick={() => step(1)}
          aria-label={`${value} reps, tap to add one`}
          className={`w-full select-none py-6 sm:py-8 text-8xl sm:text-9xl font-semibold tabular-nums leading-none transition-colors active:scale-[0.98] ${
            beating ? "text-primary" : value ? "text-foreground" : "text-muted-foreground/40"
          }`}
        >
          {value}
        </button>
      )}

      <div className="mt-2 flex items-center gap-3">
        <button
          onClick={() => step(-1)}
          disabled={value === 0}
          aria-label="Minus one"
          className="h-14 w-14 rounded-full bg-muted text-foreground text-2xl font-medium disabled:opacity-30 active:scale-95 transition"
        >
          −
        </button>
        <button
          onClick={() => step(1)}
          aria-label="Plus one"
          className="h-16 w-16 rounded-full bg-muted text-foreground text-2xl font-medium active:scale-95 transition"
        >
          +1
        </button>
        <button
          onClick={() => step(5)}
          aria-label="Plus five"
          className="h-14 w-14 rounded-full bg-muted text-foreground text-lg font-medium active:scale-95 transition"
        >
          +5
        </button>
        <button
          onClick={() => setTyping(true)}
          aria-label="Type a number"
          title="Type a number"
          className="h-14 w-14 rounded-full text-muted-foreground text-sm font-medium hover:bg-muted active:scale-95 transition"
        >
          123
        </button>
      </div>

      {children && <div className="mt-5 w-full">{children}</div>}

      <button
        onClick={onDone}
        disabled={value === 0}
        className="mt-6 w-full max-w-xs h-14 rounded-xl bg-primary text-primary-foreground text-lg font-semibold disabled:opacity-30 active:scale-[0.98] transition"
      >
        Done set
      </button>
      <p className="hidden lg:block mt-3 text-xs text-muted-foreground/70">
        space +1 · type a number · enter saves
      </p>
    </div>
  );
};

export default Counter;
