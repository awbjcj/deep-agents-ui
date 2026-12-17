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
import { JsonFileView } from "./JsonFileView";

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

function fieldKeyPath(parentKeyPath: string, key: string) {
  return `${parentKeyPath}\0${key}`;
}

/** Input fields start folded. Output starts expanded for scanning. */
export const ToolDataView = React.memo(function ToolDataView({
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
  const rawJson = useMemo(
    () => (raw ? JSON.stringify(value, null, 2) : ""),
    [raw, value]
  );
  const topInputKeys = useMemo(
    () =>
      input ? root.fields.map((field) => fieldKeyPath("", field.key)) : [],
    [input, root]
  );
  const [foldState, setFoldState] = useState(() => ({
    input,
    seen: new Set(topInputKeys),
    collapsed: new Set(topInputKeys),
  }));
  // Reconcile streaming/reordered keys by stable key path rather than index so
  // late-arriving input keys start folded while existing user toggles survive.
  let { collapsed } = foldState;
  if (foldState.input !== input) {
    const next = {
      input,
      seen: new Set(topInputKeys),
      collapsed: new Set(topInputKeys),
    };
    setFoldState(next);
    collapsed = next.collapsed;
  } else if (
    input &&
    topInputKeys.some((keyPath) => !foldState.seen.has(keyPath))
  ) {
    const seen = new Set(foldState.seen);
    const nextCollapsed = new Set(foldState.collapsed);
    for (const keyPath of topInputKeys) {
      if (!seen.has(keyPath)) {
        seen.add(keyPath);
        nextCollapsed.add(keyPath);
      }
    }
    setFoldState({ input, seen, collapsed: nextCollapsed });
    collapsed = nextCollapsed;
  }
  const branches = useMemo(() => {
    const paths: string[] = [];
    function visit(group: ToolGroup, parentKeyPath: string, depth: number) {
      group.fields.forEach((field) => {
        const keyPath = fieldKeyPath(parentKeyPath, field.key);
        if ((input && depth === 0) || field.group?.count) paths.push(keyPath);
        if (field.group) visit(field.group, keyPath, depth + 1);
      });
    }
    visit(root, "", 0);
    return paths;
  }, [input, root]);
  const title = input ? "Input" : "Output";
  const Icon = input ? ArrowUpRight : ArrowDownLeft;
  const rawLabel = input ? "Raw input" : "Raw result";

  const canExpand = branches.some((keyPath) => collapsed.has(keyPath));
  function toggle(keyPath: string) {
    setFoldState((current) => {
      const next = new Set(current.collapsed);
      if (!next.delete(keyPath)) next.add(keyPath);
      return { ...current, collapsed: next };
    });
  }
  const action = canExpand ? "Expand all" : "Collapse all";

  function renderGroup(
    group: ToolGroup,
    parentId: string,
    parentKeyPath: string,
    depth: number
  ): React.ReactNode {
    return (
      <>
        {group.fields.map((field, index) => {
          const domId = `${parentId}-${index}`;
          const keyPath = fieldKeyPath(parentKeyPath, field.key);
          const argument = input && depth === 0;
          const branch = field.group && field.group.count > 0;
          const open = !collapsed.has(keyPath);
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
                key={keyPath}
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
            <div key={keyPath}>
              <button
                type="button"
                className={cn(
                  "tool-data-toggle focus-visible:ring-ring active:bg-muted/70 hover:bg-muted/50 flex w-full items-center gap-2 rounded-md py-1 text-left font-medium focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  argument
                    ? "min-h-touch"
                    : "pointer-coarse:min-h-touch min-h-9"
                )}
                aria-label={field.label}
                aria-describedby={`${domId}-meta`}
                aria-expanded={open}
                aria-controls={open ? domId : undefined}
                onClick={() => toggle(keyPath)}
              >
                <ChevronRight
                  aria-hidden
                  className={cn(
                    "disclosure-motion text-muted-foreground size-4 shrink-0",
                    open && "rotate-90"
                  )}
                />
                {label}
                <span
                  id={`${domId}-meta`}
                  className="text-muted-foreground ml-auto shrink-0 pr-2 text-xs font-normal tabular-nums"
                >
                  {fieldType(field)}
                </span>
              </button>
              {open && (
                <div
                  id={domId}
                  className="tool-data-children"
                >
                  {branch && field.group ? (
                    renderGroup(field.group, domId, keyPath, depth + 1)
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
            onClick={() =>
              setFoldState((current) => ({
                ...current,
                collapsed: new Set(canExpand ? [] : branches),
              }))
            }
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
        <JsonFileView
          text={rawJson}
          label="Raw tool input"
          requireNested
          className="m-0 max-h-80 rounded-none border-none"
          fallbackClassName="max-h-80"
        />
      ) : (
        <div className="divide-border/70 divide-y px-2 py-1.5 @sm/data:px-3">
          {root.numericSummary !== undefined ? (
            <span className="block px-2 py-1 font-mono text-xs wrap-anywhere">
              {root.numericSummary}
            </span>
          ) : (
            renderGroup(root, id, "", 0)
          )}
        </div>
      )}
    </div>
  );
});
