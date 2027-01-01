// "Keep me signed in" for Grades: the FCPS student ID and password, kept on
// this device only, and only if asked.
//
// They're encrypted with an AES key the browser makes and marks
// non-extractable: the key lives in IndexedDB and can be used to decrypt,
// but no script can read the key itself out. The ciphertext sits in
// localStorage. Neither ever leaves the device; the password goes to our
// server only for each grade refresh, as it does when typed.
//
// Cleared on "Disconnect", on signing out of the app, and whenever FCPS
// turns the saved password down.

const DB = "workflow-grades";
const STORE = "keys";
const KEY_ID = "credentials";
const prefix = "gradeLogin:";

const supported = () =>
  typeof window !== "undefined" && Boolean(window.indexedDB && window.crypto?.subtle && window.localStorage);

function openDb() {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idb(mode, run) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = run(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request?.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      })
  );
}

async function deviceKey(create) {
  const found = await idb("readonly", (store) => store.get(KEY_ID));
  if (found || !create) return found || null;
  const key = await window.crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await idb("readwrite", (store) => store.put(key, KEY_ID));
  return key;
}

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Whether this device has a saved sign-in for this account. */
export function hasSavedLogin(uid) {
  try {
    return Boolean(uid && localStorage.getItem(prefix + uid));
  } catch {
    return false;
  }
}

export async function saveLogin(uid, username, password) {
  if (!uid || !supported()) return false;
  try {
    const key = await deviceKey(true);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify({ username, password }));
    const sealed = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
    localStorage.setItem(prefix + uid, JSON.stringify({ iv: toB64(iv), data: toB64(sealed) }));
    return true;
  } catch {
    return false;
  }
}

/** { username, password }, or null if there's none or it can't be read. */
export async function loadLogin(uid) {
  if (!hasSavedLogin(uid) || !supported()) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(prefix + uid));
    const key = await deviceKey(false);
    if (!key) throw new Error("no key");
    const plain = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(saved.iv) }, key, fromB64(saved.data));
    const login = JSON.parse(new TextDecoder().decode(plain));
    return typeof login.username === "string" && typeof login.password === "string" ? login : null;
  } catch {
    forgetLogin(uid);
    return null;
  }
}

/** Removes the saved sign-in: for one account, or every account on the device. */
export function forgetLogin(uid) {
  try {
    Object.keys(localStorage)
      .filter((k) => (uid ? k === prefix + uid : k.startsWith(prefix)))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // Nothing saved, or storage unavailable.
  }
}
