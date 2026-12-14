"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LayoutPanelLeft, Maximize2, Minimize2, Shield, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PanelTabs, type PanelTabDef } from "@/components/ui/panel-tabs";
import { panelTabPanelProps } from "@/components/ui/panel-tabs-utils";
import { cn } from "@/lib/utils";

/** Shared settings chrome adapts to the panel width, including resized panes. */
export function SettingsPanel<Id extends string>({
  title,
  tabs,
  active,
  onSelect,
  idPrefix,
  navigationLabel,
  onClose,
  expanded = false,
  onToggleExpanded,
  children,
}: {
  title: string;
  tabs: readonly PanelTabDef<Id>[];
  active: Id;
  onSelect: (id: Id) => void;
  idPrefix: "workspace" | "admin";
  navigationLabel: string;
  onClose: () => void;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<"strip" | "grid" | "side-grid" | "rail">(
    "grid"
  );
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const updateLayout = ({ width, height }: DOMRectReadOnly) => {
      // Reserve vertical space for the form and its actions below a two-column grid.
      const narrowGridHeight = 56 + 16 + Math.ceil(tabs.length / 2) * 48 + 144;
      // A single-column rail needs room for every destination.
      if (
        (idPrefix === "workspace" || expanded) &&
        width >= 720 &&
        height >= 80 + tabs.length * 48
      ) {
        setLayout("rail");
      } else if (width < 480 && height < narrowGridHeight) {
        setLayout("strip");
      } else {
        setLayout(width >= 480 && height <= 440 ? "side-grid" : "grid");
      }
    };
    const observer = new ResizeObserver(([entry]) => {
      updateLayout(entry.contentRect);
    });
    updateLayout(node.getBoundingClientRect());
    observer.observe(node);
    return () => observer.disconnect();
  }, [expanded, idPrefix, tabs.length]);
  const section = tabs.find((tab) => tab.id === active);
  const PanelIcon = idPrefix === "workspace" ? LayoutPanelLeft : Shield;

  return (
    <section
      ref={panel}
      data-accent={idPrefix === "workspace" ? "workspace" : "agent"}
      className="settings-panel bg-background @container/panel absolute inset-0 flex min-w-0 flex-col"
    >
      <header className="border-border bg-card flex min-h-14 shrink-0 items-center justify-between gap-3 border-b px-4 @lg/panel:px-6">
        <h2 className="flex items-center gap-3 text-xl leading-tight font-bold">
          <span className="section-symbol">
            <PanelIcon
              size={18}
              aria-hidden="true"
            />
          </span>
          {title}
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          {onToggleExpanded && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-touch"
              onClick={onToggleExpanded}
              aria-pressed={expanded}
              aria-label={`${
                expanded ? "Restore" : "Expand"
              } ${idPrefix} panel`}
            >
              {expanded ? (
                <Minimize2 aria-hidden="true" />
              ) : (
                <Maximize2 aria-hidden="true" />
              )}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-touch"
            onClick={onClose}
            aria-label={`Close ${idPrefix} panel`}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      </header>
      <div
        className={cn(
          "flex min-h-0 flex-1",
          (layout === "grid" || layout === "strip") && "flex-col"
        )}
      >
        <div
          data-slot="settings-nav"
          className={cn(
            "bg-card shrink-0",
            layout === "rail" &&
              "border-border w-52 overflow-y-auto border-r py-3",
            layout === "side-grid" &&
              "border-border w-[16.5rem] overflow-y-auto border-r py-1",
            layout === "grid" && "border-border border-b px-1 py-2",
            layout === "strip" && "border-border min-w-0 border-b py-1"
          )}
        >
          <PanelTabs
            tabs={tabs}
            value={active}
            onValueChange={onSelect}
            idPrefix={idPrefix}
            label={navigationLabel}
            variant="soft"
            activation="manual"
            layout={layout}
          />
        </div>
        <div
          {...panelTabPanelProps(idPrefix, active)}
          aria-describedby={
            section?.description ? `${idPrefix}-section-description` : undefined
          }
          className="focus-visible:ring-ring relative flex min-h-0 min-w-0 flex-1 flex-col focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
        >
          {section?.description && (
            <div
              key={active}
              className="settings-description border-border bg-card shrink-0 border-b @max-[18rem]/panel:sr-only [@media(max-height:600px)]:sr-only"
            >
              <p
                id={`${idPrefix}-section-description`}
                className="text-muted-foreground mx-auto w-full max-w-3xl px-4 py-3 text-sm leading-relaxed @lg/panel:px-6 @4xl/panel:max-w-5xl @6xl/panel:max-w-7xl @6xl/panel:px-8"
              >
                {section.description}
              </p>
            </div>
          )}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
