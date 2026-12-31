// The exercise library: free-exercise-db (github.com/yuhonas/free-exercise-db,
// Unlicense), about 870 exercises with instructions and photos. Fetched the
// first time it's opened, pinned to one commit so it can't change under us.

const BASE = "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@a304abf2afcf2d2e89db658431f2a1ae52b5ebf1";

let request = null;

export function loadExercises() {
  if (!request) {
    request = fetch(`${BASE}/dist/exercises.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Could not load the exercise library");
        return response.json();
      })
      .catch((error) => {
        request = null; // Try again next time.
        throw error;
      });
  }
  return request;
}

export const resetExercises = () => {
  request = null;
};

export const imageUrl = (path) => `${BASE}/exercises/${path}`;

export const MUSCLE_GROUPS = [
  ["Chest", ["chest"]],
  ["Back", ["lats", "middle back", "lower back", "traps"]],
  ["Shoulders", ["shoulders", "neck"]],
  ["Arms", ["biceps", "triceps", "forearms"]],
  ["Legs", ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"]],
  ["Core", ["abdominals"]],
];

// "push-ups", "Push Up" and "pushup" all read the same.
const squash = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const stem = (word) => (word.length > 3 ? word.replace(/s$/, "") : word);

export function searchExercises(list, query, muscle = "", limit = 40) {
  const muscles = MUSCLE_GROUPS.find(([name]) => name === muscle)?.[1];
  const words = String(query || "").toLowerCase().split(/\s+/).map(squash).filter(Boolean).map(stem);
  const whole = stem(squash(query));
  return list
    .filter((item) => !muscles || item.primaryMuscles.some((m) => muscles.includes(m)))
    .map((item) => {
      const name = squash(item.name);
      const all = name + squash([item.equipment, ...item.primaryMuscles, item.category].join(" "));
      let score = 0;
      if (whole && name.includes(whole)) score = name.startsWith(whole) ? 3 : 2;
      else if (words.every((word) => all.includes(word))) score = 1;
      return { item, score };
    })
    .filter((hit) => hit.score)
    .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length)
    .slice(0, limit)
    .map((hit) => hit.item);
}

// The log a library exercise becomes.
export function trackerFrom(item) {
  const timed = item.category === "stretching" || item.category === "cardio" || item.force === "static";
  return { name: item.name, kind: timed ? "time" : "count", better: "more", fields: [], library: item.id };
}

// What people type for the usual lifts, and what the library calls them.
const ALIASES = {
  bench: "Barbell Bench Press - Medium Grip",
  "bench press": "Barbell Bench Press - Medium Grip",
  "incline bench": "Barbell Incline Bench Press - Medium Grip",
  "dumbbell bench": "Dumbbell Bench Press",
  squat: "Barbell Squat",
  deadlift: "Barbell Deadlift",
  rdl: "Romanian Deadlift",
  "push up": "Pushups",
  "pull up": "Pullups",
  "chin up": "Chin-Up",
  "sit up": "Sit-Up",
  curl: "Barbell Curl",
  "bicep curl": "Barbell Curl",
  ohp: "Barbell Shoulder Press",
  "shoulder press": "Barbell Shoulder Press",
  "overhead press": "Barbell Shoulder Press",
  "barbell row": "Bent Over Barbell Row",
  "lat pulldown": "Wide-Grip Lat Pulldown",
  "tricep pushdown": "Triceps Pushdown",
  "lateral raise": "Side Lateral Raise",
  lunge: "Barbell Lunge",
  crunch: "Crunches",
  treadmill: "Running, Treadmill",
};

const key = (text) => stem(squash(text));

// Edit distance, counting two swapped letters as one slip.
function slips(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i += 1) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

const allowed = (word) => (word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0);
const close = (a, b) => Math.abs(a.length - b.length) <= allowed(a) && slips(a, b) <= allowed(a);

// The one exercise the typed words clearly mean, typos and all, or null. A
// single vague word ("press") is left as typed.
export function bestMatch(list, typed) {
  const whole = key(typed);
  if (!whole) return null;
  const named = (name) => list.find((item) => item.name === name) || null;
  const exact = list.find((item) => key(item.name) === whole);
  if (exact) return exact;
  const alias = Object.keys(ALIASES).find((a) => key(a) === whole) || Object.keys(ALIASES).find((a) => close(whole, key(a)));
  if (alias && named(ALIASES[alias])) return named(ALIASES[alias]);
  const typo = list.find((item) => close(whole, key(item.name)));
  if (typo) return typo;
  const words = String(typed).split(/\s+/).map(key).filter(Boolean);
  if (words.length < 2) return null;
  const hits = list.filter((item) => {
    const own = item.name.split(/[^a-zA-Z0-9]+/).map(key).filter(Boolean);
    return words.every((word) => own.some((other) => other === word || close(word, other)));
  });
  return hits.sort((a, b) => a.name.length - b.name.length)[0] || null;
}

// A corrected name, in the casing you typed.
export function matchCase(typed, name) {
  const own = String(typed).trim();
  if (squash(own) === squash(name)) return own;
  if (own === own.toLowerCase()) return name.toLowerCase();
  if (own.length > 1 && own === own.toUpperCase()) return name.toUpperCase();
  return name;
}

// The preview under the search box, best first; the first is what Enter takes.
export function suggest(list, typed, trackers, limit = 5) {
  const own = typed.trim();
  if (!own) return [];
  const mine = (name) => trackers.find((t) => key(t.name) === key(name));
  const row = (item) => {
    const name = matchCase(own, item.name);
    const tracker = mine(item.name);
    return tracker
      ? { id: tracker.id, name: tracker.name, tracker }
      : { id: item.id, name, hint: [item.primaryMuscles[0], item.equipment].filter(Boolean).join(" · "), fields: { ...trackerFrom(item), name } };
  };
  const best = bestMatch(list, own);
  const rows = [
    ...(mine(own) ? [{ id: mine(own).id, name: mine(own).name, tracker: mine(own) }] : []),
    ...(best ? [row(best)] : []),
    ...trackers.filter((t) => key(t.name).includes(key(own))).map((t) => ({ id: t.id, name: t.name, tracker: t })),
    ...searchExercises(list, own, "", limit).map(row),
  ];
  const unique = rows.filter((r, i) => rows.findIndex((other) => other.id === r.id) === i).slice(0, limit);
  const typedRow = { id: "typed", name: own, hint: "as typed", fields: { name: own, kind: "count", better: "more", fields: [] } };
  if (unique.some((r) => key(r.name) === key(own))) return unique;
  // With nothing sure to correct to, Enter keeps your words.
  return best || mine(own) ? [...unique, typedRow] : [typedRow, ...unique];
}
