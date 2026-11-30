import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

import { compileBrowserStyles, loadPlaywright } from "./browser-fixtures.mjs";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/(.:)/, "$1");

test(
  "personal Copilot connect, quota, preference, disconnect and admin governance",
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
          import { ConnectivitySidebar } from "./src/app/components/ConnectivitySidebar";
          import { PersonalCopilotAdminSection } from "./src/app/components/admin/PersonalCopilotAdminSection";
          import { Toaster } from "sonner";
          const admin = location.search.includes("admin=1");
          createRoot(document.getElementById("root")).render(<>
            <main className="mx-auto h-screen max-w-3xl p-4">
              <h1 className="mb-4 text-lg font-semibold">Personal Copilot</h1>
              {admin ? <PersonalCopilotAdminSection /> : <div className="relative h-[52rem]"><ConnectivitySidebar /></div>}
            </main><Toaster />
          </>);
        `,
        loader: "tsx",
        resolveDir: ROOT,
      },
      plugins: [
        {
          name: "isolated-connectivity",
          setup(build) {
            build.onLoad({ filter: /[\\/]ConnectivityProvider\.tsx$/ }, () => ({
              contents: `const setRunModeLocal = () => {};
              const refresh = async () => {};
              export const useConnectivity = () => ({
                setRunModeLocal, refresh,
                personalCopilotActive: false,
                personalCopilotGithubLogin: null,
                personalCopilotStatus: "disconnected"
              });`,
              loader: "ts",
            }));
          },
        },
      ],
      bundle: true,
      write: false,
      format: "esm",
      define: { "process.env.NODE_ENV": '"development"' },
    });

    let connected = false;
    let active = false;
    let accountStatus = "active";
    let quotaHasReading = true;
    let pollCount = 0;
    let connectivityWrites = 0;
    let adminEnabled = false;
    const serverRequests = [];
    let adminUsers = [
      {
        user_id: "user-1",
        username: "alex",
        role: "developer",
        github_login: "alex-dev",
        enterprise_domain: "aptv.ghe.com",
        copilot_plan: "enterprise",
        status: "active",
        use_personal_credit: true,
        connected_at: "2026-11-29T12:00:00Z",
        last_used_at: null,
      },
    ];
    const account = () => ({
      available: true,
      connected,
      use_personal_credit: active,
      github_login: connected ? "alex-dev" : null,
      enterprise_domain: "aptv.ghe.com",
      copilot_plan: connected ? "enterprise" : null,
      status: connected ? accountStatus : "disconnected",
      last_error: null,
      connected_at: connected ? "2026-11-29T12:00:00Z" : null,
      last_used_at: null,
    });
    const server = createServer(async (request, response) => {
      serverRequests.push(`${request.method} ${request.url}`);
      response.setHeader("Content-Type", "application/json");
      const url = new URL(request.url, "http://fixture");
      if (url.pathname === "/app.js") {
        response.setHeader("Content-Type", "text/javascript");
        return response.end(bundle.outputFiles[0].text);
      }
      if (url.pathname === "/style.css") {
        response.setHeader("Content-Type", "text/css");
        return response.end(css.css);
      }
      if (url.pathname === "/api/user/connectivity") {
        if (request.method === "PUT") connectivityWrites += 1;
        return response.end(
          JSON.stringify({
            run_mode: active ? "proxy" : "gateway",
            run_mode_source: "admin",
            default_run_mode: "gateway",
            proxy_url: "",
            proxy_url_source: "env",
            available_modes: ["remote", "gateway", "proxy"],
            personal_copilot_available: true,
            personal_copilot_connected: connected,
            personal_copilot_active: active,
            personal_copilot_github_login: connected ? "alex-dev" : null,
            personal_copilot_status: connected ? accountStatus : "disconnected",
          })
        );
      }
      if (url.pathname === "/api/user/copilot-proxy/auth/start") {
        return response.end(
          JSON.stringify({
            flow_id: "flow-1",
            user_code: "ABCD-1234",
            verification_uri: "https://aptv.ghe.com/login/device",
            enterprise_domain: "aptv.ghe.com",
            expires_in: 600,
            interval: 1,
          })
        );
      }
      if (url.pathname === "/api/user/copilot-proxy/auth/flow-1/poll") {
        pollCount += 1;
        if (pollCount === 1)
          return response.end(
            JSON.stringify({ status: "pending", interval: 1 })
          );
        connected = true;
        active = true;
        const { status: _status, ...completed } = account();
        return response.end(
          JSON.stringify({ status: "completed", account: completed })
        );
      }
      if (url.pathname === "/api/user/copilot-proxy/quota") {
        return response.end(
          JSON.stringify({
            entitlement: quotaHasReading ? 300 : null,
            remaining: quotaHasReading ? 258 : null,
            percent_remaining: quotaHasReading ? 86 : null,
            unlimited: false,
            reset_date: "2026-12-01T00:00:00Z",
            overage_permitted: quotaHasReading ? false : null,
            plan: "enterprise",
          })
        );
      }
      if (url.pathname === "/api/user/copilot-proxy/preference") {
        let body = "";
        for await (const chunk of request) body += chunk;
        active = JSON.parse(body).use_personal_credit;
        return response.end(JSON.stringify(account()));
      }
      if (url.pathname === "/api/user/copilot-proxy") {
        if (request.method === "DELETE") {
          connected = false;
          active = false;
        }
        return response.end(JSON.stringify(account()));
      }
      if (url.pathname === "/api/admin/connectivity") {
        return response.end(
          JSON.stringify({
            run_mode: "gateway",
            run_mode_source: "env",
            embedding_provider: "native",
            embedding_provider_source: "env",
            urls: {},
            tokens: {
              copilot_api_admin_key: {
                configured: true,
                overridden: true,
                updated_at: null,
              },
            },
            proxy_attachments_enabled: true,
            proxy_attachments_enabled_source: "env",
          })
        );
      }
      if (url.pathname === "/api/admin/copilot-proxy/settings") {
        let body = "";
        for await (const chunk of request) body += chunk;
        adminEnabled = JSON.parse(body).enabled;
        return response.end(
          JSON.stringify({
            enabled: adminEnabled,
            admin_key_configured: true,
            configured: true,
            enterprise_domain: "aptv.ghe.com",
            oauth_app: "default",
            encryption_ready: true,
            users: adminUsers,
            next_offset: null,
          })
        );
      }
      if (url.pathname === "/api/admin/copilot-proxy/users/user-1") {
        adminUsers = [];
        return response.end(JSON.stringify({ revoked: true }));
      }
      if (url.pathname === "/api/admin/copilot-proxy") {
        return response.end(
          JSON.stringify({
            enabled: adminEnabled,
            admin_key_configured: true,
            configured: true,
            enterprise_domain: "aptv.ghe.com",
            oauth_app: "default",
            encryption_ready: true,
            users: adminUsers,
            next_offset: null,
          })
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
        viewport: { width: 375, height: 900 },
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("dialog", (dialog) => dialog.accept());
      const origin = `http://127.0.0.1:${fixturePort}`;
      await page.goto(origin);
      try {
        await page
          .getByRole("button", { name: "Connect GitHub Enterprise" })
          .waitFor({ timeout: 8_000 });
      } catch (cause) {
        throw new Error(
          `Connect control did not render. Requests: ${serverRequests.join(" | ")}. Page errors: ${errors.join(" | ")}. Body: ${await page.locator("body").innerText()}`,
          { cause }
        );
      }
      await page
        .getByRole("button", { name: "Connect GitHub Enterprise" })
        .click();
      await page.getByText("ABCD-1234", { exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole("link", { name: /Open aptv\.ghe\.com/ })
          .getAttribute("rel"),
        "noopener noreferrer"
      );
      await page
        .getByText("@alex-dev", { exact: true })
        .waitFor({ timeout: 8_000 });
      await page.getByText("86.0% remaining", { exact: true }).waitFor();
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const width of [320, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page
          .locator("main")
          .evaluate((element) => element.scrollWidth > element.clientWidth + 1);
        assert.equal(overflow, false, `User view overflow at ${width}px`);
      }
      await page.setViewportSize({ width: 375, height: 900 });
      assert.equal(
        await page
          .getByRole("button", { name: "Re-authorize" })
          .evaluate((element) => getComputedStyle(element).whiteSpace),
        "nowrap"
      );
      await page.addScriptTag({
        path: `${ROOT}/node_modules/axe-core/axe.min.js`,
      });
      const userViolations = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector("main"), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
          })
        ).violations.map((item) => ({
          id: item.id,
          nodes: item.nodes.map((node) => node.target),
        }))
      );
      assert.deepEqual(userViolations, []);
      const evidence = process.env.PERSONAL_COPILOT_EVIDENCE;
      if (evidence) {
        await mkdir(evidence, { recursive: true });
        await page.locator("main").screenshot({
          path: join(evidence, "personal-copilot-connected-mobile.png"),
        });
      }
      const personalSwitch = page.getByRole("switch", {
        name: "Use my GitHub Copilot credit",
      });
      await personalSwitch.click();
      await page
        .getByText("Personal Copilot credit enabled", { exact: true })
        .waitFor({ state: "hidden" })
        .catch(() => {});
      assert.equal(active, false);
      await personalSwitch.click();
      assert.equal(active, true);
      assert.equal(connectivityWrites, 0);
      accountStatus = "auth_error";
      quotaHasReading = false;
      await page.reload();
      await page
        .getByText("Usage reading unavailable", { exact: true })
        .waitFor();
      assert.equal(
        await page.getByRole("progressbar").count(),
        0,
        "Unknown quota must not render a zero-percent meter"
      );
      const recoverySwitch = page.getByRole("switch", {
        name: "Use my GitHub Copilot credit",
      });
      assert.equal(await recoverySwitch.isEnabled(), true);
      await recoverySwitch.click();
      assert.equal(active, false);
      await page.waitForFunction(() =>
        document
          .querySelector("#use-personal-copilot")
          ?.hasAttribute("disabled")
      );
      assert.equal(await recoverySwitch.isDisabled(), true);
      assert.equal(
        (await page.locator("body").innerText()).includes("cpa_u_"),
        false
      );
      await page.getByRole("button", { name: "Disconnect" }).click();
      await page
        .getByRole("button", { name: "Connect GitHub Enterprise" })
        .waitFor();

      await page.goto(`${origin}/?admin=1`);
      const enable = page.getByRole("switch", {
        name: "Allow personal Copilot credit",
      });
      await enable.waitFor();
      const credential = page.getByLabel("Copilot gateway admin credential", {
        exact: true,
      });
      const reset = page.getByRole("button", {
        name: "Reset Copilot gateway admin credential",
      });
      const save = page.getByRole("button", { name: "Save credential" });
      for (const width of [320, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const toggle = await enable.boundingBox();
        const icon = await enable.locator("..").locator("svg").boundingBox();
        assert.ok(
          Math.abs(toggle.y + toggle.height / 2 - icon.y - icon.height / 2) <=
            1,
          `Copilot icon and switch share a centerline at ${width}px`
        );
        const input = await credential.boundingBox();
        const resetButton = await reset.boundingBox();
        const saveButton = await save.boundingBox();
        assert.equal(resetButton.y, input.y);
        if (width === 320) assert.ok(saveButton.y >= input.y + input.height);
        else assert.equal(saveButton.y, input.y);
      }
      await enable.focus();
      await page.keyboard.press("Space");
      await page.waitForFunction(
        () =>
          document
            .querySelector("#personal-copilot-enabled:enabled")
            ?.getAttribute("aria-checked") === "true"
      );
      assert.equal(adminEnabled, true);
      if (evidence) {
        await page.setViewportSize({ width: 1024, height: 900 });
        await page.locator("main").screenshot({
          path: join(evidence, "personal-copilot-admin.png"),
        });
      }
      await page.getByRole("button", { name: "Revoke" }).click();
      await page
        .getByText("No users have linked a GitHub Enterprise account.")
        .waitFor();
      for (const width of [320, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page
          .locator("main")
          .evaluate((element) => element.scrollWidth > element.clientWidth + 1);
        assert.equal(overflow, false, `Admin view overflow at ${width}px`);
      }

      await page.addScriptTag({
        path: `${ROOT}/node_modules/axe-core/axe.min.js`,
      });
      const violations = await page.evaluate(async () =>
        (
          await axe.run(document.querySelector("main"), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
          })
        ).violations.map((item) => ({
          id: item.id,
          nodes: item.nodes.map((node) => node.target),
        }))
      );
      assert.deepEqual(violations, []);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((done) => server.close(done));
    }
  }
);
