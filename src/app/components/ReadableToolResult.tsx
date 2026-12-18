"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { splitArtifactPaths } from "@/lib/artifact-links";

import type { ReadableToolResult as Result } from "@/lib/tool-result";
import { ToolDataView, ArtifactButton } from "./ToolDataView";
import { MarkdownContent } from "./MarkdownContent";
import { useFileOpener } from "./FileOpener";

/**
 * Literal tool text whose `/_artifacts/...` paths open the chat file viewer.
 * The text itself, brackets and punctuation included, stays verbatim.
 */
function ArtifactText({
  text,
  files,
}: {
  text: string;
  files?: Record<string, unknown>;
}) {
  const opener = useFileOpener();
  const parts = useMemo(
    () => (opener ? splitArtifactPaths(text) : null),
    [opener, text]
  );
  if (!opener || !parts) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        "path" in part && (!files || Object.hasOwn(files, part.path)) ? (
          <ArtifactButton
            key={index}
            path={part.path}
            label={part.raw}
          />
        ) : (
          <React.Fragment key={index}>
            {"path" in part ? part.raw : part.text}
          </React.Fragment>
        )
      )}
    </>
  );
}

/** Present tool text and structured metadata while retaining exact raw output. */
export function ReadableToolResult({
  result,
  compact = false,
  files,
}: {
  result: Result;
  compact?: boolean;
  files?: Record<string, unknown>;
}) {
  return (
    <section
      aria-label="Tool result"
      className="min-w-0 text-sm leading-6"
    >
      {result.kind === "preview" && (
        <p className="text-muted-foreground mb-2 text-xs">
          Preview is shortened. Open Raw result to see the complete output.
        </p>
      )}
      {result.kind === "markdown" ? (
        <MarkdownContent
          content={result.text}
          files={files}
          mode="document"
        />
      ) : result.kind === "data" &&
        result.value &&
        typeof result.value === "object" ? (
        <ToolDataView
          value={result.value}
          compact={compact}
          files={files}
        />
      ) : result.kind === "data" ? (
        <span>{String(result.value)}</span>
      ) : result.monospace || result.kind === "preview" ? (
        <pre
          aria-label="Tool result text"
          className={cn(
            "bg-muted/30 focus-visible:ring-ring m-0 overflow-auto overscroll-contain rounded-md p-3 wrap-anywhere wrap-break-word whitespace-pre-wrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
            result.kind === "preview" ? "max-h-40" : "max-h-128",
            result.monospace ? "font-mono text-xs" : "font-sans text-sm"
          )}
          role="region"
          tabIndex={0}
        >
          <ArtifactText
            text={result.text}
            files={files}
          />
        </pre>
      ) : (
        <div className="wrap-anywhere wrap-break-word whitespace-pre-wrap">
          <ArtifactText
            text={result.text}
            files={files}
          />
        </div>
      )}
    </section>
  );
}

/** Keep the complete response available without mounting it by default. */
export function RawToolResult({ result }: { result: unknown }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      className="group/raw mt-2"
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary className="min-h-touch text-muted-foreground hover:bg-muted/35 hover:text-foreground focus-visible:ring-ring active:bg-muted/50 flex cursor-pointer list-none items-center justify-between gap-3 rounded-md px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span>Raw result</span>
        <ChevronDown
          aria-hidden="true"
          className="disclosure-motion size-3.5 shrink-0 group-open/raw:rotate-180"
        />
      </summary>
      {expanded && (
        <pre
          aria-label="Raw tool result"
          className="border-border code-block focus-visible:ring-ring m-0 mt-1 max-h-[min(32rem,50dvh)] overflow-auto overscroll-contain rounded-md border p-3 font-mono text-xs leading-6 wrap-anywhere wrap-break-word whitespace-pre-wrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
          role="region"
          tabIndex={0}
        >
          {typeof result === "string"
            ? result
            : JSON.stringify(result, null, 2)}
        </pre>
      )}
    </details>
  );
}
