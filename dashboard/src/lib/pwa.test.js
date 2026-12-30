import fs from "fs";
import path from "path";
import { syncThemeColor, tabFromUrl } from "./pwa";

const publicFile = (name) => path.join(__dirname, "../../public", name);

describe("tabFromUrl", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  test("returns a known tab from ?tab=", () => {
    window.history.replaceState(null, "", "/app?tab=plan");
    expect(tabFromUrl(["work", "plan"])).toBe("plan");
  });

  test("ignores unknown or missing tabs", () => {
    window.history.replaceState(null, "", "/app?tab=nope");
    expect(tabFromUrl(["work", "plan"])).toBeNull();
    window.history.replaceState(null, "", "/app");
    expect(tabFromUrl(["work", "plan"])).toBeNull();
  });
});

test("syncThemeColor copies the card colour into the theme-color tag", () => {
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = "#ffffff";
  document.head.appendChild(meta);
  document.documentElement.style.setProperty("--card", "215 28% 17%");

  syncThemeColor();
  expect(meta.content).toBe("hsl(215, 28%, 17%)");

  meta.remove();
  document.documentElement.style.removeProperty("--card");
});

describe("manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(publicFile("manifest.json"), "utf8"));

  test("installs as a standalone app that opens the dashboard", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/app");
  });

  test("every icon and shortcut icon exists", () => {
    const icons = [
      ...manifest.icons,
      ...manifest.shortcuts.flatMap((shortcut) => shortcut.icons || []),
    ];
    icons.forEach((icon) => expect(fs.existsSync(publicFile(icon.src.slice(1)))).toBe(true));
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  test("shortcuts point at tabs the app knows", () => {
    manifest.shortcuts.forEach((shortcut) =>
      expect(shortcut.url).toMatch(/^\/app\?tab=(log|plan|work|calendar)$/)
    );
  });
});

test("the service worker never touches other origins or the deploy hooks", () => {
  const sw = fs.readFileSync(publicFile("sw.js"), "utf8");
  expect(sw).toContain("url.origin !== self.location.origin");
  expect(sw).toContain('url.pathname.startsWith("/__")');
  expect(sw).toContain('request.method !== "GET"');
});
