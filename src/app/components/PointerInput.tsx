"use client";

import { useEffect } from "react";

/** Makes pointer-only motion available to portalled UI. */
export function PointerInput() {
  useEffect(() => {
    const root = document.documentElement;
    let pressed: HTMLElement | null = null;
    const release = () => {
      pressed?.removeAttribute("data-touch-press");
      pressed = null;
    };
    const pointerDown = (event: PointerEvent) => {
      root.toggleAttribute("data-pointer-input", true);
      if (!event.isPrimary) return;
      release();
      // Some touch browsers defer :active until tap recognition. Leave
      // scrolling, cancellation and click dispatch entirely to the browser.
      if (event.pointerType === "touch" && event.target instanceof Element) {
        pressed = event.target.closest("button, a[href], [role=button]");
        pressed?.toggleAttribute("data-touch-press", true);
      }
    };
    const pointerEnd = (event: PointerEvent) => {
      if (event.isPrimary) release();
    };
    // External file drags start outside the document, without a pointerdown.
    const fileDrop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files"))
        root.toggleAttribute("data-pointer-input", true);
    };
    const keyboardInput = () => {
      release();
      root.removeAttribute("data-pointer-input");
    };
    const click = (event: MouseEvent) => {
      if (event.isTrusted && event.detail === 0) keyboardInput();
    };

    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointerup", pointerEnd, true);
    document.addEventListener("pointercancel", pointerEnd, true);
    window.addEventListener("blur", release);
    document.addEventListener("drop", fileDrop, true);
    document.addEventListener("keydown", keyboardInput, true);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointerup", pointerEnd, true);
      document.removeEventListener("pointercancel", pointerEnd, true);
      window.removeEventListener("blur", release);
      document.removeEventListener("drop", fileDrop, true);
      document.removeEventListener("keydown", keyboardInput, true);
      document.removeEventListener("click", click, true);
      keyboardInput();
    };
  }, []);

  return null;
}
