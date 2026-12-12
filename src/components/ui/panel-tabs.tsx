"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface PanelTabDef<Id extends string = string> {
  id: Id;
  label: string;
  /** Brief purpose shown beside navigation in a wide settings panel. */
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  /**
   * Optional trailing count. Rendered into a fixed-min-width tabular slot so a
   * number arriving from a fetch cannot reflow the strip around it.
   */
  count?: number;
  /**
   * Marks a tab whose panel has nothing to show yet. It stays focusable and
   * carries `aria-disabled` rather than the `disabled` attribute: a tab a
   * keyboard user cannot reach is a destination that silently disappears, so
   * pair this with `disabledReason` to say why instead.
   */
  disabled?: boolean;
  /** Shown on hover/focus to explain an unavailable tab. */
  disabledReason?: string;
}

/**
 * `underline` is panel chrome — a full-width strip sitting on the header's
 * bottom border, with the Aptiv accent rail marking the active tab.
 * `soft` uses a quiet filled selection for settings navigation.
 * `segmented` is an in-section switch — an enclosed pill group used to flip
 * between views inside a section that already has its own heading.
 */
type PanelTabsVariant = "underline" | "soft" | "segmented";

/**
 * Automatic activation selects a tab as soon as it receives focus; manual
 * activation moves focus only, and the user commits with Enter/Space.
 *
 * WAI-ARIA recommends automatic *only* when the panel appears without
 * noticeable latency. Our panel-level tabs (Admin, Workspace) deliberately
 * mount one section at a time so an unopened section never runs its fetches —
 * arrowing across seven of those would fire every one of them. Those pass
 * `manual`. In-section switches over already-loaded local state stay
 * automatic, which is the more discoverable default.
 */
type PanelTabsActivation = "automatic" | "manual";
type PanelTabsLayout = "strip" | "grid" | "side-grid" | "rail";

interface PanelTabsProps<Id extends string> {
  tabs: readonly PanelTabDef<Id>[];
  value: Id;
  onValueChange: (id: Id) => void;
  /** Namespace for the generated tab/panel ids. Must match `panelTabPanelProps`. */
  idPrefix: string;
  /** Accessible name for the tablist. */
  label: string;
  variant?: PanelTabsVariant;
  activation?: PanelTabsActivation;
  /** Adapt a settings list to the width and height of its panel. */
  layout?: PanelTabsLayout;
  className?: string;
}

export function PanelTabs<Id extends string>({
  tabs,
  value,
  onValueChange,
  idPrefix,
  label,
  variant = "underline",
  activation = "automatic",
  layout = "strip",
  className,
}: PanelTabsProps<Id>) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const [focused, setFocused] = React.useState<Id | null>(null);

  React.useLayoutEffect(() => {
    if (layout === "strip" && variant === "soft") {
      listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
  }, [layout, value, variant]);

  const focusTab = React.useCallback(
    (id: Id) => {
      const el = listRef.current?.querySelector<HTMLButtonElement>(
        `#${CSS.escape(`${idPrefix}-tab-${id}`)}`
      );
      el?.focus();
      // Keep a keyboard-focused tab visible in both scrolling strips and
      // compact wrapped layouts (WCAG 2.4.11 Focus Not Obscured).
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    [idPrefix]
  );

  const onKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      let nextIndex = -1;
      const vertical = layout === "rail";
      if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) {
        nextIndex = (currentIndex + 1) % tabs.length;
      } else if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) {
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      }
      if (nextIndex === -1) return;
      event.preventDefault();
      const next = tabs[nextIndex]!;
      if (activation === "automatic" && !next.disabled) onValueChange(next.id);
      focusTab(next.id);
    },
    [activation, focusTab, onValueChange, tabs, layout]
  );

  const isUnderline = variant === "underline";
  const isPanel = variant !== "segmented";
  const isSoft = variant === "soft";
  const isGrid = isPanel && layout === "grid";
  const isSideGrid = isPanel && layout === "side-grid";
  const isRail = isPanel && layout === "rail";

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      aria-orientation={isRail ? "vertical" : "horizontal"}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(null);
      }}
      className={cn(
        isPanel
          ? isRail
            ? "flex min-w-0 flex-col gap-1 px-3"
            : isGrid
              ? "grid min-w-0 auto-rows-fr grid-cols-2 items-stretch gap-1 px-2 @[22.5rem]/panel:grid-cols-6 @[29rem]/panel:grid-cols-4 @[22.5rem]/panel:@max-[29rem]/panel:[&>button]:col-span-2 @[22.5rem]/panel:@max-[29rem]/panel:[&>button:nth-last-child(-n+2)]:col-span-3"
              : isSideGrid
                ? "grid min-w-0 grid-cols-2 gap-0.5 px-1"
                : "flex min-w-0 items-end gap-1.5 overflow-x-auto overscroll-x-contain px-4"
          : "border-border bg-muted/35 grid auto-cols-fr grid-flow-col rounded-md border p-1",
        isSoft && layout === "strip" && "[scrollbar-width:thin] gap-1 px-2",
        isUnderline &&
          layout === "strip" &&
          "scrollbar-none [&::-webkit-scrollbar]:hidden",
        isGrid &&
          tabs.length === 10 &&
          "@[31rem]/panel:grid-cols-5 @[29rem]/panel:@max-[31rem]/panel:[&>button:nth-last-child(-n+2)]:col-span-2 @[22.5rem]/panel:@max-[29rem]/panel:[&>button:nth-last-child(-n+4)]:col-span-3",
        className
      )}
    >
      {tabs.map((tab, index) => {
        const Icon = tab.icon;
        const isActive = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-slot="panel-tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={isActive}
            // Only the selected panel is mounted, so only the selected tab
            // advertises a controlled region. Pointing at an id that is not in
            // the document promises assistive tech a destination it cannot
            // reach — the exact defect this strip replaced.
            aria-controls={isActive ? `${idPrefix}-panel-${tab.id}` : undefined}
            aria-disabled={tab.disabled || undefined}
            title={tab.disabled ? tab.disabledReason : undefined}
            // Roving tabindex: the strip is a single stop in the page tab
            // order, and arrow keys move within it.
            tabIndex={(focused ?? value) === tab.id ? 0 : -1}
            onFocus={() => setFocused(tab.id)}
            onClick={() => {
              if (!tab.disabled) onValueChange(tab.id);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "group relative inline-flex items-center justify-center gap-1.5 text-center font-medium whitespace-nowrap motion-safe:in-data-pointer-input:transition-colors",
              "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
              isPanel
                ? cn(
                    "shrink-0 rounded-t-md px-3 py-2.5 text-xs tracking-normal normal-case @[480px]/panel:text-sm",
                    !isSideGrid && "min-h-touch",
                    isGrid &&
                      "w-full min-w-0 justify-start gap-1 px-1.5 py-1 text-xs @[22.5rem]/panel:flex-col @[22.5rem]/panel:justify-center @[22.5rem]/panel:px-1 @[22.5rem]/panel:py-1.5",
                    isSideGrid &&
                      "min-h-9 min-w-0 justify-start gap-1 px-1 py-1 text-xs @[480px]/panel:text-xs",
                    isRail &&
                      "w-full justify-start gap-2 rounded-md px-3 text-sm"
                  )
                : "h-8 justify-center rounded-sm px-3 text-xs",
              isSoft && "rounded-md",
              isActive
                ? isSoft
                  ? "text-foreground bg-(--workspace-surface) font-semibold"
                  : isRail
                    ? "text-foreground bg-(--workspace-surface)"
                    : isUnderline
                      ? "text-foreground bg-(--workspace-surface)"
                      : "text-foreground bg-(--workspace-surface) shadow-sm"
                : isPanel
                  ? "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              tab.disabled &&
                "hover:text-muted-foreground cursor-not-allowed opacity-40 hover:bg-transparent"
            )}
          >
            {Icon ? (
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  (isGrid || isSideGrid) && "size-4"
                )}
                aria-hidden="true"
              />
            ) : null}
            <span
              data-slot="panel-tab-label"
              className={cn(
                isGrid || isSideGrid || isRail
                  ? "whitespace-nowrap"
                  : "min-w-0 wrap-break-word whitespace-normal",
                isRail || isSideGrid ? "text-left" : "text-center"
              )}
            >
              {tab.label}
            </span>
            {tab.count !== undefined ? (
              <span
                className={cn(
                  "min-w-[1.5ch] shrink-0 text-center font-mono text-xs tabular-nums",
                  isActive ? "text-foreground/70" : "text-muted-foreground"
                )}
              >
                {tab.count}
              </span>
            ) : null}
            {isUnderline && !isRail ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute right-0 -bottom-px left-0 h-[2.5px] rounded-t-full motion-safe:in-data-pointer-input:transition-opacity",
                  isActive ? "opacity-100" : "opacity-0"
                )}
                style={{ background: "var(--aptiv-orange)" }}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
