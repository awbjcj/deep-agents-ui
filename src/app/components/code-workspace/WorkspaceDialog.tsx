import type { ReactNode } from "react";
import { FolderGit2 } from "lucide-react";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Fixed chrome and one scrolling content area follow the settings panel layout. */
export function WorkspaceDialog({ children }: { children: ReactNode }) {
  return (
    <DialogContent
      motion={false}
      className="flex h-[calc(100dvh-2rem)] max-h-192 w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl sm:p-0 [&_button:focus-visible]:transform-none [&_button:focus-visible]:transition-none [&_p]:mb-0"
    >
      <DialogHeader className="border-border bg-card shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6 sm:pr-14">
        <DialogTitle className="flex min-w-0 items-center gap-2 text-base font-semibold">
          <FolderGit2
            className="text-muted-foreground size-5 shrink-0"
            aria-hidden="true"
          />
          <span className="min-w-0 wrap-anywhere">Repository workspace</span>
        </DialogTitle>
        <DialogDescription className="text-xs leading-relaxed sm:text-sm">
          Choose the code versions you want to read, then ask about them in this
          chat.
        </DialogDescription>
      </DialogHeader>
      {children}
    </DialogContent>
  );
}
