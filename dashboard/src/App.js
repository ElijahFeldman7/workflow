import React, { useRef, useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { auth, logout } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";

import Navbar from "./components/Navbar";
import BottomNav from "./components/BottomNav";
import Landing from "./components/landing/Landing";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";

import Log from "./components/Log";
import WorkTracker from "./components/WorkTracker";
import KnowledgeBase from "./components/KnowledgeBase";
import CalendarTab from "./components/calendar/CalendarTab";
import Grades from "./components/Grades";
import FocusTimer from "./components/FocusTimer";
import HabitTracker from "./components/HabitTracker";
import QuickLinks from "./components/QuickLinks";
import UserSettings from "./components/UserSettings";
import { useWorkPrefs } from "./lib/workPrefs";
import { rememberGradeConnection } from "./lib/useLegacyGrades";
import { tabFromUrl } from "./lib/pwa";
import { isTabShown, TAB_RESELECT } from "./lib/tabOrder";
import { useWarmData } from "./lib/useWarmData";
import { clearCache } from "./lib/localCache";
import { forgetLogin } from "./lib/gradeCredentials";

export const buildNavItems = (user, activeTab, prefs) => allNavItems(user, activeTab, prefs).filter(
  (item) => item.hidden || isTabShown(prefs, item.id)
);

const allNavItems = (user, activeTab, { showGrades, showGradeGraph, showLog, hideHabits }) => [
  { id: "work", label: "Work", component: <WorkTracker user={user} /> },
  ...(showLog ? [{ id: "log", label: "Log", component: <Log user={user} /> }] : []),
  { id: "notes", label: "Knowledge", component: <KnowledgeBase user={user} /> },
  { id: "calendar", label: "Calendar", component: <CalendarTab user={user} /> },
  ...(showGrades ? [{
    id: "grades",
    label: "Grades",
    component: <Grades user={user} active={activeTab === "grades"} showGraph={showGradeGraph} />,
  }] : []),
  { id: "focus", label: "Focus", component: <FocusTimer user={user} /> },
  ...(hideHabits ? [] : [{ id: "habits", label: "Habits", component: <HabitTracker user={user} /> }]),
  { id: "links", label: "Links", component: <QuickLinks user={user} /> },
  {
    id: "settings",
    label: "Settings",
    component: <UserSettings user={user} />,
    hidden: true,
  },
];

const Dashboard = ({ user }) => {
  const [preferences] = useWorkPrefs();
  useWarmData(user.uid);
  const [selectedTab, setActiveTab] = useState(() => {
    const ids = buildNavItems(user, "", preferences).map((item) => item.id);
    // Plan became part of Calendar; old shortcuts and settings land there.
    const alias = (id) => (id === "plan" ? "calendar" : id);
    const startTab = ids.includes(alias(preferences.startTab)) ? alias(preferences.startTab) : "work";
    return tabFromUrl(ids, alias) || startTab;
  });
  // A home-screen shortcut like ?tab=plan is used once, then dropped from the URL.
  useEffect(() => {
    if (window.location.search.includes("tab=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    if (!preferences.showGrades) rememberGradeConnection(user.uid, false);
  }, [preferences.showGrades, user.uid]);
  // A tab that's been switched off falls back to Work.
  const shownIds = buildNavItems(user, "", preferences).map((item) => item.id);
  const activeTab = shownIds.includes(selectedTab) ? selectedTab : "work";
  const navItems = buildNavItems(user, activeTab, preferences);
  // The tab you're on, tapped again, goes back to its main page.
  const pickTab = (id) => {
    if (id === activeTab) window.dispatchEvent(new CustomEvent(TAB_RESELECT, { detail: id }));
    setActiveTab(id);
  };
  const gradesTab = navItems.find((item) => item.id === "grades");
  const gradesActive = activeTab === "grades";
  const ActiveComponent = navItems.find((item) => item.id === activeTab)?.component;

  return (
    <div className={`bg-background min-h-screen flex flex-col transition-colors duration-200 ${gradesActive ? "grades-shell" : ""}`}>
      <Navbar
        activeTab={activeTab}
        setActiveTab={pickTab}
        navItems={navItems.filter((item) => !item.hidden)}
        user={user}
        onOpenSettings={() => setActiveTab("settings")}
      />

      <main className={`flex-1 pt-4 sm:pt-8 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-8 px-3 sm:px-6 lg:px-8 ${gradesActive ? "grades-page" : ""}`}>
        <div className="max-w-6xl mx-auto">
          {!gradesActive && ActiveComponent}
          {gradesTab && <div hidden={!gradesActive}>{gradesTab.component}</div>}
        </div>
      </main>

      <BottomNav
        activeTab={activeTab}
        setActiveTab={pickTab}
        navItems={navItems.filter((item) => !item.hidden)}
        onOpenSettings={() => setActiveTab("settings")}
        onSignOut={logout}
      />
    </div>
  );
};

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const previousUid = useRef(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (previousUid.current !== currentUser?.uid) rememberGradeConnection(previousUid.current, false);
      previousUid.current = currentUser?.uid;
      // Signed out, here or in another tab: leave no copy of the data behind.
      if (!currentUser) {
        clearCache();
        forgetLogin();
      }
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-background text-foreground">
        Loading...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/"
          element={user ? <Navigate to="/app" replace /> : <Landing />}
        />
        <Route
          path="/app"
          element={user ? <Dashboard key={user.uid} user={user} /> : <Navigate to="/" replace />}
        />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
