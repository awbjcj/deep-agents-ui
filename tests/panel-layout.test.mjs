import assert from "node:assert/strict";
import test from "node:test";
import { getPanelLayout, PANEL_WIDTHS } from "../src/lib/panel-layout.ts";

test("column budgets remain feasible across desktop sizes and panel combinations", () => {
  for (const width of [1280, 1440, 1920, 3440, 5120]) {
    for (const threadsOpen of [false, true]) {
      for (const openPanel of [null, "workspace", "admin"]) {
        const layout = getPanelLayout({
          width,
          alignedWidth: 690,
          threadsOpen,
          openPanel,
        });
        const pixels = (size) => (size * layout.availableWidth) / 100;
        assert.ok(
          Math.abs(pixels(layout.chat.minSize) - PANEL_WIDTHS.chat.min) < 0.01
        );
        assert.ok(
          pixels(layout.threads.maxSize) <= PANEL_WIDTHS.threads.max + 0.01
        );
        assert.ok(
          pixels(layout.settings.maxSize) <= PANEL_WIDTHS.settings.max + 0.01
        );
        const defaultSidebars =
          (threadsOpen ? layout.threads.defaultSize : 0) +
          (openPanel ? layout.settings.defaultSize : 0);
        assert.ok(defaultSidebars + layout.chat.minSize <= 100.001);
        assert.ok(layout.settings.minSize <= layout.settings.defaultSize);
        assert.ok(layout.settings.defaultSize <= layout.settings.maxSize);
      }
    }
  }
});

test("header alignment yields to readable columns when space is constrained", () => {
  const desktop = getPanelLayout({
    width: 1920,
    alignedWidth: 690,
    threadsOpen: true,
    openPanel: "workspace",
  });
  assert.ok(
    Math.abs(
      (desktop.settings.defaultSize * desktop.availableWidth) / 100 - 690
    ) < 0.01
  );
  const narrow = getPanelLayout({
    width: 1280,
    alignedWidth: 690,
    threadsOpen: true,
    openPanel: "workspace",
  });
  const settingsWidth =
    (narrow.settings.defaultSize * narrow.availableWidth) / 100;
  assert.ok(settingsWidth >= PANEL_WIDTHS.settings.min && settingsWidth < 690);
  const threadWidth =
    (narrow.threads.defaultSize * narrow.availableWidth) / 100;
  assert.ok(Math.abs(threadWidth - 288) < 0.01);
  assert.ok(narrow.availableWidth - threadWidth - settingsWidth >= 512);
});

test("the admin default matches the no-wrap tab budget when columns allow it", () => {
  for (const [width, threadsOpen, expected] of [
    [1280, true, 478],
    [1280, false, PANEL_WIDTHS.settings.adminPreferred],
    [1440, true, PANEL_WIDTHS.settings.adminPreferred],
  ]) {
    const layout = getPanelLayout({
      width,
      alignedWidth: 432,
      threadsOpen,
      openPanel: "admin",
    });
    const settingsWidth =
      (layout.settings.defaultSize * layout.availableWidth) / 100;
    assert.ok(Math.abs(settingsWidth - expected) < 0.01);
  }
});
