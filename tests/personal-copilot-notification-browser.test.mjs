import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { compileBrowserStyles, loadPlaywright } from "./browser-fixtures.mjs";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(.:)/, "$1");

test(
  "personal Copilot notification opens the Connectivity workspace",
  { skip: process.env.PERSONAL_COPILOT_BROWSER_TEST !== "1" },
  async () => {
    const { build } = await import("esbuild");
    const { chromium } = await loadPlaywright(
      process.env.PERSONAL_COPILOT_PLAYWRIGHT_MODULE
    );
    const css = await compileBrowserStyles();
    const bundle = await build({
      absWorkingDir: ROOT,
      stdin: {
        contents: `
          import React from "react";
          import { createRoot } from "react-dom/client";
          import { NotificationsProvider } from "./src/providers/NotificationsProvider";
          import { NotificationBanner } from "./src/app/components/NotificationBanner";
          import { WorkspacePanel } from "./src/app/components/WorkspacePanel";
          function Fixture() {
            const [open, setOpen] = React.useState(true);
            return (
              <main className="h-screen">
                <NotificationBanner />
                <button onClick={() => setOpen(!open)}>Toggle workspace</button>
                {open && <div className="relative h-[44rem]">
                  <WorkspacePanel onClose={() => setOpen(false)} onCreateWithAgent={() => {}} onDirtyChange={() => {}} />
                </div>}
              </main>
            );
          }
          createRoot(document.getElementById("root")).render(
            <NotificationsProvider>
              <Fixture />
            </NotificationsProvider>
          );
        `,
        loader: "tsx",
        resolveDir: ROOT,
      },
      plugins: [
        {
          name: "personal-copilot-notification-fixture",
          setup(build) {
            build.onLoad({ filter: /[\\/]AuthProvider\.tsx$/ }, () => ({
              contents:
                'export const useAuth = () => ({user:{user_id:"user-1",username:"alex",role:"developer",access_token:"fixture"}});',
              loader: "ts",
            }));
            build.onLoad({ filter: /[\\/]ModelSidebar\.tsx$/ }, () => ({
              contents:
                'export function ModelSidebar(){return <div data-testid="models">Models destination</div>}',
              loader: "tsx",
            }));
            build.onLoad({ filter: /[\\/]ConnectivitySidebar\.tsx$/ }, () => ({
              contents:
                'export function ConnectivitySidebar(){return <div data-testid="connectivity">Personal Copilot connection</div>}',
              loader: "tsx",
            }));
          },
        },
      ],
      bundle: true,
      write: false,
      format: "esm",
      define: {
        process:
          '{"env":{"NODE_ENV":"development","NEXT_PUBLIC_DEPLOYMENT_URL":"","NEXT_PUBLIC_VSDA_STATIC_EXPORT":"0","NEXT_PUBLIC_LANGSMITH_API_KEY":""}}',
        "process.env.NODE_ENV": '"development"',
        "process.env.NEXT_PUBLIC_DEPLOYMENT_URL": '""',
        "process.env.NEXT_PUBLIC_VSDA_STATIC_EXPORT": '"0"',
        "process.env.NEXT_PUBLIC_LANGSMITH_API_KEY": '""',
      },
    });

    const server = createServer((request, response) => {
      if (request.url === "/app.js") {
        response.setHeader("Content-Type", "text/javascript");
        return response.end(bundle.outputFiles[0].text);
      }
      if (request.url === "/style.css") {
        response.setHeader("Content-Type", "text/css");
        return response.end(css.css);
      }
      if (request.url === "/api/user/notifications") {
        response.setHeader("Content-Type", "application/json");
        return response.end(
          JSON.stringify([
            {
              id: 7,
              code: "personal_copilot_auth_required",
              severity: "warning",
              title: "Reconnect personal Copilot",
              message: "Re-authorize your GitHub Enterprise account.",
              action_label: "Open Connectivity",
              action_target: "connectivity",
              action_params: null,
              created_at: "2026-11-29T12:00:00Z",
              snoozed_until: null,
            },
          ])
        );
      }
      response.setHeader("Content-Type", "text/html");
      response.end(
        '<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>'
      );
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const fixturePort = server.address().port;
    const browser = await chromium.launch({
      headless: true,
      args: [`--explicitly-allowed-ports=${fixturePort}`],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 768, height: 900 },
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${fixturePort}`);
      try {
        await page
          .getByText("Models destination", { exact: true })
          .waitFor({ timeout: 8_000 });
      } catch (cause) {
        throw new Error(
          `Workspace did not render. Errors: ${errors.join(" | ")}. Body: ${await page.locator("body").innerText()}`,
          { cause }
        );
      }
      await page.getByRole("button", { name: "Open Connectivity" }).click();
      await page
        .getByText("Personal Copilot connection", { exact: true })
        .waitFor();
      const activeTab = page.getByRole("tab", { name: "Connections" });
      assert.equal(await activeTab.getAttribute("aria-selected"), "true");
      await page.getByRole("tab", { name: "Models" }).click();
      await page.getByTestId("models").waitFor();
      const toggleWorkspace = page.getByRole("button", {
        name: "Toggle workspace",
      });
      await toggleWorkspace.click();
      await page.getByTestId("models").waitFor({ state: "detached" });
      await toggleWorkspace.click();
      await page.getByTestId("models").waitFor();
      await page.getByRole("button", { name: "Open Connectivity" }).click();
      await page.getByTestId("connectivity").waitFor();
      assert.equal(await activeTab.getAttribute("aria-selected"), "true");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((done) => server.close(done));
    }
  }
);
