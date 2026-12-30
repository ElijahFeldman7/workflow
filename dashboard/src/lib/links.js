// Find web links in free text such as an event's location
// ("https://meet.google.com/abc", "zoom.us/j/123", "Room 115").

const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+|(?:[a-z0-9-]+\.)+(?:com|org|net|edu|us|io|gov|me|app|dev|gl|ly|co)(?:\/[^\s<>"']*)?)/gi;

// "zoom.us/j/1" -> "https://zoom.us/j/1"; trailing punctuation is not part of a link.
export function hrefOf(match) {
  const clean = match.replace(/[.,;:!?)\]]+$/, "");
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
}

// Text split into plain and link pieces: [{ text }, { text, href }, ...].
export function linkParts(text) {
  const source = String(text || "");
  const parts = [];
  let last = 0;
  for (const match of source.matchAll(URL_RE)) {
    const raw = match[0].replace(/[.,;:!?)\]]+$/, "");
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    parts.push({ text: raw, href: hrefOf(raw) });
    last = match.index + raw.length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

export const firstLink = (text) => linkParts(text).find((part) => part.href)?.href || null;

// Short label for a long link: host plus the start of the path.
export function shortLink(href) {
  try {
    const url = new URL(href);
    const path = url.pathname === "/" ? "" : url.pathname;
    const label = url.host.replace(/^www\./, "") + path;
    return label.length > 32 ? `${label.slice(0, 31)}…` : label;
  } catch {
    return href;
  }
}
