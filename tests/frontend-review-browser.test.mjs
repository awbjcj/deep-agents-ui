import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { compileBrowserStyles, loadPlaywright } from "./browser-fixtures.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

test(
  "settings preserve edits, failed autosaves stop, and task/motion states remain accurate",
  { skip: process.env.FRONTEND_REVIEW_BROWSER_TEST !== "1" },
  async () => {
    const { build } = await import("esbuild");
    const { chromium } = await loadPlaywright(
      process.env.CHAT_PLAYWRIGHT_MODULE
    );

    const css = await compileBrowserStyles();
    const bundle = await build({
      absWorkingDir: ROOT,
      stdin: {
        contents: `
          import React from "react";
          import { createRoot } from "react-dom/client";
          import { ModelSidebar } from "./src/app/components/ModelSidebar";
          import { ConnectivitySidebar } from "./src/app/components/ConnectivitySidebar";
          import { ChatInterface } from "./src/app/components/ChatInterface";
          import { PointerInput } from "./src/app/components/PointerInput";
          import { Button } from "./src/components/ui/button";
          import { Switch } from "./src/components/ui/switch";
          import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from "./src/components/ui/dialog";
          import { Tooltip, TooltipTrigger, TooltipContent } from "./src/components/ui/tooltip";
          import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./src/components/ui/select";
          function MotionFixture() {
            return <div style={{padding: 40}}>
              <PointerInput />
              <Button>Press feedback</Button>
              <Switch aria-label="Test switch" />
              <Dialog><DialogTrigger>Open dialog</DialogTrigger><DialogContent><DialogTitle>Motion review</DialogTitle><DialogDescription>Review dialog motion</DialogDescription></DialogContent></Dialog>
              <Tooltip><TooltipTrigger>Tooltip target</TooltipTrigger><TooltipContent side="bottom" align="start">Tooltip details</TooltipContent></Tooltip>
              <Select><SelectTrigger aria-label="Choose option"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent><SelectItem value="one">One</SelectItem></SelectContent></Select>
            </div>;
          }
          const view = new URLSearchParams(location.search).get("view");
          createRoot(document.getElementById("root")).render(<React.StrictMode>{
            view === "model" ? <ModelSidebar /> : view === "connectivity" ? <ConnectivitySidebar /> : view === "chat" ? <ChatInterface assistant={null} /> : <MotionFixture />
          }</React.StrictMode>);
        `,
        loader: "tsx",
        resolveDir: ROOT,
      },
      plugins: [
        {
          name: "isolated-services",
          setup(build) {
            build.onLoad({ filter: /[\\/]lib[\\/]auth\.ts$/ }, () => ({
              contents: `
              const params = new URLSearchParams(location.search);
              const effective = {provider: "test", model: "example", effort: params.get("effort") || "low", thinking: false, max_tokens: Number(params.get("cap") ?? 4096)};
              export const apiGetUserModel = async () => ({effective, preset: null, custom_presets: []});
              const linked = new URLSearchParams(location.search).has("linked");
              const entry = {...effective, supports_effort: true, efforts: ${JSON.stringify(EFFORTS)}, supports_thinking: true, thinking_required: false, disabled_thinking_efforts: ["none", "minimal", "low", "medium", "high"]};
              if (params.has("limit")) entry.max_output_tokens = Number(params.get("limit"));
              if (params.has("bounded")) entry.supports_unlimited_output = false;
              const defaults = [{effort: "low", thinking: false, max_tokens: 8192}, {effort: "low", thinking: true, max_tokens: 12288}, {effort: "xhigh", thinking: true, max_tokens: 40960}];
              export const apiGetAllowedModels = async () => ({models: linked ? [{...entry, control_defaults: defaults}, {...entry, model: "alternative", recommended_effort: "medium", recommended_thinking: true, recommended_max_tokens: 16384, control_defaults: [{effort: "medium", thinking: true, max_tokens: 16384}]}] : [entry]});
              window.modelSaves = [];
              // Mirrors src/lib/auth.ts: a successful save is broadcast so other model surfaces follow.
              export const MODEL_SELECTION_CHANGED_EVENT = "vsda-model-selection-changed";
              export const apiSetUserModel = async (payload) => {
                window.modelSaves.push(payload);
                if (!window.modelSaveSucceeds) throw new Error("Save unavailable");
                const selection = {effective: {...effective, ...payload}, preset: null};
                window.dispatchEvent(new CustomEvent(MODEL_SELECTION_CHANGED_EVENT, {detail: selection}));
                return selection;
              };
              let connectivity = {run_mode: "gateway", proxy_url: "https://saved.example", default_run_mode: "gateway", run_mode_source: "user", proxy_url_source: "user"};
              export const apiGetUserConnectivity = async () => connectivity;
              window.connectivitySaves = [];
              export const apiSetUserConnectivity = (payload) => {
                window.connectivitySaves.push(payload);
                return new Promise((resolve, reject) => {
                  window.rejectConnectivity = () => reject(new Error("Save unavailable"));
                  window.resolveConnectivity = () => { connectivity = {...connectivity, ...payload}; resolve(connectivity); };
                });
              };
              export const apiGetImageFetching = async () => ({enabled: false, effective: false, sources: null});
              export const apiSetImageFetching = apiGetImageFetching;
              export const apiFetch = async () => new Response(JSON.stringify([]), {headers: {"Content-Type": "application/json"}});
              export const extractErrorMessage = (detail, fallback) => typeof detail === "string" ? detail : fallback;
              export const getAuthUser = () => null;
            `,
              loader: "ts",
            }));
            build.onLoad({ filter: /[\\/]ConnectivityProvider\.tsx$/ }, () => ({
              contents:
                "const setRunModeLocal = () => {}; export const useConnectivity = () => ({setRunModeLocal});",
              loader: "ts",
            }));
            build.onLoad({ filter: /[\\/]useTokenUsage\.ts$/ }, () => ({
              contents: "export const useTokenUsage = () => null;",
              loader: "ts",
            }));
            build.onLoad({ filter: /[\\/]AuthProvider\.tsx$/ }, () => ({
              contents:
                'export const useAuth = () => ({user: {username: "fixture"}});',
              loader: "ts",
            }));
            build.onLoad(
              {
                filter:
                  /[\\/](ChatComposer|ChatMessage|NotificationBanner|TasksFilesSidebar)\.tsx$/,
              },
              ({ path }) => ({
                contents: `export const ${
                  path.split(/[\\/]/).pop().replace(".tsx", "") ===
                  "TasksFilesSidebar"
                    ? "FilesPopover"
                    : path.split(/[\\/]/).pop().replace(".tsx", "")
                } = () => null;`,
                loader: "tsx",
              })
            );
            build.onLoad({ filter: /[\\/]PendingToolApproval\.tsx$/ }, () => ({
              contents: "export const PendingToolApprovals = () => null;",
              loader: "tsx",
            }));
            build.onLoad({ filter: /[\\/]ChatProvider\.tsx$/ }, () => ({
              contents: `
              import React from "react";
              export function useChatContext() {
                const [status, setStatus] = React.useState("in_progress");
                React.useEffect(() => { window.completeTask = () => setStatus("completed"); }, []);
                return {threadId: "test", todos: [{id: "one", content: "Still working", status}], files: {}, processedMessages: [], ui: [], isLoading: false, isThreadLoading: false};
              }
            `,
              loader: "tsx",
            }));
          },
        },
      ],
      bundle: true,
      write: false,
      format: "esm",
      define: { "process.env.NODE_ENV": '"development"' },
    });
    const server = createServer((request, response) => {
      if (request.url === "/app.js") {
        response.setHeader("Content-Type", "application/javascript");
        response.end(bundle.outputFiles[0].text);
      } else if (request.url === "/style.css") {
        response.setHeader("Content-Type", "text/css");
        response.end(css.css);
      } else {
        response.setHeader("Content-Type", "text/html");
        response.end(
          '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><main id="root" style="position:relative;height:100dvh;display:flex;flex-direction:column"></main><script type="module" src="/app.js"></script></body></html>'
        );
      }
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const browser = await chromium.launch({ headless: true });
    const url = `http://127.0.0.1:${server.address().port}`;
    const evidence = process.env.FRONTEND_REVIEW_EVIDENCE;
    if (evidence) await mkdir(evidence, { recursive: true });
    try {
      const page = await browser.newPage({
        viewport: { width: 420, height: 900 },
      });
      const effort = page.getByRole("slider", { name: "Reasoning effort" });
      const chooseEffort = async (name) => {
        await effort.fill(String(EFFORTS.indexOf(name)));
      };
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${url}?view=model&cap=24000&limit=8200`);
      await page.getByRole("button", { name: "Manage presets" }).click();
      const preset = page.getByRole("dialog", { name: "Manage model presets" });
      const savePreset = preset.getByRole("button", {
        name: "Save current as Economy",
      });
      await preset.getByText(/8,200 output tokens/).waitFor();
      await savePreset.click();
      assert.equal(
        await page.evaluate(() => window.modelSaves[0]?.max_tokens),
        8200,
        "the preset stores the cap shown in the confirmation dialog"
      );
      await page.goto(`${url}?view=model&bounded&cap=0&limit=3333`);
      await page.getByText(/requires an output cap/).waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: "Manage presets" }).click();
      assert.equal(await savePreset.isDisabled(), true);
      await page.keyboard.press("Escape");
      assert.equal(await page.evaluate(() => window.modelSaves.length), 0);
      await page.getByRole("button", { name: "Use 3,333 tokens" }).click();
      await page.waitForFunction(() => window.modelSaves.length === 1);
      const boundedSave = await page.evaluate(() => window.modelSaves[0]);
      assert.equal(boundedSave.max_tokens, 3333);
      assert.equal(boundedSave.effort, "low");
      assert.equal(boundedSave.thinking, false);
      await page.goto(`${url}?view=model&effort=retired`);
      await page
        .getByText(/saved reasoning settings are unavailable/)
        .waitFor();
      await page.getByRole("button", { name: "Manage presets" }).click();
      assert.equal(await savePreset.isDisabled(), true);
      await page.keyboard.press("Escape");
      assert.equal(
        await page
          .getByRole("button", { name: "Increase output cap" })
          .isDisabled(),
        true
      );
      assert.equal(await page.evaluate(() => window.modelSaves.length), 0);
      await page.getByRole("button", { name: "Use Medium effort" }).click();
      await page.waitForFunction(() => window.modelSaves.length === 1);
      assert.equal(
        await page.evaluate(() => window.modelSaves[0].effort),
        "medium"
      );
      await page.goto(`${url}?view=model&linked=1`);
      const linkedSlider = page.getByRole("slider", { name: "Output cap" });
      await linkedSlider.waitFor();
      await page.evaluate(() => {
        window.modelSaveSucceeds = true;
      });
      await chooseEffort("xhigh");
      assert.equal(await effort.getAttribute("aria-valuetext"), "Extra high");
      const linkedThinking = page.getByRole("switch", {
        name: "Adaptive thinking",
      });
      assert.equal(await linkedThinking.getAttribute("aria-checked"), "true");
      assert.equal(
        await linkedSlider.getAttribute("aria-valuetext"),
        "40,960 tokens"
      );
      await page.waitForFunction(() => window.modelSaves.length === 1);
      assert.deepEqual(await page.evaluate(() => window.modelSaves[0]), {
        provider: "test",
        model: "example",
        effort: "xhigh",
        thinking: true,
        max_tokens: 40960,
        task_budget: null,
      });
      await chooseEffort("low");
      assert.equal(
        await linkedSlider.getAttribute("aria-valuetext"),
        "12,288 tokens"
      );
      await page.waitForFunction(() => window.modelSaves.length === 2);
      await linkedThinking.click();
      assert.equal(await linkedThinking.getAttribute("aria-checked"), "false");
      assert.equal(
        await linkedSlider.getAttribute("aria-valuetext"),
        "8,192 tokens"
      );
      await page.waitForFunction(() => window.modelSaves.length === 3);
      assert.deepEqual(await page.evaluate(() => window.modelSaves[2]), {
        provider: "test",
        model: "example",
        effort: "low",
        thinking: false,
        max_tokens: 8192,
        task_budget: null,
      });
      await page.getByRole("combobox", { name: "Model" }).click();
      // Options show product names (src/lib/model-names.ts), not raw IDs.
      await page.getByRole("option", { name: "Alternative" }).click();
      assert.equal(await linkedThinking.getAttribute("aria-checked"), "true");
      assert.equal(
        await linkedSlider.getAttribute("aria-valuetext"),
        "16,384 tokens"
      );
      await page.waitForFunction(() => window.modelSaves.length === 4);
      assert.deepEqual(await page.evaluate(() => window.modelSaves[3]), {
        provider: "test",
        model: "alternative",
        effort: "medium",
        thinking: true,
        max_tokens: 16384,
        task_budget: null,
      });
      await page.goto(`${url}?view=model`);
      const slider = page.getByRole("slider", { name: "Output cap" });
      await slider.waitFor();
      const steps = page.getByRole("spinbutton", {
        name: "Maximum agent steps",
      });
      await steps.fill("10001");
      assert.equal(await steps.getAttribute("aria-invalid"), "true");
      assert.equal(
        await page.getByRole("button", { name: "Save limit" }).isDisabled(),
        true
      );
      await steps.fill("1500");
      await page.getByRole("button", { name: "Save limit" }).click();
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("vsda:run-limit:fixture")
        ),
        "1500"
      );
      await page.waitForTimeout(1000);
      assert.equal(
        await page.evaluate(() => window.modelSaves.length),
        0,
        "Loading settings must not round or save a cap"
      );
      await slider.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => window.modelSaves.length === 1);
      assert.equal(
        await page.evaluate(() => window.modelSaves[0].max_tokens),
        8192,
        "Keyboard movement chooses the next common cap"
      );
      assert.equal(await slider.getAttribute("aria-valuetext"), "8,192 tokens");
      await page.waitForTimeout(1900);
      assert.equal(
        await page.evaluate(() => window.modelSaves.length),
        1,
        "A failed autosave must not retry itself"
      );
      await page.getByRole("button", { name: "Save custom settings" }).click();
      await page.waitForFunction(() => window.modelSaves.length === 2);
      await slider.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => window.modelSaves.length === 3);
      if (evidence)
        await page.screenshot({ path: join(evidence, "model-settings.png") });

      await page.goto(`${url}?view=model&cap=12345`);
      await slider.waitFor();
      assert.equal(await steps.inputValue(), "1500");
      await page.waitForTimeout(1000);
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "12,345 tokens"
      );
      assert.equal(await page.evaluate(() => window.modelSaves.length), 0);
      await page.getByRole("button", { name: "Increase output cap" }).click();
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "16,384 tokens"
      );
      await page.getByRole("button", { name: "Decrease output cap" }).click();
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "12,345 tokens",
        "Custom stops stay stable while editing"
      );
      await slider.focus();
      await page.keyboard.press("Home");
      assert.equal(await slider.getAttribute("aria-valuetext"), "512 tokens");
      assert.equal(
        await page
          .getByRole("button", { name: "Decrease output cap" })
          .isDisabled(),
        true
      );
      await page.keyboard.press("End");
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "65,536 tokens"
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Increase output cap" })
          .isDisabled(),
        true
      );
      // Pointer clicks on the native track must also select a discrete stop.
      const track = await slider.boundingBox();
      await page.mouse.click(
        track.x + track.width / 2,
        track.y + track.height / 2
      );
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "12,345 tokens"
      );
      await page.mouse.move(
        track.x + track.width / 2,
        track.y + track.height / 2
      );
      await page.mouse.down();
      await page.mouse.move(
        track.x + track.width * 0.75,
        track.y + track.height / 2,
        { steps: 8 }
      );
      await page.mouse.up();
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "32,768 tokens",
        "Dragging snaps to a common cap"
      );
      await chooseEffort("xhigh");
      const thinking = page.getByRole("switch", { name: "Adaptive thinking" });
      assert.equal(await thinking.getAttribute("aria-checked"), "true");
      assert.equal(await thinking.isDisabled(), true);
      await chooseEffort("low");
      assert.equal(await thinking.isEnabled(), true);

      await page.evaluate(() => {
        window.modelSaveSucceeds = true;
      });
      await slider.focus();
      await page.keyboard.press("Home");
      for (let step = 0; step < 6; step++)
        await page.keyboard.press("ArrowRight");
      await page.waitForFunction(
        () => window.modelSaves.at(-1)?.max_tokens === 16384
      );
      await page.getByRole("button", { name: "Increase output cap" }).waitFor();
      await page.getByRole("button", { name: "Decrease output cap" }).click();
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "12,345 tokens",
        "A successful autosave retains custom slider stops"
      );
      await slider.focus();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await slider.getAttribute("aria-valuetext"),
        "24,576 tokens"
      );

      for (const width of [320, 420]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const theme of ["light", "dark"]) {
          await page.evaluate(
            (theme) =>
              document.documentElement.classList.toggle(
                "dark",
                theme === "dark"
              ),
            theme
          );
          await slider.scrollIntoViewIfNeeded();
          assert.equal(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth
            ),
            true,
            "Settings fit narrow layouts"
          );
          assert.equal(
            await page
              .getByRole("combobox", { name: "Model", exact: true })
              .evaluate(
                (control) => control.getBoundingClientRect().right <= innerWidth
              ),
            true,
            "The settings scroll area must not hide overflow beyond the viewport"
          );
          assert.equal(
            await effort.evaluate(
              (control) => control.scrollWidth <= control.clientWidth
            ),
            true
          );
          if (evidence)
            await page.screenshot({
              path: join(evidence, `model-settings-${width}-${theme}.png`),
            });
        }
      }

      await page.goto(`${url}?view=connectivity`);
      await page.getByRole("radio", { name: /proxy/ }).click();
      const proxy = page.getByLabel("Proxy base URL");
      await proxy.fill("https://draft.example");
      await page.waitForFunction(() => window.connectivitySaves.length === 1);
      await page.evaluate(() => window.resolveConnectivity());
      await page.getByRole("radio", { name: /remote/ }).click();
      await page.waitForFunction(() => window.connectivitySaves.length === 2);
      await page.getByRole("radio", { name: /proxy/ }).click();
      await page.evaluate(() => window.resolveConnectivity());
      await page.waitForFunction(() => window.connectivitySaves.length === 3);
      assert.equal(
        await proxy.inputValue(),
        "https://draft.example",
        "Mode-only responses must preserve the proxy draft"
      );
      assert.equal(
        await page
          .getByRole("radio", { name: /proxy/ })
          .getAttribute("aria-checked"),
        "true",
        "An older save must not replace the latest choice"
      );
      await page.evaluate(() => window.rejectConnectivity());
      await page.waitForTimeout(1100);
      assert.equal(
        await page.evaluate(() => window.connectivitySaves.length),
        3
      );
      await page.getByRole("radio", { name: /remote/ }).click();
      await page.getByRole("radio", { name: /proxy/ }).click();
      await page.waitForFunction(() => window.connectivitySaves.length === 4);
      await page.evaluate(() => window.resolveConnectivity());
      await page.getByRole("button", { name: "Save connection" }).click();
      await page.waitForFunction(() => window.connectivitySaves.length === 5);
      await proxy.fill("https://newer-draft.example");
      await page.evaluate(() => window.resolveConnectivity());
      await page.getByRole("button", { name: "Save connection" }).waitFor();
      assert.equal(await proxy.inputValue(), "https://newer-draft.example");
      if (evidence)
        await page.screenshot({
          path: join(evidence, "connectivity-settings.png"),
        });

      await page.goto(`${url}?view=chat`);
      await page.getByRole("button", { name: /Still working/ }).waitFor();
      assert.equal(await page.getByText("All tasks completed").count(), 0);
      await page.evaluate(() => window.completeTask());
      await page.getByText("All tasks completed").waitFor();

      for (const reducedMotion of ["no-preference", "reduce"]) {
        await page.setViewportSize(
          reducedMotion === "reduce"
            ? { width: 420, height: 900 }
            : { width: 1280, height: 900 }
        );
        await page.emulateMedia({ reducedMotion });
        await page.goto(`${url}?view=motion`);
        await page.evaluate(() => {
          window.dialogTransitions = [];
          document.addEventListener("transitionrun", (event) => {
            if (event.target.dataset.slot === "dialog-content") {
              window.dialogTransitions.push(event.propertyName);
            }
          });
        });
        await page.getByRole("button", { name: "Open dialog" }).click();
        const dialog = page.getByRole("dialog");
        const animated = reducedMotion === "no-preference";
        const styles = await dialog.evaluate((el) => ({
          properties: getComputedStyle(el).transitionProperty,
          duration: getComputedStyle(el).transitionDuration,
          easing: getComputedStyle(el).transitionTimingFunction,
          token: getComputedStyle(document.documentElement)
            .getPropertyValue("--ease-out")
            .trim(),
        }));
        assert.equal(styles.token, "cubic-bezier(0.23, 1, 0.32, 1)");
        if (animated) {
          assert.equal(styles.properties, "opacity, scale");
          assert.equal(styles.duration, "0.2s, 0.2s");
          assert.equal(styles.easing, [styles.token, styles.token].join(", "));
          await page.waitForFunction(() =>
            ["opacity", "scale"].every((property) =>
              window.dialogTransitions.includes(property)
            )
          );
        } else {
          assert.equal(styles.properties, "all");
          assert.equal(styles.duration, "0s");
        }
        if (evidence)
          await page.screenshot({
            path: join(evidence, `dialog-${reducedMotion}.png`),
          });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        const dialogTrigger = page.getByRole("button", { name: "Open dialog" });
        // Radix restores focus after the portal unmounts, on the next task.
        await dialogTrigger
          .and(page.locator(":focus"))
          .waitFor({ timeout: 2000 });
        assert.equal(
          await dialogTrigger.evaluate((el) => el.matches(":focus")),
          true
        );
        await dialogTrigger.press("Enter");
        await dialog.waitFor();
        assert.equal(
          await dialog.evaluate((el) => getComputedStyle(el).scale),
          "none"
        );
        assert.equal(
          await dialog.evaluate(
            (el) => getComputedStyle(el).transitionProperty
          ),
          "all"
        );
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });

        const pressButton = page.getByRole("button", {
          name: "Press feedback",
        });
        await pressButton.hover();
        await page.mouse.down();
        try {
          if (animated) {
            assert.match(
              await pressButton.evaluate(
                (el) => getComputedStyle(el).transitionProperty
              ),
              /\bscale\b/
            );
            await page.waitForFunction(
              () =>
                getComputedStyle(document.querySelector('[data-slot="button"]'))
                  .scale === "0.97"
            );
          } else {
            assert.equal(
              await pressButton.evaluate((el) => getComputedStyle(el).scale),
              "none"
            );
          }
        } finally {
          await page.mouse.up();
        }

        const testSwitch = page.getByRole("switch", { name: "Test switch" });
        const thumb = testSwitch.locator('[data-slot="switch-thumb"]');
        await testSwitch.click();
        assert.equal(
          await thumb.evaluate((el) => getComputedStyle(el).transitionProperty),
          animated ? "translate" : "all"
        );
        await testSwitch.press("Space");
        assert.equal(
          await thumb.evaluate((el) => getComputedStyle(el).transitionProperty),
          "none"
        );
        await page.getByRole("button", { name: "Tooltip target" }).hover();
        const tooltip = page.locator('[data-slot="tooltip-content"]');
        await tooltip.waitFor();
        const origin = await tooltip.evaluate((el) => {
          const actual = getComputedStyle(el).transformOrigin;
          el.style.transformOrigin =
            "var(--radix-tooltip-content-transform-origin)";
          const expected = getComputedStyle(el).transformOrigin;
          el.style.removeProperty("transform-origin");
          return { actual, expected };
        });
        assert.equal(
          origin.actual,
          origin.expected,
          "Tooltip keeps its trigger origin"
        );
        if (reducedMotion === "reduce")
          assert.equal(
            await tooltip.evaluate((el) => getComputedStyle(el).animationName),
            "none"
          );
        await page.keyboard.press("Escape");
        await tooltip.waitFor({ state: "hidden" });
        await page.getByRole("combobox").click();
        const optionList = page.getByRole("listbox");
        await optionList.waitFor();
        if (reducedMotion === "reduce")
          assert.equal(
            await optionList.evaluate(
              (el) => getComputedStyle(el).animationName
            ),
            "none"
          );
        await page.getByRole("option", { name: "One" }).click();
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((done) => server.close(done));
    }
  }
);
