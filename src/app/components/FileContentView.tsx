"use client";

import React, { Suspense, useMemo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown, Info, WrapText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fileLanguage, filePreview, isMarkdownFile } from "@/lib/file-preview";
import { jsonFilePreview, jsonLines } from "@/lib/json-file-preview";
import { cn } from "@/lib/utils";
import {
  defaultMarkdownViewMode,
  markdownPreviewContent,
} from "@/app/utils/artifactPreview";
import { JsonFileView } from "./JsonFileView";
import { MarkdownContent } from "./MarkdownContent";
import { ThemedSyntaxHighlighter } from "./ThemedSyntaxHighlighter";

function SourceView({
  text,
  language,
  wrap,
}: {
  text: string;
  language: string;
  wrap: boolean;
}) {
  const plain = (
    <pre
      role="region"
      aria-label="File source"
      tabIndex={0}
      className={cn(
        "code-block file-code",
        wrap && "wrap-anywhere whitespace-pre-wrap"
      )}
    >
      <code>{text}</code>
    </pre>
  );
  if (language === "text" || text.length > 20_000) return plain;

  return (
    <Suspense fallback={plain}>
      <ThemedSyntaxHighlighter
        language={language}
        className="file-code"
        role="region"
        aria-label="File source"
        tabIndex={0}
        codeTagProps={{ style: { overflowWrap: "anywhere" } }}
        // Block rows keep long tokens intact beside the number gutter.
        lineProps={{
          style: {
            display: "block",
            position: "relative",
            paddingLeft: "3.5em",
          },
        }}
        lineNumberStyle={{ position: "absolute", left: 0, width: "3em" }}
        showLineNumbers
        wrapLines
        wrapLongLines={wrap}
      >
        {text}
      </ThemedSyntaxHighlighter>
    </Suspense>
  );
}

/** Keep expensive document work independent of dialog actions and draft state. */
export const FileContentView = React.memo(function FileContentView({
  path,
  content,
  kind,
}: {
  path: string;
  content: string;
  kind?: "json" | "markdown";
}) {
  const language = kind ?? fileLanguage(path);
  const isJson = language === "json";
  const isMarkdown = kind ? kind === "markdown" : isMarkdownFile(path);
  const preview = useMemo(() => filePreview(content), [content]);
  const [showSource, setShowSource] = useState(
    () => isMarkdown && defaultMarkdownViewMode(path, preview) === "source"
  );
  const [wrap, setWrap] = useState(true);
  const json = useMemo(
    () => (isJson ? jsonFilePreview(content) : null),
    [isJson, content]
  );
  const rows = useMemo(
    () => (json && !json.invalid ? jsonLines(json.text) : null),
    [json]
  );
  // Line numbers belong to one snapshot. A live update can move every key.
  const [folds, setFolds] = useState({ rows, collapsed: new Set<number>() });
  if (folds.rows !== rows) setFolds({ rows, collapsed: new Set() });
  const { collapsed } = folds;
  const branches =
    rows?.flatMap((row, i) => (i > 0 && row.end !== undefined ? [i] : [])) ??
    [];
  const foldAction = collapsed.size ? "Expand all" : "Collapse all";
  const formatted = !showSource && json && !json.invalid;
  const document = isMarkdown && !showSource;
  const text = formatted ? json.text : preview;
  const truncated = formatted
    ? json.truncated
    : preview.length < content.length;
  const markdown = useMemo(
    () => (isMarkdown ? markdownPreviewContent(path, preview) : ""),
    [isMarkdown, path, preview]
  );
  const label = isMarkdown
    ? "Markdown"
    : language === "text"
      ? "Plain text"
      : language.toUpperCase();
  const lineCount = text.split("\n").length;

  function toggle(index: number) {
    const next = new Set(collapsed);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setFolds({ rows, collapsed: next });
  }

  return (
    <div className="border-border bg-card @container flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border">
      <div className="border-border bg-muted/40 flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-1.5 @sm:px-3">
        {(isMarkdown || isJson) && (
          <div
            role="group"
            aria-label="File view"
            className="bg-muted flex gap-0.5 rounded-lg p-0.5"
          >
            {[false, true].map((source) => (
              <Button
                key={String(source)}
                size="sm"
                variant="ghost"
                className="text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground h-8 px-2.5 text-xs aria-pressed:shadow-sm @sm:px-3"
                aria-pressed={showSource === source}
                onClick={() => setShowSource(source)}
              >
                {source ? "Source" : isJson ? "Formatted" : "Preview"}
              </Button>
            ))}
          </div>
        )}
        <span
          className={cn(
            "text-muted-foreground px-1 text-xs tabular-nums",
            (isMarkdown || isJson) && "hidden @md:inline"
          )}
        >
          {label}
          {!truncated &&
            !document &&
            ` · ${lineCount.toLocaleString()} ${lineCount === 1 ? "line" : "lines"}`}
        </span>
        {formatted && rows
          ? branches.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto text-xs"
                onClick={() =>
                  setFolds({
                    rows,
                    collapsed: collapsed.size ? new Set() : new Set(branches),
                  })
                }
                aria-label={foldAction}
                title={foldAction}
              >
                {collapsed.size ? (
                  <ChevronsUpDown aria-hidden />
                ) : (
                  <ChevronsDownUp aria-hidden />
                )}
                <span className="hidden @sm:inline">{foldAction}</span>
              </Button>
            )
          : !document && (
              <Button
                variant="ghost"
                size="sm"
                className="aria-pressed:bg-primary/10 aria-pressed:text-primary ml-auto text-xs"
                aria-label="Wrap lines"
                title="Wrap lines"
                aria-pressed={wrap}
                onClick={() => setWrap(!wrap)}
              >
                <WrapText aria-hidden />
                <span className="hidden @sm:inline">Wrap lines</span>
              </Button>
            )}
      </div>
      <ScrollArea
        key={String(showSource)}
        className={cn(
          "min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!",
          !document && "bg-(--code-block-bg)"
        )}
      >
        {(truncated || (!showSource && json?.invalid)) && (
          <p
            role="status"
            className="border-border bg-card text-muted-foreground flex items-start gap-2 border-b px-4 py-3 text-sm"
          >
            <Info
              aria-hidden
              className="mt-0.5 size-4 shrink-0"
            />
            {json?.invalid
              ? "This file contains incomplete or invalid JSON. Showing the original source."
              : formatted
                ? "Preview is shortened. Copy or download the complete file."
                : `Preview is shortened to ${preview.length.toLocaleString()} of ${content.length.toLocaleString()} characters. Copy or download the complete file.`}
          </p>
        )}
        {document ? (
          <article className="file-document mx-auto max-w-[50rem] px-4 py-5 @sm:p-7 @2xl:p-10">
            <MarkdownContent
              content={markdown}
              mode="document"
            />
          </article>
        ) : formatted && rows ? (
          <JsonFileView
            rows={rows}
            collapsed={collapsed}
            toggle={toggle}
          />
        ) : (
          <SourceView
            text={text}
            language={isMarkdown ? "text" : language}
            wrap={wrap}
          />
        )}
      </ScrollArea>
    </div>
  );
});
