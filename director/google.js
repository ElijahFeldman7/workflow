// Keeps a Google Calendar connection alive for each user, so the calendar
// can read Google without asking you to reconnect every hour.
//
// The browser still does all the calendar work. This only holds the
// long-lived refresh token Google gives a server, and hands the browser a
// short-lived access token when it asks. Nothing here reads, changes or
// deletes calendar events.
//
// Read-only: the only scope asked for is calendar.readonly, and a grant that
// comes back with anything that can write is refused.
//
// Files, all outside the web root and never in git:
//   /site/.google-oauth.json  { "client_id", "client_secret", "firebase_project_id", "redirect_uri" }
//   /site/.google-key         32 random bytes (hex) that encrypt stored tokens; made if missing
//   /site/google/<uid>.json   one user's refresh token, encrypted

const crypto = require("crypto");
const fs = require("fs");
const https = require("https");
const path = require("path");

const SITE = process.env.SITE_DIR || "/site";
const CONFIG_PATH = path.join(SITE, ".google-oauth.json");
const KEY_PATH = path.join(SITE, ".google-key");
const STORE_DIR = path.join(SITE, "google");

const READ_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const WRITE_SCOPES = ["https://www.googleapis.com/auth/calendar", "https://www.googleapis.com/auth/calendar.events"];
const STATE_MAX_AGE_MS = 10 * 60 * 1000;

function readConfig() {
  try {
    const data = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    redirectConfig = data;
    if (data.client_id && data.client_secret && data.firebase_project_id) return data;
  } catch (e) {
    // Not set up on this server.
  }
  return null;
}

function readKey() {
  try {
    const hex = fs.readFileSync(KEY_PATH, "utf8").trim();
    if (/^[0-9a-f]{64}$/.test(hex)) return Buffer.from(hex, "hex");
  } catch (e) {
    // Made below.
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, key.toString("hex"), { mode: 0o600 });
  return key;
}

// ---- small helpers --------------------------------------------------------

function request(url, { method = "GET", form = null } = {}) {
  return new Promise((resolve, reject) => {
    const body = form ? new URLSearchParams(form).toString() : null;
    const req = https.request(
      url,
      {
        method,
        timeout: 15000,
        headers: body ? { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body) } : {},
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (e) {
            // Not JSON.
          }
          resolve({ status: res.statusCode, headers: res.headers, json });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64url = (text) => Buffer.from(String(text).replace(/-/g, "+").replace(/_/g, "/"), "base64");

// ---- who is asking: Firebase ID tokens, checked without extra packages ----

let certs = { keys: {}, until: 0 };
async function firebaseCerts() {
  if (Date.now() < certs.until) return certs.keys;
  const res = await request("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  if (res.status !== 200 || !res.json) throw new Error("certs");
  const maxAge = Number((/max-age=(\d+)/.exec(res.headers["cache-control"] || "") || [])[1]) || 3600;
  certs = { keys: res.json, until: Date.now() + maxAge * 1000 };
  return certs.keys;
}

// The uid in a valid ID token for this Firebase project, or null.
async function verifyIdToken(token, projectId) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(fromB64url(parts[0]).toString("utf8"));
    payload = JSON.parse(fromB64url(parts[1]).toString("utf8"));
  } catch (e) {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;
  const pem = (await firebaseCerts())[header.kid];
  if (!pem) return null;
  const ok = crypto.createVerify("RSA-SHA256").update(`${parts[0]}.${parts[1]}`).verify(pem, fromB64url(parts[2]));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (!(payload.exp > now) || !(payload.iat <= now + 60)) return null;
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) return null;
  return payload.sub;
}

async function uidFrom(req, config) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return token ? verifyIdToken(token, config.firebase_project_id) : null;
}

// ---- signed state, so a callback can only finish a flow this server began ----

function sign(data, key) {
  return b64url(crypto.createHmac("sha256", key).update(data).digest());
}

function makeState(uid, key) {
  const body = b64url(JSON.stringify({ uid, at: Date.now(), n: b64url(crypto.randomBytes(9)) }));
  return `${body}.${sign(body, key)}`;
}

function readState(state, key) {
  const [body, mac] = String(state || "").split(".");
  if (!body || !mac) return null;
  const expected = sign(body, key);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(fromB64url(body).toString("utf8"));
    if (Date.now() - data.at > STATE_MAX_AGE_MS) return null;
    return data.uid;
  } catch (e) {
    return null;
  }
}

// ---- the token store --------------------------------------------------------

const fileFor = (uid) => path.join(STORE_DIR, `${crypto.createHash("sha256").update(uid).digest("hex")}.json`);

function saveRefresh(uid, refreshToken, key) {
  fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
  const record = { iv: b64url(iv), tag: b64url(cipher.getAuthTag()), data: b64url(data), at: Date.now() };
  fs.writeFileSync(fileFor(uid), JSON.stringify(record), { mode: 0o600 });
}

function loadRefresh(uid, key) {
  try {
    const record = JSON.parse(fs.readFileSync(fileFor(uid), "utf8"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, fromB64url(record.iv));
    decipher.setAuthTag(fromB64url(record.tag));
    return Buffer.concat([decipher.update(fromB64url(record.data)), decipher.final()]).toString("utf8");
  } catch (e) {
    return null;
  }
}

function forget(uid) {
  try {
    fs.unlinkSync(fileFor(uid));
  } catch (e) {
    // Already gone.
  }
}

// ---- routes -----------------------------------------------------------------

// Must match the redirect URI registered with Google exactly, so it comes from
// the config rather than from whatever Host the proxy passes along.
let redirectConfig = null;
const redirectUri = (req) => (redirectConfig && redirectConfig.redirect_uri) || `https://${req.get("host")}/api/google/callback`;

function mount(app, express) {
  const json = express.json({ limit: "2kb" });

  // Whether this server can keep you connected, and whether it already does.
  app.post("/api/google/status", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const config = readConfig();
    if (!config) return res.json({ configured: false, connected: false });
    const uid = await uidFrom(req, config).catch(() => null);
    if (!uid) return res.status(401).json({ configured: true, connected: false });
    res.json({ configured: true, connected: Boolean(loadRefresh(uid, readKey())) });
  });

  // Where to send the browser to ask Google. Signed in only.
  app.post("/api/google/start", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const config = readConfig();
    if (!config) return res.status(503).json({ error: "not configured" });
    const uid = await uidFrom(req, config).catch(() => null);
    if (!uid) return res.status(401).json({ error: "sign in" });
    const params = new URLSearchParams({
      client_id: config.client_id,
      redirect_uri: redirectUri(req),
      response_type: "code",
      scope: READ_SCOPE,
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state: makeState(uid, readKey()),
    });
    const hint = typeof req.body?.email === "string" && req.body.email.length < 200 ? req.body.email : "";
    if (hint) params.set("login_hint", hint);
    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
  });

  // Google sends the browser back here with a code to trade for tokens.
  app.get("/api/google/callback", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const back = (result) => res.redirect(`/app?tab=calendar&google=${result}`);
    const config = readConfig();
    if (!config) return back("error");
    const key = readKey();
    const uid = readState(req.query.state, key);
    if (!uid || typeof req.query.code !== "string") return back(req.query.error === "access_denied" ? "denied" : "error");
    try {
      const token = await request("https://oauth2.googleapis.com/token", {
        method: "POST",
        form: {
          code: req.query.code,
          client_id: config.client_id,
          client_secret: config.client_secret,
          redirect_uri: redirectUri(req),
          grant_type: "authorization_code",
        },
      });
      const scopes = String(token.json?.scope || "").split(" ");
      if (token.status !== 200 || !token.json?.refresh_token) return back("error");
      // Read-only, always: a grant that could change the calendar is not kept.
      if (scopes.some((scope) => WRITE_SCOPES.includes(scope)) || !scopes.includes(READ_SCOPE)) {
        await request(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token.json.refresh_token)}`, { method: "POST" }).catch(() => {});
        return back("scope");
      }
      saveRefresh(uid, token.json.refresh_token, key);
      back("connected");
    } catch (e) {
      back("error");
    }
  });

  // A fresh short-lived access token for the signed-in user.
  app.post("/api/google/token", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const config = readConfig();
    if (!config) return res.status(503).json({ error: "not configured" });
    const uid = await uidFrom(req, config).catch(() => null);
    if (!uid) return res.status(401).json({ error: "sign in" });
    const refresh = loadRefresh(uid, readKey());
    if (!refresh) return res.status(404).json({ error: "not connected" });
    try {
      const token = await request("https://oauth2.googleapis.com/token", {
        method: "POST",
        form: { refresh_token: refresh, client_id: config.client_id, client_secret: config.client_secret, grant_type: "refresh_token" },
      });
      if (token.status === 400 && token.json?.error === "invalid_grant") {
        // Revoked in Google, or expired: start over next time.
        forget(uid);
        return res.status(404).json({ error: "not connected" });
      }
      if (token.status !== 200 || !token.json?.access_token) return res.status(502).json({ error: "google" });
      res.json({ access_token: token.json.access_token, expires_in: Number(token.json.expires_in) || 3600 });
    } catch (e) {
      res.status(502).json({ error: "google" });
    }
  });

  // Stop: revoke with Google and delete the stored token.
  app.post("/api/google/disconnect", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const config = readConfig();
    if (!config) return res.json({ ok: true });
    const uid = await uidFrom(req, config).catch(() => null);
    if (!uid) return res.status(401).json({ error: "sign in" });
    const refresh = loadRefresh(uid, readKey());
    if (refresh) await request(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: "POST" }).catch(() => {});
    forget(uid);
    res.json({ ok: true });
  });
}

// For tests: use these signing keys instead of fetching Google's.
const _setCerts = (keys) => {
  certs = { keys, until: Infinity };
};

module.exports = { mount, verifyIdToken, makeState, readState, saveRefresh, loadRefresh, _setCerts };
