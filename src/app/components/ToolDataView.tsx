"use client";

import React, { useId, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toolData, type ToolField, type ToolGroup } from "@/lib/tool-data";
import { attachmentDisplayName } from "@/lib/uploads";
import { useFileOpener } from "./FileOpener";

export function ArtifactButton({
  path,
  label,
}: {
  path: string;
  label: string;
}) {
  const opener = useFileOpener();
  if (!opener) return <>{label}</>;
  return (
    <button
      type="button"
      title={`Open ${attachmentDisplayName(path)}`}
      onClick={() => opener.open(path)}
      className="text-primary focus-visible:ring-ring inline text-left wrap-anywhere underline underline-offset-2 [font:inherit] hover:no-underline focus-visible:ring-2 focus-visible:outline-none"
    >
      {label}
    </button>
  );
}

function countLabel({ list, count }: ToolGroup) {
  return `${count} ${list ? "item" : "field"}${count === 1 ? "" : "s"}`;
}

function fieldType({ group, value }: ToolField) {
  if (group) return countLabel(group);
  return value === null ? "null" : typeof value;
}

function Value({
  field,
  files,
}: {
  field: ToolField;
  files?: Record<string, unknown>;
}) {
  const { value, key, group } = field;
  if (group)
    return (
      <span className="text-muted-foreground">
        {group.list ? "No items (empty list)" : "No fields (empty object)"}
      </span>
    );
  if (
    key === "artifact_path" &&
    typeof value === "string" &&
    value.startsWith("/_artifacts/") &&
    files &&
    Object.hasOwn(files, value)
  ) {
    return (
      <ArtifactButton
        path={value}
        label={attachmentDisplayName(value)}
      />
    );
  }
  return (
    <span
      className={cn(
        "min-w-0 wrap-anywhere whitespace-pre-wrap",
        typeof value === "number" &&
          "font-mono text-(--code-number) tabular-nums",
        typeof value === "boolean" && "font-mono text-(--code-keyword)",
        value === null && "text-muted-foreground font-mono italic"
      )}
    >
      {value === "" ? '""' : String(value)}
    </span>
  );
}

/** Input fields start folded. Output starts expanded for scanning. */
export function ToolDataView({
  value,
  input = false,
  compact = false,
  files,
}: {
  value: object;
  input?: boolean;
  compact?: boolean;
  files?: Record<string, unknown>;
}) {
  const id = useId();
  const root = useMemo(() => toolData(value, compact), [value, compact]);
  const [raw, setRaw] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => new Set(input ? root.fields.map((_, i) => `${id}-${i}`) : [])
  );
  const branches = useMemo(() => {
    const paths: string[] = [];
    function visit(group: ToolGroup, parent: string) {
      group.fields.forEach((field, i) => {
        const path = `${parent}-${i}`;
        if ((input && parent === id) || field.group?.count) paths.push(path);
        if (field.group) visit(field.group, path);
      });
    }
    visit(root, id);
    return paths;
  }, [id, input, root]);
  const title = input ? "Input" : "Output";
  const Icon = input ? ArrowUpRight : ArrowDownLeft;
  const rawLabel = input ? "Raw input" : "Raw result";

  const canExpand = branches.some((path) => collapsed.has(path));
  function toggle(path: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }
  const action = canExpand ? "Expand all" : "Collapse all";

  function renderGroup(
    group: ToolGroup,
    parent: string,
    depth: number
  ): React.ReactNode {
    return (
      <>
        {group.fields.map((field, index) => {
          const path = `${parent}-${index}`;
          const argument = input && depth === 0;
          const branch = field.group && field.group.count > 0;
          const open = !collapsed.has(path);
          const label = (
            <span
              className={cn(
                "min-w-0 wrap-anywhere whitespace-pre-wrap",
                !compact && "font-mono text-[length:var(--font-size-xxs)]"
              )}
            >
              {field.label}
            </span>
          );
          if (!branch && !argument) {
            return (
              <div
                key={path}
                className="tool-data-leaf"
              >
                <span className="text-muted-foreground min-w-0">{label}</span>
                {field.value !== undefined && (
                  <Value
                    field={field}
                    files={files}
                  />
                )}
              </div>
            );
          }

          return (
            <div key={path}>
              <button
                type="button"
                className={cn(
                  "tool-data-toggle focus-visible:ring-ring active:bg-muted/70 hover:bg-muted/50 flex w-full items-center gap-2 rounded-md py-1 text-left font-medium focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  argument
                    ? "min-h-touch"
                    : "pointer-coarse:min-h-touch min-h-9"
                )}
                aria-label={field.label}
                aria-expanded={open}
                aria-controls={open ? path : undefined}
                onClick={() => toggle(path)}
              >
                <ChevronRight
                  aria-hidden
                  className={cn(
                    "disclosure-motion text-muted-foreground size-4 shrink-0",
                    open && "rotate-90"
                  )}
                />
                {label}
                <span className="text-muted-foreground ml-auto shrink-0 pr-2 text-xs font-normal tabular-nums">
                  {fieldType(field)}
                </span>
              </button>
              {open && (
                <div
                  id={path}
                  className="tool-data-children"
                >
                  {branch && field.group ? (
                    renderGroup(field.group, path, depth + 1)
                  ) : (
                    <div
                      role="region"
                      aria-label={`${field.label} argument value`}
                      tabIndex={0}
                      className="focus-visible:ring-ring max-h-80 overflow-auto rounded-md py-1.5 font-mono text-xs wrap-anywhere focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <Value field={field} />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {group.count > group.fields.length && (
          <p className="text-muted-foreground px-2 py-1 text-xs">
            Showing {group.fields.length} of {group.count} entries. Open{" "}
            {rawLabel} for the rest.
          </p>
        )}
        {!group.count && (
          <p className="text-muted-foreground px-2 py-1">
            {group.list ? "No items (empty list)" : "No fields (empty object)"}
          </p>
        )}
      </>
    );
  }

  return (
    <div
      role="group"
      aria-label={`Tool ${title.toLowerCase()}`}
      className="border-border bg-card @container/data min-w-0 overflow-hidden rounded-xl border text-sm leading-6"
    >
      <div className="bg-muted/45 border-border flex flex-wrap items-center gap-1 border-b px-2 py-1">
        <div className="mr-auto flex items-center gap-2 pl-1.5">
          <Icon
            aria-hidden
            className={cn(
              "size-4",
              input ? "text-(--code-function)" : "text-(--aptiv-action)"
            )}
          />
          <h4 className="text-sm font-semibold">{title}</h4>
          <span className="text-muted-foreground hidden text-xs tabular-nums @[21rem]/data:inline">
            {countLabel(root)}
          </span>
        </div>
        {!raw && branches.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`${action} ${title.toLowerCase()}`}
            title={action}
            className="text-muted-foreground pointer-coarse:min-h-touch text-xs"
            onClick={() => setCollapsed(new Set(canExpand ? [] : branches))}
          >
            {canExpand ? (
              <ChevronsUpDown aria-hidden />
            ) : (
              <ChevronsDownUp aria-hidden />
            )}
            <span className="hidden @[23rem]/data:inline">{action}</span>
          </Button>
        )}
        {input && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={rawLabel}
            aria-pressed={raw}
            onClick={() => setRaw(!raw)}
            className="text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground pointer-coarse:min-h-touch text-xs"
          >
            Raw
          </Button>
        )}
      </div>
      {raw ? (
        <pre
          role="region"
          aria-label="Raw tool input"
          tabIndex={0}
          className="code-block focus-visible:ring-ring m-0 max-h-80 overflow-auto rounded-none border-none p-3 font-mono text-xs leading-6 wrap-anywhere whitespace-pre-wrap focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
        >
          {JSON.stringify(value, null, 2)}
        </pre>
      ) : (
        <div className="divide-border/70 divide-y px-2 py-1.5 @sm/data:px-3">
          {compact &&
          Array.isArray(value) &&
          value.length > 0 &&
          value.every((entry) => typeof entry === "number") ? (
            <span className="block px-2 py-1 font-mono text-xs wrap-anywhere">
              {root.fields.map((field) => field.value).join(", ")}
              {root.fields.length < root.count && " … (see raw result)"}
            </span>
          ) : (
            renderGroup(root, id, 0)
          )}
        </div>
      )}
    </div>
  );
}
