import { useCallback, useEffect, useState } from "react";

const KEY = "workPrefs";
const EVENT = "workprefschange";

export const DEFAULT_PREFS = {
  colors: false,
  table: false,
  showPast: false,
  showGrades: false,
  showGradeGraph: false,
  showLog: false,
  hideHabits: false,
  logStreaks: true,
  neuralCapture: false,
  calendarView: "month",
  plannerView: "day",
  // Tabs chosen for the phone bar, left to right. Empty means the default.
  tabOrder: [],
  // Tabs switched off in the tab editor (Log, Grades and Habits use their own prefs).
  hiddenTabs: [],
  // Tab the app opens on.
  startTab: "work",
};

const CALENDAR_VIEWS = ["month", "week"];
const PLANNER_VIEWS = ["day", "week"];
const CHOICES = { calendarView: CALENDAR_VIEWS, plannerView: PLANNER_VIEWS };

export function readPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (!saved || typeof saved !== "object") return { ...DEFAULT_PREFS };
    return {
      colors: !!saved.colors,
      table: !!saved.table,
      showPast: !!saved.showPast,
      showGrades: saved.showGrades === true,
      showGradeGraph: saved.showGradeGraph === true,
      showLog: saved.showLog === true,
      hideHabits: saved.hideHabits === true,
      logStreaks: saved.logStreaks !== false,
      neuralCapture: !!saved.neuralCapture,
      calendarView: CALENDAR_VIEWS.includes(saved.calendarView)
        ? saved.calendarView
        : DEFAULT_PREFS.calendarView,
      plannerView: PLANNER_VIEWS.includes(saved.plannerView)
        ? saved.plannerView
        : DEFAULT_PREFS.plannerView,
      tabOrder: Array.isArray(saved.tabOrder)
        ? saved.tabOrder.filter((id) => typeof id === "string")
        : [],
      hiddenTabs: Array.isArray(saved.hiddenTabs)
        ? saved.hiddenTabs.filter((id) => typeof id === "string")
        : [],
      startTab: typeof saved.startTab === "string" ? saved.startTab : DEFAULT_PREFS.startTab,
    };
  } catch (e) {
    return { ...DEFAULT_PREFS };
  }
}

export function useWorkPrefs() {
  const [prefs, setPrefs] = useState(readPrefs);

  useEffect(() => {
    const sync = () => setPrefs(readPrefs());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setPref = useCallback((key, value) => {
    const next = {
      ...readPrefs(),
      [key]: typeof DEFAULT_PREFS[key] === "boolean" ? !!value : value,
    };
    localStorage.setItem(KEY, JSON.stringify(next));
    setPrefs(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [prefs, setPref];
}
