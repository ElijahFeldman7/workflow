import { captureText } from "./capture/capture";

// What an edited name changes about an item. Only what the new words mention is
// touched; everything already on the item stays.
export function editChanges(item, text, { spaces = [], memory = null } = {}) {
  const parsed = captureText(text, { spaces, memory, existing: item.title });
  const { filled } = parsed;
  const changes = {};

  if (parsed.title && parsed.title !== item.title) changes.title = parsed.title;
  if (parsed.spaceId && parsed.spaceId !== item.spaceId)
    changes.spaceId = parsed.spaceId;
  if (filled.type && parsed.type !== item.type) changes.type = parsed.type;
  if (filled.priority && parsed.priority !== item.priority)
    changes.priority = parsed.priority;
  if (filled.location && parsed.location !== item.location)
    changes.location = parsed.location;

  const when = { ...item.when };
  if (filled.mode) when.mode = parsed.mode;
  if (filled.date) when.date = parsed.date;
  if (filled.time) {
    when.time = parsed.time;
    // An end that no longer follows the start is dropped.
    if (when.endTime && when.endTime <= parsed.time) when.endTime = "";
  }
  if (parsed.endTime) when.endTime = parsed.endTime;
  if (Object.keys(when).some((key) => when[key] !== item.when[key]))
    changes.when = when;

  return { changes, newSpaceName: parsed.newSpaceName };
}
