"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Shared geometry and quiet surfaces for the application toolbar. */
export function HeaderButton({
  className,
  iconOnly = false,
  hint,
  variant = "ghost",
  ...props
}: ComponentProps<typeof Button> & { iconOnly?: boolean; hint?: string }) {
  const control = (
    <Button
      variant={variant}
      size={iconOnly ? "icon" : "default"}
      className={cn(
        "h-touch min-w-touch gap-2 rounded-full border-0 px-3 text-xs shadow-none",
        "aria-pressed:bg-accent aria-pressed:text-aptiv-action [&_svg]:size-[18px]",
        iconOnly && "size-touch p-0",
        className
      )}
      {...props}
    />
  );
  if (!hint) return control;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{control}</TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
