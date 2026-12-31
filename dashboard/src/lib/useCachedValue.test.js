import { renderHook, act } from "@testing-library/react";
import { onValue } from "firebase/database";
import { useCachedValue } from "./useCachedValue";
import { clearCache, readCache, writeCache } from "./localCache";

let deliver;
beforeEach(() => {
  localStorage.clear();
  onValue.mockImplementation((query, callback) => {
    deliver = (value) => act(() => callback({ val: () => value }));
    return () => {};
  });
});

test("shows the saved copy first, then the live value, and saves it", () => {
  writeCache("u1", "work", { a: 1 });
  const { result } = renderHook(() => useCachedValue("u1", "work"));
  expect(result.current).toMatchObject({ value: { a: 1 }, synced: false });

  deliver({ b: 2 });
  expect(result.current).toMatchObject({ value: { b: 2 }, synced: true });
  expect(readCache("u1", "work")).toEqual({ b: 2 });
});

test("with nothing saved the value is undefined until the database answers", () => {
  const { result } = renderHook(() => useCachedValue("u1", "work"));
  expect(result.current.value).toBeUndefined();

  deliver(null);
  expect(result.current).toMatchObject({ value: null, synced: true });
});

test("one account never sees another's copy, and clearing removes only copies", () => {
  writeCache("u1", "work", { a: 1 });
  localStorage.setItem("workPrefs", "{}");
  expect(readCache("u2", "work")).toBeUndefined();

  clearCache();
  expect(readCache("u1", "work")).toBeUndefined();
  expect(localStorage.getItem("workPrefs")).toBe("{}");
});
