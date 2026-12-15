"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import type { JsonLine } from "@/lib/json-file-preview";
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

export function JsonFileView({
  rows,
  collapsed,
  toggle,
  label = "Formatted JSON",
  className,
  id,
  hidden,
}: {
  label?: string;
  className?: string;
  id?: string;
  hidden?: boolean;
  rows: JsonLine[];
  collapsed: Set<number>;
  toggle: (index: number) => void;
}) {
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
}
