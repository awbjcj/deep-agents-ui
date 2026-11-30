"use client";

import { useEffect } from "react";

/** Makes pointer-only motion available to portalled UI. */
export function PointerInput() {
  useEffect(() => {
    const root = document.documentElement;
    const pointerDown = () => root.toggleAttribute("data-pointer-input", true);
    const keyboardInput = () => root.removeAttribute("data-pointer-input");
    const click = (event: MouseEvent) => {
      if (event.isTrusted && event.detail === 0) keyboardInput();
    };

    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("keydown", keyboardInput, true);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("keydown", keyboardInput, true);
      document.removeEventListener("click", click, true);
      keyboardInput();
    };
  }, []);

  return null;
}
