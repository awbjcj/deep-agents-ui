"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApprovalDecisions } from "@/app/utils/interruptResume";
import type { ApprovalInterrupt } from "@/lib/approval-review";

const EMPTY_IDS: readonly string[] = [];

export interface Review {
  resume: ApprovalDecisions;
  reviewed: readonly ApprovalInterrupt[];
}

export type SubmissionResult = readonly string[] | false;

export interface SubmissionControls {
  isCurrent: () => boolean;
  signal: AbortSignal;
  takeReviews: () => readonly Review[];
  reserveReads: (reads: ApprovalDecisions) => ApprovalDecisions;
  onAccepted: (ids: readonly string[]) => void;
  releaseUnmatched: (droppedIds: readonly string[]) => void;
}

export interface ApprovalSubmissionSnapshot {
  readonly ids: readonly string[];
  readonly acceptedIds: readonly string[];
  readonly queuedIds: readonly string[];
}

interface RegisteredReview extends Review {
  readonly ids: readonly string[];
  readonly promise: Promise<SubmissionResult>;
  readonly resolve: (result: SubmissionResult) => void;
  readonly reject: (error: unknown) => void;
  settled: boolean;
}

interface Submission {
  reviews: RegisteredReview[];
  promise: Promise<SubmissionResult>;
  signal: AbortSignal;
  controller: AbortController;
  acceptedIds: Set<string>;
  queued: boolean;
}

interface PendingEntry {
  readonly submission: Submission;
  readonly review: RegisteredReview;
}

function createRegisteredReview(
  review: Review,
  ids: readonly string[]
): RegisteredReview {
  let resolve!: (result: SubmissionResult) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<SubmissionResult>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {
    ...review,
    ids,
    promise,
    resolve,
    reject,
    settled: false,
  };
}

/** Pure serialized approval queue with per-review settlement for coalesced batches. */
export function createApprovalSubmissionSession(
  onChange: (snapshot: ApprovalSubmissionSnapshot) => void,
  isSessionActive: () => boolean = () => true
) {
  const pending = new Map<string, PendingEntry>();
  let collecting: Submission | null = null;
  let tail: Promise<void> = Promise.resolve();
  let generation = 0;

  const publish = () => {
    if (!isSessionActive()) return;
    const entries = [...pending];
    onChange({
      ids: entries.map(([id]) => id),
      acceptedIds: entries
        .filter(([id, item]) => item.submission.acceptedIds.has(id))
        .map(([id]) => id),
      queuedIds: entries
        .filter(([, item]) => item.submission.queued)
        .map(([id]) => id),
    });
  };

  const cancelQueued = () => {
    generation += 1;
    collecting = null;
    const aborted = new Set<Submission>();
    for (const { submission } of pending.values()) {
      if (aborted.has(submission)) continue;
      aborted.add(submission);
      submission.controller.abort();
    }
  };

  const submit = (
    review: Review,
    action: (controls: SubmissionControls) => Promise<SubmissionResult>,
    signal?: AbortSignal
  ): Promise<SubmissionResult> => {
    const ids = Object.keys(review.resume);
    const existingEntries = ids.map((id) => pending.get(id));
    const existing = existingEntries.find(
      (item) => item && !item.submission.signal.aborted
    );
    if (existing) {
      if (existingEntries.every((item) => item?.review === existing.review)) {
        return existing.review.promise;
      }
      if (
        existingEntries.every(
          (item) => item?.submission === existing.submission
        )
      ) {
        return existing.submission.promise;
      }
      return Promise.reject(
        new Error("An approval is already being submitted.")
      );
    }

    const registered = createRegisteredReview(review, ids);

    // Automatic reviews have independent opt-out signals. Only manual
    // decisions can share the same request and cancellation lifetime.
    if (!signal && collecting && !collecting.signal.aborted) {
      collecting.reviews.push(registered);
      for (const id of ids) {
        pending.set(id, { submission: collecting, review: registered });
      }
      publish();
      return registered.promise;
    }

    const runGeneration = generation;
    const controller = new AbortController();
    const actionSignal = signal
      ? AbortSignal.any([signal, controller.signal])
      : controller.signal;
    const entry: Submission = {
      reviews: [registered],
      promise: Promise.resolve(false),
      signal: actionSignal,
      controller,
      acceptedIds: new Set(),
      queued: pending.size > 0,
    };
    collecting = signal ? null : entry;

    const takeReviews = (): readonly Review[] => {
      if (collecting === entry) collecting = null;
      return entry.reviews;
    };
    const isCurrent = () =>
      isSessionActive() &&
      runGeneration === generation &&
      !actionSignal.aborted;

    entry.promise = tail
      .then(async () => {
        if (!isCurrent()) return false;
        if (entry.queued) {
          entry.queued = false;
          publish();
        }
        return action({
          isCurrent,
          signal: actionSignal,
          takeReviews,
          reserveReads(reads) {
            // An explicit choice (including one waiting in the next batch)
            // always wins over an automatic read.
            const reserved: ApprovalDecisions = {};
            if (!isCurrent()) return reserved;
            for (const [id, decision] of Object.entries(reads)) {
              if (pending.has(id)) continue;
              pending.set(id, { submission: entry, review: registered });
              reserved[id] = decision;
            }
            if (Object.keys(reserved).length) publish();
            return reserved;
          },
          onAccepted(acceptedIds) {
            if (!isCurrent()) return;
            for (const id of acceptedIds) {
              if (pending.get(id)?.submission === entry) {
                entry.acceptedIds.add(id);
              }
            }
            publish();
          },
          releaseUnmatched(droppedIds) {
            if (!isCurrent() || !droppedIds.length) return;
            const dropped = new Set(droppedIds);
            for (const id of dropped) {
              if (pending.get(id)?.submission === entry) {
                pending.delete(id);
                entry.acceptedIds.delete(id);
              }
            }
            for (const item of entry.reviews) {
              if (
                !item.settled &&
                item.ids.length > 0 &&
                item.ids.every((id) => dropped.has(id))
              ) {
                item.settled = true;
                item.resolve([]);
              }
            }
            publish();
          },
        });
      })
      .finally(() => {
        if (collecting === entry) collecting = null;
        for (const [id, owner] of pending) {
          if (owner.submission === entry) pending.delete(id);
        }
        publish();
      });

    tail = entry.promise.then(
      (result) => {
        for (const item of entry.reviews) {
          if (!item.settled) {
            item.settled = true;
            item.resolve(result);
          }
        }
      },
      (error: unknown) => {
        for (const item of entry.reviews) {
          if (!item.settled) {
            item.settled = true;
            item.reject(error);
          }
        }
      }
    );

    for (const id of ids) {
      pending.set(id, { submission: entry, review: registered });
    }
    publish();
    return registered.promise;
  };

  return { submit, cancelQueued };
}

/** Serialize thread resumes and collect manual decisions until checkpoint validation. */
export function useApprovalSubmission(scope: string, connection: object) {
  const activeToken = useRef<object | null>(null);
  const [state, setState] = useState<{
    token: object | null;
    ids: readonly string[];
    acceptedIds: readonly string[];
    queuedIds: readonly string[];
  }>({
    token: null,
    ids: EMPTY_IDS,
    acceptedIds: EMPTY_IDS,
    queuedIds: EMPTY_IDS,
  });

  const session = useMemo(() => {
    const token = { scope, connection };
    const controller = createApprovalSubmissionSession(
      (snapshot) => {
        setState({
          token,
          ids: snapshot.ids,
          acceptedIds: snapshot.acceptedIds,
          queuedIds: snapshot.queuedIds,
        });
      },
      () => activeToken.current === token
    );
    return { token, ...controller };
  }, [scope, connection]);

  activeToken.current = session.token;

  const cancelQueued = useCallback(() => {
    session.cancelQueued();
  }, [session]);

  useEffect(() => cancelQueued, [cancelQueued]);

  const submit = useCallback(
    (
      review: Review,
      action: (controls: SubmissionControls) => Promise<SubmissionResult>,
      signal?: AbortSignal
    ): Promise<SubmissionResult> => session.submit(review, action, signal),
    [session]
  );

  const submittingIds = state.token === session.token ? state.ids : EMPTY_IDS;

  return {
    submit,
    cancelQueued,
    submittingIds,
    acceptedIds: state.token === session.token ? state.acceptedIds : EMPTY_IDS,
    queuedIds: state.token === session.token ? state.queuedIds : EMPTY_IDS,
    isSubmitting: submittingIds.length > 0,
  };
}
