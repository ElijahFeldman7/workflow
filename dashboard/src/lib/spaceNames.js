const plain = (name) => String(name).normalize("NFKC").toLowerCase()
  .replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** A class name without the period ("3: ") or course code ("(307012)") schools add. */
export const cleanName = (name) => {
  const cleaned = String(name)
    .replace(/^\s*\w{1,2}:\s+/, "")
    .replace(/\s*\([A-Z0-9-]*\d{3}[A-Z0-9-]*\)/g, "")
    .trim();
  return cleaned || String(name).trim();
};

/** Two names with the same key are the same class. */
export const spaceKey = (name) => plain(cleanName(name));

/**
 * Active spaces that share a name, as [keep, ...extras]. The one linked to
 * StudentVUE is kept, then the one holding the most work, then the oldest.
 * Archived ones are left alone: last year's "PE" is not this year's.
 */
export function duplicateGroups(spaces, counts = new Map()) {
  const groups = new Map();
  spaces
    .filter((space) => !space.archived)
    .forEach((space) => {
      const key = spaceKey(space.name);
      groups.set(key, [...(groups.get(key) || []), space]);
    });
  const total = (space) => counts.get(space.id)?.total || 0;
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) =>
      [...group].sort(
        (a, b) => !!b.studentVue - !!a.studentVue || total(b) - total(a) || a.createdAt - b.createdAt
      )
    );
}

/** One write, relative to users/<uid>, that folds each group into its first. */
export function mergeWrites(groups, items) {
  const writes = {};
  groups.forEach(([keep, ...extras]) => {
    const gone = new Set(extras.map((space) => space.id));
    items.forEach((item) => {
      if (gone.has(item.spaceId)) writes[`work/${item.id}/spaceId`] = keep.id;
    });
    ["teacher", "room"].forEach((field) => {
      const value = !keep[field] && extras.find((space) => space[field])?.[field];
      if (value) writes[`spaces/${keep.id}/${field}`] = value;
    });
    gone.forEach((id) => {
      writes[`spaces/${id}`] = null;
    });
  });
  return writes;
}
