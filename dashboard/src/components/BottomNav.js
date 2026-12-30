import React, { useEffect, useState } from "react";

// Phone-only tab bar. The first few tabs sit at the bottom within thumb
// reach; everything else, plus settings and sign out, is under "More".

const PRIMARY_ORDER = ["plan", "work", "log", "calendar", "grades", "focus"];
export const PRIMARY_COUNT = 4;

const ICON_PATHS = {
  plan: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
  work: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  notes: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253",
  calendar: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z",
  grades: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
  focus: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  log: "M13 10V3L4 14h7v7l9-11h-7z",
  habits: "M5 13l4 4L19 7",
  links: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1",
  settings: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  more: "M4 6h16M4 12h16M4 18h16",
};

const TabIcon = ({ id, className = "w-6 h-6" }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={ICON_PATHS[id] || ICON_PATHS.more} />
  </svg>
);

// Primary tabs in a fixed priority order, topped up from the rest.
export function splitTabs(navItems, count = PRIMARY_COUNT) {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const primary = PRIMARY_ORDER.map((id) => byId.get(id)).filter(Boolean);
  for (const item of navItems) {
    if (primary.length >= count) break;
    if (!primary.includes(item)) primary.push(item);
  }
  const shown = primary.slice(0, count);
  return { primary: shown, rest: navItems.filter((item) => !shown.includes(item)) };
}

const BottomNav = ({ navItems, activeTab, setActiveTab, onOpenSettings, onSignOut }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const { primary, rest } = splitTabs(navItems);
  const moreActive = activeTab === "settings" || rest.some((item) => item.id === activeTab);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const pick = (id) => {
    setActiveTab(id);
    setMoreOpen(false);
    window.scrollTo?.({ top: 0 });
  };

  const tabClass = (on) =>
    `flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[3.25rem] text-[11px] font-medium transition-colors ${
      on ? "text-primary" : "text-muted-foreground active:text-foreground"
    }`;

  return (
    <>
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex items-end bg-black/40" onClick={() => setMoreOpen(false)}>
          <div
            role="dialog"
            aria-label="More"
            className="w-full bg-card text-foreground rounded-t-xl shadow-lg pb-[calc(4rem+env(safe-area-inset-bottom))]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto mt-2 mb-1 h-1 w-10 rounded-full bg-muted-foreground/30" />
            <nav className="grid grid-cols-3 gap-1 p-3">
              {rest.map((item) => (
                <button
                  key={item.id}
                  onClick={() => pick(item.id)}
                  aria-current={activeTab === item.id ? "page" : undefined}
                  className={`flex flex-col items-center gap-1 rounded-lg py-3 text-sm ${
                    activeTab === item.id ? "bg-primary/15 text-primary" : "text-foreground active:bg-muted"
                  }`}
                >
                  <TabIcon id={item.id} />
                  {item.label}
                </button>
              ))}
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSettings();
                }}
                aria-current={activeTab === "settings" ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-lg py-3 text-sm ${
                  activeTab === "settings" ? "bg-primary/15 text-primary" : "text-foreground active:bg-muted"
                }`}
              >
                <TabIcon id="settings" />
                Settings
              </button>
            </nav>
            <div className="border-t border-border px-3 pt-2">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="w-full text-left px-3 py-3 rounded-md text-sm font-medium text-red-500 dark:text-red-400 active:bg-muted"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Tabs"
        className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-card/95 backdrop-blur border-t border-border pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex px-1">
          {primary.map((item) => (
            <button
              key={item.id}
              onClick={() => pick(item.id)}
              aria-current={activeTab === item.id ? "page" : undefined}
              className={tabClass(activeTab === item.id)}
            >
              <TabIcon id={item.id} />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          ))}
          <button
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            aria-label={moreOpen ? "Close more" : "More"}
            className={tabClass(moreOpen || moreActive)}
          >
            <TabIcon id="more" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default BottomNav;
