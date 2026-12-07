"use client";

import { useEffect } from "react";

/** Closes open <details data-menu> dropdowns on a click outside them or on Escape. Renders nothing. */
export function MenuCloser() {
  useEffect(() => {
    const close = (keep?: EventTarget | null) => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details[data-menu][open]")) {
        if (!(keep instanceof Node && d.contains(keep))) d.open = false;
      }
    };
    const onDown = (e: PointerEvent) => close(e.target);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}
