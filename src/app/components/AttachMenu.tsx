"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link2, Paperclip, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ComposerMenuOption } from "./ComposerMenuOption";
import { PRESS_FEEDBACK } from "./composerMenuStyles";

const ITEM =
  "group flex w-full rounded-lg px-2 py-2 text-left outline-none transition-colors duration-150 hover:bg-primary/5 focus-visible:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent motion-reduce:transition-none";
const TILE =
  "bg-primary/10 text-(--color-primary) group-hover:bg-primary/15 group-focus-visible:bg-primary/15 group-disabled:bg-primary/10";

const enabledItems = (menu: HTMLElement | null) =>
  Array.from(
    menu?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    ) ?? []
  );

/**
 * Composer attach button and its viewport-bounded menu.
 *
 * Follows the menu-button pattern: opening focuses the first item, arrow keys
 * move between items, Escape returns focus to the trigger, and Tab continues
 * from the trigger in the toolbar's focus order.
 */
export function AttachMenu({
  disabled,
  disabledReason,
  fileCount,
  onUpload,
  onReference,
}: {
  disabled: boolean;
  disabledReason?: string;
  fileCount: number;
  onUpload: () => void;
  onReference: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  // A disabled trigger must not leave a menu of stale actions behind.
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      close();
      return;
    }
    const list = enabledItems(menu.current);
    if (!list.length) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? (index + 1) % list.length
        : event.key === "ArrowUp"
          ? (index - 1 + list.length) % list.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? list.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    list[next].focus();
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Attach files"
          aria-haspopup="menu"
          className={cn(
            "text-muted-foreground hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground dark:aria-expanded:bg-accent/60 h-9 w-9 rounded-lg",
            PRESS_FEEDBACK
          )}
          disabled={disabled}
          title={disabledReason}
        >
          <Paperclip
            size={16}
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={menu}
        role="menu"
        aria-label="Attach files"
        align="start"
        side="top"
        collisionPadding={8}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          enabledItems(menu.current)[0]?.focus();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          close();
        }}
        onKeyDown={onMenuKeyDown}
        className="w-64 max-w-(--radix-popover-content-available-width) overscroll-contain p-1"
      >
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            close();
            onUpload();
          }}
          className={ITEM}
        >
          <ComposerMenuOption
            icon={Upload}
            label="Upload file"
            summary="From your computer"
            tileClassName={TILE}
          />
        </button>
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          disabled={fileCount === 0}
          onClick={() => {
            close();
            onReference();
          }}
          className={ITEM}
          title={
            fileCount === 0 ? "No files in this conversation yet" : undefined
          }
        >
          <ComposerMenuOption
            icon={Link2}
            label="Reference existing file"
            summary={
              fileCount === 0
                ? "No files in this chat yet"
                : `Reuse one of ${fileCount} file${
                    fileCount > 1 ? "s" : ""
                  } in this chat`
            }
            tileClassName={TILE}
          />
        </button>
      </PopoverContent>
    </Popover>
  );
}
