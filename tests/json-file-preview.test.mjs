import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FileContentView } from "../src/app/components/FileContentView.tsx";
import { JsonFileView } from "../src/app/components/JsonFileView.tsx";
import { jsonFilePreview, jsonLines } from "../src/lib/json-file-preview.ts";
import { FILE_PREVIEW_CHARACTERS } from "../src/lib/file-preview.ts";

test("JSON formatting preserves numeric precision, key order and string escapes", () => {
  const source = String.raw`{"10":9223372036854775807,"2":1e+30,"10":-0,"text":"Quotes: \"hi\", slash: \\, newline: \n, braces: [{,}], unicode: \u0041","empty":[{},[]],"ok":true,"value":null}`;
  const result = jsonFilePreview(source);
  assert.equal(
    result.text,
    String.raw`{
  "10": 9223372036854775807,
  "2": 1e+30,
  "10": -0,
  "text": "Quotes: \"hi\", slash: \\, newline: \n, braces: [{,}], unicode: \u0041",
  "empty": [
    {},
    []
  ],
  "ok": true,
  "value": null
}`
  );
  assert.equal(result.truncated, false);
  assert.equal(result.invalid, false);
});

test("JSON formatting accepts primitives and already formatted content", () => {
  for (const content of ['"hello"', "42", "false", "null", "[]", "{}"]) {
    assert.equal(jsonFilePreview(content).text, content);
  }
  const formatted = '{\n  "hello": [\n    "world"\n  ]\n}';
  assert.equal(jsonFilePreview(formatted).text, formatted);
});

test("invalid and incomplete JSON remain readable as the original source", () => {
  for (const content of ['{"messages":[', '{"a":1,}', "", "not JSON"]) {
    assert.deepEqual(jsonFilePreview(content), {
      text: content,
      truncated: false,
      invalid: true,
    });
  }
});

test("large single-line histories are formatted within the preview budget", () => {
  const result = jsonFilePreview(
    '{"messages":[' +
      '{"role":"user","content":"A conversation entry"},'.repeat(5000) +
      '{"content":"DOCUMENT_END"}]}'
  );
  assert.ok(result.text.startsWith('{\n  "messages": [\n    {'));
  assert.ok(result.text.length <= FILE_PREVIEW_CHARACTERS);
  assert.ok(!result.text.includes("DOCUMENT_END"));
  assert.equal(result.truncated, true);
  assert.equal(result.invalid, false);
});

test("indentation expansion and deep nesting are bounded even for short inputs", () => {
  for (const content of [
    `[${"0,".repeat(20000)}0]`,
    "[".repeat(10000) + "0" + "]".repeat(10000),
  ]) {
    assert.ok(content.length < FILE_PREVIEW_CHARACTERS);
    const result = jsonFilePreview(content);
    assert.ok(result.text.length <= FILE_PREVIEW_CHARACTERS);
    assert.equal(result.truncated, true);
  }
});

test("formatted previews never split an emoji at the output boundary", () => {
  const prefix = '{\n  "text": "';
  const result = jsonFilePreview(
    '{"text":"' +
      "x".repeat(FILE_PREVIEW_CHARACTERS - prefix.length - 1) +
      '😀tail"}'
  );
  assert.equal(result.truncated, true);
  assert.equal(result.text.isWellFormed(), true);
});

test("conversation history JSON opens with readable indentation", () => {
  const html = renderToStaticMarkup(
    React.createElement(FileContentView, {
      path: "/conversation_history/session.json",
      content: '{"messages":[{"role":"user","content":"Hello"}],"count":1}',
    })
  );
  assert.match(html, /aria-label="Formatted JSON"/);
  assert.match(
    html,
    /data-line="2".*?class="json-indent"[^>]*> {2}<\/span>.*?&quot;messages&quot;/
  );
  assert.match(html, /data-line="3".*?class="json-indent"[^>]*> {4}<\/span>/);
  assert.match(html, /aria-label="Collapse all"/);
  assert.match(html, /aria-pressed="true"[^>]*>Formatted<\/button>/);
  assert.match(html, />Source<\/button>/);
});

test("JSON rows pair containers without changing keys, escapes or numeric text", () => {
  const source = String.raw`{"a\": [": [{"k": 9223372036854775807,"k":-0}, {}, "],}"],"n":1e+30}`;
  const { text } = jsonFilePreview(source);
  const rows = jsonLines(text);
  assert.equal(rows[0].children, 2);
  assert.equal(rows[1].children, 3);
  assert.equal(rows[2].children, 2);
  assert.equal(rows[rows[1].end].value, "]");
  assert.equal(
    rows
      .map(
        ({ indent, key, value, comma }) =>
          indent + (key ? key + ": " : "") + value + comma
      )
      .join("\n"),
    text
  );
  assert.equal(jsonLines(text.slice(0, -2))[0].end, undefined);
  assert.equal(jsonLines("0,\n".repeat(5000)), null);
});

test("JsonFileView self-manages bounded nested folding and falls back to plain pre when oversized or flat", () => {
  const nested = JSON.stringify({ filter: { space: "Engineering" } }, null, 2);
  const nestedHtml = renderToStaticMarkup(
    React.createElement(JsonFileView, {
      text: nested,
      label: "Raw tool input",
      requireNested: true,
    })
  );
  assert.match(nestedHtml, /aria-label="Raw tool input"/);
  assert.match(nestedHtml, /class="json-fold"/);
  const stripped = nestedHtml
    .replace(/<span class="json-line"[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .trim();
  assert.deepEqual(JSON.parse(stripped), { filter: { space: "Engineering" } });

  const flat = JSON.stringify({ query: "simple" }, null, 2);
  const flatHtml = renderToStaticMarkup(
    React.createElement(JsonFileView, {
      text: flat,
      label: "Action arguments",
      requireNested: true,
    })
  );
  assert.match(flatHtml, /aria-label="Action arguments"/);
  assert.doesNotMatch(flatHtml, /class="json-fold"/);

  const oversized = `{"big":"${"x".repeat(FILE_PREVIEW_CHARACTERS)}"}`;
  const oversizedHtml = renderToStaticMarkup(
    React.createElement(JsonFileView, {
      text: oversized,
      label: "Raw tool input",
    })
  );
  assert.doesNotMatch(oversizedHtml, /class="json-fold"/);
  assert.match(oversizedHtml, /big/);
});
