"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exportPersonalData } from "@/lib/data-export";
import { saveBlob } from "@/lib/file-downloads";
import { RequestDialogHeader } from "./RequestDialogHeader";

export function DataExportDialog() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [includeConversations, setIncludeConversations] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);

  function changeOpen(next: boolean) {
    if (busy) return;
    setOpen(next);
    setPassword("");
    setError("");
    if (next) {
      setStatus("");
      setIncludeConversations(true);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const { blob, filename } = await exportPersonalData({
        current_password: password,
        include_conversations: includeConversations,
      });
      saveBlob(blob, filename);
      setPassword("");
      setStatus("Your export is ready. The download has started.");
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not prepare the export."
      );
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={changeOpen}
      >
        <DialogTrigger asChild>
          <Button
            variant="outline"
            type="button"
            size="sm"
            className="min-h-touch"
          >
            <Download aria-hidden="true" /> Export my data
          </Button>
        </DialogTrigger>
        <DialogContent
          className="grid-cols-[minmax(0,1fr)]"
          showCloseButton={!busy}
        >
          <RequestDialogHeader
            icon={Download}
            title="Export my data"
            description="Download a ZIP archive of your account information and personal content."
          />
          <form
            className="space-y-4"
            onSubmit={submit}
            aria-busy={busy}
          >
            {error && (
              <p
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="text-destructive rounded-sm text-sm"
              >
                {error}
              </p>
            )}
            <div className="bg-muted/50 space-y-2 rounded-lg px-3 py-2.5 text-sm">
              <p>
                Includes your profile, usage, requests, scheduled tasks,
                notifications, personal skills, and personal memories.
              </p>
              <p className="text-muted-foreground">
                Credentials, shared knowledge, and anonymized feedback are
                excluded.
              </p>
            </div>
            <label className="min-h-touch flex items-center gap-2 text-sm">
              <Checkbox
                checked={includeConversations}
                disabled={busy}
                onChange={(event) =>
                  setIncludeConversations(event.target.checked)
                }
              />
              Include conversation history
            </label>
            <div className="space-y-1.5">
              <Label htmlFor={id}>Current password</Label>
              <Input
                id={id}
                type="password"
                autoComplete="current-password"
                required
                disabled={busy}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                >
                  Cancel
                </Button>
              </DialogClose>
              <Button
                type="submit"
                disabled={busy}
              >
                {busy ? "Preparing export…" : "Download ZIP"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {status && (
        <p
          role="status"
          className="text-muted-foreground text-xs"
        >
          {status}
        </p>
      )}
    </>
  );
}
