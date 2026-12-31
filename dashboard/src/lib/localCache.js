// The last copy of each database node, kept in this browser so a screen can draw
// before the network answers. The database stays the source of truth: every
// cached value is replaced by the live one as soon as it arrives.

const PREFIX = "dbCache:";
const keyFor = (uid, node) => `${PREFIX}${uid}:${node}`;

/** undefined when nothing is cached; null is a cached "this node is empty". */
export function readCache(uid, node) {
  try {
    const saved = localStorage.getItem(keyFor(uid, node));
    return saved === null ? undefined : JSON.parse(saved);
  } catch {
    return undefined;
  }
}

export function writeCache(uid, node, value) {
  const key = keyFor(uid, node);
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Full or blocked. An old copy is worse than none.
    try {
      localStorage.removeItem(key);
    } catch {}
  }
}

export function clearCache() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .forEach((key) => localStorage.removeItem(key));
  } catch {}
}
