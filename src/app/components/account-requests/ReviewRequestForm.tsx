"use client";

import { useId, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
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
  decideAccountRequest,
  formatQuotaAmount,
  isQuotaRequest,
  isReport,
  parseQuotaAmount,
  quotaAmountInput,
  quotaLabel,
  requestDate,
  type AccountRequestDecision,
  type AdminAccountRequest,
  type AdminAccountRequestDetail,
  type ScopeAccess,
} from "@/lib/account-requests";
import { UsageCounts } from "./RequestRow";

export function ReviewRequestForm({
  detail,
  onChanged,
  onRefresh,
}: {
  detail: AdminAccountRequestDetail;
  onChanged: (row: AdminAccountRequest) => void;
  onRefresh: () => void;
}) {
  const id = useId();
  const { review, type } = detail;
  const [reason, setReason] = useState("");
  const [resolution, setResolution] = useState("");
  const [amount, setAmount] = useState(() =>
    isQuotaRequest(type) && detail.requested_limit != null
      ? quotaAmountInput(type, detail.requested_limit)
      : ""
  );
  const [access, setAccess] = useState<ScopeAccess>(
    detail.details?.type === "scope_access"
      ? detail.details.requested_access
      : "read"
  );
  const [expiration, setExpiration] = useState("");
  const [temporary, setTemporary] = useState(false);
  const [confirmedVersion, setConfirmedVersion] = useState<string>();
  const confirmed =
    confirmedVersion !== undefined &&
    confirmedVersion === detail.review_version;
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<{ payload: string; key: string }>(undefined);
  const deleting = type === "account_deletion";
  const increasing = isQuotaRequest(type);
  const reporting = isReport(type);
  const expiring = type === "model_access" || type === "tool_access";
  const cost = type === "cost_limit_increase";
  const limit = increasing ? parseQuotaAmount(type, amount) : NaN;
  const current = cost
    ? review?.cost_limit_micros
    : type === "call_limit_increase"
      ? review?.calls_limit
      : review?.token_limit;
  const minimum = (current ?? 0) + 1;
  const maximum = detail.requested_limit ?? 0;
  const unavailable = review?.unavailable_reason;
  const superseded = review?.closes_if_applied === true;
  const invalidLimit =
    increasing &&
    !superseded &&
    (!Number.isSafeInteger(limit) || limit < minimum || limit > maximum);
  const expires = temporary ? new Date(expiration) : null;
  const invalidExpiry =
    temporary && (!expires || Number.isNaN(expires.getTime()));
  const scope = detail.details?.type === "scope_access" ? detail.details : null;
  const scopeReview = review?.scope_access;
  const approvedAccess =
    scopeReview?.current_access === "read" ? "write" : access;

  async function decide() {
    if (busy) return;
    let decision: AccountRequestDecision;
    if (declining) {
      if (!reason.trim()) return;
      decision = { action: "decline", reason: reason.trim() };
    } else if (reporting) {
      if (!resolution.trim() && !superseded) return;
      decision = {
        action: "resolve",
        resolution_note: resolution.trim(),
        review_version: detail.review_version,
      };
    } else if (deleting) {
      if (!confirmed) return;
      decision = {
        action: "fulfill",
        shared_ownership_confirmed: true,
        review_version: detail.review_version,
      };
    } else {
      if (!superseded && expires && !(expires.getTime() > Date.now())) {
        setError("Choose an expiration date and time in the future.");
        return;
      }
      decision = {
        action: "approve",
        review_version: detail.review_version,
        ...(increasing && !superseded ? { approved_limit: limit } : {}),
        ...(scope && !superseded ? { approved_access: approvedAccess } : {}),
        ...(expiring && !superseded
          ? { expires_at: expires?.toISOString() ?? null }
          : {}),
      };
    }
    const payload = JSON.stringify(decision);
    if (attempt.current?.payload !== payload) {
      attempt.current = { payload, key: uuidv4() };
    }
    setBusy(true);
    setError("");
    try {
      onChanged(
        await decideAccountRequest(detail.id, decision, attempt.current.key)
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save the decision."
      );
      if (err instanceof AccountRequestError && err.status === 409) {
        setConfirmedVersion(undefined);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void decide();
      }}
    >
      {type === "usage_reset" && (
        <p className="text-sm">
          Reset the current weekly counters for weighted tokens
          {review?.used != null && ` (${review.used.toLocaleString()})`}, model
          calls
          {review?.calls_used != null &&
            ` (${review.calls_used.toLocaleString()})`}
          , and estimated model cost
          {review?.cost_used_micros != null &&
            ` (US$${(review.cost_used_micros / 1_000_000).toFixed(2)})`}
          .
        </p>
      )}
      {review?.cycle_end && type !== "usage_discrepancy_report" && (
        <p className="text-muted-foreground text-sm">
          Current cycle ends {requestDate(review.cycle_end)}.
        </p>
      )}
      {increasing && !declining && !superseded && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-amount`}>
            Approved {quotaLabel(type)} limit{cost && " (USD)"}
          </Label>
          <Input
            id={`${id}-amount`}
            type={cost ? "text" : "number"}
            inputMode={cost ? "decimal" : "numeric"}
            step={cost ? undefined : 1}
            min={cost ? undefined : minimum}
            max={cost ? undefined : maximum}
            maxLength={30}
            value={amount}
            required
            disabled={busy}
            onChange={(event) => setAmount(event.target.value)}
          />
          <p className="text-muted-foreground text-xs">
            Current limit{" "}
            {current ? formatQuotaAmount(type, current) : "unlimited"} ·
            Requested {formatQuotaAmount(type, maximum)}
          </p>
          {review?.starts_cycle_on_approval && (
            <p className="text-muted-foreground text-xs">
              The first usage cycle starts at approval. The increase expires
              seven days later.
            </p>
          )}
        </div>
      )}
      {scope && !declining && !superseded && (
        <div className="space-y-1.5">
          {scopeReview && (
            <p className="text-muted-foreground text-sm">
              Current access {scopeReview.current_access} · Explicit access{" "}
              {scopeReview.explicit_access ?? "none"} · Scope default{" "}
              {scopeReview.default_access}
            </p>
          )}
          <Label htmlFor={`${id}-scope`}>Approved access</Label>
          <Select
            value={approvedAccess}
            onValueChange={(value) =>
              setAccess(value === "write" ? "write" : "read")
            }
            disabled={
              busy ||
              scope.requested_access === "read" ||
              scopeReview?.current_access === "read"
            }
          >
            <SelectTrigger
              id={`${id}-scope`}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {scopeReview?.current_access !== "read" && (
                <SelectItem value="read">Read</SelectItem>
              )}
              {scope.requested_access === "write" && (
                <SelectItem value="write">Write</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      )}
      {expiring && !declining && !superseded && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-grant-duration`}>Grant duration</Label>
          <Select
            value={temporary ? "temporary" : "permanent"}
            onValueChange={(value) => setTemporary(value === "temporary")}
            disabled={busy}
          >
            <SelectTrigger
              id={`${id}-grant-duration`}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="permanent">Permanent</SelectItem>
              <SelectItem value="temporary">Until a date and time</SelectItem>
            </SelectContent>
          </Select>
          {temporary && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-expires`}>
                Expiration in your local time
              </Label>
              <Input
                id={`${id}-expires`}
                type="datetime-local"
                value={expiration}
                required
                disabled={busy}
                onChange={(event) => setExpiration(event.target.value)}
              />
            </div>
          )}
        </div>
      )}
      {type === "usage_discrepancy_report" && review && (
        <div className="bg-muted/50 rounded-lg px-3 py-2 text-sm">
          <p className="font-medium">Current usage</p>
          <UsageCounts usage={review} />
        </div>
      )}
      {reporting && !declining && !superseded && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-resolution`}>
            Resolution note shown to the requester
          </Label>
          <Textarea
            id={`${id}-resolution`}
            value={resolution}
            required
            maxLength={500}
            disabled={busy}
            onChange={(event) => setResolution(event.target.value)}
          />
        </div>
      )}
      {type === "developer_access" && (
        <div className="bg-muted/50 space-y-1 rounded-lg px-3 py-2 text-sm wrap-anywhere">
          <p>Grant the developer role to this account.</p>
          {!!review?.developer_capabilities?.length && (
            <ul className="list-inside list-disc">
              {review.developer_capabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {deleting && !declining && (
        <div className="border-destructive/40 bg-destructive/5 space-y-2 rounded-lg border p-3">
          <p className="text-sm wrap-anywhere">
            Delete the app account for{" "}
            <strong>{detail.username ?? "this removed account"}</strong> and
            retire its saved credentials. Shared records stay with their owners.
          </p>
          <label className="min-h-touch flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={confirmed}
              disabled={busy}
              onChange={(event) =>
                setConfirmedVersion(
                  event.target.checked ? detail.review_version : undefined
                )
              }
            />
            <span>
              I checked and handled any shared ownership for this account.
            </span>
          </label>
        </div>
      )}
      {declining && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-decline`}>Reason shown to the requester</Label>
          <Textarea
            id={`${id}-decline`}
            value={reason}
            required
            maxLength={500}
            disabled={busy}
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
      {unavailable && (
        <p className="text-muted-foreground text-sm">{unavailable}</p>
      )}
      <DialogFooter>
        <Button
          variant="outline"
          type="button"
          disabled={busy}
          onClick={() => setDeclining(!declining)}
        >
          {declining ? "Back" : "Decline"}
        </Button>
        <Button
          type="submit"
          variant={deleting && !declining ? "destructive" : "default"}
          disabled={
            busy ||
            (declining
              ? !reason.trim()
              : (Boolean(unavailable) && !superseded) ||
                invalidLimit ||
                (!superseded && reporting && !resolution.trim()) ||
                (!superseded && expiring && invalidExpiry) ||
                (deleting && !confirmed))
          }
        >
          {busy
            ? "Saving…"
            : declining
              ? "Confirm decline"
              : superseded
                ? "Close request"
                : deleting
                  ? "Delete account"
                  : reporting
                    ? "Resolve report"
                    : "Approve and apply"}
        </Button>
      </DialogFooter>
    </form>
  );
}
