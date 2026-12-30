// Vercel function for FCPS sign-in. Director serves the same route from director/server.js.
const { respond } = require("./_studentvue");

const valid = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max;

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ status: "legacy-unavailable" });
  let body;
  try {
    body = req.body; // Vercel parses on access and throws on malformed JSON.
  } catch {
    body = null;
  }
  const { username, password } = body || {};
  if (!valid(username, 128) || !valid(password, 256)) {
    return res.status(400).json({ status: "legacy-unavailable" });
  }
  return respond(res, username, password);
};

// A sign-in plus one request per class can take a while.
module.exports.config = { maxDuration: 60 };
