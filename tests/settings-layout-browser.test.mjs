import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  authenticatedPage,
  staticServer,
} from "./tool-permissions-browser-fixture.mjs";
import {
  clippedSettingsTabs,
  compileBrowserStyles,
  loadPlaywright,
} from "./browser-fixtures.mjs";
import { settingsReviewFixture } from "./settings-review-fixture.mjs";

test(
  "saved setting revisions restore form focus without focusing background updates",
  { skip: process.env.SETTINGS_LAYOUT_BROWSER_TEST !== "1", timeout: 30_000 },
  async () => {
    const { build } = await import("esbuild");
    const { chromium } = await loadPlaywright();
    const browser = await chromium.launch({
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    try {
      const { outputFiles } = await build({
        absWorkingDir: join(import.meta.dirname, ".."),
        stdin: {
          resolveDir: join(import.meta.dirname, ".."),
          loader: "tsx",
          contents: `
            import React, { useState } from 'react';
            import { createRoot } from 'react-dom/client';
            import { SavedSetting } from './src/app/components/settings/SavedSetting';
            function App() {
              const [revision, setRevision] = useState(0);
              const [saved, setSaved] = useState(true);
              const [busy, setBusy] = useState(false);
              window.refreshSetting = () => setRevision(value => value + 1);
              window.resetSetting = () => setSaved(false);
              return <main className="max-w-md space-y-4 p-4">
                <button>Other settings</button>
                <output aria-label="Revision">{revision}</output>
                <SavedSetting title="Expired credential" status="Verified" expiresAt="2026-11-01T11:59:00Z">
                  <p>Credential details</p>
                </SavedSetting>
                <SavedSetting title="Expiring credential" status="Verified" expiresAt="2026-11-01T12:00:05Z">
                  <p>Credential details</p>
                </SavedSetting>
                <SavedSetting title="Review credential" status={saved ? 'Saved' : undefined} revision={revision}>
                  <fieldset disabled={busy} className="space-y-3">
                    <label>Replacement<input aria-label="Replacement" /></label>
                    <button onClick={() => {
                      setBusy(true);
                      window.finishSave = () => {
                        setBusy(false);
                        setSaved(true);
                        setRevision(value => value + 1);
                      };
                    }}>Save credential</button>
                  </fieldset>
                </SavedSetting>
              </main>;
            }
            createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
          `,
        },
        bundle: true,
        write: false,
        format: "esm",
      });
      const { css } = await compileBrowserStyles({ omitFontFaces: true });
      const page = await browser.newPage({
        viewport: { width: 390, height: 700 },
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
      await page.clock.pauseAt(new Date("2026-11-01T12:00:01Z"));
      await page.setContent('<div id="root"></div>');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: outputFiles[0].text, type: "module" });
      const summary = page.getByRole("button", {
        name: "Review credential Saved",
      });
      await summary.waitFor();
      await page
        .getByRole("button", { name: "Expired credential Expired" })
        .waitFor();
      await page
        .getByRole("button", { name: "Expiring credential Verified" })
        .waitFor();
      await page.clock.runFor(4_001);
      await page
        .getByRole("button", { name: "Expiring credential Expired" })
        .waitFor();
      await page.evaluate(() => window.refreshSetting());
      await page
        .getByRole("status", { name: "Revision" })
        .filter({ hasText: "1" })
        .waitFor();
      assert.equal(
        await page.evaluate(() => document.activeElement === document.body),
        true
      );

      const outside = page.getByRole("button", { name: "Other settings" });
      await outside.focus();
      await page.evaluate(() => window.refreshSetting());
      await page
        .getByRole("status", { name: "Revision" })
        .filter({ hasText: "2" })
        .waitFor();
      assert.equal(
        await outside.evaluate((node) => node === document.activeElement),
        true
      );

      for (const firstSave of [false, true]) {
        if (firstSave) await page.evaluate(() => window.resetSetting());
        else await summary.click();
        await page
          .getByRole("textbox", { name: "Replacement" })
          .fill("replacement");
        await page
          .getByRole("button", { name: "Save credential", exact: true })
          .click();
        await page.evaluate(() => window.finishSave());
        await summary
          .and(page.locator('[aria-expanded="false"]:focus'))
          .waitFor();
      }
      assert.deepEqual(errors, []);
      if (process.env.SETTINGS_LAYOUT_EVIDENCE) {
        await mkdir(process.env.SETTINGS_LAYOUT_EVIDENCE, { recursive: true });
        await page.screenshot({
          path: join(
            process.env.SETTINGS_LAYOUT_EVIDENCE,
            "saved-setting-focus.png"
          ),
        });
      }
    } finally {
      await browser.close();
    }
  }
);

test(
  "settings protect drafts and keep navigation, account actions, and forms usable",
  {
    skip: process.env.SETTINGS_LAYOUT_BROWSER_TEST !== "1",
    timeout: 240000,
  },
  async (t) => {
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHAT_CHROMIUM_PATH,
    });
    const server = await staticServer();
    t.after(() => browser.close());
    t.after(() => server.close());
    const evidence = process.env.SETTINGS_LAYOUT_EVIDENCE;
    const captures = [];
    if (evidence) await mkdir(evidence, { recursive: true });
    const capture = async (page, name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        ),
        `${name}: no document overflow`
      );
      if (
        evidence &&
        /^(tokens-dirty|account-password|chat-(320|1440)|right-panel-(tokens|connections)-(390|1440)|admin-panel-(models|memories)-390|.*expanded|tasks-390|login-320|forgot-password-320)/.test(
          name
        )
      )
        await page.screenshot({
          path: join(evidence, `${name}.png`),
          animations: "disabled",
        });
      captures.push(name);
    };

    await t.test(
      "unsaved credentials and admin edits survive cancelled navigation; saves send only edited tokens",
      async () => {
        const policy = settingsReviewFixture();
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          policy,
          "admin"
        );
        try {
          await page
            .getByRole("button", { name: "Workspace", exact: true })
            .click();
          const workspace = page.locator("#right-panel");
          await workspace
            .getByRole("tab", { name: "Tokens", exact: true })
            .click();
          await workspace
            .getByRole("button", {
              name: "Graph API Token Unverified",
              exact: true,
            })
            .click();
          const token = workspace.getByLabel("Graph API Token", {
            exact: true,
          });
          await token.fill("fixture-secret-never-persist");
          for (const action of [
            () =>
              workspace
                .getByRole("tab", { name: "Tools", exact: true })
                .click(),
            () =>
              workspace
                .getByRole("button", { name: "Close workspace panel" })
                .click(),
            () =>
              page
                .getByRole("button", { name: "Admin console", exact: true })
                .click(),
            () =>
              page
                .getByRole("button", { name: "Scheduled tasks", exact: true })
                .click(),
          ]) {
            let guarded = false;
            page.once("dialog", async (dialog) => {
              guarded = true;
              await dialog.dismiss();
            });
            await action();
            assert.ok(
              guarded,
              "leaving a dirty form asks before discarding it"
            );
            assert.equal(
              await token.inputValue(),
              "fixture-secret-never-persist"
            );
          }
          assert.equal(
            await page.evaluate(() =>
              Object.values(localStorage).some((value) =>
                value.includes("fixture-secret-never-persist")
              )
            ),
            false
          );
          await page.setViewportSize({ width: 320, height: 450 });
          const viewport = workspace
            .locator('[data-slot="scroll-area-viewport"]')
            .first();
          await page.waitForFunction(() => {
            const body = document.querySelector(
              '#right-panel [data-slot="scroll-area-viewport"]'
            );
            return body?.clientHeight >= 100;
          });
          await viewport.evaluate((node) => {
            node.scrollTop = node.scrollHeight;
          });
          assert.ok(
            await viewport.evaluate((node) => {
              const box = node.getBoundingClientRect();
              return (
                node.scrollTop > 0 &&
                node.contains(
                  document.elementFromPoint(
                    box.x + box.width / 2,
                    box.bottom - 2
                  )
                )
              );
            }),
            "the bottom of the scrolled token form accepts pointer input"
          );
          const save = workspace.getByRole("button", {
            name: "Save tokens",
            exact: true,
          });
          const bounds = await save.boundingBox();
          assert.ok(
            bounds.y >= 0 &&
              bounds.y + bounds.height <= 450 &&
              bounds.height >= 44,
            "token save stays in the viewport"
          );
          await capture(page, "tokens-dirty-320-light");
          await save.click();
          await page.getByText("Tokens saved", { exact: true }).waitFor();
          assert.deepEqual(
            policy.writes.find((write) => write.path === "/api/user/tokens")
              .payload,
            { graph_api_token: "fixture-secret-never-persist" }
          );
          await workspace
            .getByRole("tab", { name: "Tools", exact: true })
            .click();
          await page
            .getByRole("button", { name: "Admin console", exact: true })
            .click();
          const admin = page.locator("#admin-panel");
          await admin.getByRole("tab", { name: "Models", exact: true }).click();
          const allowlist = admin.getByRole("textbox", {
            name: "user",
            exact: true,
          });
          await allowlist.fill("openai:review-model");
          page.once("dialog", (dialog) => dialog.dismiss());
          await admin.getByRole("tab", { name: "People", exact: true }).click();
          assert.equal(await allowlist.inputValue(), "openai:review-model");
          page.once("dialog", (dialog) => dialog.dismiss());
          await page
            .getByRole("button", { name: "Workspace", exact: true })
            .click();
          assert.equal(await allowlist.inputValue(), "openai:review-model");
          await allowlist.fill("invalid-model-entry");
          assert.equal(await allowlist.getAttribute("aria-invalid"), "true");
          assert.ok(
            await admin
              .getByRole("button", { name: "Save tier allowlists" })
              .isDisabled()
          );
          await allowlist.fill("openai:review-model");
          await admin
            .getByRole("button", { name: "Save tier allowlists" })
            .click();
          await page
            .getByText("Tier allowlists saved", { exact: true })
            .waitFor();
          await admin.getByRole("tab", { name: "People", exact: true }).click();
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "account menu aligns identity and adapts actions while keeping keyboard access",
      async () => {
        const policy = settingsReviewFixture();
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          policy,
          "user"
        );
        try {
          const trigger = page.getByRole("button", {
            name: /Account menu for/,
          });
          for (const width of [1440, 1024, 768]) {
            await page.setViewportSize({ width, height: 844 });
            await trigger.press("ArrowDown");
            const menu = page.getByRole("menu");
            const signOut = menu.getByRole("menuitem", { name: "Sign out" });
            await signOut.waitFor();
            const account = menu.getByRole("menuitem", {
              name: "Account settings",
            });
            assert.equal(await menu.getByRole("menuitem").count(), 2);
            assert.ok(
              await account.evaluate((node) => node === document.activeElement)
            );
            const accountBox = await account.boundingBox();
            const signOutBox = await signOut.boundingBox();
            assert.equal(accountBox.x, signOutBox.x);
            assert.equal(accountBox.width, signOutBox.width);
            assert.ok(accountBox.y + accountBox.height <= signOutBox.y);
            await page.keyboard.press("ArrowDown");
            assert.ok(
              await signOut.evaluate((node) => node === document.activeElement)
            );
            const [nameBox, badgeBox] = await Promise.all([
              menu.getByText("user-fixture", { exact: true }).boundingBox(),
              menu.getByText("user", { exact: true }).boundingBox(),
            ]);
            assert.ok(badgeBox.x > nameBox.x);
            assert.ok(
              Math.abs(
                nameBox.y +
                  nameBox.height / 2 -
                  badgeBox.y -
                  badgeBox.height / 2
              ) <= 1
            );
            await page.keyboard.press("Escape");
          }
          await page.setViewportSize({ width: 320, height: 844 });
          await trigger.focus();
          await page.keyboard.press("ArrowDown");
          const settings = page.getByRole("menuitem", {
            name: "Account settings",
          });
          await settings.waitFor();
          assert.ok(
            await settings.evaluate((node) => node === document.activeElement)
          );
          await page.keyboard.press("ArrowDown");
          const theme = page.getByRole("menuitem", {
            name: "Switch to dark theme",
          });
          assert.ok(
            await theme.evaluate((node) => node === document.activeElement)
          );
          await page.keyboard.press("Enter");
          assert.ok(
            await page
              .locator("html")
              .evaluate((node) => node.classList.contains("dark"))
          );
          await trigger.click();
          await page.keyboard.press("End");
          assert.ok(
            await page
              .getByRole("menuitem", { name: "Sign out" })
              .evaluate((node) => node === document.activeElement)
          );
          await page.keyboard.press("Escape");
          assert.ok(
            await trigger.evaluate((node) => node === document.activeElement)
          );
          await trigger.click();
          await settings.click();
          const dialog = page.getByRole("dialog", {
            name: "Account",
            exact: true,
          });
          const username = dialog.getByLabel("New username", { exact: true });
          await username.fill("review-user");
          await username.press("Enter");
          await page.getByText("Username updated", { exact: true }).waitFor();
          await dialog
            .getByRole("tab", { name: "Password", exact: true })
            .click();
          await dialog
            .getByLabel("Current password", { exact: true })
            .fill("current-test-password");
          const password = dialog.getByLabel("New password", { exact: true });
          await password.fill("short");
          assert.equal(await password.getAttribute("aria-invalid"), "true");
          assert.equal(
            await password.getAttribute("aria-describedby"),
            "new-password-error"
          );
          await password.fill("new-test-password");
          const confirmation = dialog.getByLabel("Confirm new password", {
            exact: true,
          });
          await confirmation.fill("different-test-password");
          assert.equal(await confirmation.getAttribute("aria-invalid"), "true");
          await confirmation.fill("new-test-password");
          policy.failProfile = true;
          await confirmation.press("Enter");
          await dialog
            .getByRole("alert")
            .filter({ hasText: "Current password is incorrect." })
            .waitFor();
          assert.equal(await password.inputValue(), "new-test-password");
          await capture(page, "account-password-error-390-dark");
          policy.failProfile = false;
          await confirmation.press("Enter");
          await page.getByText("Password updated", { exact: true }).waitFor();
          assert.equal(await password.inputValue(), "");
          await dialog
            .getByRole("button", { name: "Close", exact: true })
            .click();
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "radio groups and memory forms expose keyboard selection and associated labels",
      async () => {
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          settingsReviewFixture(),
          "admin"
        );
        try {
          await page
            .getByRole("button", { name: "Workspace", exact: true })
            .click();
          const workspace = page.locator("#right-panel");
          await workspace
            .getByRole("tab", { name: "Models", exact: true })
            .click();
          const presets = workspace.getByRole("radiogroup", {
            name: "Model preset",
          });
          await presets
            .getByRole("radio", { name: "Balanced", exact: true })
            .focus();
          await page.keyboard.press("ArrowRight");
          await page.waitForFunction(() =>
            document
              .querySelector('[role="radio"][aria-checked="true"]')
              ?.textContent.includes("Deep Work")
          );
          assert.equal(await presets.locator('[tabindex="0"]').count(), 1);
          await page
            .getByRole("button", { name: "Admin console", exact: true })
            .click();
          const admin = page.locator("#admin-panel");
          await admin.getByRole("tab", { name: "Tools", exact: true }).click();
          const tiers = admin.getByRole("radiogroup", {
            name: "Tool permission tier",
          });
          await tiers.getByRole("radio", { name: "user", exact: true }).focus();
          await page.keyboard.press("ArrowRight");
          assert.equal(
            await tiers
              .getByRole("radio", { name: "developer", exact: true })
              .getAttribute("aria-checked"),
            "true"
          );
          assert.equal(await tiers.locator('[tabindex="0"]').count(), 1);
          await admin
            .getByRole("tab", { name: "Memories", exact: true })
            .click();
          await admin
            .getByRole("button", { name: "New scope", exact: true })
            .click();
          for (const name of ["Type", "ID", /Display name/, /Aliases/])
            await admin
              .getByLabel(name, { exact: typeof name === "string" })
              .waitFor();
          await admin
            .getByRole("button", { name: "Cancel", exact: true })
            .click();
          await admin.getByText("Review project", { exact: true }).click();
          await admin
            .getByLabel("New member username", { exact: true })
            .waitFor();
          await admin
            .getByRole("combobox", { name: "Access for review-member" })
            .waitFor();
          await admin
            .getByRole("combobox", { name: "New member access" })
            .waitFor();
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "model presets save the current draft and support keyboard restore",
      async () => {
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          settingsReviewFixture({ modelCount: 2 }),
          "admin"
        );
        try {
          await page.setViewportSize({ width: 375, height: 720 });
          const workspace = page.locator("#right-panel");
          async function openModels() {
            await page
              .getByRole("button", { name: "Workspace", exact: true })
              .click();
            await workspace
              .getByRole("tab", { name: "Models", exact: true })
              .click();
          }
          await openModels();
          const model = workspace.getByRole("combobox", { name: "Model" });
          await model.click();
          await page.getByRole("option", { name: /Review Model 2/ }).click();
          const effort = workspace.getByRole("slider", {
            name: "Reasoning effort",
          });
          await effort.press("End");
          const cap = workspace.getByRole("slider", { name: "Output cap" });
          await cap.press("ArrowRight");
          const manage = workspace.getByRole("button", {
            name: "Manage presets",
          });
          const dialog = page.getByRole("dialog", {
            name: "Manage model presets",
          });
          await manage.press("Enter");
          const current = dialog.getByRole("group", {
            name: "Current settings",
          });
          await current.getByText("Review Model 2", { exact: true }).waitFor();
          await current.getByText(/High effort.*8,192 output tokens/).waitFor();
          const bounds = await dialog.boundingBox();
          assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 375);
          await dialog
            .getByRole("button", { name: "Save current as Economy" })
            .click();
          await dialog.waitFor({ state: "hidden" });
          const economy = workspace.getByRole("radio", {
            name: "Economy",
            exact: true,
          });
          await economy
            .and(workspace.locator('[aria-checked="true"]'))
            .waitFor();

          await page.reload();
          await openModels();
          await economy
            .and(workspace.locator('[aria-checked="true"]'))
            .waitFor();
          await model.getByText("Review Model 2").waitFor();
          assert.equal(await effort.getAttribute("aria-valuetext"), "High");
          assert.equal(
            await cap.getAttribute("aria-valuetext"),
            "8,192 tokens"
          );

          await page.emulateMedia({ reducedMotion: "reduce" });
          await manage.press("Enter");
          const restore = dialog.getByRole("button", {
            name: "Reset Economy to default",
          });
          const save = dialog.getByRole("button", {
            name: "Save current as Economy",
          });
          const [restoreBox, saveBox] = await Promise.all([
            restore.boundingBox(),
            save.boundingBox(),
          ]);
          assert.ok(
            restoreBox && saveBox && Math.abs(restoreBox.y - saveBox.y) < 1
          );
          await restore.press("Enter");
          const cancel = dialog.getByRole("button", {
            name: "Cancel",
            exact: true,
          });
          await cancel.and(dialog.locator(":focus")).waitFor();
          await page.keyboard.press("Enter");
          await restore.and(dialog.locator(":focus")).waitFor();
          await page.keyboard.press("Enter");
          await page.keyboard.press("Tab");
          assert.equal(
            await dialog
              .getByRole("button", { name: "Restore default", exact: true })
              .evaluate((button) => button === document.activeElement),
            true
          );
          await page.keyboard.press("Enter");
          await dialog.waitFor({ state: "hidden" });
          await manage.and(workspace.locator(":focus")).waitFor();
          await model.getByText("GPT-5").waitFor();
          await page.setViewportSize({ width: 720, height: 375 });
          await page.evaluate(() => {
            localStorage.setItem("vsda_theme", "dark");
          });
          await page.reload();
          await openModels();
          await manage.press("Enter");
          await dialog.waitFor();
          assert.equal(
            await page
              .locator("html")
              .evaluate((html) => html.classList.contains("dark")),
            true
          );
          const landscape = await dialog.boundingBox();
          assert.ok(
            landscape &&
              landscape.y >= 0 &&
              landscape.y + landscape.height <= 375
          );
          assert.equal(await restore.count(), 0);
          await page.keyboard.press("Escape");
          await manage.and(workspace.locator(":focus")).waitFor();
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "failed settings reads offer recovery and never appear as empty configuration",
      async () => {
        const policy = settingsReviewFixture();
        policy.failTokens = true;
        const { page, context, pageErrors } = await authenticatedPage(
          browser,
          server,
          policy,
          "admin"
        );
        try {
          await page
            .getByRole("button", { name: "Workspace", exact: true })
            .click();
          const workspace = page.locator("#right-panel");
          await workspace
            .getByRole("tab", { name: "Tokens", exact: true })
            .click();
          await workspace
            .getByRole("alert")
            .filter({ hasText: "Couldn’t load your token settings" })
            .waitFor();
          assert.equal(await workspace.locator("#graphToken").count(), 0);
          policy.failTokens = false;
          await workspace
            .getByRole("button", { name: "Retry loading tokens" })
            .click();
          await workspace
            .getByRole("button", {
              name: "Graph API Token Unverified",
              exact: true,
            })
            .click();
          await workspace
            .getByLabel("Graph API Token", { exact: true })
            .waitFor();
          policy.failModels = true;
          await workspace
            .getByRole("tab", { name: "Models", exact: true })
            .click();
          await workspace
            .getByRole("alert")
            .filter({ hasText: "Couldn’t load your model settings" })
            .waitFor();
          assert.equal(
            await workspace
              .getByText("No models are available for your account.")
              .count(),
            0
          );
          policy.failModels = false;
          await workspace
            .getByRole("button", { name: "Retry loading settings" })
            .click();
          await workspace
            .getByRole("radiogroup", { name: "Model preset" })
            .waitFor();
          assert.deepEqual(pageErrors, []);
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "chat and settings reflow when text is enlarged to 200 percent",
      async () => {
        const { page, context } = await authenticatedPage(
          browser,
          server,
          settingsReviewFixture(),
          "admin"
        );
        try {
          await page.setViewportSize({ width: 768, height: 1024 });
          await page.evaluate(() => {
            document.documentElement.style.fontSize = `${
              parseFloat(getComputedStyle(document.documentElement).fontSize) *
              2
            }px`;
          });
          await capture(page, "chat-text-200");
          await page
            .getByRole("button", { name: "Workspace", exact: true })
            .click();
          await capture(page, "workspace-text-200");
        } finally {
          await context.close();
        }
      }
    );

    await t.test(
      "all settings, auth and task pages fit both themes and compact, tablet and desktop widths",
      async () => {
        for (const width of [320, 390, 768, 1024, 1280, 1440]) {
          for (const theme of ["light", "dark"]) {
            const { page, context, pageErrors } = await authenticatedPage(
              browser,
              server,
              settingsReviewFixture(),
              "admin"
            );
            try {
              await page.setViewportSize({ width, height: 900 });
              await page.evaluate(
                (theme) => localStorage.setItem("vsda_theme", theme),
                theme
              );
              await page.reload();
              await page
                .getByRole("button", { name: "Workspace", exact: true })
                .waitFor();
              await page
                .getByRole("region", { name: "Conversation", exact: true })
                .waitFor();
              await capture(page, `chat-${width}-${theme}`);
              for (const [button, panelId, sectionLabel, sections] of [
                [
                  "Workspace",
                  "right-panel",
                  "Workspace sections",
                  [
                    "Models",
                    "Usage",
                    "Tools",
                    "Skills",
                    "Tokens",
                    "Bots",
                    "Connections",
                    "Attachments",
                  ],
                ],
                [
                  "Admin console",
                  "admin-panel",
                  "Admin sections",
                  [
                    "People",
                    "Models",
                    "Tools",
                    "Runtime",
                    "Code analysis",
                    "Memories",
                    "Search",
                    "Sources",
                    "Newsletters",
                    "RL Dataset",
                  ],
                ],
              ]) {
                await page
                  .getByRole("button", { name: button, exact: true })
                  .click();
                const panel = page.locator(`#${panelId}`);
                const navigation = panel.getByRole("tablist", {
                  name: sectionLabel,
                  exact: true,
                });
                await navigation.waitFor();
                await page.evaluate(() => document.fonts.ready);
                assert.deepEqual(
                  await navigation.getByRole("tab").allTextContents(),
                  sections
                );
                if (panelId === "admin-panel" && width >= 768) {
                  const rowSizes = await navigation
                    .getByRole("tab")
                    .evaluateAll((tabs) => {
                      const rows = new Map();
                      for (const tab of tabs) {
                        const top = tab.getBoundingClientRect().top;
                        rows.set(top, (rows.get(top) ?? 0) + 1);
                      }
                      return [...rows.values()];
                    });
                  assert.deepEqual(
                    rowSizes,
                    [5, 5],
                    `${width}: admin tab rows`
                  );
                  assert.equal(
                    await navigation
                      .getByRole("tab")
                      .first()
                      .evaluate((tab) => getComputedStyle(tab).flexDirection),
                    "column"
                  );
                }
                for (const tab of await navigation.getByRole("tab").all()) {
                  const box = await tab.boundingBox();
                  assert.ok(
                    box.x >= 0 && box.x + box.width <= width + 1,
                    `${width}: each ${sectionLabel} destination is visible`
                  );
                }
                for (const section of sections) {
                  const tab = navigation.getByRole("tab", {
                    name: section,
                    exact: true,
                  });
                  await tab.click();
                  await panel
                    .getByRole("tabpanel", { name: section, exact: true })
                    .waitFor();
                  assert.deepEqual(
                    await clippedSettingsTabs(navigation),
                    [],
                    `${width} ${theme}: ${sectionLabel} labels fit with ${section} selected`
                  );
                  if (width === 320 && theme === "light") {
                    if (section === "Usage") {
                      await panel
                        .getByRole("meter", {
                          name: "Weekly token budget usage",
                        })
                        .waitFor();
                      await panel
                        .getByRole("button", { name: "Cost", exact: true })
                        .click();
                      await panel
                        .getByRole("meter", {
                          name: "Weekly cost budget usage",
                        })
                        .waitFor();
                    }
                    if (section === "Attachments") {
                      const preference = panel.getByRole("switch", {
                        name: "Include source images",
                      });
                      await preference.click();
                      await page.waitForFunction(
                        () =>
                          document
                            .querySelector("#source-image-attachments:enabled")
                            ?.getAttribute("aria-checked") === "false"
                      );
                    }
                  }
                  await capture(
                    page,
                    `${panelId}-${section.toLowerCase()}-${width}-${theme}`
                  );
                }
                if (width === 1440) {
                  await panel
                    .getByRole("button", { name: /Expand .* panel/ })
                    .click();
                  await page.waitForFunction(
                    (id) =>
                      document
                        .querySelector(`#${id} [role="tablist"]`)
                        ?.getAttribute("aria-orientation") === "vertical",
                    panelId
                  );
                  const active = navigation.getByRole("tab", {
                    selected: true,
                  });
                  assert.deepEqual(await clippedSettingsTabs(navigation), []);
                  await active.focus();
                  await page.keyboard.press("ArrowDown");
                  assert.equal(
                    await active.getAttribute("aria-selected"),
                    "true",
                    "rail uses manual activation"
                  );
                  await capture(page, `${panelId}-expanded-${theme}`);
                  await panel
                    .getByRole("button", { name: /Restore .* panel/ })
                    .click();
                }
                await panel
                  .getByRole("button", { name: /Close .* panel/ })
                  .click();
              }
              await page
                .getByRole("button", { name: "Scheduled tasks", exact: true })
                .click();
              await page
                .getByRole("heading", { name: "Scheduled tasks", exact: true })
                .waitFor();
              await capture(page, `tasks-${width}-${theme}`);
              assert.deepEqual(
                pageErrors,
                [],
                `${width} ${theme}: no page errors`
              );
            } finally {
              await context.close();
            }
            const publicPage = await browser.newPage({
              viewport: { width, height: 900 },
            });
            try {
              await publicPage.addInitScript(
                (theme) => localStorage.setItem("vsda_theme", theme),
                theme
              );
              await publicPage.route(
                "**/api/auth/registration-policy",
                (route) =>
                  route.fulfill({ json: { require_invitation_code: true } })
              );
              for (const [route, title] of [
                ["login", "Sign in"],
                ["forgot-password", "Reset your password"],
              ]) {
                await publicPage.goto(server.baseUrl + route);
                await publicPage
                  .getByRole("heading", { name: title, exact: true })
                  .waitFor();
                await capture(publicPage, `${route}-${width}-${theme}`);
              }
            } finally {
              await publicPage.context().close();
            }
          }
        }
      }
    );
    if (evidence)
      await writeFile(
        join(evidence, "checks.json"),
        JSON.stringify(
          {
            mockApi: true,
            captures,
            widths: [320, 390, 768, 1024, 1280, 1440],
            themes: ["light", "dark"],
          },
          null,
          2
        )
      );
  }
);
