import React, { useState } from "react";
import { firstLink } from "../lib/links";
import { InlineText, InlineDate, DoneBox, EventMark } from "./InlineFields";
import { IconButton, PencilIcon, TrashIcon } from "./Icons";
import {
  WORK_TYPES,
  PRIORITIES,
  MODES,
  NEUTRAL_CHIP,
  bucketFor,
  colorOf,
  formatWhen,
  priorityOf,
  typeChip,
  typeLabel,
  todayKey,
} from "../constants/work";
import Dropdown from "./Dropdown";

const MetaPill = ({ label, onClick, active, className, tag, muted }) => {
  if (!label) return null;

  const base = tag
    ? `text-xs px-2 py-0.5 rounded ${className || NEUTRAL_CHIP}`
    : `text-xs ${className || (muted ? "text-muted-foreground" : "")}`;
  const ring = active ? "ring-1 ring-ring/50" : "";

  if (!onClick) return <span className={`${base} ${ring}`}>{label}</span>;

  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={`Filter by ${label}`}
      className={`${base} ${ring} hover:text-foreground transition-colors`}
    >
      {label}
    </button>
  );
};

const pill =
  "h-7 rounded-full border border-border bg-transparent px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring/40";
const input = `${pill} text-foreground dark:[color-scheme:dark]`;
// A pill that reads as an empty slot until something is picked.
const PillSelect = ({ label, value, options, onChange }) => (
  <Dropdown
    label={label}
    value={value}
    onChange={onChange}
    options={options}
    className={`${pill} ${value ? "text-foreground" : "text-muted-foreground"}`}
  />
);

const DetailsStrip = ({ item, spaces, onPatch, onClose, indent }) => {
  const event = item.when.mode === "event";
  const setWhen = (changes) => onPatch({ when: { ...item.when, ...changes } });

  return (
    <div className={`pb-3 space-y-1.5 ${indent}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {item.source !== "task" && (
          <>
            <PillSelect
              label="Class"
              value={item.spaceId}
              onChange={(spaceId) => onPatch({ spaceId })}
              options={[{ value: "", label: "Class" }, ...spaces.map((space) => ({ value: space.id, label: space.name }))]}
            />
            <PillSelect
              label="Type"
              value={item.type}
              onChange={(type) => onPatch({ type })}
              options={[{ value: "", label: "Type" }, ...WORK_TYPES.map((type) => ({ value: type.id, label: type.label }))]}
            />
          </>
        )}
        <PillSelect
          label="Priority"
          value={item.priority}
          onChange={(priority) => onPatch({ priority })}
          options={PRIORITIES.map((priority) => ({ value: priority.id, label: priority.label }))}
        />
        <PillSelect
          label="Deadline or event"
          value={item.when.mode}
          onChange={(mode) => setWhen({ mode })}
          options={MODES.map((mode) => ({ value: mode.id, label: mode.id === "due" ? "Due date" : "Event" }))}
        />
        <input
          type="date"
          value={item.when.date}
          onChange={(e) => setWhen({ date: e.target.value })}
          className={input}
          aria-label="Date"
        />
        <input
          type="time"
          value={item.when.time}
          onChange={(e) => setWhen({ time: e.target.value })}
          className={input}
          aria-label="Start time"
        />
        {event && (
          <>
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="time"
              value={item.when.endTime}
              onChange={(e) => setWhen({ endTime: e.target.value })}
              className={input}
              aria-label="End time"
            />
            <input
              type="text"
              value={item.location}
              onChange={(e) => onPatch({ location: e.target.value })}
              placeholder="Location"
              className={input}
              aria-label="Location"
            />
            {firstLink(item.location) && (
              <a
                href={firstLink(item.location)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open location link"
                title={firstLink(item.location)}
                className="flex-shrink-0 p-1.5 rounded text-primary hover:bg-muted"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            )}
          </>
        )}
        <button
          onClick={onClose}
          className="ml-auto text-xs text-muted-foreground hover:text-foreground px-1.5 py-1 rounded"
        >
          close
        </button>
      </div>

      <textarea
        value={item.notes}
        onChange={(e) => onPatch({ notes: e.target.value })}
        rows={1}
        placeholder="Notes"
        className="block w-full border border-border rounded-md px-2.5 py-1.5 text-xs bg-transparent text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-ring/40"
        aria-label="Notes"
      />
    </div>
  );
};

const RowActions = ({ item, expanded, onExpand, onDelete }) => (
  <span className="flex gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
    <IconButton
      onClick={onExpand}
      active={expanded}
      title="Edit details"
      label={`Edit ${item.title}`}
    >
      <PencilIcon />
    </IconButton>
    <IconButton
      onClick={onDelete}
      danger
      title="Delete"
      label={`Delete ${item.title}`}
    >
      <TrashIcon />
    </IconButton>
  </span>
);

const noFilters = { spaces: [], types: [], priorities: [] };

const WorkList = ({
  groups,
  spaces,
  spaceById,
  prefs,
  isDone,
  onToggleDone,
  onPatch,
  onRename,
  onDelete,
  expandedId,
  onExpand,
  activeFilters = noFilters,
  onToggleFilter,
  footer,
}) => {
  const [openGroups, setOpenGroups] = useState({});

  const isGroupOpen = (group) =>
    !group.collapsible || !!openGroups[group.id];

  const toggleGroup = (id) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  const groupHeading = (group) => {
    if (!group.label) return null;
    const tone = group.tone || "text-muted-foreground";
    if (!group.collapsible)
      return <div className={`text-xs ${tone}`}>{group.label}</div>;

    const open = isGroupOpen(group);
    return (
      <button
        onClick={() => toggleGroup(group.id)}
        aria-expanded={open}
        className={`flex items-center gap-1 text-xs ${tone} hover:text-foreground transition-colors`}
      >
        <svg
          className={`w-3 h-3 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 5l7 7-7 7"
          />
        </svg>
        {group.label}
        <span className="text-muted-foreground">({group.items.length})</span>
      </button>
    );
  };

  const filterHandler = (kind, value) =>
    onToggleFilter && value ? () => onToggleFilter(kind, value) : undefined;

  // A test or contest can't be finished early, but once its day comes it can
  // be checked off like anything else.
  const upcomingEvent = (item) => item.when.mode === "event" && !isDone(item) && (!item.when.date || item.when.date > todayKey());
  const box = (item) =>
    upcomingEvent(item) ? (
      <EventMark />
    ) : (
      <DoneBox
        done={isDone(item)}
        onToggle={() => onToggleDone(item)}
        label={`Mark ${item.title} as ${isDone(item) ? "not done" : "done"}`}
      />
    );

  const title = (item) => (
    <InlineText
      value={item.title}
      onChange={(next) => onRename(item, next)}
      label="Title"
      className={
        isDone(item) ? "line-through text-muted-foreground" : "text-foreground"
      }
    />
  );

  const dateCell = (item) => (
    <InlineDate
      value={item.when.date}
      display={item.when.date ? formatWhen(item) : ""}
      onChange={(date) => onPatch(item, { when: { ...item.when, date } })}
      label={`Date for ${item.title}`}
      className={
        !isDone(item) && bucketFor(item) === "overdue"
          ? "text-destructive"
          : "text-muted-foreground"
      }
    />
  );

  // Starts where the row's name starts: past the checkbox, and the class dot.
  const indentFor = (item) => {
    if (prefs.table) return "pl-7 pt-2";
    return prefs.colors && spaceById.get(item.spaceId)
      ? "pl-[3.75rem]"
      : "pl-[2.125rem]";
  };

  const details = (item) =>
    expandedId === item.id && (
      <DetailsStrip
        indent={indentFor(item)}
        item={item}
        spaces={spaces}
        onPatch={(changes) => onPatch(item, changes)}
        onClose={() => onExpand(null)}
      />
    );

  const actions = (item) => (
    <RowActions
      item={item}
      expanded={expandedId === item.id}
      onExpand={() => onExpand(expandedId === item.id ? null : item.id)}
      onDelete={() => onDelete(item)}
    />
  );

  if (prefs.table) {
    const shownGroups = groups.filter(isGroupOpen);
    const rows = shownGroups.flatMap((group) => group.items);
    const collapsed = groups.filter((group) => !isGroupOpen(group));

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-muted-foreground border-b border-border">
              <th className="w-8 font-normal py-2"> </th>
              <th className="font-normal py-2">Name</th>
              <th className="font-normal py-2 px-3">Due</th>
              <th className="font-normal py-2 px-3">Type</th>
              <th className="font-normal py-2 px-3">Class</th>
              <th className="font-normal py-2 px-3">Priority</th>
              <th className="w-16 font-normal py-2"> </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const space = spaceById.get(item.spaceId);
              const priority = priorityOf(item.priority);

              return (
                <React.Fragment key={item.id}>
                  <tr className="group border-b border-border hover:bg-muted/40 transition-colors">
                    <td className="py-2 pr-2 align-middle">{box(item)}</td>
                    <td className="py-2 pr-3 max-w-0 w-full">{title(item)}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{dateCell(item)}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <MetaPill
                        tag
                        label={typeLabel(item.type)}
                        className={prefs.colors ? typeChip(item.type) : undefined}
                        active={activeFilters.types.includes(item.type)}
                        onClick={filterHandler("types", item.type)}
                      />
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <MetaPill
                        tag
                        label={space?.name}
                        className={
                          space && prefs.colors
                            ? colorOf(space.color).chip
                            : undefined
                        }
                        active={activeFilters.spaces.includes(item.spaceId)}
                        onClick={filterHandler("spaces", item.spaceId)}
                      />
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <MetaPill
                        tag
                        label={priority.label}
                        className={
                          prefs.colors || item.priority === "insane"
                            ? priority.chip
                            : undefined
                        }
                        active={activeFilters.priorities.includes(item.priority)}
                        onClick={filterHandler("priorities", item.priority)}
                      />
                    </td>
                    <td className="py-2 text-right">{actions(item)}</td>
                  </tr>
                  {expandedId === item.id && (
                    <tr>
                      <td colSpan={7}>
                        {details(item)}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {collapsed.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-3">
            {collapsed.map((group) => (
              <React.Fragment key={group.id}>{groupHeading(group)}</React.Fragment>
            ))}
          </div>
        )}
        {footer}
      </div>
    );
  }

  const showHeadings = groups.length > 1 || !!groups[0]?.label;

  return (
    <div>
      {groups.map((group) => (
        <div key={group.id} className="mt-5 first:mt-3">
          {showHeadings && groupHeading(group)}

          {isGroupOpen(group) && (
          <ul className="divide-y divide-border">
            {group.items.map((item) => {
              const space = spaceById.get(item.spaceId);
              const priority = priorityOf(item.priority);
              const filed = isDone(item);

              return (
                <li key={item.id}>
                  <div className="group flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded hover:bg-muted/40 transition-colors">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      {box(item)}

                      {prefs.colors && space && (
                        <span
                          className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${
                            colorOf(space.color).dot
                          } ${filed ? "opacity-30" : ""}`}
                          title={space.name}
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        {title(item)}
                        {/* Phones have no room beside the name, so the essentials go under it. */}
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground sm:hidden">
                          {[
                            item.when.date && <span key="date" className="flex-shrink-0">{dateCell(item)}</span>,
                            space && <span key="class" className="min-w-0 truncate">{space.name}</span>,
                            (item.priority === "high" || item.priority === "insane") && !filed && (
                              <span key="priority" className={`flex-shrink-0 ${item.priority === "insane" ? "font-bold text-destructive" : ""}`}>{priority.label}</span>
                            ),
                          ]
                            .filter(Boolean)
                            .flatMap((part, i) => (i ? [<span key={`dot${i}`} aria-hidden="true" className="flex-shrink-0">·</span>, part] : [part]))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="hidden sm:flex items-center gap-3 text-xs text-muted-foreground">
                        <MetaPill
                          muted
                          label={space?.name}
                          active={activeFilters.spaces.includes(item.spaceId)}
                          onClick={filterHandler("spaces", item.spaceId)}
                        />
                        <MetaPill
                          muted
                          label={typeLabel(item.type)}
                          active={activeFilters.types.includes(item.type)}
                          onClick={filterHandler("types", item.type)}
                        />
                        <MetaPill
                          label={priority.label}
                          className={
                            item.priority === "insane" && !filed
                              ? "font-bold text-destructive"
                              : "text-muted-foreground"
                          }
                          active={activeFilters.priorities.includes(item.priority)}
                          onClick={filterHandler("priorities", item.priority)}
                        />
                        {dateCell(item)}
                      </span>

                      {actions(item)}
                    </div>
                  </div>

                  {details(item)}
                </li>
              );
            })}
          </ul>
          )}

          {group.id === "done" && group.hidden > 0 && isGroupOpen(group) && footer}
        </div>
      ))}

      {groups.every((group) => group.id !== "done") && footer}
    </div>
  );
};

export default WorkList;
