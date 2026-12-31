import React from "react";
import BottomSheet from "../BottomSheet";

const TABS = [
  ["log", "Log"],
  ["history", "History"],
];

const iconButton = "h-11 w-11 flex flex-shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted";

// One popup for everything about a tracker. Its content swaps in place, so there
// is never a popup on top of a popup.
const TrackerSheet = ({ title, panel, onPanel, onBack, onClose, children }) => {
  const nested = panel === "settings" || panel === "edit";
  return (
    <BottomSheet onClose={onClose} label={title} className="max-sm:!max-h-[75dvh]">
      <div className="px-5 sm:pt-4 min-h-[min(28rem,60dvh)]">
        <div className="flex items-center gap-1 mb-3">
          {nested && (
            <button onClick={onBack} aria-label="Back" className={`-ml-3 ${iconButton}`}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <h3 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h3>
          {!nested && (
            <button onClick={() => onPanel("settings")} aria-label={`${title} settings`} className={`-mr-3 ${iconButton}`}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />
              </svg>
            </button>
          )}
        </div>
        {!nested && (
          <div className="flex gap-1 rounded-xl bg-muted p-1 mb-4" role="group" aria-label="View">
            {TABS.map(([id, text]) => (
              <button
                key={id}
                onClick={() => onPanel(id)}
                aria-pressed={panel === id}
                className={`flex-1 rounded-lg py-2 text-sm font-medium ${
                  panel === id ? "bg-card text-foreground shadow" : "text-muted-foreground"
                }`}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        {children}
      </div>
    </BottomSheet>
  );
};

export default TrackerSheet;
