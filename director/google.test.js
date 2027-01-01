// node --test director
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.SITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "site-"));
const google = require("./google");

const b64url = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(typeof v === "string" ? v : JSON.stringify(v))).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
google._setCerts({ k1: publicKey.export({ type: "spki", format: "pem" }) });

const idToken = (claims, kid = "k1") => {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: "RS256", kid });
  const body = b64url({ aud: "proj", iss: "https://securetoken.google.com/proj", sub: "user1", iat: now, exp: now + 600, ...claims });
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey);
  return `${head}.${body}.${b64url(sig)}`;
};

test("ID tokens: right project and signature only", async () => {
  assert.strictEqual(await google.verifyIdToken(idToken({}), "proj"), "user1");
  assert.strictEqual(await google.verifyIdToken(idToken({ aud: "other" }), "proj"), null);
  assert.strictEqual(await google.verifyIdToken(idToken({ exp: 1 }), "proj"), null);
  assert.strictEqual(await google.verifyIdToken(idToken({}, "nope"), "proj"), null);
  const t = idToken({}).split(".");
  assert.strictEqual(await google.verifyIdToken(`${t[0]}.${b64url({ sub: "evil", aud: "proj" })}.${t[2]}`, "proj"), null);
  assert.strictEqual(await google.verifyIdToken("garbage", "proj"), null);
});

test("state is signed and can't be changed", () => {
  const key = crypto.randomBytes(32);
  const state = google.makeState("user1", key);
  assert.strictEqual(google.readState(state, key), "user1");
  assert.strictEqual(google.readState(state, crypto.randomBytes(32)), null);
  const [body, mac] = state.split(".");
  assert.strictEqual(google.readState(`${b64url({ uid: "evil", at: Date.now() })}.${mac}`, key), null);
  assert.strictEqual(google.readState(`${body}.x`, key), null);
});

test("refresh tokens are stored encrypted and read back", () => {
  const key = crypto.randomBytes(32);
  google.saveRefresh("user1", "1//secret-refresh", key);
  const files = fs.readdirSync(path.join(process.env.SITE_DIR, "google"));
  assert.strictEqual(files.length, 1);
  assert.ok(!fs.readFileSync(path.join(process.env.SITE_DIR, "google", files[0]), "utf8").includes("secret"));
  assert.ok(!files[0].includes("user1"));
  assert.strictEqual(google.loadRefresh("user1", key), "1//secret-refresh");
  assert.strictEqual(google.loadRefresh("user1", crypto.randomBytes(32)), null);
  assert.strictEqual(google.loadRefresh("user2", key), null);
});
