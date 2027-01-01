import { auth } from "../firebase";

// Talking to our own server about staying connected to Google Calendar.
// The server keeps the long-lived grant; the browser only ever gets a
// short-lived access token from it. Where there's no such server (Vercel,
// GitHub Pages, tests), every call here quietly reports "not available".

async function post(path, body) {
  const user = auth && auth.currentUser;
  if (!user || typeof fetch !== "function") return null;
  try {
    const idToken = await user.getIdToken();
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body || {}),
    });
    const type = response.headers.get("content-type") || "";
    const data = type.includes("application/json") ? await response.json() : null;
    return { status: response.status, data };
  } catch (e) {
    return null;
  }
}

/** { configured, connected }: can the server keep you connected, and does it. */
export async function serverStatus() {
  const res = await post("/api/google/status");
  return { configured: Boolean(res?.data?.configured), connected: Boolean(res?.data?.connected) };
}

/** A fresh access token from the server, or null. */
export async function serverToken() {
  const res = await post("/api/google/token");
  const token = res?.status === 200 && res.data?.access_token;
  return token ? { token, expiresIn: Number(res.data.expires_in) || 3600 } : null;
}

/** Sends the browser to Google to grant a connection the server keeps. */
export async function startServerConnect() {
  const res = await post("/api/google/start", { email: auth?.currentUser?.email || "" });
  if (res?.status === 200 && res.data?.url) {
    window.location.assign(res.data.url);
    return true;
  }
  return false;
}

export async function disconnectServer() {
  await post("/api/google/disconnect");
}
