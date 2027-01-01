import React from "react";
import { clockLabel } from "../../lib/timeGrid";
import { useSwipe } from "../../lib/useSwipe";

// The month, in the same card and colours as the days. A day opens itself;
// a chip opens that thing.

const CHIP = {
  google: "border-sky-500 bg-sky-500/20",
  event: "border-violet-500 bg-violet-500/20",
  block: "border-emerald-500 bg-emerald-500/15",
};

const shortTime = (minutes) => clockLabel(minutes).replace(":00", "").replace(" AM", "a").replace(" PM", "p");

const MonthGrid = ({ days, month, contents, today, isDone, onOpenDay, onOpenEntry, onSwipe }) => {
  const swipe = useSwipe({ onLeft: () => onSwipe(1), onRight: () => onSwipe(-1) });
  return (
    <div className="flex min-h-0 flex-1 flex-col" {...swipe}>
      <div className="grid grid-cols-7 border-b border-border">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <p key={i} className="py-2 text-center text-[11px] font-medium text-muted-foreground">
            {d}
          </p>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {days.map((key, i) => {
          const day = contents[i];
          const inMonth = Number(key.slice(5, 7)) - 1 === month;
          const chips = [
            ...day.allDay.map((entry) => ({ id: entry.id, title: entry.title, kind: entry.source === "google" ? "google" : "event", time: "" })),
            ...day.blocks.map((b) => ({ id: b.item.id, title: b.item.title, kind: b.kind, time: shortTime(b.start), done: b.kind === "block" && isDone(b.item) })),
          ];
          const shown = chips.slice(0, 3);
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              onClick={() => onOpenDay(key)}
              onKeyDown={(event) => event.key === "Enter" && onOpenDay(key)}
              aria-label={`Open ${new Date(`${key}T12:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`}
              className={`min-h-0 min-w-0 overflow-hidden border-b border-l border-border/60 p-0.5 text-left transition-colors hover:bg-muted/40 sm:p-1 ${i % 7 === 0 ? "border-l-0" : ""} ${
                inMonth ? "" : "bg-muted/20"
              }`}
            >
              <p
                className={`mb-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium tabular-nums ${
                  key === today ? "bg-primary text-primary-foreground" : inMonth ? "text-foreground" : "text-muted-foreground/60"
                }`}
              >
                {Number(key.slice(8))}
              </p>
              <div className="space-y-0.5">
                {shown.map((chip, index) => (
                  <button
                    key={chip.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenEntry(chip.id);
                    }}
                    className={`pointer-events-none block w-full truncate rounded border-l-2 px-1 text-left text-[10px] leading-4 text-foreground sm:pointer-events-auto sm:text-[11px] ${index === 2 ? "hidden sm:block" : ""} ${CHIP[chip.kind]} ${
                      chip.done ? "line-through opacity-50" : ""
                    }`}
                  >
                    {chip.time && <span className="hidden text-muted-foreground sm:inline">{chip.time} </span>}
                    {chip.title}
                  </button>
                ))}
                {/* Two fit on a phone, three on a wider screen. */}
                {chips.length > 2 && <p className="px-1 text-[10px] leading-3 text-muted-foreground sm:hidden">+{chips.length - 2}</p>}
                {chips.length > 3 && <p className="hidden px-1 text-[10px] text-muted-foreground sm:block">+{chips.length - 3} more</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MonthGrid;
