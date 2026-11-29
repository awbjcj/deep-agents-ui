"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import { v4 as uuidv4 } from "uuid";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  AccountRequestError,
  createAccountRequest,
  formatQuotaAmount,
  getAccountRequestTargets,
  isQuotaRequest,
  isReport,
  isTargetRequest,
  parseQuotaAmount,
  quotaLabel,
  requestDate,
  sourceSystems,
  type AccountRequestOption,
  type CreateAccountRequest,
  type ModelTarget,
  type ScopeTarget,
  type ScopeAccess,
  type ToolTarget,
} from "@/lib/account-requests";

function targetKey(target: ScopeTarget | ModelTarget | ToolTarget) {
  if ("scope_id" in target)
    return JSON.stringify([target.scope_type, target.scope_id]);
  if ("model" in target) return JSON.stringify([target.provider, target.model]);
  return target.tool_id;
}

export function RequestForm({
  option,
  userId,
  toolId,
  threadId,
  onSubmitted,
  onView,
  onDeveloperAccess,
}: {
  option: AccountRequestOption;
  userId: string;
  toolId?: string;
  threadId?: string | null;
  onSubmitted: (id: string) => void;
  onView: (id: string) => void;
  onDeveloperAccess: () => void;
}) {
  const id = useId();
  const attempt = useRef<{ input: string; key: string }>(undefined);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [password, setPassword] = useState("");
  const [selectedTargetKey, setSelectedTargetKey] = useState<string>();
  const [access, setAccess] = useState<ScopeAccess>("read");
  const [sourceSystem, setSourceSystem] =
    useState<keyof typeof sourceSystems>();
  const [sourceIdentifier, setSourceIdentifier] = useState("");
  const [includeThread, setIncludeThread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<string>();
  const { type } = option;
  const targetType = isTargetRequest(type) ? type : undefined;
  const catalog = useSWR(
    targetType
      ? (["account-request-targets", userId, targetType] as const)
      : null,
    ([, , target]) => getAccountRequestTargets(target)
  );
  const targets = catalog.data?.targets ?? [];
  const target = targets.find(
    (entry) => targetKey(entry) === (selectedTargetKey ?? toolId)
  );
  const pendingId = target?.pending_request_id;
  const lockedTool =
    target && "available" in target && !target.available ? target : null;
  const currentAccess =
    target && "current_access" in target ? target.current_access : undefined;
  const requestedAccess = currentAccess === "read" ? "write" : access;
  const capReached =
    option.pending_cap != null &&
    (option.pending_count ?? 0) >= option.pending_cap;
  const unavailable = Boolean(
    targetType &&
    (!target || pendingId || lockedTool || currentAccess === "write")
  );
  const minimum = (option.current_limit ?? 0) + 1;
  const cost = type === "cost_limit_increase";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || capReached || unavailable) return;
    setError("");
    setDuplicate(undefined);
    let input: CreateAccountRequest;
    const cleanedReason = reason.trim();
    if (type === "account_deletion") {
      input = { type, current_password: password };
    } else if (!cleanedReason) {
      setError("Enter a reason for this request.");
      return;
    } else if (isQuotaRequest(type)) {
      const requested_limit = parseQuotaAmount(type, amount);
      if (!Number.isSafeInteger(requested_limit) || requested_limit < minimum) {
        setError(
          cost
            ? "Enter a USD amount above your current limit, using up to six decimal places."
            : "Enter a whole number above your current limit."
        );
        return;
      }
      input = { type, requested_limit, reason: cleanedReason };
    } else if (type === "scope_access" && target && "scope_type" in target) {
      input = {
        type,
        scope_type: target.scope_type,
        scope_id: target.scope_id,
        requested_access: requestedAccess,
        reason: cleanedReason,
      };
    } else if (type === "model_access" && target && "model" in target) {
      input = {
        type,
        provider: target.provider,
        model: target.model,
        reason: cleanedReason,
      };
    } else if (type === "tool_access" && target && "tool_id" in target) {
      input = { type, tool_id: target.tool_id, reason: cleanedReason };
    } else if (type === "usage_discrepancy_report") {
      input = {
        type,
        reason: cleanedReason,
        ...(includeThread && threadId ? { thread_id: threadId } : {}),
      };
    } else if (type === "missing_data_source_report") {
      if (!sourceSystem || !sourceIdentifier.trim()) {
        setError("Choose a source system and enter its identifier.");
        return;
      }
      input = {
        type,
        source_system: sourceSystem,
        source_identifier: sourceIdentifier.trim(),
        reason: cleanedReason,
      };
    } else if (type === "usage_reset" || type === "developer_access") {
      input = { type, reason: cleanedReason };
    } else {
      return;
    }

    const serialized =
      type === "account_deletion" ? type : JSON.stringify(input);
    if (attempt.current?.input !== serialized) {
      attempt.current = { input: serialized, key: uuidv4() };
    }
    setBusy(true);
    try {
      const row = await createAccountRequest(input, attempt.current.key);
      onSubmitted(row.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit the request."
      );
      if (err instanceof AccountRequestError) setDuplicate(err.requestId);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="min-w-0 space-y-4"
      aria-busy={busy}
    >
      {capReached && (
        <p
          role="status"
          className="bg-muted rounded-lg p-3 text-sm"
        >
          {option.disabled_reason ??
            "You have reached the pending request limit. Withdraw an existing request or wait for a decision."}
        </p>
      )}
      {isQuotaRequest(type) && (
        <div className="space-y-1.5">
          <Label htmlFor={id + "-amount"}>
            Requested weekly {quotaLabel(type)} limit{cost && " (USD)"}
          </Label>
          <Input
            id={id + "-amount"}
            type={cost ? "text" : "number"}
            inputMode={cost ? "decimal" : "numeric"}
            min={cost ? undefined : minimum}
            step={cost ? undefined : 1}
            maxLength={30}
            required
            value={amount}
            disabled={busy || capReached}
            aria-describedby={id + "-current-limit"}
            onChange={(event) => setAmount(event.target.value)}
          />
          <p
            id={id + "-current-limit"}
            className="text-muted-foreground text-xs"
          >
            Current limit {formatQuotaAmount(type, option.current_limit ?? 0)}
            {option.cycle_end && " until " + requestDate(option.cycle_end)}
          </p>
        </div>
      )}
      {targetType && (
        <div className="space-y-2">
          <Label htmlFor={id + "-target"}>
            {targetType === "scope_access"
              ? "Knowledge scope"
              : targetType === "model_access"
                ? "Model"
                : "Tool"}
          </Label>
          <Select
            value={target ? targetKey(target) : ""}
            onValueChange={setSelectedTargetKey}
            disabled={busy || !targets.length}
          >
            <SelectTrigger
              id={id + "-target"}
              className="w-full min-w-0"
            >
              <SelectValue placeholder="Choose a target" />
            </SelectTrigger>
            <SelectContent>
              {targets.map((entry) => (
                <SelectItem
                  key={targetKey(entry)}
                  value={targetKey(entry)}
                  disabled={
                    "current_access" in entry &&
                    entry.current_access === "write"
                  }
                >
                  {entry.display_name ||
                    ("model" in entry
                      ? entry.model
                      : "tool_id" in entry
                        ? entry.tool_id
                        : entry.scope_id)}
                  {"provider" in entry && " · " + entry.provider}
                  {"current_access" in entry &&
                    " · " + entry.current_access + " access"}
                  {entry.pending_request_id && " · Pending"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {catalog.isLoading && (
            <p
              role="status"
              className="text-muted-foreground text-sm"
            >
              Loading targets…
            </p>
          )}
          {catalog.error && (
            <p
              role="alert"
              className="text-destructive text-sm"
            >
              Could not load targets.{" "}
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => void catalog.mutate()}
              >
                Try again
              </Button>
            </p>
          )}
          {catalog.data && !targets.length && (
            <p
              role="status"
              className="text-muted-foreground text-sm"
            >
              There are no available targets.
            </p>
          )}
          {toolId &&
            catalog.data &&
            !targets.some((entry) => targetKey(entry) === toolId) && (
              <p className="text-muted-foreground text-sm">
                This tool is unavailable for individual requests.
              </p>
            )}
          {pendingId && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onView(pendingId)}
            >
              View pending request
            </Button>
          )}
          {lockedTool && (
            <div className="space-y-1">
              <p className="text-muted-foreground text-sm">
                {lockedTool.unavailable_reason ??
                  "This tool requires developer access."}
              </p>
              <Button
                type="button"
                variant="link"
                onClick={onDeveloperAccess}
              >
                Request developer access
              </Button>
            </div>
          )}
          {type === "scope_access" && target && !unavailable && (
            <div className="space-y-1.5">
              <Label htmlFor={id + "-access"}>Requested access</Label>
              <Select
                value={requestedAccess}
                onValueChange={(value) =>
                  setAccess(value === "write" ? "write" : "read")
                }
                disabled={busy || currentAccess === "read"}
              >
                <SelectTrigger
                  id={id + "-access"}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currentAccess !== "read" && (
                    <SelectItem value="read">Read</SelectItem>
                  )}
                  <SelectItem value="write">Write</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}
      {type === "usage_discrepancy_report" && threadId && (
        <label className="min-h-touch flex items-center gap-2 text-sm">
          <Checkbox
            checked={includeThread}
            disabled={busy || capReached}
            onChange={(event) => setIncludeThread(event.target.checked)}
          />
          Include a reference to this conversation
        </label>
      )}
      {type === "missing_data_source_report" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor={id + "-system"}>Source system</Label>
            <Select
              value={sourceSystem ?? ""}
              onValueChange={(value) => {
                if (Object.hasOwn(sourceSystems, value))
                  setSourceSystem(value as keyof typeof sourceSystems);
              }}
              required
              disabled={busy || capReached}
            >
              <SelectTrigger
                id={id + "-system"}
                className="w-full"
              >
                <SelectValue placeholder="Choose a system" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(sourceSystems).map(([key, label]) => (
                  <SelectItem
                    key={key}
                    value={key}
                  >
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor={id + "-identifier"}>Source identifier</Label>
            <Input
              id={id + "-identifier"}
              value={sourceIdentifier}
              required
              maxLength={200}
              disabled={busy || capReached}
              onChange={(event) => setSourceIdentifier(event.target.value)}
            />
          </div>
        </div>
      )}
      {type === "account_deletion" ? (
        <div className="space-y-1.5">
          <Label htmlFor={id + "-password"}>Current password</Label>
          <Input
            id={id + "-password"}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={busy}
            onChange={(event) => {
              attempt.current = undefined;
              setPassword(event.target.value);
            }}
          />
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={id + "-reason"}>Reason</Label>
          <Textarea
            id={id + "-reason"}
            required
            value={reason}
            maxLength={isReport(type) ? 1000 : 500}
            disabled={busy || capReached || unavailable}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="text-destructive text-sm"
        >
          {error}
        </p>
      )}
      {duplicate && (
        <Button
          type="button"
          variant="link"
          onClick={() => onView(duplicate)}
        >
          View existing request
        </Button>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
        </DialogClose>
        <Button
          type="submit"
          variant={type === "account_deletion" ? "destructive" : "default"}
          disabled={busy || capReached || unavailable}
        >
          {busy
            ? "Submitting…"
            : isReport(type)
              ? "Submit report"
              : "Submit request"}
        </Button>
      </DialogFooter>
    </form>
  );
}
