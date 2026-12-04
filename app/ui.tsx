import Link from "next/link";
import { statusLabel } from "@/lib/pipeline";

export const input =
  "h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";
export const textarea = input.replace("h-10", "min-h-24 py-2");
export const button =
  "h-10 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300";
export const smallButton = "rounded border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
export const dangerButton = "rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950";
export const label = "grid gap-1 text-sm font-medium";
export const muted = "text-zinc-500";

type D = Date | string | null | undefined;
export const fmtDate = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "–");
export const fmtTime = (d: D) => (d ? `${new Date(d).toISOString().slice(0, 16).replace("T", " ")} UTC` : "–");
export const dateValue = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** Error passed back by a server action as ?error=. */
export function Flash({ error }: { error?: string | string[] }) {
  if (!error || Array.isArray(error)) return null;
  return (
    <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
      {error}
    </p>
  );
}

const STATUS_COLOR: Record<string, string> = {
  won: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  lost: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  on_hold: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_COLOR[status] ?? "bg-zinc-100 dark:bg-zinc-800"}`}>{statusLabel(status)}</span>;
}

/** Previous / next links that keep the current filters. */
export function Pager({ path, params, page, pages, total }: { path: string; params: Record<string, string>; page: number; pages: number; total: number }) {
  const href = (p: number) => `${path}?${new URLSearchParams({ ...params, page: String(p) })}`;
  return (
    <nav className="mt-3 flex items-center gap-3 text-sm" aria-label="Pages">
      <span className={muted}>
        {total} total · page {page} of {pages}
      </span>
      {page > 1 && (
        <Link href={href(page - 1)} className="underline">
          Previous
        </Link>
      )}
      {page < pages && (
        <Link href={href(page + 1)} className="underline">
          Next
        </Link>
      )}
    </nav>
  );
}

export function Table({ head, children, minWidth = 720 }: { head: string[]; children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="bg-zinc-50 text-left text-zinc-500 dark:bg-zinc-900">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-zinc-200 [&>tr]:align-top dark:[&>tr]:border-zinc-800 [&_td]:px-3 [&_td]:py-2">{children}</tbody>
      </table>
    </div>
  );
}

/** Hidden fields every mutate() form needs. */
export function Op({ op, back, ...ids }: { op: string; back: string } & Record<string, string>) {
  return (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="back" value={back} />
      {Object.entries(ids).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ActivityList({ items, showUser = true }: { items: any[]; showUser?: boolean }) {
  if (items.length === 0) return <p className={`text-sm ${muted}`}>No activity yet.</p>;
  return (
    <ol className="grid gap-1">
      {items.map((a) => (
        <li key={String(a._id)} className="text-sm">
          <span className={`tabular-nums ${muted}`}>{fmtTime(a.createdAt)}</span> {showUser && <span className="font-medium">{a.userId?.name ?? "–"}</span>}{" "}
          {a.summary} <code className={`text-xs ${muted}`}>{a.action}</code>
        </li>
      ))}
    </ol>
  );
}
