import { validateGradebook } from "./grades";

// FCPS sign-in happens on the Workflow server (api/_studentvue.js),
// because it cannot be completed cross-origin from the browser.
const ENDPOINT = "/api/grades";
const failures = ["legacy-sign-in-failed", "legacy-paused", "legacy-empty", "gradebook-off"];

function toResult(data) {
  if (data.status !== "ok") {
    return { status: failures.includes(data.status) ? data.status : "legacy-unavailable" };
  }
  const result = validateGradebook(data);
  if (result.status !== "ok") return { status: "legacy-unavailable" };
  // A partial reply has course grades only; assignments follow.
  if (data.partial) return { ...result, partial: true };
  return {
    ...result,
    courses: result.courses.map((course) => {
      const { assignments = [], categories = [] } =
        data.courses.find((item) => item.name?.trim() === course.name && item.period === course.period) || {};
      return { ...course, assignments, categories };
    }),
  };
}

// The server sends one JSON object per line. Returns the last one.
async function readLines(body, onPartial) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let last;
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      last = JSON.parse(line);
      if (last.partial) {
        const result = toResult(last);
        if (result.status === "ok") onPartial?.(result);
      }
    }
    // A stream that ends after the partial line was cut off.
    if (done) return last && !last.partial ? last : { status: "legacy-unavailable" };
  }
}

export async function readLegacyGradebook({ username, password }, signal, onPartial) {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!response.ok) return { status: "legacy-unavailable" };
  return toResult(response.body ? await readLines(response.body, onPartial) : await response.json());
}
