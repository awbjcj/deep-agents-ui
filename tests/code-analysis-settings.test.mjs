import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  analysisLimitsSchema,
  analysisSettingsSchema,
  copilotSettingsSchema,
  engineCatalogSchema,
  matlabLimitsSchema,
} from "../src/lib/code-analysis.ts";
import { CodeAnalysisSettings } from "../src/app/components/admin/CodeAnalysisSettings.tsx";
import { CodeAnalysisSettingsView } from "../src/app/components/admin/code-analysis/CodeAnalysisSettingsView.tsx";
import { EngineReadiness } from "../src/app/components/admin/code-analysis/EngineReadiness.tsx";
import {
  extractSettingsFieldErrors,
  isSettingsDraftDirty,
  parseSettingsDraft,
  toSettingsDraft,
} from "../src/app/components/admin/code-analysis/limitDefinitions.ts";

test("analysis limits reject inconsistent resource bounds before submission", () => {
  const base = analysisLimitsSchema.parse({});
  assert.throws(
    () =>
      analysisLimitsSchema.parse({
        ...base,
        worker_max_bytes: base.session_max_bytes - 1,
      }),
    /worker_max_bytes/
  );
  assert.throws(
    () =>
      analysisLimitsSchema.parse({
        ...base,
        list_default: 201,
      }),
    /list_default/
  );
});

test("preparation and model timeouts can be set independently", () => {
  const settings = analysisSettingsSchema.parse({
    limits: { job_timeout_seconds: 1800 },
  });
  const draft = toSettingsDraft(settings);
  assert.equal(draft.limits.prepare_timeout_seconds, "7200");
  draft.limits.prepare_timeout_seconds = "5400";
  const { limits } = parseSettingsDraft(draft, settings, undefined);
  assert.equal(limits.prepare_timeout_seconds, 5400);
  assert.equal(limits.job_timeout_seconds, 1800);
});

test("engine settings keep the upgrade default and strict native limits", () => {
  const settings = analysisSettingsSchema.parse({});
  assert.equal(settings.default_engine, "copilot");
  assert.equal(settings.native_limits.max_tokens, 100000);
  assert.equal(settings.native_limits.max_tool_calls, 200);
});

test("engine catalog rejects unknown engine identifiers", () => {
  assert.throws(() =>
    engineCatalogSchema.parse({ default_engine: "other", engines: [] })
  );
});

test("MATLAB limits preserve byte units and single concurrency", () => {
  const defaults = matlabLimitsSchema.parse({});
  assert.equal(defaults.max_artifact_bytes, 256 * 1024 ** 2);
  assert.equal(defaults.max_download_bytes, 10 * 1024 ** 3);
  assert.equal(
    matlabLimitsSchema.safeParse({ concurrent_processes: 2 }).success,
    false
  );
  assert.equal(analysisSettingsSchema.parse({}).matlab.enabled, false);
});

test("engine catalog retains capability-specific MATLAB readiness", () => {
  const catalog = engineCatalogSchema.parse({
    default_engine: "deep_agent",
    engines: [
      {
        id: "deep_agent",
        ready: true,
        blockers: [],
        matlab: {
          configured: true,
          runtime_ready: true,
          toolkit_schemas_ready: true,
          skills_ready: true,
          initialization_ready: true,
          isolation_ready: true,
          broker_ready: true,
          gerrit_ready: true,
          plastic_ready: false,
          probe_fresh: true,
          blockers: [],
          ready: true,
          verified_at: "2026-09-12T12:00:00Z",
          configuration_digest: "a".repeat(64),
        },
      },
    ],
  });
  assert.equal(catalog.engines[0].matlab?.plastic_ready, false);
});

test("draft helpers round-trip settings, detect dirty fields, and map validation errors", () => {
  const saved = analysisSettingsSchema.parse({
    default_engine: "deep_agent",
    model_override: { provider: "openai", model: "gpt-5" },
    matlab: {
      enabled: true,
      dependency_server_ids: ["gerrit-primary", "gitlab-main"],
    },
    copilot: {
      enabled: true,
      allowed_models: ["gpt-5"],
      default_model: "gpt-5",
    },
  });

  const draft = toSettingsDraft(saved);
  assert.equal(isSettingsDraftDirty(draft, saved), false);
  assert.equal(
    draft.matlab.dependency_server_ids,
    "gerrit-primary, gitlab-main"
  );

  const dirtyDraft = {
    ...draft,
    matlab: {
      ...draft.matlab,
      dependency_server_ids: " gerrit-primary , , gitlab-main ",
      limits: {
        ...draft.matlab.limits,
        max_dependency_restarts: "4",
      },
    },
  };
  assert.equal(isSettingsDraftDirty(dirtyDraft, saved), true);

  const parsedCandidate = parseSettingsDraft(
    dirtyDraft,
    saved,
    saved.model_override ?? undefined
  );
  assert.deepEqual(parsedCandidate.matlab.dependency_server_ids, [
    "gerrit-primary",
    "gitlab-main",
  ]);
  assert.equal(parsedCandidate.matlab.limits.max_dependency_restarts, 4);
  assert.equal(
    parsedCandidate.limits.session_max_bytes,
    saved.limits.session_max_bytes
  );

  const invalid = analysisSettingsSchema.safeParse({
    ...parsedCandidate,
    limits: {
      ...parsedCandidate.limits,
      worker_max_bytes: parsedCandidate.limits.session_max_bytes - 1,
    },
    native_limits: { max_tokens: 0, max_tool_calls: -1 },
    matlab: {
      ...parsedCandidate.matlab,
      dependency_server_ids: ["dup", "dup"],
    },
  });
  assert.equal(invalid.success, false);
  const errors = extractSettingsFieldErrors(invalid.error.issues);
  assert.ok(errors.worker_max_bytes);
  assert.ok(errors["native-tokens"]);
  assert.ok(errors["native-tools"]);
  assert.ok(errors["matlab-dependency-servers"]);
});

test("CodeAnalysisSettings renders loading state and unavailable error alert", () => {
  const loadingHtml = renderToStaticMarkup(createElement(CodeAnalysisSettings));
  assert.match(loadingHtml, /Analysis settings/);
  assert.match(loadingHtml, /Loading analysis settings/);

  const errorHtml = renderToStaticMarkup(
    createElement(CodeAnalysisSettingsView, {
      loading: false,
      loadError: "Backend offline",
      formState: null,
      catalog: null,
      allowedModels: null,
      saving: false,
      dirty: false,
      overrideInvalid: false,
      approvedCopilotModels: [],
      copilotValidation: null,
      fieldErrors: {},
      onRetry() {},
      onSave() {},
      onChangeDraft() {},
    })
  );
  assert.match(errorHtml, /role="alert"/);
  assert.match(errorHtml, /Settings unavailable/);
  assert.match(errorHtml, /Backend offline/);
  assert.match(errorHtml, /Retry/);
});

test("CodeAnalysisSettingsView renders grouped limits, accessibility attributes, and disabled fieldset while saving", () => {
  const saved = analysisSettingsSchema.parse({
    default_engine: "deep_agent",
    copilot: {
      enabled: true,
      allowed_models: ["gpt-5"],
      default_model: "gpt-5",
    },
  });
  const draft = toSettingsDraft(saved);
  const catalog = engineCatalogSchema.parse({
    default_engine: "deep_agent",
    engines: [
      { id: "copilot", ready: false, blockers: ["disabled"] },
      {
        id: "deep_agent",
        ready: true,
        blockers: [],
        matlab: {
          configured: true,
          runtime_ready: true,
          toolkit_schemas_ready: true,
          skills_ready: true,
          initialization_ready: true,
          isolation_ready: true,
          broker_ready: true,
          gerrit_ready: true,
          plastic_ready: false,
          probe_fresh: true,
          blockers: [],
          ready: true,
          verified_at: "2026-09-12T12:00:00Z",
          configuration_digest: "a".repeat(64),
        },
      },
    ],
  });
  const copilotValidation = copilotSettingsSchema.safeParse({
    ...draft.copilot,
    max_tokens: Number(draft.copilot.max_tokens),
    max_tool_calls: Number(draft.copilot.max_tool_calls),
  });

  const html = renderToStaticMarkup(
    createElement(CodeAnalysisSettingsView, {
      loading: false,
      loadError: null,
      formState: { saved, draft },
      catalog,
      allowedModels: new Map([
        ['["openai","gpt-5"]', { provider: "openai", model: "gpt-5" }],
      ]),
      saving: true,
      dirty: true,
      overrideInvalid: false,
      approvedCopilotModels: ["gpt-5"],
      copilotValidation,
      fieldErrors: {
        max_worker_jobs: "Must be positive",
        "matlab-dependency-servers": "Duplicate server ID",
      },
      onRetry() {},
      onSave() {},
      onChangeDraft() {},
    })
  );

  assert.match(html, /<fieldset[^>]*disabled=""/);
  assert.match(html, /Throughput/);
  assert.match(html, /Workspace lifecycle/);
  assert.match(html, /Health and artifacts/);
  assert.match(html, /MATLAB and Simulink/);
  assert.match(html, /Fixed at one isolated process/);
  assert.match(html, /Dependency server IDs/);
  assert.match(html, /id="analysis-matlab-max_dependency_restarts"/);
  assert.match(html, /Last verified/);
  assert.match(html, /id="analysis-override-model"/);
  assert.doesNotMatch(html, /id="analysis-override-provider"/);
  assert.match(html, /id="analysis-copilot-default"/);
  assert.match(html, /aria-describedby="analysis-max_worker_jobs-description"/);
  assert.match(html, /id="analysis-max_worker_jobs"[^>]*aria-invalid="true"/);
  assert.match(html, /Must be positive/);
  assert.match(
    html,
    /id="analysis-matlab-dependency-servers"[^>]*aria-invalid="true"/
  );
  assert.match(html, /Duplicate server ID/);
});

test("EngineReadiness renders unavailable fallback when catalog is null", () => {
  const html = renderToStaticMarkup(
    createElement(EngineReadiness, { catalog: null })
  );
  assert.match(html, /Live engine readiness is unavailable/);
});

test("clearing min: 0 numeric fields fails validation instead of silently saving zero", () => {
  const saved = analysisSettingsSchema.parse({});
  const draft = toSettingsDraft(saved);
  const cleared = {
    ...draft,
    limits: { ...draft.limits, max_queued_jobs: "" },
    matlab: {
      ...draft.matlab,
      limits: {
        ...draft.matlab.limits,
        max_dependency_depth: "   ",
        max_dependency_repositories: "",
        max_dependency_restarts: "",
      },
    },
  };
  assert.equal(isSettingsDraftDirty(cleared, saved), true);
  const candidate = parseSettingsDraft(cleared, saved, undefined);
  const parsed = analysisSettingsSchema.safeParse(candidate);
  assert.equal(parsed.success, false);
  const errors = extractSettingsFieldErrors(parsed.error.issues);
  assert.equal(errors.max_queued_jobs, "Enter a whole number.");
  assert.equal(errors["matlab-max_dependency_depth"], "Enter a whole number.");
  assert.equal(
    errors["matlab-max_dependency_repositories"],
    "Enter a whole number."
  );
  assert.equal(
    errors["matlab-max_dependency_restarts"],
    "Enter a whole number."
  );
});

test("EngineReadiness distinguishes worker readiness from personal account blockers and errors use alert styling", () => {
  const catalog = engineCatalogSchema.parse({
    default_engine: "deep_agent",
    engines: [
      {
        id: "copilot",
        ready: false,
        blockers: ["disabled", "credential_missing"],
      },
      { id: "deep_agent", ready: true, blockers: [] },
    ],
  });
  const readinessHtml = renderToStaticMarkup(
    createElement(EngineReadiness, { catalog })
  );
  assert.match(readinessHtml, /Worker ready\./);
  assert.match(readinessHtml, /Add your Copilot token in Token settings/);

  const saved = analysisSettingsSchema.parse({
    default_engine: "deep_agent",
    copilot: {
      enabled: true,
      allowed_models: ["gpt-5"],
      default_model: "gpt-5",
    },
  });
  const draft = toSettingsDraft(saved);
  const copilotValidation = copilotSettingsSchema.safeParse({
    ...draft.copilot,
    max_tokens: NaN,
    max_tool_calls: Number(draft.copilot.max_tool_calls),
  });
  const html = renderToStaticMarkup(
    createElement(CodeAnalysisSettingsView, {
      loading: false,
      loadError: null,
      formState: { saved, draft },
      catalog,
      allowedModels: new Map([
        ['["openai","gpt-5"]', { provider: "openai", model: "gpt-5" }],
      ]),
      saving: false,
      dirty: true,
      overrideInvalid: false,
      approvedCopilotModels: ["gpt-5"],
      copilotValidation,
      fieldErrors: {
        max_queued_jobs: "Enter a whole number.",
        "matlab-dependency-servers": "Duplicate server ID",
      },
      onRetry() {},
      onSave() {},
      onChangeDraft() {},
    })
  );
  assert.match(
    html,
    /id="analysis-max_queued_jobs-description"[^>]*role="alert"[^>]*text-destructive/
  );
  assert.match(
    html,
    /id="analysis-matlab-dependency-servers-help"[^>]*role="alert"[^>]*text-destructive/
  );
  assert.match(html, /id="analysis-copilot-tokens"[^>]*aria-invalid="true"/);
  assert.match(html, /Fix the highlighted settings before saving/);
});
