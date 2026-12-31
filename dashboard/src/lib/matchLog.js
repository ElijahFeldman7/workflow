// Turns "20 pushups, ran 1mi 8:30 yesterday" into entries for a group's logs,
// matching each name to a log by spelling first and by meaning second.
import { tokenize } from "./capture/tokenize";
import { findDates } from "./capture/extractors/dates";
import { findTimes } from "./capture/extractors/times";
import { cosine } from "./capture/embed";
import { parseWhen } from "./parseWhen";
import { distanceField, newField, secondsFromDigits } from "./log";

// Measured with all-MiniLM-L6-v2: "jog"/"run" is 0.62, "yoga"/"stretching" 0.55.
const MEANING = 0.6;
const SPELLING = 0.75;

const FILLER = new Set(["i", "did", "for", "of", "a", "an", "the", "reps", "rep", "set", "sets", "and", "some", "at", "in"]);
const SAME = { ran: "run", running: "run", swam: "swim", swimming: "swim", biked: "bike", biking: "bike", walked: "walk", walking: "walk" };

// Pull the day and time words out of one line.
function takeWhen(line, now) {
  const tokens = tokenize(line);
  const spans = [...findDates(tokens, { now }), ...findTimes(tokens)].filter(
    // A bare "8:30" is how long it took; a time of day says am or pm.
    (span) => span.field === "date" || /am\b|pm\b|noon|midnight/i.test(tokens.slice(span.from, span.to + 1).map((t) => t.raw).join(" "))
  );
  const used = new Set();
  const words = [];
  for (const span of spans.sort((a, b) => b.to - b.from - (a.to - a.from))) {
    const range = Array.from({ length: span.to - span.from + 1 }, (_, i) => span.from + i);
    if (range.some((i) => used.has(i))) continue;
    range.forEach((i) => used.add(i));
    words.push({ from: span.from, text: range.map((i) => tokens[i].raw).join(" ") });
  }
  const when = words.sort((a, b) => a.from - b.from).map((w) => w.text).join(" ");
  return {
    at: when ? parseWhen(when, now.getTime(), now) : now.getTime(),
    rest: tokens.filter((_, i) => !used.has(i)).map((t) => t.raw).join(" "),
  };
}

function parseLine(line, now) {
  const when = takeWhen(line, now);
  let rest = ` ${when.rest} `;
  const take = (pattern) => {
    const match = pattern.exec(rest);
    if (match) rest = rest.replace(match[0], " ");
    return match;
  };
  const item = { at: when.at, name: "", number: null, digits: "", seconds: 0, distance: 0, unit: "mi" };

  const distance = take(/\s(\d*\.?\d+)\s*(mi|miles?|km|k)(?=\s)/i);
  if (distance) {
    item.distance = Number(distance[1]);
    item.unit = /^k/i.test(distance[2]) ? "km" : "mi";
  }
  const span = take(/\s(\d*\.?\d+)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)(?=\s)/i);
  if (span) item.seconds = Math.round(Number(span[1]) * (/^h/i.test(span[2]) ? 3600 : 60));
  const clock = take(/\s(\d{1,2}(?::\d{2}){1,2})(?=\s)/);
  if (clock) item.seconds = secondsFromDigits(clock[1]);
  const number = take(/\s(\d*\.?\d+)(?=\s)/);
  if (number) {
    item.number = Number(number[1]);
    item.digits = number[1];
  }
  item.name = rest
    .trim()
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word.toLowerCase()))
    .join(" ");
  // A second number ("3 sets of 10") would be silently dropped, so say so.
  item.unclear = /(^|\s)\d+(\.\d+)?(x\d+)?(\s|$)|(^|\s)\d+x\d+/i.test(item.name);
  return item;
}

// One item per comma or line that names something.
export const parseLines = (text, now = new Date()) =>
  String(text || "")
    .split(/[,;\n]+/)
    .map((line) => parseLine(line.trim(), now))
    .filter((item) => item.name && item.at !== null);

const wordsOf = (text) =>
  String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => SAME[word] || (word.length > 3 ? word.replace(/s$/, "") : word));

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function spelling(phrase, name) {
  const a = wordsOf(phrase);
  const b = wordsOf(name);
  const x = a.join("");
  const y = b.join("");
  if (!x || !y) return 0;
  if (x === y) return 1;
  // "bench" for "bench press", "morning run" for "run".
  if (a.every((word) => b.includes(word)) || b.every((word) => a.includes(word))) return 0.9;
  return 1 - editDistance(x, y) / Math.max(x.length, y.length);
}

// "sit ups" and "pull ups" mean similar things but are not the same log, so
// names sharing a part ("ups", "press") never match on meaning alone.
function siblings(phrase, name) {
  const a = wordsOf(phrase);
  const b = wordsOf(name);
  if (a.some((word) => b.includes(word))) return true;
  return /ups?$/.test(a.join("")) && /ups?$/.test(b.join(""));
}

// The log this name means, or null. `vectors` (name -> embedding) adds matching
// by meaning once the model has loaded.
export function matchTracker(phrase, trackers, vectors = null) {
  const best = (score, floor) =>
    trackers
      .map((tracker) => ({ tracker, score: score(tracker) }))
      .filter((hit) => hit.score >= floor)
      .sort((a, b) => b.score - a.score)[0]?.tracker || null;
  return (
    best((tracker) => spelling(phrase, tracker.name), SPELLING) ||
    (vectors
      ? best((tracker) => (siblings(phrase, tracker.name) ? 0 : cosine(vectors[phrase], vectors[tracker.name])), MEANING)
      : null)
  );
}

// { value, x } for logging the item on a tracker, or null if it lacks a number.
export function entryFor(item, tracker) {
  if (item.unclear) return null;
  const x = {};
  const field = distanceField(tracker);
  if (field && item.distance) x[field.id] = item.distance;
  let value = 1;
  if (tracker.kind === "time") value = item.seconds || secondsFromDigits(item.digits);
  else if (tracker.kind !== "check") value = item.number || 0;
  else if (item.seconds && tracker.fields.some((f) => f.id === "minutes")) x.minutes = Math.round(item.seconds / 60);
  if (!(value > 0) || (tracker.kind === "scale" && value > 10)) return null;
  return { value, x };
}

// The log to create for a name that matches nothing, shaped by what was typed.
export function newTracker(item) {
  const { name } = item;
  const kind = item.seconds || item.distance ? "time" : item.number ? "count" : "check";
  const fields = item.distance ? [{ ...newField("distance"), id: "distance", unit: item.unit, on: true }] : [];
  return { name, kind, better: item.distance ? "less" : "more", fields };
}
