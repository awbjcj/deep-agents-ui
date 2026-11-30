import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("admin navigation shares the responsive settings shell", async () => {
  const [panel, tabs] = await Promise.all([
    readFile(
      new URL("../src/app/components/AdminPanel.tsx", import.meta.url),
      "utf8"
    ),
    readFile(
      new URL("../src/components/ui/panel-tabs.tsx", import.meta.url),
      "utf8"
    ),
  ]);

  assert.match(panel, /<SettingsPanel/);
  assert.match(tabs, /grid-cols-2/);
  assert.match(tabs, /isGrid &&[\s\S]*"w-full min-w-0 /);
  assert.doesNotMatch(panel, /id: "registration"/);
  const destinations = [
    ["users", "People"],
    ["tiers", "Models"],
    ["tools", "Tools"],
    ["runmode", "Runtime"],
    ["code-analysis", "Code analysis"],
    ["scopes", "Memories"],
    ["library", "Search"],
    ["scm", "Sources"],
    ["newsletters", "Newsletters"],
    ["rl-dataset", "RL Dataset"],
  ];
  let previous = -1;
  for (const [id, label] of destinations) {
    const position = panel.search(
      new RegExp(`id: "${id}",\\s*label: "${label}"`)
    );
    assert(position > previous, `${label} should appear in row-major order`);
    previous = position;
  }
});

test("relocated detailed settings are independently mounted and collapsed", async () => {
  const [primitives, limits, runtime, tiers, sourcePolicy, connectivity] =
    await Promise.all([
      readFile(
        new URL("../src/app/components/admin/primitives.tsx", import.meta.url),
        "utf8"
      ),
      readFile(
        new URL(
          "../src/app/components/admin/UsageLimitControls.tsx",
          import.meta.url
        ),
        "utf8"
      ),
      readFile(
        new URL(
          "../src/app/components/admin/RuntimeSection.tsx",
          import.meta.url
        ),
        "utf8"
      ),
      readFile(
        new URL(
          "../src/app/components/admin/TiersSection.tsx",
          import.meta.url
        ),
        "utf8"
      ),
      readFile(
        new URL(
          "../src/app/components/admin/SourceImagePolicySection.tsx",
          import.meta.url
        ),
        "utf8"
      ),
      readFile(
        new URL(
          "../src/app/components/admin/ConnectivitySettingsSections.tsx",
          import.meta.url
        ),
        "utf8"
      ),
    ]);

  assert.match(primitives, /<details/);
  assert.match(primitives, /<summary/);
  assert.doesNotMatch(primitives, /<details[^>]*\sopen(?:=|\s|>)/);
  assert.match(primitives, /group-open:rotate-180/);
  assert.match(limits, /<DisclosureSection[\s\S]*title="Usage limits"/);
  assert.doesNotMatch(runtime, /CodeAnalysisSettings/);
  assert.match(connectivity, /title="Provider endpoints"/);
  assert.match(sourcePolicy, /title="Source images and attachments"/);
  assert.match(tiers, /<UsageLimitControls \/>/);
  assert.doesNotMatch(tiers, /SourceImageControls/);
  assert.doesNotMatch(connectivity, /apiGetRunMode|RunModeSection/);
});

test("admin user quotas default to the token view", async () => {
  const users = await readFile(
    new URL("../src/app/components/admin/UsersSection.tsx", import.meta.url),
    "utf8"
  );

  assert.match(users, /useState<UsageDimension>\("tokens"\)/);
  assert.match(users, /const usageDim = usageView;/);
  assert.doesNotMatch(users, /UsageLimitControls/);
});

test("workspace usage defaults to the token view", async () => {
  const usage = await readFile(
    new URL("../src/app/components/UsageSidebar.tsx", import.meta.url),
    "utf8"
  );

  assert.match(usage, /useState<UsageDimension>\("tokens"\)/);
  assert.match(usage, /value=\{usageView\}/);
  assert.match(usage, /splitUsageByEnforcement\(\s*usage,\s*usageView\s*\)/);
});

test("workspace tabs preserve ids and use the compact requested order", async () => {
  const workspace = await readFile(
    new URL("../src/app/components/WorkspacePanel.tsx", import.meta.url),
    "utf8"
  );
  const destinations = [
    ["models", "Models"],
    ["usage", "Usage"],
    ["tools", "Tools"],
    ["skills", "Skills"],
    ["tokens", "Tokens"],
    ["bots", "Bots"],
    ["connectivity", "Connections"],
    ["attachments", "Attachments"],
  ];
  let previous = -1;
  for (const [id, label] of destinations) {
    const position = workspace.search(
      new RegExp(`id: "${id}",\\s*label: "${label}"`)
    );
    assert(position > previous, `${label} should appear in order`);
    previous = position;
  }
  assert.match(workspace, /<SettingsPanel/);
  assert.doesNotMatch(workspace, /grid-cols-4/);
  assert.match(workspace, /icon: Bot/);
  assert.match(workspace, /icon: Wrench/);
  assert.match(workspace, /icon: KeyRound/);
  assert.match(workspace, /icon: PlugZap/);
  assert.match(workspace, /initialTokenFocus/);
});

test("panel tabs and tool checkboxes remain legible and visible", async () => {
  const [tabs, permissions, checkbox] = await Promise.all([
    readFile(
      new URL("../src/components/ui/panel-tabs.tsx", import.meta.url),
      "utf8"
    ),
    readFile(
      new URL(
        "../src/app/components/tool-permissions/ToolPermissionList.tsx",
        import.meta.url
      ),
      "utf8"
    ),
    readFile(
      new URL("../src/components/ui/checkbox.tsx", import.meta.url),
      "utf8"
    ),
  ]);

  assert.match(tabs, /items-center justify-center/);
  assert.match(tabs, /@\[480px\]\/panel:text-sm/);
  assert.match(tabs, /"h-4 w-4 shrink-0"/);
  assert.doesNotMatch(tabs, /isGrid && "hidden/);
  assert.match(permissions, /import \{ Checkbox \}/);
  assert.match(permissions, /text-primary/);
  assert.doesNotMatch(permissions, /CheckCircle2/);
  assert.doesNotMatch(permissions, /<Check(?:\s|>)/);
  assert.match(checkbox, /appearance-none/);
  assert.match(checkbox, /border-2/);
  assert.match(checkbox, /border-muted-foreground\/70/);
  assert.match(checkbox, /peer-checked:opacity-100/);
  assert.match(checkbox, /checked:bg-primary/);
  assert.equal((checkbox.match(/<Check(?:\s|>)/g) ?? []).length, 1);
});
