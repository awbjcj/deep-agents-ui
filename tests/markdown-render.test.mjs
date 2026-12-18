import assert from "node:assert/strict";
import test from "node:test";

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MarkdownRenderer as MarkdownContent } from "../src/app/components/MarkdownRenderer.tsx";
import { StructuredToolResult } from "../src/app/components/StructuredToolResult.tsx";
import { normalizeAssistantMarkdown } from "../src/app/utils/markdown.ts";

/**
 * Renders assistant markdown exactly as the chat does. Server rendering resolves
 * lazy Prism to its Suspense fallback, so highlighted code blocks appear as the
 * plain block variant here — the surrounding structure is identical either way.
 */
function render(content, files) {
  return renderToStaticMarkup(
    React.createElement(MarkdownContent, { content, files })
  );
}

test("inline signals stay upright inside an emphasized requirement", () => {
  const html = render(
    '> *"The CADM shall set the following signal states **for 5 seconds**: `Lane_DispPopupSts_HAS.Info = "HAS_Unavailable_Speed_to_High"`"*'
  );
  assert.match(html, /<em>&quot;The/);
  assert.match(
    html,
    /<code class="[^"]*\bnot-italic\b[^"]*">Lane_DispPopupSts_HAS\.Info = &quot;HAS_Unavailable_Speed_to_High&quot;<\/code>/
  );
});

test("table cells render bare break tags between DBC files", () => {
  const html = render(
    [
      "| Field | Value |",
      "| --- | --- |",
      "| DBC Artifacts | `canFd3Dbc`: `PDT26_E2A_R15_FDCAN3.dbc`<br>`canFd14Dbc`: `PDT26_E3A_R2_FDCAN14.dbc`<br/>**PCAN<BR />INSTCAN** |",
    ].join("\n")
  );
  assert.equal(html.match(/<br\s*\/?>/g)?.length, 3);
  assert.doesNotMatch(html, /&lt;br/i);
  assert.match(html, /<code[^>]*>canFd14Dbc<\/code>/);
});

test("table breaks leave literal examples and untrusted HTML inert", () => {
  const html = render(
    [
      "Outside<br>text",
      "",
      "| Examples |",
      "| --- |",
      '| `<br>` and &lt;br&gt; and <br onclick="alert(1)"> and <img src=x> |',
    ].join("\n")
  );
  assert.equal(html.match(/&lt;br&gt;/g)?.length, 3);
  assert.match(html, /&lt;br onclick=/);
  assert.doesNotMatch(html, /<(?:br|img)\b/i);
});

test("streaming bold never flashes as italic at a partial closing marker", () => {
  const source = "**Checking the evidence**";
  for (let length = 1; length <= source.length; length++) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, {
        content: source.slice(0, length),
        isStreaming: true,
      })
    );
    assert.doesNotMatch(
      html,
      /<em[ >]/,
      `prefix ${length} must not become italic`
    );
    if (length === source.length)
      assert.match(html, /<strong[^>]*>Checking the evidence<\/strong>/);
  }
});

test("streaming keeps authored italics, nested emphasis, code and document syntax", () => {
  for (const content of [
    "*intentional italics*",
    "***bold and italic***",
    "**bold with *emphasis* inside**",
  ]) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content, isStreaming: true })
    );
    assert.match(html, /<em[ >]/);
  }
  const code = renderToStaticMarkup(
    React.createElement(MarkdownContent, {
      content: "`**literal*`",
      isStreaming: true,
    })
  );
  assert.match(code, /<code[^>]*>\*\*literal\*<\/code>/);
  const document = renderToStaticMarkup(
    React.createElement(MarkdownContent, {
      content: "**literal*",
      mode: "document",
      isStreaming: true,
    })
  );
  assert.match(document, /<em[ >]/);
});

test("renders conversation diagrams from graph files without fetching virtual paths", () => {
  const path = "/_artifacts/alice/thread/diagrams/id/example.png";
  const html = render(`![Workflow](${path})`, {
    [path]: {
      content: "aW1hZ2U=",
      encoding: "base64",
      mime_type: "image/png",
      filename: "example.png",
    },
  });
  assert.match(html, /src="data:image\/png;base64,aW1hZ2U="/);
  assert.match(html, /aria-label="Download example.png"/);
  assert.doesNotMatch(html, /src="\/_artifacts\//);
});

test("offers generated skill packages as downloads from the current conversation", () => {
  const path = "/_artifacts/alice/thread/generated/id/example.skill";
  const html = render(`[Skill package](${path})`, {
    [path]: {
      content: "emlw",
      encoding: "base64",
      mime_type: "application/zip",
      filename: "example.skill",
    },
  });
  assert.match(html, /aria-label="Download example.skill"/);
  assert.match(html, /Skill package<\/button>/);
  assert.doesNotMatch(html, /href="\/_artifacts\//);
});

test("missing conversation artifacts are unavailable instead of fetching a server path", () => {
  const html = render(
    "![Missing](/_artifacts/another-user/thread/image.png)",
    {}
  );
  assert.match(html, /disabled=""/);
  assert.match(html, /file unavailable/);
  assert.doesNotMatch(html, /<img/);
});

test("resolves encoded artifact filenames without changing the stored file key", () => {
  const path = "/_artifacts/alice/thread/generated/id/review [final].md";
  const html = render(
    `[Review](${encodeURI(path)
      .replaceAll("[", "%5B")
      .replaceAll("]", "%5D")})`,
    {
      [path]: {
        content: "Reviewed",
        encoding: "utf-8",
        filename: "review [final].md",
      },
    }
  );
  assert.match(html, /Download review \[final\].md/);
  assert.doesNotMatch(html, /file unavailable|disabled=""/);
});

test("SVG and HTML artifacts remain downloads rather than executable inline content", () => {
  const path = "/_artifacts/alice/thread/generated/id/image.svg";
  const html = render(`![SVG](${path})`, {
    [path]: {
      content: "PHN2Zy8+",
      encoding: "base64",
      mime_type: "image/svg+xml",
    },
  });
  assert.match(html, /Download image.svg/);
  assert.doesNotMatch(html, /<img|<svg|<iframe|<object/);
});

/** Extracts the LaTeX source KaTeX round-trips into its MathML annotation. */
function mathAnnotations(html) {
  return [
    ...html.matchAll(
      /<annotation encoding="application\/x-tex">([\s\S]*?)<\/annotation>/g
    ),
  ].map((match) => match[1].trim());
}

// ── Math across provider dialects ──────────────────────────────────────────

test("renders OpenAI-style escaped delimiters as math", () => {
  const html = render(
    String.raw`The first \(n\) integers sum to \[ \frac{n(n+1)}{2} \]`
  );
  assert.deepEqual(mathAnnotations(html), ["n", String.raw`\frac{n(n+1)}{2}`]);
});

test("renders Anthropic/Gemini-style dollar delimiters as math", () => {
  const html = render("Inline $x^2$ and display:\n\n$$\n\\int_0^1 x\\,dx\n$$");
  assert.deepEqual(mathAnnotations(html), ["x^2", String.raw`\int_0^1 x\,dx`]);
});

test("bare bracketed prose is not rendered as a math block", () => {
  const html = render("[docs/api]\n\n[A/B testing]\n\n[file_name]");
  assert.deepEqual(mathAnnotations(html), []);
  for (const text of ["[docs/api]", "[A/B testing]", "[file_name]"])
    assert.ok(html.includes(text), text);
});

test("indented display math and its streamed opener stay inside the list", () => {
  const open = "- First item\n\n  \\[\n  x = 2";
  assert.ok(normalizeAssistantMarkdown(open).includes("\n  \\[\n  x = 2"));
  assert.ok(
    normalizeAssistantMarkdown(open + "\n  \\]").includes(
      "\n  $$\n  x = 2\n  $$"
    )
  );
  const html = render(open + "\n  \\]");
  assert.match(
    html,
    /<li(?:\s[^>]*)?>[\s\S]*<span class="katex-display">[\s\S]*<\/li>/
  );
});

test("renders bare LaTeX environments as display math", () => {
  const html = render(
    [String.raw`\begin{align}`, "a &= b", String.raw`\end{align}`].join("\n")
  );
  assert.match(html, /katex-display/);
  assert.equal(mathAnnotations(html).length, 1);
});

test("renders GFM math code fences as display math", () => {
  const html = render("```math\n\\frac{a}{b}\n```");
  assert.deepEqual(mathAnnotations(html), [String.raw`\frac{a}{b}`]);
});

test("skill references on consecutive lines remain prose throughout streaming", () => {
  const content = [
    "Read /skills/general/skill-creator/SKILL.md (user invoked $skill-creator), preserve unrelated workflows/resources.",
    "User goal: apply recently approved advanced Adaptive Card style to $jira-story-scrum-master Teams sprint-end reminder.",
  ].join("\n");

  for (const isStreaming of [false, true]) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content, isStreaming })
    );
    assert.deepEqual(mathAnnotations(html), []);
    assert.match(html, /\$skill-creator/);
    assert.match(html, /\$jira-story-scrum-master/);
    assert.match(html, /preserve unrelated workflows\/resources\./);
  }

  const secondReference = content.indexOf("$jira");
  for (let end = secondReference; end <= content.length; end++) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, {
        content: content.slice(0, end),
        isStreaming: true,
      })
    );
    assert.deepEqual(mathAnnotations(html), [], `streamed prefix ${end}`);
  }
});

test("currency on consecutive lines stays literal", () => {
  const html = render("Budget is $100\nand $200 per unit.");
  assert.deepEqual(mathAnnotations(html), []);
  assert.match(html, /\$100\nand \$200/);
});

test("literal dollar references do not consume adjacent equation delimiters", () => {
  for (const literal of ["$skill-creator", "$5", "$skill-creator costs $5"]) {
    const html = render(
      `Use ${literal}. Then $x + 1$ applies\nand $y = 2$ holds.`
    );
    assert.deepEqual(mathAnnotations(html), ["x + 1", "y = 2"]);
    assert.ok(html.includes(literal));
  }
});

test("intentional multiline inline math still renders", () => {
  const html = render("Compute $x +\ny = 2$ here.");
  assert.deepEqual(mathAnnotations(html), ["x +\ny = 2"]);
});

test("literal dollars cannot pair with explicit math or protected code", () => {
  const html = render(
    [
      String.raw`Use $skill-creator with \(x\), $$y$$ and ` + "`$HOME`.",
      String.raw`Then $jira-story-scrum-master and \[z = 2\].`,
      "",
      String.raw`\[`,
      String.raw`\text{cost \$5}`,
      String.raw`\]`,
    ].join("\n")
  );
  assert.deepEqual(mathAnnotations(html), [
    "x",
    "y",
    "z = 2",
    String.raw`\text{cost \$5}`,
  ]);
  assert.match(html, /<code[^>]*>\$HOME<\/code>/);
  assert.match(html, /\$skill-creator/);
  assert.match(html, /\$jira-story-scrum-master/);
});

// ── Literal characters that must not become formatting ─────────────────────

test("renders dunder identifiers literally instead of as bold", () => {
  const html = render("Open __init__.py and __pycache__/ now.");
  assert.match(html, /__init__\.py/);
  assert.match(html, /__pycache__\//);
  assert.doesNotMatch(html, /<strong>/);
});

test("renders dunder identifiers literally inside headings and tables", () => {
  assert.match(render("## __init__ and __main__"), /<h2>__init__ and __main__/);
  assert.match(render("| Method |\n| --- |\n| __init__ |"), />__init__</);
});

test("renders snake_case identifiers literally", () => {
  const html = render(
    "Fields customfield_10001, story_points_field and _private_var_."
  );
  assert.match(html, /customfield_10001/);
  assert.match(html, /story_points_field/);
  assert.match(html, /_private_var_/);
  assert.doesNotMatch(html, /<em>/);
});

test("still renders intentional emphasis", () => {
  const html = render("This is **bold**, *italic* and __also bold__.");
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<strong>also bold<\/strong>/);
});

test("renders currency amounts literally instead of as math", () => {
  const html = render("It costs $5 and then $10 more.");
  assert.equal(mathAnnotations(html).length, 0);
  assert.match(html, /\$5 and then \$10 more\./);
});

// ── Code blocks ────────────────────────────────────────────────────────────

test("renders a single-line fence as a block rather than an inline chip", () => {
  const html = render("```\nnpm install\n```");
  assert.match(html, /<pre[^>]*>/);
  assert.match(html, /npm install/);
});

test("renders an indented code block as a block", () => {
  assert.match(render("    npm install"), /<pre[^>]*>/);
});

test("labels code blocks as focusable regions for keyboard scrolling", () => {
  const html = render("```js\nfoo();\n```");
  assert.match(html, /role="region"/);
  assert.match(html, /aria-label="Code block \(js\)"/);
  assert.match(html, /tabindex="0"/i);
});

test("lazy highlighted code reserves wrapped lines while plain code can scroll", () => {
  const text = "a".repeat(300);
  assert.match(
    render(`\`\`\`js\n${text}\n\`\`\``),
    /white-space:pre-wrap;word-break:break-all/
  );
  assert.match(render(`\`\`\`\n${text}\n\`\`\``), /white-space:pre/);
});

test("never rewrites math-like or emphasis-like text inside code", () => {
  const html = render(
    [
      "```python",
      "value = matrix[a=1]  # $5 and $10",
      "def __init__(self): ...",
    ]
      .join("\n")
      .concat("\n```")
  );
  assert.match(html, /matrix\[a=1\]/);
  assert.match(html, /\$5 and \$10/);
  assert.match(html, /__init__/);
  assert.equal(mathAnnotations(html).length, 0);
});

test("keeps inline code spans verbatim", () => {
  const html = render("Use `df[x == 1]` and `__init__` here.");
  assert.match(html, /<code[^>]*>df\[x == 1\]<\/code>/);
  assert.match(html, /<code[^>]*>__init__<\/code>/);
});

// ── Structural markdown ────────────────────────────────────────────────────

test("keeps footnote links in the current document", () => {
  const html = render("A claim[^1].\n\n[^1]: The note.");
  const footnoteLink = /<a\b[^>]*href="#user-content-fn-1"[^>]*>/.exec(html);
  assert.ok(footnoteLink, "expected a footnote reference link");
  assert.doesNotMatch(footnoteLink[0], /target="_blank"/);
});

test("opens external links in a new tab safely", () => {
  const html = render("See [docs](https://example.com/a_b_c).");
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /href="https:\/\/example\.com\/a_b_c"/);
});

test("drops links and images with unsafe URL schemes", () => {
  assert.doesNotMatch(render("[x](javascript:alert(1))"), /href=/);
  assert.doesNotMatch(render("![x](javascript:alert(1))"), /<img/);
});

test("renders task lists without doubling markers", () => {
  const html = render("- [ ] open\n- [x] closed");
  assert.match(html, /contains-task-list/);
  assert.match(html, /task-list-item/);
  assert.match(html, /type="checkbox"/);
});

test("renders strikethrough and horizontal rules", () => {
  assert.match(render("This is ~~gone~~."), /<del[^>]*>gone<\/del>/);
  assert.match(render("above\n\n---\n\nbelow"), /<hr[^>]*\/>/);
});

test("renders GFM tables as a labelled scrollable region", () => {
  const html = render("| a | b |\n| --- | --- |\n| 1 | 2 |");
  assert.match(html, /data-slot="markdown-table"/);
  assert.match(html, /aria-label="Markdown table"/);
  assert.match(html, /<table/);
  assert.match(html, /w-max min-w-full/);
  assert.match(html, /<th scope="col">a<\/th>/);
  assert.match(html, /tabindex="0"[^>]+overflow-auto/);
});

test("structured results use the same labelled table viewport", () => {
  const html = renderToStaticMarkup(
    React.createElement(StructuredToolResult, {
      presentation: {
        title: "Checks",
        blocks: [{ type: "table", columns: ["Status"], rows: [["Passed"]] }],
      },
    })
  );
  assert.match(
    html,
    /aria-label="Checks table" tabindex="0"[^>]+overflow-auto/
  );
  assert.match(html, /<th scope="col">Status<\/th>/);
  assert.match(html, /<td>Passed<\/td>/);
});

test("preserves inline code pipes and column alignment in assistant tables", () => {
  const content = [
    "### Conclusion",
    "| `A | B` | Result |",
    "| :--- | ---: |",
    "| ``run `x` | sort`` | **Passed** |",
    "| `a \\| b` | Done |",
  ].join("\n");

  for (const isStreaming of [true, false]) {
    const html = renderToStaticMarkup(
      React.createElement(MarkdownContent, { content, isStreaming })
    );
    assert.match(
      html,
      /<th[^>]*text-align:left[^>]*><code[^>]*>A \| B<\/code>/
    );
    assert.match(html, /<th[^>]*text-align:right[^>]*>Result<\/th>/);
    assert.match(html, /<td[^>]*><code[^>]*>run `x` \| sort<\/code><\/td>/);
    assert.match(
      html,
      /<td[^>]*text-align:right[^>]*><strong>Passed<\/strong>/
    );
    assert.match(html, /<code[^>]*>a \| b<\/code>/);
  }
});

test("keeps malformed table examples verbatim in code and document previews", () => {
  const content = "| `A | B` | Result |\n| --- | --- |\n| one | two |";
  const code = render(`\`\`\`\n${content}\n\`\`\``);
  assert.doesNotMatch(code, /<table/);
  assert.ok(code.includes(content));
  const document = renderToStaticMarkup(
    React.createElement(MarkdownContent, { content, mode: "document" })
  );
  assert.doesNotMatch(document, /<table/);
});

test("preserves numbered-list starts in middleware documents", () => {
  assert.match(
    render("7. Continue investigation\n8. Verify the result"),
    /<ol[^>]*start="7"/
  );
});

test("keeps footnote return targets and accessible reference attributes", () => {
  const html = render("A claim[^1].\n\n[^1]: The note.");
  assert.match(html, /id="user-content-fnref-1"/);
  assert.match(html, /<li\b[^>]*id="user-content-fn-1"/);
  assert.match(html, /aria-describedby="footnote-label"/);
  assert.match(html, /aria-label="Back to reference 1"/);
});

test("document mode preserves intentional Markdown emphasis and literal brackets", () => {
  const html = renderToStaticMarkup(
    React.createElement(MarkdownContent, {
      content: "__API__\n\n[x=1]",
      mode: "document",
    })
  );
  assert.match(html, /<strong>API<\/strong>/);
  assert.match(html, /\[x=1\]/);
  assert.equal(mathAnnotations(html).length, 0);
});
