"use client";

import { memo, useState } from "react";
import { FolderGit2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { WorkspaceDialog } from "./code-workspace/WorkspaceDialog";
import { WorkspaceFlow } from "./code-workspace/WorkspaceFlow";

/** Open the repository workflow without sending a chat message. */
export const RepositoryWorkspace = memo(function RepositoryWorkspace({
  threadId,
  accountId,
  ensureThreadId,
  chatBusy,
  open,
  onOpenChange,
  onJobSubmitted,
  onReleaseAvailabilityChange,
}: {
  threadId: string | null;
  accountId: string;
  ensureThreadId: () => Promise<string>;
  chatBusy: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJobSubmitted: () => void;
  onReleaseAvailabilityChange?: (threadId: string, available: boolean) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [threadError, setThreadError] = useState(false);
  const scopeKey = threadId ? `${accountId}:${threadId}` : null;
  const [openedScope, setOpenedScope] = useState<string | null>(
    open ? scopeKey : null
  );
  if (open && scopeKey && openedScope !== scopeKey) {
    setOpenedScope(scopeKey);
  }
  const mountFlow = Boolean(scopeKey && (open || openedScope === scopeKey));

  async function createConversation() {
    if (threadId || creating) return;
    setCreating(true);
    setThreadError(false);
    try {
      await ensureThreadId();
    } catch {
      setThreadError(true);
    } finally {
      setCreating(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) void createConversation();
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="min-h-touch text-muted-foreground hover:text-foreground"
        >
          <FolderGit2 aria-hidden="true" /> Repository workspace
        </Button>
      </DialogTrigger>
      {mountFlow && scopeKey && threadId ? (
        <WorkspaceFlow
          key={scopeKey}
          threadId={threadId}
          accountId={accountId}
          open={open}
          chatBusy={chatBusy}
          onJobSubmitted={onJobSubmitted}
          onReleaseAvailabilityChange={onReleaseAvailabilityChange}
        />
      ) : open ? (
        <WorkspaceDialog>
          <div className="p-4 sm:p-6">
            {threadError ? (
              <div
                role="alert"
                className="space-y-3 text-sm"
              >
                <p>Couldn’t create a conversation for this workspace.</p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-touch"
                  onClick={() => void createConversation()}
                >
                  Try again
                </Button>
              </div>
            ) : (
              <p
                role="status"
                className="text-muted-foreground text-sm"
              >
                Opening the conversation…
              </p>
            )}
          </div>
        </WorkspaceDialog>
      ) : null}
    </Dialog>
  );
});
