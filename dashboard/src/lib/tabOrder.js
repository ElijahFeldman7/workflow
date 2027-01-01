// The order tabs appear in, shared by the phone bar and the laptop header.
// Saved as prefs.tabOrder: the phone bar shows the first few, the header all.

export const PRIMARY_ORDER = ["work", "calendar", "log", "grades", "focus"];
export const PRIMARY_COUNT = 4;

// The chosen tabs first, then the default priority, topped up from the rest.
export function splitTabs(navItems, order = [], count = PRIMARY_COUNT) {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const ids = new Set([...order, ...PRIMARY_ORDER, ...byId.keys()]);
  const primary = [...ids].map((id) => byId.get(id)).filter(Boolean).slice(0, count);
  return { primary, rest: navItems.filter((item) => !primary.includes(item)) };
}


// Every tab someone can show, in the default order, for the tab editor.
export const ALL_TABS = [
  { id: "work", label: "Work" },
  { id: "calendar", label: "Calendar" },
  { id: "log", label: "Log" },
  { id: "grades", label: "Grades" },
  { id: "focus", label: "Focus" },
  { id: "notes", label: "Knowledge" },
  { id: "habits", label: "Habits" },
  { id: "links", label: "Links" },
];

// Work always shows, so there's somewhere to land.
export const FIXED_TABS = ["work"];

// Log, Grades and Habits had their own switches before the editor; those
// stay the source of truth for them, the rest go in hiddenTabs.
export function isTabShown(prefs, id) {
  if (FIXED_TABS.includes(id)) return true;
  if (id === "log") return prefs.showLog === true;
  if (id === "grades") return prefs.showGrades === true;
  if (id === "habits") return prefs.hideHabits !== true;
  return !(prefs.hiddenTabs || []).includes(id);
}

/** The pref to set to show or hide a tab: [key, value]. */
export function tabShownChange(prefs, id, on) {
  if (id === "log") return ["showLog", on];
  if (id === "grades") return ["showGrades", on];
  if (id === "habits") return ["hideHabits", !on];
  const hidden = (prefs.hiddenTabs || []).filter((x) => x !== id);
  return ["hiddenTabs", on ? hidden : [...hidden, id]];
}

// Moves one id to where another is, for dragging tabs into a new order.
export function moveTab(ids, id, over) {
  if (id === over || !ids.includes(id) || !ids.includes(over)) return ids;
  const rest = ids.filter((x) => x !== id);
  const at = rest.indexOf(over) + (ids.indexOf(id) < ids.indexOf(over) ? 1 : 0);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

// Tapping the tab you're already on: each tab may go back to its main page.
export const TAB_RESELECT = "tabreselect";
export const onTabReselect = (id, run) => {
  const handler = (event) => event.detail === id && run();
  window.addEventListener(TAB_RESELECT, handler);
  return () => window.removeEventListener(TAB_RESELECT, handler);
};
