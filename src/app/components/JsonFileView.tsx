"use client";

import React, { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { FILE_PREVIEW_CHARACTERS } from "@/lib/file-preview";
import { jsonLines, type JsonLine } from "@/lib/json-file-preview";
import { useJsonFolds } from "@/app/hooks/useJsonFolds";
import { cn } from "@/lib/utils";

function tokenClass(value: string) {
  if (value.startsWith('"')) return "token string";
  if (/^[-\d]/.test(value)) return "token number";
  if (/^(true|false|null)$/.test(value)) return "token keyword";
  return "";
}

function childCount(row: JsonLine) {
  const unit = row.value === "[" ? "item" : "field";
  return `${row.children} ${unit}${row.children === 1 ? "" : "s"}`;
}

interface JsonFileViewSharedProps {
  label?: string;
  className?: string;
  fallbackClassName?: string;
  id?: string;
  hidden?: boolean;
}

type JsonFileViewProps = JsonFileViewSharedProps &
  (
    | {
        rows: JsonLine[];
        collapsed: Set<number>;
        toggle: (index: number) => void;
        text?: undefined;
        requireNested?: undefined;
      }
    | {
        text: string;
        requireNested?: boolean;
        rows?: undefined;
        collapsed?: undefined;
        toggle?: undefined;
      }
  );

export const JsonFileView = React.memo(function JsonFileView({
  rows: controlledRows,
  collapsed: controlledCollapsed,
  toggle: controlledToggle,
  text,
  requireNested = false,
  label = "Formatted JSON",
  className,
  fallbackClassName,
  id,
  hidden,
}: JsonFileViewProps) {
  const parsedRows = useMemo(() => {
    if (controlledRows !== undefined) return controlledRows;
    if (
      text === undefined ||
      text.length > FILE_PREVIEW_CHARACTERS ||
      (requireNested && !text.includes("\n    "))
    ) {
      return null;
    }
    return jsonLines(text);
  }, [controlledRows, text, requireNested]);
  const internalFolds = useJsonFolds(
    controlledCollapsed !== undefined ? null : parsedRows
  );
  const rows = parsedRows;
  const collapsed = controlledCollapsed ?? internalFolds.collapsed;
  const toggle = controlledToggle ?? internalFolds.toggle;

  if (!rows) {
    return (
      <pre
        id={id}
        role="region"
        aria-label={label}
        tabIndex={0}
        hidden={hidden}
        className={cn(
          "code-block focus-visible:ring-ring m-0 overflow-auto rounded-none border-none p-3 font-mono text-xs leading-6 wrap-anywhere whitespace-pre-wrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
          fallbackClassName
        )}
      >
        {text ?? ""}
      </pre>
    );
  }

  const visible = [];
  for (let i = 0; i < rows.length; i++) {
    visible.push(i);
    const end = rows[i].end;
    if (end !== undefined && collapsed.has(i)) i = end;
  }

  return (
    <pre
      id={id}
      hidden={hidden}
      className={cn("code-block file-code json-lines", className)}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <code>
        {visible.map((index) => {
          const { indent, key, value, comma, end } = rows[index];
          const folded = collapsed.has(index);
          const count = childCount(rows[index]);
          return (
            <span
              className="json-line"
              key={index}
              data-line={index + 1}
            >
              {end !== undefined && (
                <button
                  type="button"
                  className="json-fold"
                  aria-expanded={!folded}
                  aria-label={`${folded ? "Expand" : "Collapse"} ${key || (value === "[" ? "array" : "object")}, ${count}, line ${index + 1}`}
                  onClick={() => toggle(index)}
                >
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-4 motion-safe:transition-transform",
                      !folded && "rotate-90"
                    )}
                  />
                </button>
              )}
              <span
                className="json-indent"
                aria-hidden="true"
              >
                {indent}
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap">
                {key && (
                  <>
                    <span className="token function font-medium">{key}</span>
                    {": "}
                  </>
                )}
                <span className={tokenClass(value)}>{value}</span>
                {comma}
                {folded && end !== undefined && (
                  <>
                    <span className="bg-primary/10 text-primary mx-1 inline-block rounded-md px-1.5 font-sans text-xs select-none">
                      {count}
                    </span>
                    {rows[end].value}
                    {rows[end].comma}
                  </>
                )}
              </span>
            </span>
          );
        })}
      </code>
    </pre>
  );
});
