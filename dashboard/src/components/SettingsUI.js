import React from "react";

export const Section = ({ title, action, children }) => (
  <section>
    <div className="flex items-center justify-between px-1 mb-1.5 min-h-[1.5rem]">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {action}
    </div>
    <div className="bg-card rounded-xl divide-y divide-border px-4">{children}</div>
  </section>
);

export const Row = ({ label, hint, children }) => (
  <div className="flex items-center justify-between gap-4 py-2.5 min-h-[3rem]">
    <div className="min-w-0">
      <p className="text-sm text-foreground">{label}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
    <div className="flex-shrink-0 flex items-center gap-2">{children}</div>
  </div>
);

export const Switch = ({ on, onClick, label }) => (
  <button
    onClick={onClick}
    className={`relative inline-flex h-6 w-10 flex-shrink-0 items-center rounded-full transition-colors ${
      on ? "bg-primary" : "bg-muted-foreground/30"
    }`}
    role="switch"
    aria-checked={on}
    aria-label={label}
  >
    <span
      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
        on ? "translate-x-[1.125rem]" : "translate-x-0.5"
      }`}
    />
  </button>
);

export const selectClass =
  "max-w-[12rem] rounded-md py-1 text-sm text-muted-foreground hover:text-foreground";

export const linkClass = "text-sm text-primary hover:underline disabled:opacity-50";
