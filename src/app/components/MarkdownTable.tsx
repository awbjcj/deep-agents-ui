"use client";

import React, { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const TABLE_CLASS =
  "my-0 w-max min-w-full border-collapse text-sm leading-relaxed " +
  "[&_strong]:font-semibold [&_strong]:text-current " +
  "[&_em]:text-current [&_em]:italic " +
  "[&_code]:border-border/60 [&_code]:rounded-sm [&_code]:border " +
  "[&_code]:bg-background [&_code]:px-1 [&_code]:py-0.5 " +
  "[&_code]:font-mono [&_code]:text-[0.95em] [&_code]:font-medium";

interface TableMetrics {
  overflows: boolean;
  columnCount: number;
}

/**
 * Renders a Markdown table with automatic canvas breakout (via `.markdown-table-shell`
 * inside `.markdown-wide-tables`) and an expand-to-dialog view when horizontal
 * scrolling is still needed for very wide or dense tables.
 */
export function MarkdownTable({
  children,
  ariaLabel = "Markdown table",
}: {
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [metrics, setMetrics] = useState<TableMetrics>({
    overflows: false,
    columnCount: 0,
  });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!scroller || !table) return;

    const measure = () => {
      const overflows = scroller.scrollWidth > scroller.clientWidth + 2;
      const firstRow = table.querySelector("tr");
      const columnCount = firstRow ? firstRow.children.length : 0;
      setMetrics((previous) =>
        previous.overflows === overflows && previous.columnCount === columnCount
          ? previous
          : { overflows, columnCount }
      );
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(table);
    return () => observer.disconnect();
  }, [children]);

  return (
    <div
      data-slot="markdown-table"
      data-overflows={metrics.overflows ? "true" : undefined}
      className="markdown-table-shell not-prose border-border bg-secondary my-4 max-w-full overflow-hidden rounded-lg border shadow-xs"
    >
      {metrics.overflows && (
        <div
          data-slot="markdown-table-toolbar"
          className="border-border/80 bg-card/85 flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        >
          <span className="text-muted-foreground min-w-0 truncate">
            {metrics.columnCount > 0
              ? `${metrics.columnCount} columns · Scroll horizontally`
              : "Scroll horizontally"}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setExpanded(true)}
            aria-label={`Expand ${ariaLabel.toLowerCase()}`}
            className="text-muted-foreground hover:text-foreground pointer-coarse:min-h-touch h-7 shrink-0 gap-1.5 px-2 text-xs font-medium"
          >
            <Maximize2
              className="size-3.5"
              aria-hidden="true"
            />
            Expand
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        className="focus-visible:ring-ring max-w-full overflow-x-auto overscroll-x-contain focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
      >
        {/* Re-assert inline-text emphasis inside table cells. The `not-prose`
            wrapper above strips ALL prose-internal styles (intentional, to
            stop prose padding/margins from disrupting table layout), but
            that also kills strong/em/code styling — so we explicitly opt
            those back in for descendants of the table. */}
        <table
          ref={tableRef}
          className={TABLE_CLASS}
        >
          {children}
        </table>
      </div>
      {expanded && (
        <Dialog
          open={expanded}
          onOpenChange={setExpanded}
        >
          <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[96vw] flex-col gap-3 overflow-hidden p-4 sm:max-w-[96vw] sm:p-5">
            <DialogHeader className="shrink-0">
              <DialogTitle>{ariaLabel}</DialogTitle>
              <DialogDescription>
                {metrics.columnCount > 0
                  ? `${metrics.columnCount} columns · Scroll to inspect all rows and columns.`
                  : "Scroll to inspect all rows and columns."}
              </DialogDescription>
            </DialogHeader>
            <div
              role="region"
              aria-label={`Expanded ${ariaLabel.toLowerCase()}`}
              tabIndex={0}
              className="border-border bg-secondary focus-visible:ring-ring min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg border focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
            >
              <table
                className={cn(
                  TABLE_CLASS,
                  "[&_thead_th]:bg-tertiary [&_td]:max-w-[min(44rem,80vw)] [&_th]:max-w-[min(32rem,75vw)] [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10"
                )}
              >
                {children}
              </table>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
