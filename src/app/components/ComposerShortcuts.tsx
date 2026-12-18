"use client";

import { useState } from "react";
import { Keyboard } from "lucide-react";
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
  const hints = [
    ["$", "Skills"],
    ["@", "Mention files"],
    ["Shift+Enter", "New line"],
    ["Enter", { send: "Send", queue: "Queue", steer: "Steer" }[action]],
  ].map(([key, label]) => (
    <span
      key={key}
      className="inline-flex items-center gap-1.5 whitespace-nowrap"
    >
      <kbd>{key}</kbd> {label}
    </span>
  ));

  return (
    <div className="@container flex min-w-9 flex-1 items-center justify-end">
      <span className="composer-keys text-muted-foreground mr-2 hidden items-center gap-3.5 @[28rem]:flex">
        {hints}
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
            className="text-muted-foreground hover:text-foreground h-9 w-9 rounded-lg transition-none @[28rem]:hidden"
          >
            <Keyboard
              className="size-[1.125rem]"
              aria-hidden="true"
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          sideOffset={8}
          className="rounded-xl px-3.5 py-3"
        >
          <span className="composer-keys grid gap-2 [&>span]:justify-between [&>span]:gap-5">
            {hints}
          </span>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
