const crypto = require("crypto");

const BASE = "https://sisstudent.fcps.edu/svue";
const SSO = "https://sis.fcps.edu/SIS/samlssoportal.aspx?whr=edupoint-idp-prod";
const AUTH = "https://aic.fcps.edu/am/json/realms/root/realms/alpha/authenticate";
const HOSTS = new Set(["aic.fcps.edu", "sis.fcps.edu", "sisstudent.fcps.edu"]);
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const REJECTED_PAUSE = 15 * 60 * 1000;
const LOCKOUT_PAUSE = 60 * 60 * 1000;
const SESSION_LIFE = 30 * 60 * 1000;

const sessions = new Map(); // hash of credentials -> { jar, used }
const paused = new Map(); // hash of username -> time the pause ends

class StatusError extends Error {
  constructor(status, message = status) {
    super(message);
    this.status = status;
  }
}

const hash = (...parts) => crypto.createHash("sha256").update(parts.join("\0")).digest("hex");

function decodeEntities(text) {
  return String(text)
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (entity, hex, decimal) => {
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

function textValue(value) {
  if (typeof value !== "string") return value == null ? "" : String(value);
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && "value" in parsed) return textValue(parsed.value);
  } catch {
    // Plain text or HTML.
  }
  return decodeEntities(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function storeCookies(jar, response, url) {
  const source = new URL(url).hostname;
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attributes] = raw.split(";").map((part) => part.trim());
    const equals = pair.indexOf("=");
    if (equals <= 0) continue;
    const attribute = (key) => attributes
      .find((part) => part.toLowerCase().startsWith(`${key}=`))?.slice(key.length + 1);
    const name = pair.slice(0, equals);
    const domain = (attribute("domain") || source).replace(/^\./, "").toLowerCase();
    if (source !== domain && !source.endsWith(`.${domain}`)) continue;
    const path = attribute("path") || "/";
    const key = [domain, path, name].join(" ");
    const maxAge = attribute("max-age");
    const expires = attribute("expires");
    if (maxAge ? Number(maxAge) <= 0 : expires && Date.parse(expires) <= Date.now()) jar.delete(key);
    else jar.set(key, { domain, path, name, value: pair.slice(equals + 1) });
  }
}

async function request(jar, url, init = {}) {
  const { protocol, hostname, pathname } = new URL(url);
  if (protocol !== "https:" || !HOSTS.has(hostname)) throw new Error(`Blocked request to ${hostname}`);
  const cookie = [...jar.values()]
    .filter((item) => (hostname === item.domain || hostname.endsWith(`.${item.domain}`)) && pathname.startsWith(item.path))
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  const response = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}), ...init.headers },
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  storeCookies(jar, response, url);
  return response;
}

function deviceProfile() {
  return JSON.stringify({ identifier: "sgy-cloud", metadata: {
    hardware: { deviceMemory: 8, hardwareConcurrency: 8, maxTouchPoints: 0, display: { width: 1440, height: 900, pixelDepth: 24, angle: 0 } },
    browser: { userAgent: UA, appName: "Netscape", appCodeName: "Mozilla", appVersion: "5.0", product: "Gecko", productSub: "20030107", vendor: "Google Inc." },
    platform: { language: "en-US", platform: "MacIntel", userLanguages: ["en-US"], timezone: 300 },
  } });
}

async function authStep(jar, body) {
  const response = await request(jar, AUTH, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept-API-Version": "resource=2.1, protocol=1.0" },
    body,
  });
  const data = await response.json();
  if (response.status === 401) {
    const message = String(data.message || data.reason || "");
    throw new StatusError(/lock/i.test(message) ? "locked" : "legacy-sign-in-failed");
  }
  if (response.status >= 400) throw new Error(`FCPS sign-in answered HTTP ${response.status}`);
  return data;
}

async function signIn(jar, username, password) {
  let data = await authStep(jar, "{}");
  let previous = "";
  for (let stage = 0; stage < 10; stage++) {
    if (data.tokenId) return;
    if (!data.callbacks) throw new Error("FCPS sign-in ended without a session");
    for (const callback of data.callbacks) {
      const input = callback.input?.[0];
      if (callback.type === "TextOutputCallback") {
        const message = String(callback.output?.find((item) => item.name === "message")?.value ?? "");
        if (message.length < 300 && /lock/i.test(message) && !/function|=>|document\./.test(message)) {
          throw new StatusError("locked");
        }
      }
      if (!input) continue;
      if (callback.type === "NameCallback") input.value = username;
      else if (callback.type === "PasswordCallback") input.value = password;
      else if (callback.type === "DeviceProfileCallback") input.value = deviceProfile();
      else if (callback.type === "ConfirmationCallback" || callback.type === "ChoiceCallback") input.value = 0;
      else if (callback.type === "BooleanAttributeInputCallback") input.value = true;
    }
    const shape = data.callbacks.map((callback) => callback.type).join(",");
    if (shape === previous) throw new Error(`FCPS sign-in is asking for an unsupported step (${shape})`);
    previous = shape;
    data = await authStep(jar, JSON.stringify(data));
  }
  throw new Error("FCPS sign-in did not finish");
}

async function openStudentVue(jar) {
  let url = SSO;
  let init = {};
  for (let step = 0; step < 14; step++) {
    const response = await request(jar, url, init);
    const location = response.headers.get("location");
    // Redirecting to the home page means we are signed in; skip downloading it.
    if (/Home_PXP2\.aspx/i.test(location || "")) return;
    if (location) {
      url = new URL(location, url).href;
      init = {};
      continue;
    }
    const body = await response.text();
    const action = body.match(/<form[^>]*action=["']([^"']+)["']/i);
    const fields = {};
    for (const [tag] of body.matchAll(/<input[^>]*type=["']hidden["'][^>]*>/gi)) {
      const name = tag.match(/name=["']([^"']+)["']/i);
      if (name) fields[decodeEntities(name[1])] = decodeEntities(tag.match(/value=["']([^"']*)["']/i)?.[1] ?? "");
    }
    if (!action || !fields.SAMLResponse) return;
    url = new URL(decodeEntities(action[1]), url).href;
    init = {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    };
  }
  throw new Error("StudentVUE sign-in redirects did not finish");
}

async function gradebookPage(jar) {
  const response = await request(jar, `${BASE}/PXP2_Gradebook.aspx?AGU=0`);
  if (/Home_PXP2\.aspx/i.test(response.headers.get("location") || "")) throw new StatusError("gradebook-off");
  if (!response.ok) return null;
  const body = await response.text();
  return /PXP\.GBCurrentFocus\s*=/.test(body) ? body : null;
}

function jsonVariable(html, name) {
  const match = html.match(new RegExp(`${name.replaceAll(".", "\\.")}\\s*=\\s*([^;]+);`));
  if (!match) throw new Error(`StudentVUE page is missing ${name}`);
  return JSON.parse(match[1]);
}

function jsonArrayAfter(text, marker) {
  const at = text.indexOf(marker);
  const start = at < 0 ? -1 : text.indexOf("[", at + marker.length);
  if (start < 0) return [];
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const character = text[index];
    if (inString) {
      if (character === "\\") index++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === "[") depth++;
    else if (character === "]" && --depth === 0) return JSON.parse(text.slice(start, index + 1));
  }
  throw new Error("StudentVUE returned an incomplete list");
}

async function loadControl(jar, focus, control, parameters) {
  const response = await request(jar, `${BASE}/service/PXP2Communication.asmx/LoadControl`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json", AGU: String(focus.AGU) },
    body: JSON.stringify({ request: { control, parameters: { ...focus, ...parameters } } }),
  });
  if (!response.ok) throw new Error(`StudentVUE ${control} answered HTTP ${response.status}`);
  const data = (await response.json())?.d;
  if (data?.Error) throw new Error(`StudentVUE ${control}: ${data.Error.Message || "request failed"}`);
  return data?.Data?.html || "";
}

function number(value) {
  const text = String(value ?? "").replace(/[,%\s]/g, "");
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : null;
}

const pad2 = (n) => String(n).padStart(2, "0");

// "12/15/2026", "12/15/26", "2026-12-15T00:00:00" or "/Date(1765756800000)/"
// as "2026-12-15"; anything else as "".
function dateKey(value) {
  const text = String(value ?? "").trim();
  let match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/);
  if (match) {
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    return `${year}-${pad2(match[1])}-${pad2(match[2])}`;
  }
  match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/^\/Date\((-?\d+)/);
  if (match) {
    const d = new Date(Number(match[1]));
    if (!Number.isNaN(d.getTime())) return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }
  return "";
}

// The grid's date column has had different names; take the first that reads
// as a date, preferring the ones that mean when it was due.
function rowDate(row) {
  const named = ["Date", "GBDueDate", "DueDate", "GBDate", "AssignedDate", "GBAssignedDate"];
  const others = Object.keys(row || {}).filter((key) => /date/i.test(key) && !named.includes(key));
  for (const key of [...named, ...others]) {
    const found = dateKey(row[key]);
    if (found) return found;
  }
  return "";
}

function parseClasses(html) {
  const starts = [...html.matchAll(/<button\b[^>]*class=["'][^"']*\bcourse-title\b[^"']*["'][^>]*>/gi)];
  const span = (block, name) => textValue(block.match(new RegExp(`class=["']${name}["'][^>]*>([\\s\\S]*?)</span>`, "i"))?.[1]);
  return starts.flatMap((start, index) => {
    const opening = start[0];
    const block = html.slice(start.index, starts[index + 1]?.index ?? html.length);
    const close = block.indexOf("</button>");
    const focus = opening.match(/data-focus=(["'])([\s\S]*?)\1/i);
    if (!focus || close < 0) return [];
    const title = textValue(block.slice(opening.length, close));
    const period = title.match(/^(\w{1,3}):\s*/);
    const mark = span(block, "mark").toUpperCase();
    return [{
      classId: Number(JSON.parse(decodeEntities(focus[2])).FocusArgs.classID),
      name: title.slice(period?.[0].length ?? 0).replace(/\s*\([A-Z0-9]*\d[A-Z0-9]*\)$/, "").slice(0, 180),
      period: period?.[1] ?? "",
      mark: /^(?:N\/A|NA|--)$/.test(mark) ? "" : mark,
      percent: /^(?:|N\/A|NA|--)$/.test(mark) ? null : number(span(block, "score")),
    }];
  });
}

function parseDetails(html) {
  const grid = html.indexOf('id="AssignmentsGrid"');
  const rows = grid < 0 ? [] : jsonArrayAfter(html.slice(grid), '"dataSource":');
  const weights = html.match(/class=["'][^"']*\bCategoryWeights\b[^"']*["'][^>]*data-data-source=(["'])([\s\S]*?)\1/i);
  const categories = (weights ? JSON.parse(decodeEntities(weights[2])) : []).flatMap((category) => {
    const name = textValue(category.Category).slice(0, 120);
    const weight = number(category.PctOfGrade);
    if (!name || /^total$/i.test(name) || weight === null) return [];
    return [{ name, weight, earned: number(category.TotalPoints), possible: number(category.TotalPossible) }];
  });
  const assignments = rows.map((row, index) => {
    const points = textValue(row.GBPoints);
    const split = points.split("/");
    const score = textValue(row.GBScore);
    const name = textValue(row.GBAssignment).slice(0, 300);
    return {
      id: row.gradeBookId ? `assignment:${row.gradeBookId}` : `row:${name}-${index}`,
      name,
      category: textValue(row.GBAssignmentType).slice(0, 120),
      earned: split.length === 2 ? number(split[0]) : null,
      possible: split.length === 2 ? number(split[1]) : number(points.replace(/points?\s*possible/i, "")),
      score: score.slice(0, 32),
      comment: textValue(row.GBNotes).slice(0, 1500),
      date: rowDate(row),
      gradedDate: "",
      excluded: /excused|exempt|not for grading/i.test(`${score} ${points} ${textValue(row.GBScoreType)}`),
    };
  }).filter((assignment) => assignment.name);
  return { assignments, categories };
}

async function scrape(jar, page, timings, onSummary) {
  const focus = jsonVariable(page, "PXP.GBCurrentFocus").FocusArgs;
  const periods = jsonVariable(page, "PXP.GBFocusData").GradingPeriods || [];
  const term = periods.find((period) => period.GU === focus.gradePeriodGU)?.Name || "";
  let mark = Date.now();
  const classes = parseClasses(await loadControl(jar, focus, "Gradebook_SchoolClasses", { viewName: "subject" })).slice(0, 50);
  if (!classes.length) throw new StatusError("legacy-empty");
  timings.list = Date.now() - mark;
  onSummary({ status: "ok", term: String(term).slice(0, 48), courses: classes.map(({ classId, ...course }) => course) });
  mark = Date.now();
  const courses = [];
  // One at a time: StudentVUE answers a session's requests in turn anyway.
  for (const { classId, ...course } of classes) {
    const html = await loadControl(jar, focus, "Gradebook_ClassDetails", { classID: classId, viewName: "assignment" });
    courses.push({ ...course, ...parseDetails(html) });
  }
  timings.details = Date.now() - mark;
  return { status: "ok", term: String(term).slice(0, 48), courses };
}

async function read(username, password, onSummary) {
  for (const [key, session] of sessions) {
    if (Date.now() - session.used > SESSION_LIFE) sessions.delete(key);
  }
  const key = hash(username.toLowerCase(), password);
  // Timings only: never add names, grades or credentials here.
  const timings = {};
  const time = async (step, task) => {
    const mark = Date.now();
    const value = await task;
    timings[step] = Date.now() - mark;
    return value;
  };
  let jar = sessions.get(key)?.jar;
  let page = jar && await time("page", gradebookPage(jar));
  if (!page) {
    jar = new Map();
    await time("password", signIn(jar, username, password));
    await time("sso", openStudentVue(jar));
    page = await time("page", gradebookPage(jar));
    if (!page) throw new Error("FCPS sign-in worked but StudentVUE did not open");
  }
  sessions.set(key, { jar, used: Date.now() });
  const result = await scrape(jar, page, timings, onSummary);
  console.log(`studentvue: ${Object.entries(timings).map(([step, ms]) => `${step} ${ms}ms`).join(", ")}`);
  return result;
}

async function readGradebook(username, password, onSummary = () => {}) {
  const user = hash(username.toLowerCase());
  if (Date.now() < (paused.get(user) || 0)) return { status: "legacy-paused" };
  try {
    return await read(username, password, onSummary);
  } catch (error) {
    if (error.status === "legacy-sign-in-failed") paused.set(user, Date.now() + REJECTED_PAUSE);
    if (error.status === "locked") {
      paused.set(user, Date.now() + LOCKOUT_PAUSE);
      return { status: "legacy-paused" };
    }
    if (error.status) return { status: error.status };
    console.error(`studentvue: ${error.message}`);
    return { status: "legacy-unavailable" };
  }
}

// Streams one JSON object per line: course grades first, then everything.
async function respond(res, username, password) {
  const send = (data) => res.write(`${JSON.stringify(data)}\n`);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("X-Accel-Buffering", "no"); // ask proxies to pass each line on at once
  send(await readGradebook(username, password, (summary) => send({ ...summary, partial: true })));
  res.end();
}

module.exports = { respond, readGradebook, parseClasses, parseDetails };
