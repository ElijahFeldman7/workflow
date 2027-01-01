// Installable-app helpers: service worker registration and the browser
// theme colour, which tints the status bar on phones.

export function registerServiceWorker() {
  if (process.env.NODE_ENV !== "production") return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // The app works the same without it, just not offline.
    });
  });
}

// Match the status bar to the header so the installed app looks seamless.
export function syncThemeColor() {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const card = getComputedStyle(document.documentElement)
    .getPropertyValue("--card")
    .trim();
  if (card) meta.setAttribute("content", `hsl(${card.split(/\s+/).join(", ")})`);
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator.standalone
  );
}

// ?tab=plan opens straight to a tab (used by the home-screen shortcuts).
export function tabFromUrl(validIds, alias = (id) => id) {
  if (typeof window === "undefined") return null;
  const id = alias(new URLSearchParams(window.location.search).get("tab"));
  return id && validIds.includes(id) ? id : null;
}
