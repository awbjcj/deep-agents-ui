"use client";

import React from "react";
import { AttachmentChip } from "@/app/components/AttachmentChip";
import type { AttachmentState } from "@/app/hooks/useAttachments";

interface Props {
  items: AttachmentState[];
  onRemove: (localId: string) => void;
  disabled?: boolean;
}

export const AttachmentsRow = React.memo<Props>(
  ({ items, onRemove, disabled }) => {
    if (items.length === 0) return null;
    return (
      <div
        role="list"
        aria-label="Attachments"
        className="border-border/70 flex gap-2 overflow-x-auto overscroll-contain border-b px-3 py-2 @[32rem]/composer:max-h-[min(9rem,24dvh)] @[32rem]/composer:flex-wrap @[32rem]/composer:overflow-y-auto [&>[role=listitem]]:shrink-0"
      >
        {items.map((item) => (
          <AttachmentChip
            key={item.localId}
            item={item}
            onRemove={onRemove}
            disabled={disabled}
          />
        ))}
      </div>
    );
  }
);

AttachmentsRow.displayName = "AttachmentsRow";
