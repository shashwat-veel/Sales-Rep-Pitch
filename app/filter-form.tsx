"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

/**
 * GET filter form that applies itself: changing a select or date submits, Enter in a text box submits.
 * Client-side navigation without a scroll jump; filter changes replace the history entry and empty fields
 * are left out of the URL. Without JavaScript it still works as a plain GET form.
 */
export function FilterForm({ action, className, children }: { action: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  // Fields are uncontrolled, so they ignore new defaultValues. When the URL changes from outside the form (Clear, tabs, links),
  // remount it to show the URL's values. Never for the form's own submits: a slow response would wipe a newer pick.
  const qs = useSearchParams().toString();
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState(qs);
  const [key, setKey] = useState(qs);
  if (qs !== seen) {
    setSeen(qs);
    if (!sent.has(qs)) setKey(qs);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <form
      key={key}
      action={action}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeout(timer.current);
        const q = new URLSearchParams();
        for (const [k, v] of new FormData(e.currentTarget)) if (typeof v === "string" && v) q.append(k, v);
        setSent((prev) => new Set(prev).add(q.toString()));
        router.replace(q.size ? `${action}?${q}` : action, { scroll: false });
      }}
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement | HTMLSelectElement;
        if (t.type === "text" || t.type === "search") return; // text boxes submit on Enter
        const form = e.currentTarget;
        // Short delay: typing a date by hand fires a change per segment.
        clearTimeout(timer.current);
        timer.current = setTimeout(() => form.requestSubmit(), 300);
      }}
    >
      {children}
      {/* With several fields and no submit button, browsers ignore Enter; this keeps Enter working. */}
      <button type="submit" tabIndex={-1} className="sr-only">
        Search
      </button>
    </form>
  );
}
