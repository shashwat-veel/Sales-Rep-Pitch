"use client";

import { useFormStatus } from "react-dom";

/** Submit button that shows `pending` text while its form's server action runs. */
export function SubmitButton({ className, children, pending }: { className: string; children: React.ReactNode; pending: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button className={className} disabled={busy} aria-busy={busy}>
      {busy ? pending : children}
    </button>
  );
}
