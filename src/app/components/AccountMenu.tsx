"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, LogOut, Moon, Sun, UserCog } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RoleBadge } from "@/app/utils/roles";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/providers/ThemeProvider";

function visibleMenuItems(menu: HTMLElement | null) {
  return Array.from(
    menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
  ).filter((item) => item.getClientRects().length > 0);
}

/** Account and appearance actions stay reachable at every screen width. */
export function AccountMenu({
  onOpenSettings,
  onBeforeSignOut,
  toolbar = false,
}: {
  onOpenSettings?: () => void;
  onBeforeSignOut?: () => boolean;
  toolbar?: boolean;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const lastItem = useRef(false);
  const id = useId();

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  if (!user) return null;

  const initial = user.username.slice(0, 1).toUpperCase();

  const signOut = () => {
    if (onBeforeSignOut && !onBeforeSignOut()) return;
    setOpen(false);
    logout();
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          id={`${id}-trigger`}
          variant={toolbar ? "ghost" : "outline"}
          type="button"
          onClick={() => (lastItem.current = false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              lastItem.current = event.key === "ArrowUp";
              setOpen(true);
            }
          }}
          aria-haspopup="menu"
          aria-label={`Account menu for ${user.username}`}
          className={cn(
            "min-h-touch gap-2 pr-3 pl-2 transition-colors",
            toolbar &&
              "h-touch min-w-touch max-md:size-touch rounded-lg border-0 bg-transparent px-2 shadow-none max-md:gap-0 max-md:p-0",
            open && "bg-accent text-accent-foreground ring-border ring-1"
          )}
        >
          <span
            aria-hidden="true"
            className="bg-primary text-primary-foreground flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold"
          >
            {initial}
          </span>
          <ChevronDown
            className={cn(
              "text-muted-foreground h-4 w-4",
              toolbar && "max-md:hidden",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={menuRef}
        role="menu"
        align="end"
        collisionPadding={8}
        aria-labelledby={`${id}-trigger`}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const items = visibleMenuItems(menuRef.current);
          (lastItem.current ? items.at(-1) : items[0])?.focus();
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          close();
        }}
        onKeyDown={(event) => {
          const items = visibleMenuItems(event.currentTarget);
          const current = items.indexOf(
            document.activeElement as HTMLButtonElement
          );
          let next: number;
          if (event.key === "ArrowDown") next = (current + 1) % items.length;
          else if (event.key === "ArrowUp")
            next = (current - 1 + items.length) % items.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = items.length - 1;
          else if (event.key === "Tab") {
            close();
            return;
          } else return;
          event.preventDefault();
          items[next]?.focus();
        }}
        className="border-border bg-card text-card-foreground w-56 max-w-(--radix-popover-content-available-width) overscroll-contain rounded-lg p-1"
      >
        <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-2">
          <span
            className="min-w-0 truncate text-sm font-medium"
            title={user.username}
          >
            {user.username}
          </span>
          <RoleBadge role={user.role} />
        </div>
        {onOpenSettings && (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              close();
              onOpenSettings();
            }}
            className={cn(
              "min-h-touch hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none",
              toolbar && "md:hidden"
            )}
          >
            <UserCog
              className="size-4"
              aria-hidden="true"
            />{" "}
            Account settings
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={() => {
            toggleTheme();
            close();
          }}
          className={cn(
            "min-h-touch hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none",
            toolbar && "md:hidden"
          )}
        >
          {theme === "dark" ? (
            <Sun
              className="size-4"
              aria-hidden="true"
            />
          ) : (
            <Moon
              className="size-4"
              aria-hidden="true"
            />
          )}
          Switch to {theme === "dark" ? "light" : "dark"} theme
        </button>
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          onClick={signOut}
          className="min-h-touch text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </PopoverContent>
    </Popover>
  );
}
