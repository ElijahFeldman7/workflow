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

