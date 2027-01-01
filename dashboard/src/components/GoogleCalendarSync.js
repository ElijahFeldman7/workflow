import React, { useState } from "react";
import { useGoogleSync } from "../lib/useGoogleSync";
import { useIcsImport } from "../lib/useIcsImport";
import { previewCleanup, runCleanup } from "../lib/cleanupSynced";
import { parseIcs, fetchIcs } from "../lib/googleCalendar";
import { Section, Row, Switch, selectClass, linkClass } from "./SettingsUI";
import Dropdown from "./Dropdown";

const looksLikeUrl = (value) => /^https?:\/\//i.test(value.trim());

const relative = (stamp) => {
  if (!stamp) return "never";
  const seconds = Math.round((Date.now() - stamp) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return new Date(stamp).toLocaleDateString();
};

const GoogleCalendarSync = ({ user }) => {
  const sync = useGoogleSync(user);
  const importItems = useIcsImport(user);

  const [preview, setPreview] = useState(null);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMessage, setCleanMessage] = useState("");

  const checkCleanup = async () => {
    setCleanMessage("");
    try {
      setPreview(await previewCleanup(user));
    } catch (err) {
      setCleanMessage(err?.message || "Could not read the work list");
    }
  };

  const confirmCleanup = async (includeUnsure = false) => {
    setCleaning(true);
    try {
      const result = await runCleanup(user, { includeUnsure });
      setPreview(null);
      setCleanMessage(
        `Removed ${result.removed}. Kept ${result.kept}. Nothing was deleted from Google.`
      );
    } catch (err) {
      setCleanMessage(err?.message || "Cleanup failed");
    } finally {
      setCleaning(false);
    }
  };

  const [paste, setPaste] = useState("");
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  const runImport = async () => {
    const value = paste.trim();
    if (!value) return;
    setImporting(true);
    setImportMessage("");
    try {
      const text = looksLikeUrl(value) ? await fetchIcs(value) : value;
      const parsed = parseIcs(text);
      if (parsed.length === 0) {
        setImportMessage("No events found in that calendar file.");
      } else {
        const count = await importItems(parsed);
        const skipped = parsed.length - count;
        setImportMessage(
          `Imported ${count} event${count === 1 ? "" : "s"}.${
            skipped > 0 ? ` ${skipped} already here.` : ""
          }`
        );
        setPaste("");
      }
    } catch (err) {
      setImportMessage(
        looksLikeUrl(value)
          ? "That address could not be read from the browser. Open it, then paste the file's contents here instead."
          : err?.message || "Could not read that calendar file."
      );
    } finally {
      setImporting(false);
    }
  };

  const button =
    "px-3 py-1.5 rounded-md text-sm font-medium transition-colors disabled:opacity-50";

  return (
    <Section title="Google Calendar">
        <Row
          label={sync.connected ? "Connected" : "Not connected"}
          hint={
            sync.connected
              ? `${sync.config.calendarName || sync.config.calendarId} · ${relative(sync.config.lastSyncedAt)}${sync.stayConnected ? " · stays connected" : ""}`
              : "Read-only"
          }
        >
          {sync.connected && !sync.needsAuth ? (
            <>
              <button onClick={sync.syncNow} disabled={sync.status === "syncing"} className={linkClass}>
                {sync.status === "syncing" ? "Syncing..." : "Sync now"}
              </button>
              <button onClick={sync.disconnectGoogle} className="text-sm text-destructive hover:underline ml-2">
                Disconnect
              </button>
            </>
          ) : (
            <button onClick={sync.connectGoogle} disabled={sync.status === "connecting"} className={linkClass}>
              {sync.status === "connecting"
                ? "Connecting..."
                : sync.needsAuth && sync.connected
                ? "Reconnect"
                : "Connect Google"}
            </button>
          )}
        </Row>

        {sync.message && (
          <p
            className={`py-2.5 text-sm ${
              sync.status === "error" ? "text-destructive" : "text-muted-foreground"
            }`}
          >
            {sync.message}
          </p>
        )}

        {sync.connected && !sync.needsAuth && (
          <Row label="Calendar">
            <Dropdown
              label="Calendar"
              value={sync.config.calendarId}
              onChange={sync.chooseCalendar}
              options={
                sync.calendars.length === 0
                  ? [{ value: sync.config.calendarId, label: sync.config.calendarName || sync.config.calendarId }]
                  : sync.calendars.map((entry) => ({ value: entry.id, label: entry.name }))
              }
              className={selectClass}
            />
          </Row>
        )}

        {sync.connected && !sync.needsAuth && (
          <Row label="Sync automatically">
            <Switch
              on={sync.config.autoSync}
              onClick={() => sync.setAutoSync(!sync.config.autoSync)}
              label="Sync automatically"
            />
          </Row>
        )}

        <div className="py-3">
          <button
            onClick={() => setShowPaste(!showPaste)}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {showPaste ? "Hide" : "Or paste a calendar file (.ics)"}
          </button>

          {showPaste && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-muted-foreground">
                Paste the contents of an .ics file, or its address. This is a
                one-time import, so later changes to the feed are not picked
                up. Connect with Google above to keep a calendar current.
              </p>
              <textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                rows={5}
                placeholder="BEGIN:VCALENDAR&#10;..."
                className="w-full rounded-md border border-border bg-background text-foreground px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={runImport}
                  disabled={importing || paste.trim() === ""}
                  className={`${button} bg-primary text-primary-foreground hover:bg-primary/85`}
                >
                  {importing ? "Importing..." : "Import events"}
                </button>
                {importMessage && (
                  <span className="text-sm text-muted-foreground">
                    {importMessage}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>


        <div className="py-3">
          <p className="text-sm text-foreground">
            Clean up synced events
          </p>
          <p className="text-xs text-muted-foreground mb-2">
            Removes calendar events and duplicate copies from the work list.
            Your assignments stay, and nothing is deleted from Google.
          </p>

          {preview ? (
            <div className="rounded-md bg-muted/40 p-3 text-sm">
              <p className="text-foreground">
                {preview.noise + preview.copies} of {preview.total} rows would
                go: {preview.noise} calendar events and {preview.copies}{" "}
                duplicates. {preview.keep} assignments stay.
              </p>
              <div className="flex items-center gap-3 mt-3">
                <button
                  onClick={() => confirmCleanup(false)}
                  disabled={cleaning || preview.noise + preview.copies === 0}
                  className={`${button} bg-destructive text-destructive-foreground hover:opacity-90`}
                >
                  {cleaning ? "Removing..." : "Remove them"}
                </button>
                <button
                  onClick={() => setPreview(null)}
                  className={`${button} text-muted-foreground hover:bg-muted/40`}
                >
                  Cancel
                </button>
              </div>

              {preview.unsure.length > 0 && (
                <div className="mt-4 pt-3 border-t border-border">
                  <p className="text-foreground">
                    {preview.unsure.length} more have no class and no type.
                    They may be old calendar events or things you added
                    yourself, so they stay unless you remove them here.
                  </p>
                  <ul className="mt-2 max-h-40 overflow-y-auto text-muted-foreground space-y-0.5">
                    {preview.unsure.map((row) => (
                      <li key={row.id} className="truncate">
                        {row.title}
                        {row.date ? ` · ${row.date}` : ""}
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={() => confirmCleanup(true)}
                    disabled={cleaning}
                    className={`${button} mt-3 border border-destructive text-destructive hover:bg-destructive/10`}
                  >
                    Remove these {preview.unsure.length} too
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                onClick={checkCleanup}
                className={linkClass}
              >
                Check what would be removed
              </button>
              {cleanMessage && (
                <span className="text-sm text-muted-foreground">
                  {cleanMessage}
                </span>
              )}
            </div>
          )}
        </div>
    </Section>
  );
};

export default GoogleCalendarSync;
