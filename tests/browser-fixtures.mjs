import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

export const OUT = resolve(import.meta.dirname, "..", "out");

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

// Non-privileged ports from https://fetch.spec.whatwg.org/#port-blocking
const BLOCKED_PORTS = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666,
  6667, 6668, 6669, 6679, 6697, 10080,
]);

/** Windows can assign consecutive ports that Chromium refuses to navigate to. */
export async function listenForBrowser(server) {
  for (let attempt = 0; attempt < 8; attempt++) {
    await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
    const { port } = server.address();
    if (port >= 1024 && !BLOCKED_PORTS.has(port))
      return `http://127.0.0.1:${port}`;
    await new Promise((done) => server.close(done));
  }
  throw new Error("Could not allocate a browser-compatible loopback port");
}

export async function staticServer() {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      let relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
      if (relative === "chat" || relative === "chat/") relative = "";
      if (relative.startsWith("chat/")) relative = relative.slice(5);
      if (relative.split(/[\\/]/).includes("..")) {
        response.writeHead(404).end();
        return;
      }
      if (!relative) relative = "index.html";
      let file = join(OUT, relative);
      try {
        if (!(await stat(file)).isFile()) throw new Error("not a file");
      } catch {
        file = extname(relative) ? join(OUT, "index.html") : `${file}.html`;
      }
      const bytes = await readFile(file);
      response.writeHead(200, {
        "Content-Type": MIME[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      response.end(bytes);
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/plain" });
      response.end(error instanceof Error ? error.message : String(error));
    }
  });
  const origin = await listenForBrowser(server);
  return {
    origin,
    baseUrl: `${origin}/chat/`,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}

/** Compile the app stylesheet and fixture classes using its Tailwind 4 setup. */
export async function compileBrowserStyles({ omitFontFaces = false } = {}) {
  const root = resolve(import.meta.dirname, "..");
  const stylesheet = resolve(root, "src/app/globals.css");
  const { default: postcss } = await import("postcss");
  const { default: tailwind } = await import("@tailwindcss/postcss");
  let source = await readFile(stylesheet, "utf8");
  if (omitFontFaces) source = source.replace(/@font-face\s*\{[^}]*\}/g, "");
  // Fixture markup is embedded in tests rather than in the app's source tree.
  source += '\n@source "../../tests";\n';
  // Isolated fixtures omit RootLayout and switch themes with the .dark class.
  // Apply the same scoped kit rules to their document root.
  const fixtureTheme = {
    postcssPlugin: "fixture-theme",
    OnceExit(root) {
      root.walkRules(":where([data-aptiv])", (rule) => {
        rule.selector += ", :where(:root)";
      });
      root.walkRules(':where([data-aptiv="dark"])', (rule) => {
        rule.selector += ", :where(:root.dark)";
      });
    },
  };
  return postcss([tailwind({ base: root }), fixtureTheme]).process(source, {
    from: stylesheet,
  });
}

/** Report tabs whose text wraps, leaves its button, or is clipped by the panel. */
export function clippedSettingsTabs(tablist) {
  return tablist.evaluate((list) => {
    const nav = list.parentElement.getBoundingClientRect();
    const pills = [...list.querySelectorAll('[role="tab"]')];
    return pills.flatMap((tab, index) => {
      const bounds = tab.getBoundingClientRect();
      const label = tab.querySelector('[data-slot="panel-tab-label"]');
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = [...range.getClientRects()];
      const icon = tab.querySelector("svg").getBoundingClientRect();
      const overlaps = (a, b) =>
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top;
      const inside = (a, b) =>
        a.left >= b.left - 1 &&
        a.right <= b.right + 1 &&
        a.top >= b.top - 1 &&
        a.bottom <= b.bottom + 1;

      return lines.length !== 1 ||
        !inside(lines[0], bounds) ||
        !inside(bounds, nav) ||
        overlaps(lines[0], icon) ||
        pills
          .slice(index + 1)
          .some((other) => overlaps(bounds, other.getBoundingClientRect()))
        ? [label.textContent]
        : [];
    });
  });
}

/**
 * Shared helpers for the opt-in browser suites.
 *
 * `loadPlaywright`:
 * Suites keep their own `*_PLAYWRIGHT_MODULE` and browser executable
 * overrides. A Chromium launch that names no `executablePath` or `channel`
 * uses Playwright's bundled browser when it is installed
 * (`yarn playwright install chromium`) and otherwise the system Google Chrome
 * (`channel: "chrome"`), because Playwright ships no Chromium build for some
 * hosts, such as Ubuntu 20.04.
 */
export async function loadPlaywright(moduleOverride) {
  const playwright = await import(moduleOverride || "playwright");
  const { chromium } = playwright;
  return {
    ...playwright,
    chromium: { launch: (options = {}) => launchChromium(chromium, options) },
  };
}

async function launchChromium(chromium, options) {
  try {
    return await chromium.launch(options);
  } catch (error) {
    const missingBundledBrowser = /Executable doesn't exist/.test(
      String(error?.message)
    );
    if (
      options.executablePath ||
      (options.channel && options.channel !== "chromium") ||
      !missingBundledBrowser
    )
      throw error;
    return chromium.launch({ ...options, channel: "chrome" });
  }
}

/**
 * Whether a suite's static export server, not its fixture handler, should
 * answer `request`. A same-origin build (`NEXT_PUBLIC_DEPLOYMENT_URL` unset or
 * `same-origin`) calls the agent server and backend on the page origin, so
 * only documents and assets belong to the export: non-fetch resources, Next.js
 * files under `/_next/`, and files with an extension (including `.txt` route
 * payloads). Agent and backend API calls such as `/threads/...`,
 * `/assistants/...` and `/api/...` go to the fixture handler, as they do when
 * a build names a separate deployment URL.
 */
export function isStaticExportRequest(request, origin) {
  const { origin: requestOrigin, pathname } = new URL(request.url());
  if (requestOrigin !== origin || pathname.startsWith("/api/")) return false;
  if (!["fetch", "xhr", "eventsource"].includes(request.resourceType()))
    return true;
  return pathname.includes("/_next/") || /\.[a-z0-9]+$/i.test(pathname);
}
