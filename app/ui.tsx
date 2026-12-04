import Link from "next/link";
import { statusLabel } from "@/lib/pipeline";

export const input =
  "h-11 w-full rounded-2xl border border-line bg-card px-4 text-[15px] outline-none placeholder:text-muted focus:border-v focus:ring-2 focus:ring-v/15";
export const textarea = input.replace("h-11", "min-h-28 py-3");
export const smallInput = input.replace("h-11", "h-9").replace("px-4", "px-3").replace("rounded-2xl", "rounded-xl").replace("text-[15px]", "text-sm");
export const button =
  "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-v px-5 text-sm font-medium text-white hover:bg-vh disabled:opacity-50";
export const ghostButton =
  "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-line bg-card px-5 text-sm font-medium hover:border-v";
export const smallButton = "inline-flex h-8 items-center whitespace-nowrap rounded-full border border-line bg-card px-3 text-xs font-medium hover:border-v";
export const dangerButton = "inline-flex h-8 items-center whitespace-nowrap rounded-full border border-bad/40 bg-card px-3 text-xs font-medium text-bad hover:bg-badb";
export const label = "grid gap-1.5 text-[13px] font-medium";
export const muted = "text-muted";
export const card = "rounded-3xl border border-line bg-card";
export const pill = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-medium";
/** Page width and padding shared by every page. */
export const page = "mx-auto w-full max-w-7xl px-4 py-8 sm:px-8";

type D = Date | string | null | undefined;
export const fmtDate = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "–");
export const fmtTime = (d: D) => (d ? `${new Date(d).toISOString().slice(0, 16).replace("T", " ")} UTC` : "–");
export const dateValue = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** Error passed back by a server action as ?error=. */
export function Flash({ error }: { error?: string | string[] }) {
  if (!error || Array.isArray(error)) return null;
  return (
    <p role="alert" className="rounded-2xl border border-bad/30 bg-badb px-4 py-3 text-sm font-medium text-bad">
      {error}
    </p>
  );
}

const STATUS_COLOR: Record<string, string> = {
  new: "bg-off text-muted",
  won: "bg-okb text-ok",
  lost: "bg-badb text-bad",
  on_hold: "bg-wb text-w",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`${pill} ${STATUS_COLOR[status] ?? "bg-vt text-vtx"}`}>{statusLabel(status)}</span>;
}

/** Page title, one-line description and optional actions on the right. */
export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="min-w-60 flex-1">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-muted">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

/** Small stat card: label, big number, optional hint. */
export function Kpi({ label: l, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "ok" | "w" }) {
  return (
    <div className={`${card} flex flex-col gap-1 p-5`}>
      <span className="text-xs font-medium text-muted">{l}</span>
      <b className="truncate text-2xl font-semibold tracking-tight">{value}</b>
      {hint && <span className={`text-xs font-medium ${tone === "ok" ? "text-ok" : tone === "w" ? "text-w" : "text-vtx"}`}>{hint}</span>}
    </div>
  );
}

/** Previous / next links that keep the current filters. */
export function Pager({ path, params, page, pages, total }: { path: string; params: Record<string, string>; page: number; pages: number; total: number }) {
  const href = (p: number) => `${path}?${new URLSearchParams({ ...params, page: String(p) })}`;
  return (
    <nav className="mt-4 flex items-center gap-2 text-sm" aria-label="Pages">
      <span className={`mr-auto ${muted}`}>
        {total} total · page {page} of {pages}
      </span>
      {page > 1 && (
        <Link href={href(page - 1)} className={smallButton}>
          Previous
        </Link>
      )}
      {page < pages && (
        <Link href={href(page + 1)} className={smallButton}>
          Next
        </Link>
      )}
    </nav>
  );
}

export function Table({ head, children, minWidth = 720 }: { head: string[]; children: React.ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-card">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="text-left text-xs text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-line [&>tr]:align-top [&>tr:hover]:bg-vt2 [&_.tabular-nums]:whitespace-nowrap [&_td]:px-4 [&_td]:py-3">{children}</tbody>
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
    <ol className="grid gap-2">
      {items.map((a) => (
        <li key={String(a._id)} className="text-sm">
          <span className={`tabular-nums ${muted}`}>{fmtTime(a.createdAt)}</span> {showUser && <span className="font-medium">{a.userId?.name ?? "–"}</span>}{" "}
          {a.summary} <span className={`${pill} bg-vt text-vtx`}>{a.action}</span>
        </li>
      ))}
    </ol>
  );
}

const SWATCH = ["#4119F4", "#B4234A", "#171717", "#2F6B4F", "#7A4B00", "#1E1452"];
/** Rounded square with the first letter of a name; colour is stable per name. */
export function Initial({ name, size = 40 }: { name: string; size?: number }) {
  const n = [...name].reduce((h, c) => h + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, background: SWATCH[n % SWATCH.length], fontSize: size * 0.42 }}
      className="flex shrink-0 items-center justify-center rounded-[30%] font-semibold text-white"
    >
      {name.replace(/^@/, "").charAt(0).toUpperCase() || "?"}
    </span>
  );
}
