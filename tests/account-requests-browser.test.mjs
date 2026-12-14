import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compileBrowserStyles, loadPlaywright } from "./browser-fixtures.mjs";

test(
  "users submit and withdraw requests and admins apply the current review",
  { skip: process.env.ACCOUNT_REQUESTS_BROWSER_TEST !== "1", timeout: 60_000 },
  async () => {
    const { build } = await import("esbuild");
    const root = fileURLToPath(new URL("../", import.meta.url));
    const bundle = await build({
      absWorkingDir: root,
      stdin: {
        resolveDir: root,
        loader: "tsx",
        contents: `
          import React from "react";
          import { mutate } from "swr";
          window.refreshRequest = (id) => mutate(["admin-account-request", "admin", id]);
          import { createRoot } from "react-dom/client";
          import { AuthProvider } from "./src/providers/AuthProvider";
          import { NotificationsProvider, useNotifications } from "./src/providers/NotificationsProvider";
          import { ChangeProfileDialog } from "./src/app/components/ChangeProfileDialog";
          import { NotificationBanner } from "./src/app/components/NotificationBanner";
          import { ModelQuickPicker } from "./src/app/components/composer/ModelQuickPicker";
          import { AdminRequestInbox } from "./src/app/components/account-requests/AdminRequestInbox";
          import { UsersSection } from "./src/app/components/admin/UsersSection";
          import { ConnectivityProvider } from "./src/providers/ConnectivityProvider";
          import { UsageSidebar } from "./src/app/components/UsageSidebar";
          function AdminPeople() {
            const [revision, setRevision] = React.useState(0);
            return <>
              <AdminRequestInbox onFulfilled={() => {
                document.body.dataset.fulfilled = "yes";
                setRevision((value) => value + 1);
              }} />
              <UsersSection revision={revision} />
            </>;
          }
          function Account() {
            const { pendingAccountRequestFocus, requestAccountRequestsFocus } = useNotifications();
            const [open, setOpen] = React.useState(!location.search.includes("notice="));
            return <>
              <NotificationBanner />
              <ChangeProfileDialog
                open={open || !!pendingAccountRequestFocus}
                focusRequestId={pendingAccountRequestFocus ?? undefined}
                onRequestFocusConsumed={() => {
                  setOpen(true);
                  requestAccountRequestsFocus(null);
                }}
                onOpenChange={(value) => {
                  setOpen(value);
                  if (!value) requestAccountRequestsFocus(null);
                }}
              />
            </>;
          }
          createRoot(document.getElementById("root")).render(
            <AuthProvider><NotificationsProvider><main className="@container/panel space-y-4 p-4">
              {location.pathname === "/admin-view" ? <AdminPeople /> : location.search.includes("model=") ? <ModelQuickPicker accountId="user" /> : location.search.includes("usage=") ? <ConnectivityProvider><div className="flex h-[90dvh] flex-col"><UsageSidebar /></div></ConnectivityProvider> : <Account />}
            </main></NotificationsProvider></AuthProvider>
          );
        `,
      },
      bundle: true,
      format: "esm",
      write: false,
    });
    const { css } = await compileBrowserStyles({ omitFontFaces: true });
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch();
    const errors = [];
    const origin = "http://localhost:39490";
    let rows = [];
    const date = "2026-11-23T15:00:00Z";
    const requests = [];
    const username = "long.account.name.".repeat(5);
    const accounts = [
      { username: "admin", user_id: "admin", role: "admin" },
      { username, user_id: "other", role: "user", active_grant_count: 1 },
    ];
    const hits = [];
    let notifications = [];
    let email = `${"engineering".repeat(5)}@account-verification.example.com`;
    let emailVerifiedAt = null;
    let pendingEmail = null;
    let activeGrant = true;
    let exportAttempts = 0;
    let recoveryAttempts = 0;
    async function open(role, width, dark = false, search = "") {
      const page = await browser.newPage({
        viewport: { width, height: 800 },
        hasTouch: search === "?usage=1" && width < 400,
        reducedMotion: width < 400 ? "reduce" : "no-preference",
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(
        ({ role }) => {
          localStorage.setItem(
            "deep-agent-auth",
            JSON.stringify({
              role,
              username: role,
              user_id: role,
              access_token: "e30.eyJleHAiOjQxMDI0NDQ4MDB9.sig",
            })
          );
        },
        { role }
      );
      await page.route(`${origin}/**`, async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        if (!path.startsWith("/api/")) {
          return route.fulfill({
            contentType: "text/html",
            body: `<!doctype html><html class="${dark ? "dark" : ""}"><body><div id="root"></div></body></html>`,
          });
        }
        hits.push({
          path,
          method: req.method(),
          query: new URL(req.url()).searchParams,
        });
        if (path.endsWith("/profile")) {
          return route.fulfill({
            json: {
              role,
              username: role,
              user_id: role,
              email,
              email_verified_at: emailVerifiedAt,
              email_change_available: true,
              password_recovery_available: !!emailVerifiedAt,
              pending_email_change: pendingEmail,
            },
          });
        }
        if (path === "/api/user/password-reset-emails") {
          assert.equal(req.method(), "POST");
          assert.match(req.headers().authorization, /^Bearer /);
          assert.equal(req.postData(), null);
          if (++recoveryAttempts === 1) {
            return route.fulfill({
              status: 502,
              json: {
                detail: "Could not send the reset link. Try again later.",
              },
            });
          }
          return route.fulfill({ status: 204 });
        }
        if (path === "/api/user/allowed-models") {
          return route.fulfill({
            json: {
              models: [
                {
                  provider: "openai",
                  model: "gpt-5-mini",
                  supports_effort: false,
                  efforts: [],
                  supports_thinking: false,
                  thinking_required: false,
                  source: "grant",
                  expires_at: date,
                },
              ],
            },
          });
        }
        if (path === "/api/user/model") {
          return route.fulfill({
            json: {
              effective: {
                provider: "openai",
                model: "gpt-5-mini",
                effort: null,
                thinking: null,
                max_tokens: 16384,
              },
            },
          });
        }
        if (path === "/api/user/notifications")
          return route.fulfill({ json: notifications });
        if (path.endsWith("/acknowledge")) {
          notifications = notifications.filter(
            (notice) => notice.id !== Number(path.split("/").at(-2))
          );
          return route.fulfill({ status: 204 });
        }
        if (path === "/api/user/email-change/init") {
          const body = req.postDataJSON();
          assert.deepEqual(body, {
            new_email: "new@aptiv.com",
            current_password: "correct password",
          });
          pendingEmail = { email: body.new_email, expires_at: date };
          return route.fulfill({ json: pendingEmail });
        }
        if (path === "/api/user/email-change/verify") {
          if (req.postDataJSON().verification_code === "000000") {
            pendingEmail = null;
            return route.fulfill({
              status: 400,
              json: {
                detail: { message: "The verification code has expired." },
              },
            });
          }
          assert.deepEqual(req.postDataJSON(), { verification_code: "123456" });
          email = pendingEmail.email;
          emailVerifiedAt = date;
          pendingEmail = null;
          return route.fulfill({
            json: { email, email_verified_at: emailVerifiedAt },
          });
        }
        if (path === "/api/user/data-export") {
          assert.deepEqual(req.postDataJSON(), {
            current_password: "correct password",
            include_conversations: false,
          });
          if (exportAttempts++ === 0)
            return route.fulfill({
              status: 429,
              json: { detail: { message: "Try your export again later." } },
            });
          return route.fulfill({
            headers: {
              "Content-Type": "application/zip",
              "Content-Disposition":
                'attachment; filename="vsda-account-export-2026-11-23.zip"',
            },
            body: Buffer.from([0x50, 0x4b, 0x05, 0x06, ...Array(18).fill(0)]),
          });
        }
        if (path === "/api/admin/users") {
          return route.fulfill({ json: { users: accounts } });
        }
        if (path === "/api/user/token-usage") {
          return route.fulfill({
            json: {
              used: 30,
              limit: 300,
              pct: 10,
              display_reset: "3d",
              is_unlimited: false,
              enforced: "tokens",
            },
          });
        }
        if (path === "/api/user/token-usage/history") {
          const days = new URL(req.url()).searchParams.get("days");
          if (days === "30")
            await new Promise((resolve) => setTimeout(resolve, 300));
          const base = {
            provider: "openai",
            model: "gpt-5-mini",
            billing_source: "org",
            weighted_tokens: 10,
            cost_micros: 250,
          };
          return route.fulfill({
            json: {
              start:
                days === "90"
                  ? "2026-08-26"
                  : days === "30"
                    ? "2026-10-25"
                    : "2026-11-17",
              end: "2026-11-23",
              buckets: [
                { ...base, day: "2026-11-22", thinking_level: "low", calls: 1 },
                {
                  ...base,
                  day: "2026-11-23",
                  thinking_level: "high",
                  calls: 4,
                },
                {
                  ...base,
                  day: "2026-11-23",
                  model: "gpt-5",
                  thinking_level: "high",
                  calls: 2,
                },
                ...(days === "30"
                  ? [
                      {
                        ...base,
                        day: "2026-11-01",
                        thinking_level: null,
                        calls: 8,
                      },
                    ]
                  : []),
              ],
            },
          });
        }
        if (path === "/api/admin/users/other/grants")
          return route.fulfill({
            json: {
              models: activeGrant
                ? [
                    {
                      provider: "openai",
                      model: "test/model",
                      expires_at: date,
                    },
                  ]
                : [],
              tools: [],
            },
          });
        if (path === "/api/admin/users/other/model-grants") {
          assert.equal(
            new URL(req.url()).searchParams.get("model"),
            "test/model"
          );
          activeGrant = false;
          accounts[1].active_grant_count = 0;
          return route.fulfill({ status: 204 });
        }
        if (path === "/api/admin/users/other/role") {
          accounts[1].role = req.postDataJSON().role;
          return route.fulfill({ json: accounts[1] });
        }
        if (path.startsWith("/api/admin/token-usage/users/")) {
          return route.fulfill({ status: 404 });
        }
        if (path.endsWith("/account-request-options")) {
          const pending = rows.find(
            (row) => row.type === "developer_access" && row.status === "pending"
          );
          return route.fulfill({
            json: {
              items: [
                {
                  type: "developer_access",
                  developer_capabilities: ["Access repository analysis"],
                  available: !pending,
                  disabled_reason: null,
                  pending_request_id: pending?.id ?? null,
                  current_limit: null,
                  cycle_end: null,
                },
                {
                  type: "usage_reset",
                  available: true,
                  pending_request_id: null,
                },
                {
                  type: "token_limit_increase",
                  available: true,
                  pending_request_id: null,
                },
                {
                  type: "account_deletion",
                  available: true,
                  pending_request_id: null,
                },
                {
                  type: "call_limit_increase",
                  available: true,
                  current_limit: 25,
                },
                {
                  type: "cost_limit_increase",
                  available: true,
                  current_limit: 10_000_000,
                },
                {
                  type: "scope_access",
                  available: true,
                  has_requestable_targets: true,
                },
                {
                  type: "model_access",
                  available: true,
                  has_requestable_targets: true,
                },
                {
                  type: "tool_access",
                  available: true,
                  has_requestable_targets: true,
                },
                {
                  type: "usage_discrepancy_report",
                  available: true,
                  pending_count: 0,
                  pending_cap: 5,
                },
                {
                  type: "missing_data_source_report",
                  available: true,
                  pending_count: 0,
                  pending_cap: 5,
                },
              ],
            },
          });
        }
        if (path.endsWith("/account-request-targets")) {
          const type = new URL(req.url()).searchParams.get("type");
          if (type === "model_access")
            return route.fulfill({
              json: {
                type,
                targets: [
                  {
                    provider: "openai",
                    model: "test/another",
                    display_name: "Another model",
                    pending_request_id: null,
                  },
                ],
              },
            });
          return route.fulfill({
            json: {
              type,
              targets: [
                {
                  scope_type: "team",
                  scope_id: "integration",
                  display_name: "Integration Team",
                  current_access: "none",
                  pending_request_id: null,
                },
              ],
            },
          });
        }
        if (path.endsWith("/summary")) {
          const pending = rows.filter((row) => row.status === "pending");
          const by_type = {};
          for (const row of pending)
            by_type[row.type] = (by_type[row.type] ?? 0) + 1;
          return route.fulfill({
            json: { pending_count: pending.length, by_type },
          });
        }
        const id = path.split("/").at(-1);
        const row = rows.find((item) => item.id === id);
        if (req.method() !== "GET") {
          const payload = req.postDataJSON();
          requests.push({ id, payload, key: req.headers()["idempotency-key"] });
          if (req.method() === "POST") {
            const created = {
              id: `request-${rows.length + 1}`,
              type: payload.type,
              status: "pending",
              reason: payload.reason,
              requested_limit: payload.requested_limit ?? null,
              details:
                payload.type === "scope_access"
                  ? {
                      type: payload.type,
                      scope_type: payload.scope_type,
                      scope_id: payload.scope_id,
                      scope_display_name: "Integration Team",
                      requested_access: payload.requested_access,
                    }
                  : payload.type === "missing_data_source_report"
                    ? {
                        type: payload.type,
                        source_system: payload.source_system,
                        source_identifier: payload.source_identifier,
                      }
                    : null,
              created_at: date,
              updated_at: date,
              decided_at: null,
              decision_reason: null,
              result: null,
              username: "user",
              role: "user",
              account_id: "user",
              decision_actor_id: null,
            };
            rows = [created, ...rows];
            return route.fulfill({ status: 201, json: created });
          }
          row.status =
            payload.action === "withdraw" ? "withdrawn" : "fulfilled";
          if (payload.action === "resolve")
            row.result = {
              type: row.type,
              resolution_note: payload.resolution_note,
            };
          return route.fulfill({ json: row });
        }
        if (row) {
          return route.fulfill({
            json: path.startsWith("/api/admin/")
              ? {
                  ...row,
                  review_version: row.review_version ?? "review-1",
                  review: {
                    developer_capabilities: ["Access repository analysis"],
                    scope_access:
                      row.type === "scope_access"
                        ? {
                            scope_type: "team",
                            scope_id: "integration",
                            display_name: "Integration Team",
                            current_access: "none",
                            explicit_access: null,
                            default_access: "closed",
                          }
                        : null,
                  },
                }
              : row,
          });
        }
        return route.fulfill({
          json: {
            items: path.startsWith("/api/admin/")
              ? rows.filter((item) => {
                  const query = new URL(req.url()).searchParams;
                  const type = query.get("type");
                  const status = query.get("status");
                  return (
                    (!type || item.type === type) &&
                    (status === "history"
                      ? item.status !== "pending"
                      : item.status === "pending")
                  );
                })
              : rows,
            next_cursor: null,
          },
        });
      });
      await page.goto(
        `${origin}/${role === "admin" ? "admin-view" : "account-view"}${search}`
      );
      await page.addStyleTag({ content: css });
      await page.addScriptTag({
        content: bundle.outputFiles[0].text,
        type: "module",
      });
      return page;
    }
    try {
      const user = await open("user", 320);
      await user.getByRole("tab", { name: "Requests" }).click();
      const requestsPanel = user.getByRole("tabpanel", { name: "Requests" });
      const newRequest = requestsPanel.getByRole("button", {
        name: "New request",
      });
      await newRequest.focus();
      await user.keyboard.press("Enter");
      const hub = user.getByRole("dialog", { name: "New request" });
      for (const name of [
        "Account deletion",
        "Weekly usage reset",
        "Token limit increase",
        "Incorrect usage report",
        "Missing data source report",
      ]) {
        await hub.getByRole("button", { name }).waitFor();
      }
      const narrowLabels = await hub.getByRole("listitem").evaluateAll((rows) =>
        rows.flatMap((row) => {
          const label = row.querySelector("button span span span");
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getClientRects().length === 1 ? [] : [label.textContent];
        })
      );
      assert.deepEqual(narrowLabels, [], "request names fit at 320px");
      assert.ok(
        await hub.evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)
      );
      assert.ok(
        !hits.some(({ path }) => path.endsWith("/account-request-targets"))
      );
      const action = hub.getByRole("button", {
        name: "Developer access",
      });
      await action.focus();
      await user.keyboard.press("Enter");
      await user.getByText("Access repository analysis").waitFor();
      await user
        .getByLabel("Reason", { exact: true })
        .fill("Review embedded software");
      await user.getByRole("button", { name: "Submit request" }).click();
      await user.getByText("Request sent to the admins.").waitFor();
      await user.getByRole("button", { name: "Withdraw" }).click();
      await user.getByText("Withdrawn", { exact: true }).waitFor();
      await user.keyboard.press("Escape");
      await user
        .getByRole("dialog", { name: "My requests" })
        .waitFor({ state: "hidden" });
      await newRequest.and(user.locator(":focus")).waitFor();
      await newRequest.click();
      await action.click();
      await user.getByLabel("Reason", { exact: true }).fill("Review firmware");
      await user.getByRole("button", { name: "Submit request" }).click();
      await user.getByText("Review firmware", { exact: true }).waitFor();
      assert.equal(
        await user.evaluate(() => document.documentElement.scrollWidth),
        320
      );

      const admin = await open("admin", 1440, true);
      const accountsSummary = admin
        .locator("summary")
        .filter({ hasText: "Accounts" })
        .first();
      await accountsSummary.getByText("2 accounts", { exact: true }).waitFor();
      const actions = admin.getByRole("button", {
        name: `Actions for ${username}`,
      });
      assert.equal(await actions.isVisible(), false);
      await accountsSummary.press("Enter");
      await actions.waitFor();
      await admin
        .getByRole("button", { name: "Review Developer access for user" })
        .click();
      await admin.getByText("Access repository analysis").waitFor();
      await admin.getByRole("button", { name: "Approve and apply" }).click();
      await admin.getByText("Request completed.").waitFor();
      await admin.getByText("No pending requests.").waitFor();
      await actions.waitFor();
      assert.equal(
        await admin.locator("body").getAttribute("data-fulfilled"),
        "yes"
      );
      assert.deepEqual(requests.at(-1).payload, {
        action: "approve",
        review_version: "review-1",
      });
      assert.ok(requests.every(({ key }) => key));
      assert.equal(
        new Set(requests.map(({ key }) => key)).size,
        requests.length
      );
      const deletion = {
        ...rows[0],
        id: "deletion",
        type: "account_deletion",
        status: "pending",
      };
      rows = [deletion];
      const reviewer = await open("admin", 375);
      const requestType = reviewer.getByRole("combobox", {
        name: "Request type",
      });
      await requestType.click();
      await reviewer
        .getByRole("option", { name: "Weekly usage reset" })
        .click();
      assert.equal(
        await requestType.evaluate((trigger) => {
          const [label, chevron] = trigger.children;
          const text = document.createRange();
          text.selectNodeContents(label);
          return (
            text.getBoundingClientRect().right <
            chevron.getBoundingClientRect().left
          );
        }),
        true
      );
      await requestType.click();
      await reviewer.getByRole("option", { name: "Account deletion" }).click();
      const directory = reviewer
        .locator("summary")
        .filter({ hasText: "Accounts" })
        .first();
      await directory.press("Enter");
      const mobileActions = reviewer.getByRole("button", {
        name: `Actions for ${username}`,
      });
      await mobileActions.press("Enter");
      const operations = reviewer.getByRole("dialog", {
        name: `Account actions for ${username}`,
      });
      await operations
        .getByRole("button", { name: "Reset password" })
        .waitFor();
      await operations
        .getByRole("button", { name: "Reset weekly usage" })
        .waitFor();
      await operations
        .getByRole("button", { name: "Delete account" })
        .waitFor();
      await operations.getByRole("combobox", { name: "Role" }).press("Enter");
      await reviewer.getByRole("option", { name: "developer" }).click();
      await operations
        .getByRole("combobox", { name: "Role" })
        .getByText("developer")
        .waitFor();
      await reviewer.keyboard.press("Escape");
      await operations.waitFor({ state: "hidden" });
      await mobileActions.and(reviewer.locator(":focus")).waitFor();
      await directory.press("Enter");
      await mobileActions.waitFor({ state: "hidden" });
      assert.equal(
        await reviewer.evaluate(() => document.documentElement.scrollWidth),
        375
      );
      await reviewer
        .getByRole("button", { name: "Review Account deletion for user" })
        .click();
      const confirmation = reviewer.getByRole("checkbox");
      await confirmation.check();
      deletion.username = "renamed";
      deletion.review_version = "review-2";
      await reviewer.evaluate(() => window.refreshRequest("deletion"));
      await reviewer.getByText("renamed", { exact: true }).waitFor();
      assert.equal(await confirmation.isChecked(), false);
      assert.equal(
        await reviewer
          .getByRole("button", { name: "Delete account" })
          .isDisabled(),
        true
      );
      await reviewer.close();

      const mobile = await open("user", 375, true);
      await mobile.getByRole("tab", { name: "Requests" }).click();
      await mobile.getByRole("button", { name: "New request" }).click();
      const scopeChoice = mobile.getByRole("button", {
        name: "Knowledge scope access",
      });
      await scopeChoice.waitFor();
      if (process.env.ACCOUNT_REQUESTS_SCREENSHOTS) {
        await mobile.screenshot({
          animations: "disabled",
          path:
            process.env.ACCOUNT_REQUESTS_SCREENSHOTS +
            "/request-hub-narrow.png",
        });
      }
      await scopeChoice.click();
      await mobile.getByRole("combobox", { name: "Knowledge scope" }).click();
      await mobile.getByRole("option", { name: /Integration Team/ }).click();
      await mobile.getByRole("combobox", { name: "Requested access" }).click();
      await mobile.getByRole("option", { name: "Write" }).click();
      await mobile
        .getByLabel("Reason", { exact: true })
        .fill("Maintain team records");
      await mobile.getByRole("button", { name: "Submit request" }).click();
      await mobile
        .getByText("Integration Team · write access requested")
        .waitFor();
      assert.deepEqual(requests.at(-1).payload, {
        type: "scope_access",
        scope_type: "team",
        scope_id: "integration",
        requested_access: "write",
        reason: "Maintain team records",
      });
      await mobile.keyboard.press("Escape");
      await mobile.getByRole("button", { name: "New request" }).click();
      await mobile
        .getByRole("button", { name: "Model cost limit increase" })
        .click();
      await mobile
        .getByLabel("Requested weekly model cost limit (USD)")
        .fill("12.000025");
      await mobile
        .getByLabel("Reason", { exact: true })
        .fill("Run source analysis this week");
      await mobile.getByRole("button", { name: "Submit request" }).click();
      await mobile.getByText("Request sent to the admins.").waitFor();
      assert.equal(requests.at(-1).payload.requested_limit, 12_000_025);
      await mobile.keyboard.press("Escape");
      await mobile.getByRole("button", { name: "New request" }).click();
      await mobile
        .getByRole("button", { name: "Missing data source report" })
        .click();
      await mobile.getByRole("combobox", { name: "Source system" }).click();
      await mobile.getByRole("option", { name: "Jira" }).click();
      await mobile.getByLabel("Source identifier").fill("PROJECT-123");
      await mobile
        .getByLabel("Reason", { exact: true })
        .fill("The issue is absent from search results");
      await mobile.getByRole("button", { name: "Submit report" }).click();
      await mobile.getByText("Jira · PROJECT-123").waitFor();
      const reportId = rows[0].id;
      await mobile.keyboard.press("Escape");
      const passwordTab = mobile.getByRole("tab", { name: "Password" });
      const resetLink = mobile.getByRole("button", {
        name: "Email me a reset link",
      });
      await passwordTab.click();
      await mobile
        .getByText("Contact an administrator for password recovery.")
        .waitFor();
      assert.equal(await resetLink.count(), 0);
      await mobile.getByRole("tab", { name: "Privacy" }).click();
      const emailSection = mobile.getByRole("region", { name: "Email" });
      const emailHeading = emailSection.getByRole("heading", { name: "Email" });
      const unverifiedBadge = emailSection.getByText("Unverified", {
        exact: true,
      });
      const address = emailSection.getByText(email, { exact: true });
      await unverifiedBadge.waitFor();
      for (const width of [320, 768, 1024, 1440, 375]) {
        await mobile.setViewportSize({ width, height: 800 });
        const heading = await emailHeading.boundingBox();
        const badge = await unverifiedBadge.boundingBox();
        const emailText = await address.boundingBox();
        assert.ok(
          badge.x >= heading.x + heading.width,
          `badge alignment at ${width}px`
        );
        assert.ok(
          Math.abs(
            badge.y + badge.height / 2 - (heading.y + heading.height / 2)
          ) <= 1,
          `badge centering at ${width}px`
        );
        assert.ok(
          emailText.y >= badge.y + badge.height,
          `address below the header at ${width}px`
        );
        assert.ok(
          await emailSection.evaluate(
            (section) => section.scrollWidth === section.clientWidth
          ),
          `email section fits at ${width}px`
        );
      }
      if (process.env.ACCOUNT_REQUESTS_SCREENSHOTS) {
        await mobile.screenshot({
          animations: "disabled",
          path:
            process.env.ACCOUNT_REQUESTS_SCREENSHOTS +
            "/account-privacy-narrow.png",
        });
      }
      await mobile.getByRole("button", { name: "Change email" }).click();
      await mobile.getByLabel("New email address").fill("new@aptiv.com");
      await mobile.getByLabel("Current password").fill("correct password");
      await mobile
        .getByRole("button", { name: "Send verification code" })
        .click();
      await mobile
        .getByLabel("Verification code")
        .and(mobile.locator(":focus"))
        .waitFor();
      await mobile.getByLabel("Verification code").fill("000000");
      await mobile.getByRole("button", { name: "Verify email" }).click();
      await mobile
        .getByRole("alert")
        .filter({ hasText: "The verification code has expired." })
        .waitFor();
      await mobile.getByLabel("New email address").waitFor({ timeout: 5000 });
      await mobile.getByLabel("New email address").fill("new@aptiv.com");
      await mobile.getByLabel("Current password").fill("correct password");
      await mobile
        .getByRole("button", { name: "Send verification code" })
        .click();
      await mobile.getByRole("button", { name: "Finish later" }).click();
      await mobile.getByRole("button", { name: "Resume verification" }).click();
      await mobile.getByLabel("Verification code").fill("123456");
      await mobile.getByRole("button", { name: "Verify email" }).click();
      await mobile.getByText("Email verified and updated.").waitFor();
      await mobile.getByText("new@aptiv.com", { exact: true }).waitFor();
      await emailSection.getByText("Verified", { exact: true }).waitFor();
      await passwordTab.click();
      await resetLink.click();
      await mobile
        .getByRole("alert")
        .filter({ hasText: "Could not send the reset link." })
        .waitFor();
      await resetLink.click();
      await mobile
        .getByRole("status")
        .filter({ hasText: "Check your verified email" })
        .waitFor();
      assert.equal(recoveryAttempts, 2);
      await mobile.getByRole("tab", { name: "Privacy" }).click();
      await mobile.getByRole("button", { name: "Export my data" }).click();
      await mobile
        .getByRole("checkbox", { name: "Include conversation history" })
        .uncheck();
      await mobile.getByLabel("Current password").fill("correct password");
      await mobile.getByRole("button", { name: "Download ZIP" }).click();
      await mobile
        .getByRole("alert")
        .filter({ hasText: "Try your export again later." })
        .waitFor();
      const download = mobile.waitForEvent("download");
      await mobile.getByRole("button", { name: "Download ZIP" }).click();
      assert.equal(
        (await download).suggestedFilename(),
        "vsda-account-export-2026-11-23.zip"
      );
      await mobile
        .getByRole("button", { name: "Export my data" })
        .and(mobile.locator(":focus"))
        .waitFor();
      assert.equal(
        await mobile.evaluate(() => document.documentElement.scrollWidth),
        375
      );

      const triage = await open("admin", 1440);
      await triage.getByText(/^\d+ pending$/).waitFor();
      await triage
        .getByRole("button", {
          name: "Review Missing data source report for user",
        })
        .click();
      await triage
        .getByLabel("Resolution note shown to the requester")
        .fill("The issue has been indexed.");
      await triage.getByRole("button", { name: "Resolve report" }).click();
      await triage.getByText("Report resolved.").waitFor();
      assert.deepEqual(requests.at(-1).payload, {
        action: "resolve",
        resolution_note: "The issue has been indexed.",
        review_version: "review-1",
      });
      await triage
        .getByRole("button", { name: "Review Knowledge scope access for user" })
        .click();
      await triage.getByRole("combobox", { name: "Approved access" }).click();
      await triage.getByRole("option", { name: "Read" }).click();
      await triage.getByRole("button", { name: "Approve and apply" }).click();
      await triage.getByText("Request completed.").waitFor();
      assert.deepEqual(requests.at(-1).payload, {
        action: "approve",
        review_version: "review-1",
        approved_access: "read",
      });
      assert.ok(!hits.some(({ path }) => path.endsWith("/grants")));
      await triage
        .locator("summary")
        .filter({ hasText: "Accounts" })
        .first()
        .click();
      assert.equal(
        await triage.getByRole("button", { name: /Manage grants/ }).count(),
        0
      );
      const otherActions = triage.getByRole("button", {
        name: `Actions for ${username}`,
      });
      const accountName = triage.getByText(username, { exact: true });
      assert.equal(await accountName.getAttribute("title"), username);
      assert.equal(
        await accountName.evaluate((name) => getComputedStyle(name).whiteSpace),
        "nowrap"
      );
      await otherActions.click();
      await triage.getByRole("button", { name: /Manage grants/ }).click();
      await triage.getByRole("button", { name: /Revoke / }).click();
      await triage.getByText("This account has no active grants.").waitFor();
      await triage.keyboard.press("Escape");
      await otherActions.and(triage.locator(":focus")).waitFor();
      assert.ok(
        !hits.some(({ path }) => path === "/api/admin/users/admin/grants")
      );

      const usage = await open("user", 375, true, "?usage=1");
      await usage.getByRole("heading", { name: "Weekly usage" }).waitFor();
      await usage
        .getByRole("heading", { name: "Model calls per day" })
        .waitFor();
      await usage
        .getByRole("combobox", { name: "Model", exact: true })
        .selectOption({ label: "GPT-5 mini · OpenAI" });
      await usage
        .getByRole("combobox", { name: "Thinking level" })
        .selectOption({ label: "High" });
      const breakdown = usage
        .getByRole("heading", { name: "By model and thinking level" })
        .locator("..");
      assert.equal(await breakdown.getByRole("listitem").count(), 1);
      await breakdown.getByText("4", { exact: true }).waitFor();
      assert.equal(
        await usage.evaluate(() => document.documentElement.scrollWidth),
        375
      );
      const costMetric = usage.getByRole("button", {
        name: /^Estimated cost,/,
      });
      await costMetric.click();
      assert.equal(await costMetric.getAttribute("aria-pressed"), "true");
      await usage
        .getByRole("heading", { name: "Estimated cost per day" })
        .waitFor();
      const trend = usage.getByRole("group", {
        name: "Estimated cost per day",
      });
      await trend.getByRole("button", { name: "Nov 23, $0.00025" }).focus();
      await usage.keyboard.press("ArrowLeft");
      await trend
        .getByRole("button", { name: "Nov 22, $0.00", pressed: true })
        .and(usage.locator(":focus"))
        .waitFor();
      await usage.getByText("Daily totals", { exact: true }).click();
      await usage
        .getByRole("table")
        .getByText("$0.00025", { exact: true })
        .waitFor();
      await usage
        .getByRole("combobox", { name: "Date range" })
        .selectOption("30");
      assert.equal(await costMetric.getAttribute("aria-pressed"), "true");
      await usage.getByText(/^Oct 25.*Nov 23.*\(UTC\)$/).waitFor();
      assert.ok(await usage.getByRole("table").isVisible());
      assert.equal(await breakdown.getByRole("listitem").count(), 1);
      await usage
        .getByRole("combobox", { name: "Thinking level" })
        .selectOption({ label: "All levels" });
      await breakdown.getByText("Not recorded", { exact: true }).waitFor();
      await usage
        .getByRole("combobox", { name: "Date range" })
        .selectOption("90");
      const weeklyTrend = usage.getByRole("group", {
        name: "Estimated cost per week",
      });
      const lastWeek = weeklyTrend.getByRole("button", {
        name: /Nov 17.*23.*\$0\.0005/,
      });
      await lastWeek.tap();
      assert.equal(await lastWeek.getAttribute("aria-pressed"), "true");
      assert.equal(await weeklyTrend.getByRole("button").count(), 13);
      assert.match(
        await weeklyTrend
          .getByRole("button")
          .first()
          .getAttribute("aria-label"),
        /^Aug 26.*31,/
      );
      assert.equal(await usage.getByRole("table").getByRole("row").count(), 91);
      await usage.setViewportSize({ width: 1280, height: 720 });
      await usage.evaluate(() =>
        document.documentElement.classList.remove("dark")
      );
      assert.equal(
        await usage.evaluate(() => document.documentElement.scrollWidth),
        1280
      );

      notifications = [
        {
          id: 1,
          code: "account_request_outcome:" + reportId,
          severity: "info",
          title: "Report resolved",
          message: "Your missing data source report was resolved.",
          action_label: "View request",
          action_target: "account_requests",
          action_params: { request_id: reportId },
        },
        {
          id: 2,
          code: "account_request_outcome:other",
          severity: "warning",
          title: "Request declined",
          message: "Your request was declined.",
          action_label: "View request",
          action_target: "account_requests",
          action_params: { request_id: "other" },
        },
      ];
      const notices = await open("user", 1200, false, "?notice=1");
      await notices
        .getByRole("button", { name: "Dismiss notification" })
        .last()
        .click();
      await notices
        .getByText("Request declined", { exact: true })
        .waitFor({ state: "hidden" });
      await notices.getByRole("button", { name: "View request" }).click();
      const history = notices.getByRole("dialog", { name: "My requests" });
      await history.getByText("The issue has been indexed.").waitFor();
      await history
        .locator("[aria-current=true]")
        .and(notices.locator(":focus"))
        .waitFor();
      assert.equal(notifications.length, 0);
      assert.ok(!hits.some(({ path }) => path.endsWith("/snooze")));
      await notices.keyboard.press("Escape");
      await notices.getByRole("button", { name: "New request" }).click();
      const desktopHub = notices.getByRole("dialog", { name: "New request" });
      await desktopHub
        .getByRole("button", { name: "Missing data source report" })
        .waitFor();
      const columns = await desktopHub
        .getByRole("region")
        .evaluateAll((groups) => {
          const [quotas, access] = groups.map((group) =>
            group.getBoundingClientRect()
          );
          return {
            gap: access.left - quotas.right,
            offset: access.top - quotas.top,
          };
        });
      assert.ok(
        columns.gap > 0 && Math.abs(columns.offset) < 1,
        JSON.stringify(columns)
      );
      if (process.env.ACCOUNT_REQUESTS_SCREENSHOTS) {
        await notices.screenshot({
          animations: "disabled",
          path:
            process.env.ACCOUNT_REQUESTS_SCREENSHOTS +
            "/request-hub-desktop.png",
        });
      }
      // Wait for the nested dialog to own keyboard focus before dismissing it.
      await desktopHub.locator(":focus").waitFor();
      await notices.keyboard.press("Escape");
      await desktopHub.waitFor({ state: "hidden" });
      await notices.getByRole("tab", { name: "Privacy" }).click();
      await notices.getByText("new@aptiv.com", { exact: true }).waitFor();
      if (process.env.ACCOUNT_REQUESTS_SCREENSHOTS) {
        await notices.screenshot({
          animations: "disabled",
          path:
            process.env.ACCOUNT_REQUESTS_SCREENSHOTS +
            "/account-privacy-desktop.png",
        });
      }
      const composer = await open("user", 375, false, "?model=1");
      await composer.getByRole("button", { name: /^Model:/ }).click();
      await composer.getByRole("option", { name: /Expires/ }).waitFor();
      assert.ok(
        !hits.some(
          ({ path, query }) =>
            path.endsWith("/account-request-targets") &&
            query.get("type") === "model_access"
        )
      );
      await composer
        .getByRole("button", { name: "Request another model" })
        .click();
      await composer
        .getByRole("combobox", { name: "Model", exact: true })
        .click();
      await composer.getByRole("option", { name: /Another model/ }).click();
      await composer
        .getByLabel("Reason", { exact: true })
        .fill("Use the multimodal workflow");
      await composer.getByRole("button", { name: "Submit request" }).click();
      await composer.getByText("Request sent to the admins.").waitFor();
      assert.deepEqual(requests.at(-1).payload, {
        type: "model_access",
        provider: "openai",
        model: "test/another",
        reason: "Use the multimodal workflow",
      });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
);
