import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL(
    "../src/app/components/SourceAttachmentsSidebar.tsx",
    import.meta.url
  ),
  "utf8"
);

test("an unknown source-image preference is visible, retryable, and not editable", () => {
  assert.match(source, /<SettingsLoadError/);
  assert.match(source, /Include source images \(status unavailable\)/);
  assert.match(source, /onRetry=\{\(\) => void mutate\(\)\}/);
  assert.match(source, /disabled=\{Boolean\(\s*error \|\| !data/);
  assert.match(source, /data\?\.enabled \?\? data\?\.effective/);
});
