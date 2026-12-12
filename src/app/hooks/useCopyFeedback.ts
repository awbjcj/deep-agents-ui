"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Only the most recent write may confirm success or report a failure. */
export function useCopyFeedback(text: string, failureMessage: string) {
  const attempt = useRef(0);
  const [confirmation, setConfirmation] = useState<number | null>(null);

  useEffect(
    () => () => {
      // A pending clipboard request can resolve after the control disappears.
      attempt.current++;
    },
    []
  );

  useEffect(() => {
    if (confirmation === null) return;
    const timer = window.setTimeout(() => setConfirmation(null), 2000);
    return () => window.clearTimeout(timer);
  }, [confirmation]);

  async function copy() {
    const current = ++attempt.current;
    try {
      await navigator.clipboard.writeText(text);
      if (current === attempt.current) setConfirmation(current);
    } catch {
      if (current !== attempt.current) return;
      setConfirmation(null);
      toast.error(failureMessage);
    }
  }

  return { copied: confirmation !== null, copy };
}
