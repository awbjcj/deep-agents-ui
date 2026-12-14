"use client";

import React, { useEffect, useRef, useState } from "react";
import { Maximize2, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface TableViewportProps {
  children: React.ReactNode;
  label: string;
  expanded?: boolean;
  onOverflowChange?: (summary: string | null) => void;
}

function TableViewport({
  children,
  label,
  expanded,
  onOverflowChange,
}: TableViewportProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    const table = tableRef.current;
    if (!scroller || !table) return;

    const header = table.tHead;
    const measure = () => {
      const horizontal = scroller.scrollWidth > scroller.clientWidth;
      const vertical = scroller.scrollHeight > scroller.clientHeight;
      const headerHeight = header?.offsetHeight ?? 0;

      // Leave room for the data even when a long heading wraps over many lines.
      // Scroll focused links into view below the pinned header.
      if (header) {
        const pin = vertical && headerHeight < scroller.clientHeight / 2;
        header.style.position = pin ? "sticky" : "static";
        scroller.style.scrollPaddingTop = pin ? `${headerHeight}px` : "";
      }

      if (!onOverflowChange) return;
      const rows = table.tBodies[0]?.rows.length ?? 0;
      const columns = table.rows[0]?.cells.length ?? 0;
      onOverflowChange(
        horizontal || vertical
          ? `${rows} ${rows === 1 ? "row" : "rows"} · ${columns} ${columns === 1 ? "column" : "columns"}`
          : null
      );
    };

    if (typeof ResizeObserver === "undefined") return measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(table);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, [children, onOverflowChange]);

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        "markdown-table-viewport bg-card focus-visible:outline-ring @container min-h-0 w-full min-w-0 overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2",
        expanded
          ? "border-border flex-1 overscroll-contain border-t xl:rounded-lg xl:border"
          : "max-h-[clamp(9rem,68cqh,36rem)] overscroll-x-contain"
      )}
      onWheel={(event) => {
        // Scrolling back through rows shouldn't turn off transcript following.
        if (expanded || (event.deltaY < 0 && event.currentTarget.scrollTop > 0))
          event.stopPropagation();
      }}
    >
      <table
        ref={tableRef}
        className="my-0 w-max min-w-full border-separate border-spacing-0 text-left text-sm leading-6 tabular-nums"
      >
        {children}
      </table>
    </div>
  );
}

/** The frame follows the message width. Only the table inside it can grow wider. */
export function MarkdownTable({
  children,
  ariaLabel = "Markdown table",
}: {
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  const [summary, setSummary] = useState<string | null>(null);

  return (
    <div
      data-slot="markdown-table"
      data-overflows={summary ? "true" : undefined}
      className="not-prose border-border bg-card my-4 w-full min-w-0 overflow-hidden rounded-lg border shadow-xs first:mt-0 last:mb-0"
    >
      {summary && (
        <Dialog>
          <div
            data-slot="markdown-table-toolbar"
            className="border-border flex items-center justify-between gap-2 border-b py-1 pr-1.5 pl-3"
          >
            <span className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums">
              <Table2
                className="text-aptiv-action size-4 shrink-0"
                aria-hidden="true"
              />
              {summary}
            </span>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Expand ${ariaLabel.toLowerCase()}`}
                className="text-aptiv-action pointer-coarse:min-h-touch text-xs"
              >
                <Maximize2
                  className="size-3.5"
                  aria-hidden="true"
                />
                Expand
              </Button>
            </DialogTrigger>
          </div>
          <DialogContent className="flex max-h-dvh w-full flex-col gap-3 overflow-hidden rounded-none border-0 p-0 sm:max-w-none sm:p-0 xl:max-h-[90dvh] xl:max-w-[96vw] xl:rounded-2xl xl:border xl:p-5">
            <DialogHeader className="shrink-0 pt-4 pr-12 pl-4 xl:pt-0 xl:pl-0">
              <DialogTitle>{ariaLabel}</DialogTitle>
              <DialogDescription>{summary}</DialogDescription>
            </DialogHeader>
            <TableViewport
              expanded
              label={`Expanded ${ariaLabel.toLowerCase()}`}
            >
              {children}
            </TableViewport>
          </DialogContent>
        </Dialog>
      )}
      <TableViewport
        label={ariaLabel}
        onOverflowChange={setSummary}
      >
        {children}
      </TableViewport>
    </div>
  );
}
