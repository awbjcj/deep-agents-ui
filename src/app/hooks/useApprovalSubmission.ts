"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ApprovalDecisions,
  ApprovalInterrupt,
} from "@/app/utils/interruptResume";

const EMPTY_IDS: readonly string[] = [];

interface Review {
  resume: ApprovalDecisions;
  reviewed: readonly ApprovalInterrupt[];
}

type SubmissionResult = readonly string[] | false;

interface Submission {
  reviews: Review[];
  promise: Promise<SubmissionResult>;
  signal: AbortSignal;
  controller: AbortController;
  acceptedIds: Set<string>;
  queued: boolean;
}

interface SubmissionControls {
  isCurrent: () => boolean;
  signal: AbortSignal;
  takeReviews: () => readonly Review[];
  onAccepted: (ids: readonly string[]) => void;
}

/** Serialize thread resumes and collect manual decisions until checkpoint validation. */
export function useApprovalSubmission(scope: string, connection: object) {
  const session = useMemo(
    () => ({
      scope,
      connection,
      pending: new Map<string, Submission>(),
      collecting: null as Submission | null,
      tail: Promise.resolve(),
      generation: 0,
    }),
    [scope, connection]
  );
  const current = useRef(session);
  current.current = session;
  const [state, setState] = useState({
    session,
    ids: EMPTY_IDS,
    acceptedIds: EMPTY_IDS,
    queuedIds: EMPTY_IDS,
  });
  const cancelQueued = useCallback(() => {
    session.generation += 1;
    session.collecting = null;
    session.pending.forEach((entry) => entry.controller.abort());
  }, [session]);
  useEffect(() => cancelQueued, [cancelQueued]);

  const submit = useCallback(
    (
      review: Review,
      action: (controls: SubmissionControls) => Promise<SubmissionResult>,
      signal?: AbortSignal
    ): Promise<SubmissionResult> => {
      const ids = Object.keys(review.resume);
      const existing = ids
        .map((id) => session.pending.get(id))
        .find((entry) => entry && !entry.signal.aborted);
      if (existing) {
        if (ids.every((id) => session.pending.get(id) === existing))
          return existing.promise;
        return Promise.reject(
          new Error("An approval is already being submitted.")
        );
      }
      const publish = () => {
        if (current.current !== session) return;
        const pending = [...session.pending];
        setState({
          session,
          ids: pending.map(([id]) => id),
          acceptedIds: pending
            .filter(([id, item]) => item.acceptedIds.has(id))
            .map(([id]) => id),
          queuedIds: pending
            .filter(([, item]) => item.queued)
            .map(([id]) => id),
        });
      };

      // Automatic reviews have independent opt-out signals. Only manual
      // decisions can share the same request and cancellation lifetime.
      const collecting = session.collecting;
      if (!signal && collecting && !collecting.signal.aborted) {
        collecting.reviews.push(review);
        ids.forEach((id) => session.pending.set(id, collecting));
        publish();
        return collecting.promise;
      }
      const generation = session.generation;
      const controller = new AbortController();
      const actionSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;
      const entry: Submission = {
        reviews: [review],
        promise: Promise.resolve(false),
        signal: actionSignal,
        controller,
        acceptedIds: new Set(),
        queued: session.pending.size > 0,
      };
      session.collecting = signal ? null : entry;
      const takeReviews = () => {
        if (session.collecting === entry) session.collecting = null;
        return entry.reviews;
      };
      const isCurrent = () =>
        current.current === session &&
        generation === session.generation &&
        !actionSignal.aborted;
      entry.promise = session.tail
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
            onAccepted(acceptedIds) {
              if (!isCurrent()) return;
              acceptedIds.forEach((id) => {
                if (session.pending.get(id) === entry)
                  entry.acceptedIds.add(id);
              });
              publish();
            },
          });
        })
        .finally(() => {
          if (session.collecting === entry) session.collecting = null;
          for (const [id, owner] of session.pending)
            if (owner === entry) session.pending.delete(id);
          publish();
        });
      ids.forEach((id) => session.pending.set(id, entry));
      session.tail = entry.promise.then(
        () => {},
        () => {}
      );
      publish();
      return entry.promise;
    },
    [session]
  );
  const submittingIds = state.session === session ? state.ids : EMPTY_IDS;

  return {
    submit,
    cancelQueued,
    submittingIds,
    acceptedIds: state.session === session ? state.acceptedIds : EMPTY_IDS,
    queuedIds: state.session === session ? state.queuedIds : EMPTY_IDS,
    isSubmitting: submittingIds.length > 0,
  };
}
