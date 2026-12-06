"use client";

import Form from "next/form";
import { useRef } from "react";

/**
 * GET filter form that applies itself: changing a select or date submits, Enter in a text box submits.
 * Client-side navigation (next/form), no scroll jump, and filter changes replace the history entry.
 */
export function FilterForm({ action, className, children }: { action: string; className?: string; children: React.ReactNode }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return (
    <Form
      action={action}
      replace
      scroll={false}
      className={className}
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
    </Form>
  );
}
