import React, { useState, useMemo } from "react";
import { database } from "../firebase";
import { useWorkData } from "../lib/useWorkData";
import { Section, linkClass } from "./SettingsUI";
import Dropdown from "./Dropdown";
import { duplicateGroups, mergeWrites, spaceKey } from "../lib/spaceNames";
import { ref, push, set, update, remove, child } from "firebase/database";
import {
  PALETTE_ENTRIES,
  SPACE_KINDS,
  DEFAULT_COLOR,
  DEFAULT_SPACE_KIND,
  bucketFor,
  colorOf,
} from "../constants/work";

const blankDraft = () => ({
  name: "",
  kind: DEFAULT_SPACE_KIND,
  color: DEFAULT_COLOR,
  teacher: "",
  room: "",
});

const ColorPicker = ({ value, onChange }) => (
  <div className="flex flex-wrap gap-2">
    {PALETTE_ENTRIES.map(([key, color]) => (
      <button
        key={key}
        type="button"
        onClick={() => onChange(key)}
        title={color.label}
        aria-label={`Color ${color.label}`}
        aria-pressed={value === key}
        className={`h-6 w-6 rounded-full ${color.swatch} transition-transform hover:scale-110 ${
          value === key
            ? "ring-2 ring-offset-2 ring-muted-foreground ring-offset-card"
            : ""
        }`}
      />
    ))}
  </div>
);

const inputClass =
  "w-full mt-1 border border-border rounded-md px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40";
const labelClass = "text-xs text-muted-foreground";

const SpaceForm = ({ draft, setDraft, onSave, onCancel, saveLabel, children }) => {
  const [more, setMore] = useState(false);

  return (
  <div className="py-4">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label className={labelClass}>Name</label>
        <input
          type="text"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="AP Biology, Computer Team, ..."
          className={`${inputClass} placeholder-muted-foreground`}
          aria-label="Space name"
        />
      </div>

      <div>
        <label className={labelClass}>Kind</label>
        <Dropdown
          label="Space kind"
          value={draft.kind}
          onChange={(kind) => setDraft({ ...draft, kind })}
          options={SPACE_KINDS.map((kind) => ({ value: kind.id, label: kind.label }))}
          className={`${inputClass} flex`}
        />
      </div>

      <div className="sm:col-span-2">
        <span className={`${labelClass} block mb-2`}>Color</span>
        <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
      </div>

      <div className="sm:col-span-2">
        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          {more ? "Less" : "More"}
        </button>
      </div>

      {more && (
        <>
          <div>
            <label className={labelClass}>{draft.kind === "class" ? "Teacher" : "Lead / Advisor"}</label>
            <input
              type="text"
              value={draft.teacher}
              onChange={(e) => setDraft({ ...draft, teacher: e.target.value })}
              className={inputClass}
              aria-label="Teacher or lead"
            />
          </div>
          <div>
            <label className={labelClass}>Room</label>
            <input
              type="text"
              value={draft.room}
              onChange={(e) => setDraft({ ...draft, room: e.target.value })}
              className={inputClass}
              aria-label="Room"
            />
          </div>
        </>
      )}
    </div>

    <div className="flex flex-wrap items-center justify-end gap-2 mt-4">
      <div className="mr-auto flex gap-4">{children}</div>
      <button
        onClick={onCancel}
        className="px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted rounded-md transition-colors"
      >
        Cancel
      </button>
      <button
        onClick={onSave}
        disabled={draft.name.trim() === ""}
        className="px-3 py-1.5 text-sm bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        {saveLabel}
      </button>
    </div>
  </div>
  );
};

const SpaceManager = ({ user }) => {
  const { spaces, items, synced, error, setError } = useWorkData(user);
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(blankDraft);
  const [showArchived, setShowArchived] = useState(false);

  const spacesPath = user ? `users/${user.uid}/spaces` : null;

  const counts = useMemo(() => {
    const map = new Map();
    items.forEach((item) => {
      if (!item.spaceId) return;
      const entry = map.get(item.spaceId) || { total: 0, open: 0, overdue: 0 };
      entry.total += 1;
      if (!item.done) {
        entry.open += 1;
        if (bucketFor(item) === "overdue") entry.overdue += 1;
      }
      map.set(item.spaceId, entry);
    });
    return map;
  }, [items]);

  const startAdding = () => {
    setDraft(blankDraft());
    setEditingId(null);
    setIsAdding(true);
  };

  const startEditing = (space) => {
    setDraft({
      name: space.name,
      kind: space.kind,
      color: space.color,
      teacher: space.teacher,
      room: space.room,
    });
    setIsAdding(false);
    setEditingId(space.id);
  };

  const closeForms = () => {
    setIsAdding(false);
    setEditingId(null);
  };

  const handleCreate = async () => {
    if (!user || draft.name.trim() === "") return;
    if (spaces.some((space) => !space.archived && spaceKey(space.name) === spaceKey(draft.name))) {
      setError(`"${draft.name.trim()}" is already on the list.`);
      return;
    }
    setError(null);
    try {
      const newRef = push(ref(database, spacesPath));
      await set(newRef, {
        name: draft.name.trim(),
        kind: draft.kind,
        color: draft.color,
        teacher: draft.teacher.trim(),
        room: draft.room.trim(),
        archived: false,
        order: spaces.length,
        createdAt: Date.now(),
      });
      closeForms();
    } catch (err) {
      setError(err?.message || "Failed to create space");
    }
  };

  const handleUpdate = async () => {
    if (!user || !editingId || draft.name.trim() === "") return;
    try {
      await update(child(ref(database, spacesPath), editingId), {
        name: draft.name.trim(),
        kind: draft.kind,
        color: draft.color,
        teacher: draft.teacher.trim(),
        room: draft.room.trim(),
      });
      closeForms();
    } catch (err) {
      setError(err?.message || "Failed to update space");
    }
  };

  const handleArchive = async (space) => {
    if (!user) return;
    try {
      await update(child(ref(database, spacesPath), space.id), {
        archived: !space.archived,
      });
    } catch (err) {
      setError(err?.message || "Failed to archive space");
    }
  };

  const handleDelete = async (space) => {
    if (!user) return;
    const count = counts.get(space.id)?.total || 0;
    const warning =
      count > 0
        ? `Delete "${space.name}"? Its ${count} item${
            count === 1 ? "" : "s"
          } will stay, but lose their color and grouping. Archiving keeps them intact.`
        : `Delete "${space.name}"?`;
    if (!window.confirm(warning)) return;

    try {
      await remove(child(ref(database, spacesPath), space.id));
      if (editingId === space.id) closeForms();
    } catch (err) {
      setError(err?.message || "Failed to delete space");
    }
  };

  const duplicates = useMemo(() => duplicateGroups(spaces, counts), [spaces, counts]);
  const extras = duplicates.reduce((sum, group) => sum + group.length - 1, 0);

  const handleMerge = async () => {
    const names = duplicates.map(([keep]) => keep.name).join(", ");
    if (!window.confirm(`Merge duplicates of ${names}? Their work moves to one copy of each.`)) return;
    try {
      await update(ref(database, `users/${user.uid}`), mergeWrites(duplicates, items));
      closeForms();
    } catch (err) {
      setError(err?.message || "Failed to merge");
    }
  };

  const visible = spaces.filter((space) => showArchived || !space.archived);
  const archivedCount = spaces.filter((space) => space.archived).length;

  return (
    <Section
      title="Classes & activities"
      action={
        !isAdding && (
          <button onClick={startAdding} className={linkClass}>
            Add
          </button>
        )
      }
    >
      {error && <p className="py-2.5 text-sm text-destructive">{error}</p>}

      {extras > 0 && (
        <div className="flex items-center justify-between gap-3 py-2.5">
          <p className="text-sm text-muted-foreground">
            {extras} duplicate{extras === 1 ? "" : "s"}
          </p>
          <button onClick={handleMerge} disabled={!synced} className={linkClass}>
            Merge
          </button>
        </div>
      )}

      {isAdding && (
        <SpaceForm draft={draft} setDraft={setDraft} onSave={handleCreate} onCancel={closeForms} saveLabel="Create" />
      )}

      {visible.length === 0 && !isAdding && (
        <p className="py-3 text-sm text-muted-foreground">Nothing here yet.</p>
      )}

      {visible.map((space) => {
        const stats = counts.get(space.id) || { open: 0, overdue: 0 };

        if (editingId === space.id) {
          return (
            <SpaceForm
              key={space.id}
              draft={draft}
              setDraft={setDraft}
              onSave={handleUpdate}
              onCancel={closeForms}
              saveLabel="Save"
            >
              <button onClick={() => handleArchive(space)} className="text-sm text-muted-foreground hover:text-foreground">
                {space.archived ? "Unarchive" : "Archive"}
              </button>
              <button onClick={() => handleDelete(space)} className="text-sm text-destructive hover:underline">
                Delete
              </button>
            </SpaceForm>
          );
        }

        const details = [space.teacher, space.room].filter(Boolean).join(" · ");
        return (
          <button
            key={space.id}
            onClick={() => startEditing(space)}
            aria-label={`Edit ${space.name}`}
            className={`w-full flex items-center gap-3 py-2.5 min-h-[3rem] text-left ${space.archived ? "opacity-50" : ""}`}
          >
            <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${colorOf(space.color).dot}`} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-foreground">{space.name}</span>
              {details && <span className="block truncate text-xs text-muted-foreground">{details}</span>}
            </span>
            <span className={`text-xs ${stats.overdue > 0 ? "text-destructive" : "text-muted-foreground"}`}>
              {stats.overdue > 0 ? `${stats.overdue} overdue` : stats.open > 0 ? `${stats.open} open` : ""}
            </span>
          </button>
        );
      })}

      {archivedCount > 0 && (
        <button
          onClick={() => setShowArchived(!showArchived)}
          className="w-full py-2.5 text-left text-xs text-muted-foreground hover:text-foreground"
        >
          {showArchived ? "Hide" : "Show"} archived ({archivedCount})
        </button>
      )}
    </Section>
  );
};

export default SpaceManager;
