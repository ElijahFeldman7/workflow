import React, { useMemo, useRef, useState } from "react";
import { loadExercises, suggest } from "../../lib/exerciseDb";

const onPhone = () => Boolean(window.matchMedia?.("(max-width: 639px)")?.matches);

// Type an exercise, see what it will become, press Enter. Works without the
// library (offline): it just keeps what you typed.
//
// On a phone the box moves to the top of the screen while you use it, so the
// keyboard doesn't cover the matches.
const ExerciseSearch = ({ trackers, onPick, autoFocus = false, first = false }) => {
  const [typed, setTyped] = useState("");
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const input = useRef(null);
  const matches = useMemo(() => suggest(list, typed, trackers), [list, typed, trackers]);
  // Nothing typed yet: offer what's already in the group.
  const rows = typed.trim() || !open ? matches : trackers.map((t) => ({ id: t.id, name: t.name, tracker: t }));

  const close = () => {
    setTyped("");
    setOpen(false);
    input.current?.blur();
  };
  const pick = (row) => {
    if (open) close();
    else setTyped("");
    onPick(row);
  };

  return (
    <form
      className={
        open
          ? "fixed inset-0 z-[70] flex flex-col bg-card px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:static sm:z-auto sm:block sm:p-0"
          : "w-full"
      }
      onSubmit={(event) => {
        event.preventDefault();
        if (matches[0]) pick(matches[0]);
      }}
    >
      <div className="flex items-center gap-2">
        <input
          ref={input}
          // A phone shouldn't jump into search by itself.
          autoFocus={autoFocus && !onPhone()}
          value={typed}
          onFocus={() => {
            setOpen(true);
            loadExercises().then(setList, () => {});
          }}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && close()}
          enterKeyHint="go"
          autoComplete="off"
          autoCorrect="off"
          aria-label="Add exercise"
          placeholder={first ? "Type your first exercise" : "Add exercise"}
          className="min-w-0 flex-1 bg-transparent px-3 py-3 text-base text-foreground placeholder:text-primary focus:outline-none"
        />
        {open && (
          <button type="button" onClick={close} className="flex-shrink-0 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted sm:hidden">
            Cancel
          </button>
        )}
      </div>
      {/* The room at the bottom lets the last rows scroll above the keyboard. */}
      {rows.length > 0 && (
        <ul className={`min-h-0 flex-1 overflow-y-auto overscroll-contain pb-1 ${open ? "max-sm:pb-[50dvh]" : ""}`}>
          {rows.map((row, i) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => pick(row)}
                className={`flex w-full items-baseline gap-2 rounded-lg px-3 py-3 text-left hover:bg-muted ${i === 0 && typed.trim() ? "bg-muted/60" : ""}`}
              >
                <span className="min-w-0 flex-1 truncate text-base text-foreground">{row.name}</span>
                <span className="flex-shrink-0 text-xs text-muted-foreground">{row.tracker ? (typed.trim() ? "in this group" : "") : row.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
};

export default ExerciseSearch;
