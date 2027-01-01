import { webcrypto } from "crypto";
import { TextEncoder, TextDecoder } from "util";
import { forgetLogin, hasSavedLogin, loadLogin, saveLogin } from "./gradeCredentials";

// A small stand-in for IndexedDB: one store, values kept as given (as a real
// one keeps CryptoKey objects).
const memory = new Map();
const later = (fn) => setTimeout(fn, 0);
const fakeIndexedDb = {
  open() {
    const request = {};
    const db = {
      createObjectStore() {},
      close() {},
      transaction() {
        const tx = {};
        tx.objectStore = () => ({
          get(key) {
            const r = { result: memory.get(key) };
            later(() => tx.oncomplete?.());
            return r;
          },
          put(value, key) {
            memory.set(key, value);
            const r = { result: key };
            later(() => tx.oncomplete?.());
            return r;
          },
        });
        return tx;
      },
    };
    later(() => {
      request.result = db;
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  },
};

beforeAll(() => {
  Object.defineProperty(window, "crypto", { value: webcrypto, configurable: true });
  window.indexedDB = fakeIndexedDb;
  global.TextEncoder = TextEncoder;
  global.TextDecoder = TextDecoder;
});

beforeEach(() => {
  localStorage.clear();
  memory.clear();
});

test("a kept sign-in is stored encrypted and read back", async () => {
  expect(await saveLogin("u1", "1234567", "hunter2")).toBe(true);
  expect(hasSavedLogin("u1")).toBe(true);
  expect(localStorage.getItem("gradeLogin:u1")).not.toMatch(/hunter2|1234567/);
  expect(await loadLogin("u1")).toEqual({ username: "1234567", password: "hunter2" });
  expect(await loadLogin("u2")).toBeNull();
});

test("the key can't be read out, and without it nothing decrypts", async () => {
  await saveLogin("u1", "1234567", "hunter2");
  const key = memory.get("credentials");
  expect(key.extractable).toBe(false);
  memory.clear();
  expect(await loadLogin("u1")).toBeNull();
  expect(hasSavedLogin("u1")).toBe(false);
});

test("forgetting removes one account, or all", async () => {
  await saveLogin("u1", "a", "b");
  await saveLogin("u2", "c", "d");
  forgetLogin("u1");
  expect(hasSavedLogin("u1")).toBe(false);
  expect(hasSavedLogin("u2")).toBe(true);
  forgetLogin();
  expect(hasSavedLogin("u2")).toBe(false);
});
