import assert from "node:assert/strict";
import test from "node:test";
import {
  COMMON_OUTPUT_TOKEN_CAPS,
  formatTokenCap,
  nextModelDraft,
  outputTokenStops,
  stepOutputTokenCap,
  switchModelDraft,
  requiresThinking,
  recommendedModelControls,
  linkedModelControls,
  savableDraft,
  savedControlIssue,
} from "../src/lib/model-controls.ts";

test("authenticated limits bound both sliders while retaining exact custom caps", () => {
  assert.deepEqual(
    outputTokenStops(9000, [770, 3471], 3333),
    [512, 770, 1024, 2048, 3333]
  );
  assert.deepEqual(outputTokenStops(8192, [], 256), [256]);
  assert.equal(stepOutputTokenCap(2048, 1, 3333), 3333);
  assert.equal(stepOutputTokenCap(3333, 1, 3333), 3333);
  assert.equal(stepOutputTokenCap(9000, -1, 3333), 2048);
  assert.equal(stepOutputTokenCap(256, -1, 256), 256);
  const entry = {
    provider: "openai",
    model: "gpt",
    supports_effort: true,
    efforts: ["low"],
    max_output_tokens: 3333,
    recommended_effort: "low",
    recommended_max_tokens: 2048,
    supports_unlimited_output: true,
  };
  const saved = {
    provider: "openai",
    model: "gpt",
    max_tokens: 8877,
    effort: "high",
    thinking: null,
  };
  assert.equal(savedControlIssue(entry, saved), "reasoning");
  assert.equal(savedControlIssue(entry, { ...saved, effort: "low" }), null);
  assert.equal(savedControlIssue(entry, { ...saved, effort: null }), null);
  const unlimited = { ...saved, effort: "low", max_tokens: 0 };
  assert.equal(savedControlIssue(entry, unlimited), null);
  const bounded = { ...entry, supports_unlimited_output: false };
  assert.equal(savedControlIssue(bounded, unlimited), "output");
  assert.equal(
    savedControlIssue(
      { ...entry, supports_thinking: false },
      { ...saved, effort: "low", thinking: true }
    ),
    "reasoning"
  );
  assert.equal(
    nextModelDraft([entry], saved, { max_tokens: 5700 }).max_tokens,
    3333
  );
  assert.equal(nextModelDraft([entry], saved, { max_tokens: 0 }).max_tokens, 0);
  assert.equal(switchModelDraft([entry], saved, entry).effort, "low");
  assert.equal(saved.effort, "high");
  assert.equal(saved.max_tokens, 8877);
});

test("only supported drafts can be sent, with the cap the route allows", () => {
  const entry = {
    provider: "openai",
    model: "gpt",
    supports_effort: true,
    efforts: ["low", "medium"],
    max_output_tokens: 3333,
    recommended_max_tokens: 4096,
    supports_unlimited_output: false,
  };
  const draft = {
    provider: "openai",
    model: "gpt",
    effort: "low",
    thinking: null,
    max_tokens: 8877,
    task_budget: null,
  };
  assert.deepEqual(savableDraft([entry], draft), {
    ...draft,
    max_tokens: 3333,
  });
  assert.equal(savableDraft([entry], null), null);
  assert.equal(savableDraft([], draft), null, "retired model");
  assert.equal(savableDraft([entry], { ...draft, effort: "max" }), null);
  const unlimited = { ...draft, max_tokens: 0 };
  assert.equal(savableDraft([entry], unlimited), null);
  // Editing another control must not leave a draft that can never be saved.
  const edited = nextModelDraft([entry], unlimited, { effort: "medium" });
  assert.equal(edited.effort, "medium");
  assert.equal(edited.max_tokens, 3333);
  assert.deepEqual(savableDraft([entry], edited), edited);
  const linked = {
    ...entry,
    control_defaults: [{ effort: "medium", thinking: null, max_tokens: 1024 }],
  };
  assert.equal(
    nextModelDraft([linked], unlimited, { effort: "medium" }).max_tokens,
    1024
  );
});

test("output caps retain exact saved values alongside common slider stops", () => {
  assert.deepEqual(outputTokenStops(8192), [...COMMON_OUTPUT_TOKEN_CAPS]);
  const custom = outputTokenStops(12345);
  assert.equal(custom[custom.indexOf(8192) + 1], 12345);
  assert.equal(custom[custom.indexOf(12345) + 1], 16384);
  assert.deepEqual(outputTokenStops(24576, custom), custom);
  assert.equal(
    outputTokenStops(57344, custom).filter((cap) => cap === 12345).length,
    1
  );
});

const haiku = {
  provider: "anthropic",
  model: "claude-haiku-5-5",
  supports_effort: true,
  efforts: ["low", "medium", "high", "xhigh", "max"],
  supports_thinking: true,
  thinking_required: false,
  disabled_thinking_efforts: ["low", "medium", "high"],
  control_defaults: [
    { effort: "low", thinking: false, max_tokens: 8192 },
    { effort: "low", thinking: true, max_tokens: 12288 },
    { effort: "medium", thinking: false, max_tokens: 8192 },
    { effort: "medium", thinking: true, max_tokens: 16384 },
    { effort: "xhigh", thinking: true, max_tokens: 40960 },
    { effort: "max", thinking: true, max_tokens: 57344 },
  ],
};

test("model switches use server recommendations and a balanced legacy fallback", () => {
  assert.deepEqual(
    recommendedModelControls({
      ...haiku,
      recommended_effort: "medium",
      recommended_thinking: true,
      recommended_max_tokens: 16384,
    }),
    { effort: "medium", thinking: true, max_tokens: 16384 }
  );
  assert.deepEqual(recommendedModelControls(haiku), {
    effort: "medium",
    thinking: false,
    max_tokens: 4096,
  });
  assert.deepEqual(
    recommendedModelControls({
      ...haiku,
      recommended_effort: "max",
      recommended_max_tokens: 57344,
    }),
    { effort: "max", thinking: true, max_tokens: 57344 }
  );
  assert.deepEqual(
    recommendedModelControls({
      ...haiku,
      supports_effort: false,
      supports_thinking: false,
    }),
    { effort: null, thinking: null, max_tokens: 4096 }
  );
});

test("effort and thinking edits replace stale caps with one matching control group", () => {
  const deeper = linkedModelControls(haiku, {
    effort: "xhigh",
    thinking: false,
    max_tokens: 8192,
  });
  assert.deepEqual(deeper, {
    effort: "xhigh",
    thinking: true,
    max_tokens: 40960,
  });
  const lower = linkedModelControls(haiku, { ...deeper, effort: "medium" });
  assert.deepEqual(lower, {
    effort: "medium",
    thinking: true,
    max_tokens: 16384,
  });
  const disabled = linkedModelControls(haiku, { ...lower, thinking: false });
  assert.deepEqual(disabled, {
    effort: "medium",
    thinking: false,
    max_tokens: 8192,
  });
  assert.deepEqual(
    linkedModelControls(haiku, { ...disabled, thinking: true }),
    lower
  );
});

test("linked controls preserve caps for older servers without sizing metadata", () => {
  const { control_defaults, ...legacy } = haiku;
  assert.deepEqual(
    linkedModelControls(legacy, {
      effort: "max",
      thinking: false,
      max_tokens: 12345,
    }),
    { effort: "max", thinking: true, max_tokens: 12345 }
  );
  const custom = { effort: "medium", thinking: null, max_tokens: 12345 };
  assert.deepEqual(linkedModelControls(null, custom), custom);
});

test("Haiku 5.5 permits disabled thinking through high effort", () => {
  for (const effort of [null, "low", "medium", "high"]) {
    assert.equal(requiresThinking(haiku, effort), false);
  }
  for (const effort of ["xhigh", "max"]) {
    assert.equal(requiresThinking(haiku, effort), true);
  }
});

test("thinking controls handle always-on models and older API responses", () => {
  assert.equal(
    requiresThinking({ ...haiku, thinking_required: true }, "low"),
    true
  );
  const { disabled_thinking_efforts, ...legacy } = haiku;
  assert.equal(requiresThinking(legacy, "max"), false);
  assert.equal(
    requiresThinking({ ...haiku, supports_thinking: false }, "max"),
    false
  );
  assert.equal(requiresThinking(null, "max"), false);
});

test("quick-picker drafts share the panel's linked control rules", () => {
  const gpt = {
    provider: "openai",
    model: "gpt-6",
    supports_effort: true,
    efforts: ["low", "medium", "high"],
    supports_thinking: false,
    thinking_required: false,
    recommended_effort: "high",
    recommended_max_tokens: 32768,
  };
  const models = [haiku, gpt];
  const start = {
    provider: "anthropic",
    model: "claude-haiku-5-5",
    effort: "medium",
    thinking: false,
    max_tokens: 8192,
  };
  assert.deepEqual(nextModelDraft(models, start, { effort: "xhigh" }), {
    ...start,
    effort: "xhigh",
    thinking: true,
    max_tokens: 40960,
  });
  // A cap-only edit keeps the user's value but still forces required thinking.
  assert.deepEqual(
    nextModelDraft(
      models,
      { ...start, effort: "max", thinking: false },
      { max_tokens: 2048 }
    ),
    { ...start, effort: "max", thinking: true, max_tokens: 2048 }
  );
  assert.deepEqual(switchModelDraft(models, start, gpt), {
    provider: "openai",
    model: "gpt-6",
    effort: "high",
    thinking: null,
    max_tokens: 32768,
    task_budget: null,
  });
  assert.deepEqual(start.max_tokens, 8192, "inputs are not mutated");
});

test("unlimited survives effort edits and a model switch clears the task budget", () => {
  const start = {
    provider: "anthropic",
    model: "claude-haiku-5-5",
    effort: "medium",
    thinking: true,
    max_tokens: 0,
    task_budget: 64000,
  };
  assert.equal(
    nextModelDraft([haiku], start, { effort: "xhigh" }).max_tokens,
    0
  );
  assert.equal(formatTokenCap(0), "Unlimited");
  const other = {
    ...haiku,
    provider: "openai",
    model: "other",
    supports_thinking: false,
  };
  const switched = switchModelDraft([haiku, other], start, other);
  assert.equal(switched.task_budget, null);
  assert.notEqual(switched.max_tokens, 0);
});

test("output steps and compact labels follow the shared slider stops", () => {
  assert.equal(stepOutputTokenCap(8192, 1), 16384);
  assert.equal(stepOutputTokenCap(8192, -1), 4096);
  assert.equal(stepOutputTokenCap(512, -1), 512);
  assert.equal(stepOutputTokenCap(65536, 1), 65536);
  assert.equal(stepOutputTokenCap(12345, 1), 16384);
  assert.equal(stepOutputTokenCap(12345, -1), 8192);
  assert.equal(formatTokenCap(512), "512");
  assert.equal(formatTokenCap(4096), "4K");
  assert.equal(formatTokenCap(24576), "24K");
  assert.equal(formatTokenCap(12345), "12.1K");
});

test("effectiveOutputCap clamps to route limits while preserving Unlimited", async () => {
  const { effectiveOutputCap } = await import("../src/lib/model-controls.ts");
  assert.equal(effectiveOutputCap(0, 8192), 0);
  assert.equal(effectiveOutputCap(16384, 8192), 8192);
  assert.equal(effectiveOutputCap(4096, 8192), 4096);
  assert.equal(effectiveOutputCap(16384, undefined), 16384);
});
