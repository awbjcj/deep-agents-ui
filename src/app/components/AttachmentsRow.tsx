"use client";

import React, { useCallback, useRef } from "react";
import { AttachmentChip } from "@/app/components/AttachmentChip";
import type { AttachmentState } from "@/app/hooks/useAttachments";

interface Props {
  items: AttachmentState[];
  onRemove: (localId: string) => void;
  onFocusComposer?: () => void;
  disabled?: boolean;
}

export const AttachmentsRow = React.memo<Props>(
  ({ items, onRemove, onFocusComposer, disabled }) => {
    const listRef = useRef<HTMLDivElement>(null);

    const handleRemove = useCallback(
      (localId: string) => {
        const list = listRef.current;
        const activeInside = Boolean(
          list &&
          document.activeElement &&
          list.contains(document.activeElement)
        );
        const index = items.findIndex((item) => item.localId === localId);
        const nextTargetId =
          index >= 0
            ? (items[index + 1]?.localId ?? items[index - 1]?.localId ?? null)
            : null;
        onRemove(localId);
        if (!activeInside) return;
        requestAnimationFrame(() => {
          if (nextTargetId && listRef.current) {
            const buttons = listRef.current.querySelectorAll<HTMLButtonElement>(
              "button[data-attachment-remove]"
            );
            for (const button of buttons) {
              if (button.dataset.attachmentRemove === nextTargetId) {
                button.focus();
                return;
              }
            }
          }
          onFocusComposer?.();
        });
      },
      [items, onRemove, onFocusComposer]
    );

    if (items.length === 0) return null;
    return (
      <div
        ref={listRef}
        role="list"
        aria-label="Attachments"
        className="border-border/70 flex gap-2 overflow-x-auto overscroll-contain border-b px-3 py-2 @[32rem]/composer:max-h-[min(9rem,24dvh)] @[32rem]/composer:flex-wrap @[32rem]/composer:overflow-y-auto [&>[role=listitem]]:shrink-0"
      >
        {items.map((item) => (
          <AttachmentChip
            key={item.localId}
            item={item}
            onRemove={handleRemove}
            disabled={disabled}
          />
        ))}
      </div>
    );
  }
);

AttachmentsRow.displayName = "AttachmentsRow";
