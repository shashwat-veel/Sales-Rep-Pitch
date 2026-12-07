"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "./ui";

type Theme = "light" | "dark";

// The theme lives on <html data-theme>; layout.tsx sets it from localStorage before first paint.
function subscribe(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function pick(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem("veel-theme", t);
  } catch {}
}

/** Light / dark switch; the choice is kept in localStorage. */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, current, () => null);
  return (
    <div role="group" aria-label="Theme" className="flex rounded-full border border-line bg-sunk p-[3px] max-sm:hidden">
      {(["light", "dark"] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => pick(t)}
          aria-pressed={theme === t}
          aria-label={`${t === "light" ? "Light" : "Dark"} theme`}
          className="flex h-[30px] w-8 items-center justify-center rounded-full text-muted aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-sh"
        >
          <Icon name={t === "light" ? "sun" : "moon"} size={16} />
        </button>
      ))}
    </div>
  );
}
