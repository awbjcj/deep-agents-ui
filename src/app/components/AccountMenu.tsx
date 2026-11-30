"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LogOut, Moon, Sun, UserCog } from "lucide-react";

import { Button } from "@/components/ui/button";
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
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const lastItem = useRef(false);
  const id = useId();

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const items = visibleMenuItems(menuRef.current);
    (lastItem.current ? items.at(-1) : items[0])?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const initial = user.username.slice(0, 1).toUpperCase();

  const signOut = () => {
    if (onBeforeSignOut && !onBeforeSignOut()) return;
    setOpen(false);
    logout();
  };

  return (
    <>
      <div
        ref={menuRef}
        className="relative z-70"
      >
        <Button
          ref={triggerRef}
          id={`${id}-trigger`}
          variant={toolbar ? "ghost" : "outline"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            lastItem.current = false;
            setOpen((value) => !value);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              lastItem.current = event.key === "ArrowUp";
              setOpen(true);
            }
          }}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? `${id}-menu` : undefined}
          aria-label={`Account menu for ${user.username}`}
          className={cn(
            "min-h-touch gap-2 pr-3 pl-2 transition-colors",
            toolbar &&
              "h-touch min-w-touch max-sm:size-touch rounded-lg border-0 bg-transparent px-2 shadow-none max-sm:gap-0 max-sm:p-0",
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
              toolbar && "max-sm:hidden",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </Button>

        {open && (
          <div
            id={`${id}-menu`}
            role="menu"
            aria-labelledby={`${id}-trigger`}
            onKeyDown={(event) => {
              const items = visibleMenuItems(event.currentTarget);
              const current = items.indexOf(
                document.activeElement as HTMLButtonElement
              );
              let next: number;
              if (event.key === "ArrowDown")
                next = (current + 1) % items.length;
              else if (event.key === "ArrowUp")
                next = (current - 1 + items.length) % items.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = items.length - 1;
              else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
              } else if (event.key === "Tab") {
                triggerRef.current?.focus();
                setOpen(false);
                return;
              } else return;
              event.preventDefault();
              items[next]?.focus();
            }}
            className="border-border bg-card text-card-foreground menu-enter absolute top-full right-0 z-80 mt-2 w-56 origin-top-right overflow-hidden rounded-md border p-1 shadow-lg"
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
                onClick={() => {
                  close();
                  onOpenSettings();
                }}
                className={cn(
                  "min-h-touch hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none",
                  toolbar && "sm:hidden"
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
              onClick={() => {
                toggleTheme();
                close();
              }}
              className={cn(
                "min-h-touch hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none",
                toolbar && "sm:hidden"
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
              onPointerDown={(e) => e.stopPropagation()}
              onClick={signOut}
              className="min-h-touch text-destructive hover:bg-destructive/10 focus-visible:bg-destructive/10 flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </>
  );
}
