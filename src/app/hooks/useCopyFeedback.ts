"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Only the most recent write may confirm success or report a failure. */
export function useCopyFeedback(text: string, failureMessage: string) {
  const attempt = useRef(0);
  const [confirmation, setConfirmation] = useState<{
    id: number;
    text: string;
  } | null>(null);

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
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      if (current === attempt.current) {
        setConfirmation({ id: current, text });
      }
    } catch {
      if (current !== attempt.current) return;
      setConfirmation(null);
      toast.error(failureMessage);
    }
  }

  return {
    copied: confirmation !== null && confirmation.text === text,
    copy,
  };
}
