import React, { useState } from "react";
import { useDarkMode } from "../context/DarkModeContext";
import { PALETTES, usePalette } from "../lib/theme";
import { useWorkPrefs } from "../lib/workPrefs";
import { openTabEditor } from "./BottomNav";
import SpaceManager from "./SpaceManager";
import Dropdown from "./Dropdown";
import { Section, Row, Switch, selectClass, linkClass } from "./SettingsUI";
import { ref, update } from "firebase/database";
import { database } from "../firebase";
import { useCachedValue } from "../lib/useCachedValue";
import { normalizeTimer } from "../lib/timerState";
import { notificationsEnabled } from "../lib/notifications";
import GoogleCalendarSync from "./GoogleCalendarSync";

const UserSettings = ({ user }) => {
  const { isDarkMode, toggleDarkMode } = useDarkMode();
  const [palette, setPalette] = usePalette();
  const [workPrefs, setWorkPref] = useWorkPrefs();
  const [notifications, setNotifications] = useState(notificationsEnabled);
  // The same saved timer the Focus tab reads.
  const timerNode = useCachedValue(user?.uid, "timer");
  const timer = normalizeTimer(timerNode.value);

  const handleNotificationsChange = (enabled) => {
    setNotifications(enabled);
    localStorage.setItem("notificationsEnabled", JSON.stringify(enabled));
  };

  const setDuration = (mode, minutes) => {
    const changes = { [`${mode}Duration`]: minutes, updatedAt: Date.now() };
    if (!timer.running && timer.mode === mode) changes.remaining = minutes * 60;
    update(ref(database, `users/${user.uid}/timer`), changes);
  };

  const durationRow = (mode, label, choices) => {
    const value = timer[`${mode}Duration`];
    return (
      <Row label={label}>
        <Dropdown
          label={label}
          value={value}
          disabled={!timerNode.synced}
          onChange={(minutes) => setDuration(mode, minutes)}
          options={[...new Set([...choices, value])]
            .sort((x, y) => x - y)
            .map((minutes) => ({ value: minutes, label: `${minutes} min` }))}
          className={selectClass}
        />
      </Row>
    );
  };

  const toggle = (label, key, hint, ariaLabel = label) => (
    <Row label={label} hint={hint}>
      <Switch on={workPrefs[key]} onClick={() => setWorkPref(key, !workPrefs[key])} label={ariaLabel} />
    </Row>
  );

  const startTabs = [
    ["work", "Work"],
    workPrefs.showLog && ["log", "Log"],
    ["notes", "Knowledge"],
    ["calendar", "Calendar"],
    workPrefs.showGrades && ["grades", "Grades"],
    ["focus", "Focus"],
    !workPrefs.hideHabits && ["habits", "Habits"],
    ["links", "Links"],
  ].filter(Boolean);

  const fallbackAvatar =
    typeof user?.displayName === "string"
      ? `https://ui-avatars.com/api/?name=${encodeURIComponent(
          user.displayName
        )}&size=128`
      : "https://ui-avatars.com/api/?name=User&size=128";

  const profileSrc =
    user?.photoURL ||
    (user?.providerData &&
      user.providerData[0] &&
      user.providerData[0].photoURL) ||
    fallbackAvatar;

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <header className="flex items-center gap-3 px-1">
        <img
          className="h-10 w-10 rounded-full object-cover"
          src={profileSrc}
          alt={user?.displayName || "User avatar"}
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src !== fallbackAvatar) target.src = fallbackAvatar;
          }}
        />
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Settings</h2>
          <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
        </div>
      </header>

      <Section title="Appearance">
        <Row label="Dark mode">
          <Switch on={isDarkMode} onClick={toggleDarkMode} label="Dark mode" />
        </Row>
        <Row label="Theme" hint={PALETTES.find((option) => option.id === palette)?.label}>
          {PALETTES.map((option) => (
            <button
              key={option.id}
              onClick={() => setPalette(option.id)}
              aria-pressed={palette === option.id}
              aria-label={option.label}
              title={option.label}
              className={`h-6 w-6 rounded-full ${
                palette === option.id ? "ring-2 ring-offset-2 ring-offset-card ring-muted-foreground" : ""
              }`}
              style={{ backgroundColor: option.swatch }}
            />
          ))}
        </Row>
      </Section>

      <Section title="Work">
        {toggle("Table view", "table")}
        {toggle("Color coding", "colors", undefined, "Class colors")}
        {toggle("Past events", "showPast")}
        {toggle("Smarter capture", "neuralCapture", "25 MB download")}
      </Section>

      <SpaceManager user={user} />

      <Section title="Tabs">
        <Row label="Start on">
          <Dropdown
            label="Startup tab"
            value={startTabs.some(([id]) => id === workPrefs.startTab) ? workPrefs.startTab : workPrefs.startTab === "plan" ? "calendar" : "work"}
            onChange={(id) => setWorkPref("startTab", id)}
            options={startTabs.map(([id, label]) => ({ value: id, label }))}
            className={selectClass}
          />
        </Row>
        <div className="lg:hidden">
          <Row label="Bottom bar">
            <button onClick={openTabEditor} aria-label="Edit bottom bar" className={linkClass}>
              Edit
            </button>
          </Row>
        </div>
        {toggle("Log", "showLog", undefined, "Show Log tab")}
        <Row label="Habits">
          <Switch
            on={!workPrefs.hideHabits}
            onClick={() => setWorkPref("hideHabits", !workPrefs.hideHabits)}
            label="Show Habits tab"
          />
        </Row>
        {toggle("Grades", "showGrades", undefined, "Show Grades tab")}
        {workPrefs.showGrades && toggle("Grade graph", "showGradeGraph", undefined, "Show grade graph")}
      </Section>

      <Section title="Focus">
        {durationRow("work", "Focus length", [15, 20, 25, 30, 45, 50, 60, 90])}
        {durationRow("break", "Break length", [3, 5, 10, 15, 20])}
        <Row label="Notifications">
          <Switch on={notifications} onClick={() => handleNotificationsChange(!notifications)} label="Notifications" />
        </Row>
      </Section>

      <GoogleCalendarSync user={user} />

      <p className="text-center text-xs text-muted-foreground">Workflow 1.0.0</p>
    </div>
  );
};

export default UserSettings;
