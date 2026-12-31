import React, { useState } from "react";
import { Sheet, WeeklyPicker } from "./Sheets";
import { REST_CHOICES } from "../../lib/workout";
import { formatDuration } from "../../lib/log";

const Row = ({ title, hint, on, onToggle, children }) => (
  <div>
    <div className="flex items-center justify-between gap-3">
      <span>
        <span className="block text-sm text-foreground">{title}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <button
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={onToggle}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${on ? "bg-primary" : "bg-muted-foreground/40"}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </div>
    {on && children && <div className="mt-2 flex flex-wrap gap-1.5">{children}</div>}
  </div>
);

export const Chip = ({ on, ...props }) => (
  <button type="button" aria-pressed={on} {...props} className={`h-9 min-w-[2.25rem] rounded-lg px-2.5 text-sm tabular-nums ${on ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"} disabled:opacity-30`} />
);

// Turning the group back into one log. Asks first when it has exercises.
const Single = ({ count, onSingle }) => {
  const [asking, setAsking] = useState(false);
  return (
    <div className="border-t border-border pt-3">
      <button type="button" onClick={() => (count && !asking ? setAsking(true) : onSingle())} className="py-1 text-sm font-medium text-primary">
        {asking ? "Yes, make it a single log" : "Make it a single log"}
      </button>
      {asking && (
        <p className="text-xs text-muted-foreground">
          {count === 1 ? "Its exercise moves" : `Its ${count} exercises move`} to Recently deleted, entries included. You can restore them.
        </p>
      )}
    </div>
  );
};

const WorkoutSettings = ({ group, enabled, settings, weekly, others, onWeekly, onChange, onSingle, onDelete, onClose }) => (
  <Sheet title={`${group} settings`} onClose={onClose}>
    <div className="space-y-4 select-none [-webkit-touch-callout:none]">
      <div>
        <p className="mb-1.5 text-sm text-foreground">Weekly goal, in days</p>
        <WeeklyPicker value={weekly} onChange={onWeekly} />
      </div>
      <Row title="Workout mode" hint="Exercise search, sets and rest" on={enabled} onToggle={() => onChange({ workout: !enabled })} />
      {enabled && (
        <>
          <Row title="Target sets" on={settings.sets > 0} onToggle={() => onChange({ sets: settings.sets ? 0 : 3 })}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Chip key={n} on={settings.sets === n} onClick={() => onChange({ sets: n })}>{n}</Chip>
            ))}
          </Row>
          <Row title="Weight" hint="Changing units doesn't convert old entries" on={Boolean(settings.weight)} onToggle={() => onChange({ weight: settings.weight ? "" : "lb" })}>
            {["lb", "kg"].map((unit) => (
              <Chip key={unit} on={settings.weight === unit} onClick={() => onChange({ weight: unit })}>{unit}</Chip>
            ))}
          </Row>
          <Row title="Start each set" hint="Tap start, then done, with a clock" on={settings.timer} onToggle={() => onChange({ timer: !settings.timer })} />
          <Row title="Rest timer" hint="Counts down after each set" on={settings.rest > 0} onToggle={() => onChange({ rest: settings.rest ? 0 : 90 })}>
            {REST_CHOICES.map((s) => (
              <Chip key={s} on={settings.rest === s} onClick={() => onChange({ rest: s })}>{formatDuration(s)}</Chip>
            ))}
          </Row>
          {settings.timer && settings.rest > 0 && (
            <Row title="Keep pace" hint="The next set starts when rest ends" on={settings.pace} onToggle={() => onChange({ pace: !settings.pace })} />
          )}
          <Single count={others} onSingle={onSingle} />
        </>
      )}
      <div className="border-t border-border pt-3">
        <button type="button" onClick={onDelete} className="py-1 text-sm text-destructive">
          Delete group
        </button>
        <p className="text-xs text-muted-foreground">Its logs and settings go to Recently deleted, where you can restore them.</p>
      </div>
    </div>
  </Sheet>
);

export default WorkoutSettings;
