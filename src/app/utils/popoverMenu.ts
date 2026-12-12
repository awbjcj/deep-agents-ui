import { useRef, type KeyboardEvent } from "react";

/** Enter, Space and pointer clicks start at the first action. Up starts at the last. */
export function useMenuTrigger(open: () => void) {
  const startAtEnd = useRef(false);
  return {
    triggerProps: {
      onClick() {
        startAtEnd.current = false;
      },
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        startAtEnd.current = event.key === "ArrowUp";
        open();
      },
    },
    focusInitialItem(menu: HTMLElement | null) {
      focusableMenuItems(menu)
        .at(startAtEnd.current ? -1 : 0)
        ?.focus();
    },
  };
}

/** Return enabled, currently rendered menu items inside a Radix popover menu. */
export function focusableMenuItems(
  menu: HTMLElement | null
): HTMLButtonElement[] {
  return Array.from(
    menu?.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)'
    ) ?? []
  ).filter((item) => item.getClientRects().length > 0);
}

/**
 * Shared WAI-ARIA menu-button keyboard handling for portalled Popover menus.
 *
 * Arrow keys wrap across visible enabled items (mapping ArrowUp from the menu
 * container directly to the last item), Home/End jump to the ends, and Tab
 * closes the menu so focus returns to the trigger in document order.
 */
export function handlePopoverMenuKeyDown(
  event: KeyboardEvent<HTMLElement>,
  onClose: () => void
): void {
  if (event.key === "Tab") {
    onClose();
    return;
  }
  const items = focusableMenuItems(event.currentTarget);
  if (items.length === 0) return;
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  let next: number;
  if (event.key === "ArrowDown") {
    next = (current + 1) % items.length;
  } else if (event.key === "ArrowUp") {
    next = current <= 0 ? items.length - 1 : current - 1;
  } else if (event.key === "Home") {
    next = 0;
  } else if (event.key === "End") {
    next = items.length - 1;
  } else {
    return;
  }
  event.preventDefault();
  items[next]?.focus();
}
