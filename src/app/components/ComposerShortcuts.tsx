"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Keep guidance in the toolbar, with a touch-accessible disclosure in tight panes. */
export function ComposerShortcuts({
  action,
}: {
  action: "send" | "queue" | "steer";
}) {
  const [open, setOpen] = useState(false);
  const hint = (
    <>
      <kbd>$</kbd> skills · <kbd>@</kbd> files · <kbd>Enter</kbd> {action} ·{" "}
      <kbd>Shift+Enter</kbd> newline
    </>
  );

  return (
    <div className="@container flex min-w-9 flex-1 items-center">
      <span className="composer-keys text-muted-foreground mx-auto hidden text-xs whitespace-nowrap @[21rem]:inline">
        {hint}
      </span>
      <Tooltip
        open={open}
        onOpenChange={setOpen}
      >
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Message shortcuts"
            onClick={() => setOpen(true)}
            className="text-muted-foreground hover:text-foreground h-9 w-9 rounded-lg transition-none @[21rem]:hidden"
          >
            <Info
              className="h-3.5 w-3.5"
              aria-hidden="true"
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{hint}</TooltipContent>
      </Tooltip>
    </div>
  );
}
