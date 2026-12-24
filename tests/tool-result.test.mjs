import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readableToolResult } from "../src/lib/tool-result.ts";
import { toolData } from "../src/lib/tool-data.ts";
import { LOG_TOOL_LABELS } from "../src/lib/log-tool-labels.ts";
import { ReadableToolResult } from "../src/app/components/ReadableToolResult.tsx";

test("metadata and failures retain exact machine fields in a readable data view", () => {
  for (const name of [
    "list_scm_servers",
    "list_scm_repositories",
    "list_scm_branches",
    "list_scm_tags",
    "list_scm_reviews",
    "prepare_code_workspace",
    "analyze_code_workspace",
    "get_code_analysis_job",
    "cancel_code_analysis_job",
    "release_code_workspace",
    "list_confluence_pages",
    "get_confluence_page_storage",
    "build_confluence_image_markup",
    "list_polarion_documents",
    "get_polarion_test_record",
    "create_adaptive_card",
    "inspect_personal_skill",
    "unknown_tool",
  ]) {
    const value = {
      id: "exact/ID",
      pagination: { hasMore: null, nextStart: 0 },
      result: { ok: false, count: 0, text: "" },
    };
    for (const output of [value, JSON.stringify(value)])
      assert.deepEqual(readableToolResult(name, output), {
        kind: "data",
        value,
      });
  }
});

test("human content preserves line breaks and literal source remains monospace", () => {
  const text = "ID: exact/ID\nSummary: A result\n\nSecond paragraph";
  for (const name of [
    "get_jira_ticket",
    "get_polarion_work_item",
    "get_confluence_page",
    "get_email_content",
    "get_chat_messages",
    "get_jenkins_job_status",
    "get_sharepoint_file",
    "recall_user_history",
    "unknown_tool",
  ])
    assert.deepEqual(readableToolResult(name, text), {
      kind: "text",
      text,
      monospace: false,
    });
  for (const name of [
    "read_file",
    "run_python",
    "get_jenkins_console_output",
    "exec",
  ])
    assert.deepEqual(readableToolResult(name, '{"literal": true}\n'), {
      kind: "text",
      text: '{"literal": true}\n',
      monospace: true,
    });
});

test("SCM Markdown, empty collections and large-result fallbacks remain distinct", () => {
  const text = "### SCM access validation\n\n- Status: `running`";
  assert.deepEqual(readableToolResult("validate_scm_access", text), {
    kind: "markdown",
    text,
  });
  for (const value of [[], {}])
    assert.deepEqual(readableToolResult("unknown_tool", value), {
      kind: "data",
      value,
    });
  assert.equal(readableToolResult("unknown_tool", null), null);
  const json = JSON.stringify({ id: "exact/ID", body: "x".repeat(50_000) });
  const preview = readableToolResult("get_confluence_page_storage", json);
  assert.equal(preview.kind, "preview");
  assert.match(preview.text, /exact\/ID/);
  assert.ok(preview.text.length < json.length);
  assert.equal(preview.monospace, true);
  const literal = readableToolResult("read_file", "{literal}\n".repeat(6_000));
  assert.equal(literal.kind, "preview");
  assert.ok(literal.text.startsWith("{literal}\n"));
  assert.equal(literal.monospace, true);
  const malformed = '{"unfinished":';
  assert.deepEqual(readableToolResult("unknown_tool", malformed), {
    kind: "text",
    text: malformed,
    monospace: false,
  });
});

test("only generated conversation file links get an artifact Markdown view", () => {
  const header = "Created conversation files:";
  const diagram = "![design.png](/_artifacts/u/t/generated/design.png)";
  const file = "[data.json](/_artifacts/u/t/generated/data.json)";
  const checksum = `Bytes: 2; SHA-256: ${"a".repeat(64)}`;
  for (const [name, lines] of [
    ["render_diagram", [header, diagram]],
    ["publish_workspace_file", [header, file, checksum]],
  ]) {
    assert.deepEqual(readableToolResult(name, lines.join("\n")), {
      kind: "markdown",
      text: lines.join("\n\n"),
    });
  }
  const remote = `${header}\n![remote](https://example.com/pixel.png)`;
  assert.equal(readableToolResult("render_diagram", remote).kind, "text");
  assert.equal(
    readableToolResult("read_file", `${header}\n${file}`).kind,
    "text"
  );

  const exported =
    "Saved Aspera file: [capture.mat](/_artifacts/u/t/aspera/abc/capture.mat)";
  assert.deepEqual(readableToolResult("export_aspera_file", exported), {
    kind: "markdown",
    text: exported,
  });
  assert.equal(
    readableToolResult(
      "export_aspera_file",
      "Saved Aspera file: [x](https://example.com/x)"
    ).kind,
    "text"
  );
});

test("every canonical Log Analyzer tool has a friendly label", () => {
  const canonical = [
    "discover_aspera_files",
    "download_aspera_files",
    "stage_uploaded_log",
    "extract_archive",
    "decode_can_logs",
    "stage_uploaded_mat",
    "read_aspera_file",
    "export_aspera_file",
    "decode_mf4_logs",
    "discover_log_signals",
    "extract_log_signals",
    "summarize_log_signals",
    "measure_log_signals",
    "plot_log_signals",
    "plot_wrench_replay",
    "add_plot_notations",
    "analyze_log_scenarios",
    "analyze_log_events",
    "start_log_event_run",
    "get_log_event_run",
    "export_log_event_run",
    "consult_log_specialist",
    "release_aspera_workspace",
    "discover_aspera_logs",
    "download_aspera_logs",
    "release_log_workspace",
  ];
  for (const name of canonical) {
    const label = LOG_TOOL_LABELS.get(name);
    assert.ok(label && label.trim().length > 0, `Missing label for ${name}`);
  }
});

test("ReadableToolResult renders nested decode_mf4_logs and summarize_log_signals payloads without starving siblings", () => {
  const mf4 = {
    decoder: "wrench",
    profile: "rexcam-mudp",
    time_basis: "Sampled absolute XVIZ seconds.",
    warning: "Sampled preview.",
    recordings: [
      {
        files: [{ file_id: "a".repeat(32), name: "capture.mf4" }],
        total: 2,
        next_offset: null,
        signals: [
          {
            path: "/MUDP/1/signals/VehSpd",
            samples: { time_s: [1.0, 1.5, 2.0], values: [12, 13, 14] },
          },
          {
            path: "/MUDP/1/signals/YawRate",
            samples: { time_s: [1.0, 1.5, 2.0], values: [0.1, 0.2, 0.3] },
          },
        ],
      },
    ],
  };
  const mf4Html = renderToStaticMarkup(
    React.createElement(ReadableToolResult, {
      result: { kind: "data", value: mf4 },
      compact: true,
    })
  );
  assert.match(mf4Html, /\/MUDP\/1\/signals\/VehSpd/);
  assert.match(mf4Html, /12, 13, 14/);
  assert.match(mf4Html, /\/MUDP\/1\/signals\/YawRate/);
  assert.doesNotMatch(mf4Html, /Nested details available in raw result/);

  const summary = {
    files: [
      {
        file_id: "b".repeat(32),
        name: "drive.mat",
        signals: [
          {
            path: "veh.state",
            runs: [{ value: 1, start: 0.0, end: 2.5, count: 25 }],
          },
        ],
      },
    ],
  };
  const summaryHtml = renderToStaticMarkup(
    React.createElement(ReadableToolResult, {
      result: { kind: "data", value: summary },
      compact: true,
    })
  );
  assert.match(summaryHtml, /veh\.state/);
  assert.match(summaryHtml, /2\.5/);
  assert.doesNotMatch(summaryHtml, /Nested details available in raw result/);
});

test("nested outputs preserve literal strings, empty collections and scalar types", () => {
  const value = {
    flags: [false, 0, null, "", [], {}],
    json_text: '{"code":"literal"}',
    html: '<img src="x">',
  };
  const html = renderToStaticMarkup(
    React.createElement(ReadableToolResult, { result: { kind: "data", value } })
  );
  assert.match(html, /6 items/);
  assert.match(html, />false</);
  assert.match(html, />0</);
  assert.match(html, />null</);
  assert.match(html, /&quot;&quot;/);
  assert.match(html, /No items \(empty list\)/);
  assert.match(html, /No fields \(empty object\)/);
  assert.match(html, /\{&quot;code&quot;:&quot;literal&quot;\}/);
  assert.doesNotMatch(html, /<img/);
});

test("deep and wide tool data stay bounded and leave room for later fields", () => {
  const deep = Array.from({ length: 500 }).reduce(
    (value) => ({ child: value }),
    "deep tail"
  );
  const value = {
    deep,
    rows: Array.from({ length: 500 }, () => Array(50).fill("sample")),
    last: "last field",
  };
  const html = renderToStaticMarkup(
    React.createElement(ReadableToolResult, { result: { kind: "data", value } })
  );
  assert.match(html, /last field/);
  assert.match(html, /Showing 50 of 500 entries/);
  assert.match(html, /Open Raw result/);
  assert.doesNotMatch(html, /deep tail/);
  assert.ok((html.match(/>sample</g) ?? []).length < 250);
});

test("a dense signal summary cannot hide another recording's error", () => {
  const recording = {
    name: "drive.mat",
    signals: Array.from({ length: 4 }, (_, signal) => ({
      path: `signal-${signal}`,
      runs: Array.from({ length: 12 }, (_, sample) => ({
        value: 1,
        start: { sample },
        end: { sample: sample + 1 },
      })),
    })),
  };
  const failed = {
    name: "lost.mat",
    status: "error",
    error: "Cannot open this MAT file",
  };
  const nodeCount = (group) =>
    group.fields.reduce(
      (count, field) => count + 1 + (field.group ? nodeCount(field.group) : 0),
      0
    );
  for (const files of [
    [recording, failed],
    [failed, recording],
  ]) {
    const value = { files };
    const html = renderToStaticMarkup(
      React.createElement(ReadableToolResult, {
        result: { kind: "data", value },
        compact: true,
      })
    );
    assert.match(html, /Cannot open this MAT file/);
    assert.match(html, /signal-3/);
    assert.match(html, /Open Raw result/);
    assert.ok(nodeCount(toolData(value, true)) <= 250);
  }
});

test("compact tool data falls back from empty path to name, formats root numbers, and exposes metadata via aria-describedby", () => {
  const renamed = toolData(
    [{ path: "", name: "signal_alpha", value: 42 }],
    true
  );
  assert.equal(renamed.fields[0].label, "signal_alpha");

  const rootNums = toolData(
    Array.from({ length: 60 }, (_, index) => index),
    true
  );
  assert.ok(rootNums.numericSummary?.startsWith("0, 1, 2"));
  assert.match(rootNums.numericSummary ?? "", /see raw result/);

  const html = renderToStaticMarkup(
    React.createElement(ReadableToolResult, {
      result: { kind: "data", value: { results: [1, 2] } },
    })
  );
  const describedBy = html.match(/aria-describedby="([^"]+)"/);
  assert.ok(
    describedBy,
    "toggle button should expose metadata via aria-describedby"
  );
  assert.match(html, new RegExp(`id="${describedBy[1]}"[^>]*>2 items<`));
});
