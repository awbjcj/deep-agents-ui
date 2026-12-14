import { cn } from "@/lib/utils";

/** Press feedback shared by composer controls; keyboard activation stays still. */
export const PRESS_FEEDBACK =
  "[transition-timing-function:var(--ease-out)] pointer-press:duration-150 pointer-press:scale-[0.97] focus-visible:transition-none";

/**
 * Ghost select trigger for the composer toolbar: no resting background, a
 * tint only on hover or while its menu is open. Pair with a tone class.
 */
export const COMPOSER_TRIGGER = cn(
  "pointer-fine:h-9 w-auto gap-1.5 rounded-lg border-transparent bg-transparent px-2 text-xs shadow-none transition-[color,background-color,scale] duration-100 motion-reduce:transition-none [&>svg]:h-3.5 [&>svg]:w-3.5",
  PRESS_FEEDBACK
);

export const TRIGGER_TONE = {
  neutral:
    "text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground dark:hover:bg-accent/60 dark:data-[state=open]:bg-accent/60",
  primary:
    "text-(--color-primary) hover:bg-primary/10 data-[state=open]:bg-primary/10",
  destructive:
    "text-destructive hover:bg-destructive/10 data-[state=open]:bg-destructive/10",
  warning:
    "text-warning hover:bg-warning-primary data-[state=open]:bg-warning-primary",
} as const;

/** Select row: no resting fill, tinted while hovered or keyboard-highlighted. */
export const COMPOSER_OPTION_ROW =
  "group items-start rounded-lg px-2 py-2 motion-safe:in-data-pointer-input:transition-colors focus:bg-primary/5 focus:text-foreground";

/**
 * Icon tile tones for select rows. The selected option's tile is filled (a
 * fill change, not colour alone); Radix also exposes it as aria-selected.
 */
export const OPTION_TILE_TONE = {
  neutral:
    "bg-muted text-muted-foreground group-[[data-highlighted][data-state=unchecked]]:text-foreground group-data-[state=checked]:bg-foreground group-data-[state=checked]:text-background",
  primary:
    "bg-primary/10 text-(--color-primary) group-[[data-highlighted][data-state=unchecked]]:bg-primary/15 group-data-[state=checked]:bg-(--color-primary) group-data-[state=checked]:text-primary-foreground",
  destructive:
    "bg-destructive/10 text-destructive group-[[data-highlighted][data-state=unchecked]]:bg-destructive/15 group-data-[state=checked]:bg-destructive group-data-[state=checked]:text-destructive-foreground",
} as const;
