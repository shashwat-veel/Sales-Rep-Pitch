import Link from "next/link";
import { Children } from "react";
import { statusLabel } from "@/lib/pipeline";

export const input =
  "min-h-11 w-full rounded-[14px] border border-line2 bg-card px-4 text-[15px] outline-none transition placeholder:text-muted focus:border-v focus:ring-4 focus:ring-ring";
export const textarea = input.replace("min-h-11", "min-h-28 py-3");
export const smallInput = input.replace("min-h-11", "min-h-9").replace("px-4", "px-3").replace("text-[15px]", "text-sm");
const btn = "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border font-medium transition active:translate-y-px disabled:opacity-45";
export const button = `${btn} min-h-11 border-v bg-v px-5 text-sm text-white shadow-[0_6px_18px_rgba(65,25,244,.28)] hover:border-vh hover:bg-vh`;
export const ghostButton = `${btn} min-h-11 border-line2 bg-card px-5 text-sm hover:border-v hover:text-vtx`;
export const smallButton = `${btn} min-h-9 border-line2 bg-card px-3.5 text-[13px] hover:border-v hover:text-vtx`;
export const dangerButton = `${btn} min-h-9 border-bad/40 bg-card px-3.5 text-[13px] text-bad hover:bg-badb`;
export const label = "grid gap-1.5 text-[13px] font-medium text-ink2";
export const muted = "text-muted";
export const card = "rounded-[20px] border border-line bg-card shadow-sh";
export const pill = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-medium leading-normal";
export const cap = "text-xs font-medium text-muted";
/** Dot / bar colour per pipeline stage (Pipeline board, table and Analytics). */
export const STAGE_COLOR: Record<string, string> = {
  new: "#9D9AC6",
  researching: "#4119F4",
  research_complete: "#0E7490",
  proposal_sent: "#7A4B00",
  meeting_scheduled: "#B45309",
  negotiation: "#B4234A",
  won: "#15803D",
  lost: "#BE123C",
  on_hold: "#64637E",
};

/** Pill-shaped filter dropdown; add `pillOn` when it holds a non-default value. */
export const pillSelect = "min-h-10 cursor-pointer rounded-full border border-line2 bg-card px-3.5 text-sm font-medium";
export const pillOn = "border-v bg-vt text-vtx";

/** "Date" pill that opens From / To date fields (names `from` and `to`). */
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function DateRangePill({ label: text = "Date", from, to }: { label?: string; from?: string; to?: string }) {
  return (
    <details data-menu className="relative">
      <summary className={`${pillSelect} flex list-none items-center whitespace-nowrap ${from || to ? pillOn : ""}`}>
        {from || to ? `${text}: ${from ? day(from) : "start"} – ${to ? day(to) : "today"}` : text}
      </summary>
      <div className={`${card} absolute z-20 mt-2 grid w-64 gap-3 p-4`}>
        <label className={label}>
          From
          <input type="date" name="from" defaultValue={from} className={smallInput} />
        </label>
        <label className={label}>
          To
          <input type="date" name="to" defaultValue={to} className={smallInput} />
        </label>
      </div>
    </details>
  );
}

/** Page width and padding shared by every page. */
export const page = "mx-auto w-full max-w-[1240px] px-4 pt-8 pb-16 sm:px-8";

type D = Date | string | null | undefined;
export const fmtDate = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "–");
export const fmtTime = (d: D) => (d ? `${new Date(d).toISOString().slice(0, 16).replace("T", " ")} UTC` : "–");
export const dateValue = (d: D) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/** Error passed back by a server action as ?error=. */
export function Flash({ error }: { error?: string | string[] }) {
  if (!error || Array.isArray(error)) return null;
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-[14px] border border-bad/30 bg-badb px-4 py-3 text-sm font-medium text-bad">
      <Icon name="alert" className="mt-0.5" />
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
        <h1 className="text-[28px] font-semibold">{title}</h1>
        {sub && <p className="mt-1 text-muted">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

/** Stat card: label, big value, optional hint with an icon. */
export function Kpi({ label: l, value, hint, tone, icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "ok" | "w" | "muted"; icon?: IconName }) {
  const color = tone === "ok" ? "text-ok" : tone === "w" ? "text-w" : tone === "muted" ? "text-muted" : "text-vtx";
  return (
    <div className={`${card} flex flex-col gap-1 p-5`}>
      <span className={cap}>{l}</span>
      <b className="truncate text-[26px] font-semibold tracking-tight max-sm:text-[22px]">{value}</b>
      {hint && (
        <span className={`flex items-center gap-1 text-xs font-medium ${color}`}>
          {icon && <Icon name={icon} size={13} />}
          {hint}
        </span>
      )}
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

/** Card table. Inside a Section it loses its shadow (see Section); with no rows it shows `empty` instead. */
export function Table({ head, children, minWidth = 720, flat, empty = "Nothing here yet." }: { head: string[]; children: React.ReactNode; minWidth?: number; flat?: boolean; empty?: string }) {
  if (Children.count(children) === 0) {
    return <div className="rounded-[14px] border-[1.5px] border-dashed border-line2 p-5 text-center text-[13px] text-muted">{empty}</div>;
  }
  return (
    <div data-table="" className={`${flat ? "rounded-2xl border border-line bg-card" : card} overflow-x-auto`}>
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="text-left text-xs text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="border-b border-line px-4 py-2.5 font-medium first:pl-5 last:pr-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-line [&>tr:first-child]:border-t-0 [&>tr]:align-middle [&>tr:hover]:bg-sunk [&_td:first-child]:pl-5 [&_td:last-child]:pr-5 [&_.tabular-nums]:whitespace-nowrap [&_td]:px-4 [&_td]:py-3">{children}</tbody>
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

/** "4 Dec 2026, 05:13" in UTC: shorter than fmtTime for feeds. */
export const fmtShort = (d: D) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : "–";

// Icon per area of the app, from the action's prefix (business.updated → business).
const ACTION_ICON: Record<string, IconName> = {
  business: "board",
  analysis: "chart",
  brand_profile: "doc",
  brandkit: "spark",
  pitch: "spark",
  competitors: "spark",
  meeting: "cal",
  creator: "users",
  outreach: "ext",
  proposal: "doc",
  user: "user",
  auth: "shield",
};

/** Activity feed (Moderator V3 style): icon tile, who did what, then when and the action name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function ActivityList({ items, showUser = true }: { items: any[]; showUser?: boolean }) {
  if (items.length === 0) return <p className={`text-sm ${muted}`}>No activity yet.</p>;
  return (
    <ol className="grid">
      {items.map((a) => (
        <li key={String(a._id)} className="flex items-start gap-3 border-t border-line py-3.5 first:border-t-0 first:pt-0 last:pb-0">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-sunk text-ink2">
            <Icon name={ACTION_ICON[String(a.action).split(".")[0]] ?? "activity"} size={15} />
          </span>
          <div className="min-w-0 text-sm">
            <p>
              {showUser && <b className="font-semibold">{a.userId?.name ?? "–"} </b>}
              {a.summary}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {fmtShort(a.createdAt)} · {a.action}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Role pill: Super admin is dark, sales reps are light (as on the V3 Team page). */
export function RoleTag({ role }: { role: string }) {
  const admin = role === "super_admin";
  return (
    <span className={`${pill} ${admin ? "bg-ink text-bg" : "border border-line2 bg-off text-ink2"}`}>
      <Icon name={admin ? "shield" : "user"} size={12} />
      {admin ? "Super admin" : "Sales rep"}
    </span>
  );
}

const SWATCH = ["#4119F4", "#B4234A", "#040231", "#2F6B4F", "#7A4B00", "#0E7490"];
/** Rounded square (businesses) or circle (`round`, people) with the first letter of a name; colour is stable per name. */
/** Coloured initial; with `src`, the picture covers it (and the initial shows if the link has expired). */
export function Initial({ name, size = 40, round, src }: { name: string; size?: number; round?: boolean; src?: string | null }) {
  const n = [...name].reduce((h, c) => h + c.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, background: SWATCH[n % SWATCH.length], fontSize: size * 0.42 }}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden font-semibold text-white ${round ? "rounded-full" : "rounded-[30%]"}`}
    >
      {name.replace(/^@/, "").charAt(0).toUpperCase() || "?"}
      {src && <span style={{ backgroundImage: `url("${src.replace(/"/g, "%22")}")` }} className="absolute inset-0 bg-cover bg-center" />}
    </span>
  );
}

const ICONS = {
  globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20",
  insta: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.5 6.5h.01",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 18l-6-6 6-6",
  plus: "M12 5v14M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3",
  board: "M4.5 3h4A1.5 1.5 0 0 1 10 4.5v15A1.5 1.5 0 0 1 8.5 21h-4A1.5 1.5 0 0 1 3 19.5v-15A1.5 1.5 0 0 1 4.5 3zM15.5 3h4A1.5 1.5 0 0 1 21 4.5v8a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 15.5 3z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
  spark: "M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6-5.6-1.9 5.6-1.9zM19 3v4M21 5h-4",
  cal: "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18",
  refresh: "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  activity: "M22 12h-4l-3 9L9 3l-3 9H2",
  alert: "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01",
  check: "M20 6 9 17l-5-5",
  briefcase: "M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20",
  play: "M8 5.5v13l10.5-6.5z",
  ext: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  up: "M18 15l-6-6-6 6",
  doc: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
} as const;
export type IconName = keyof typeof ICONS;

/** Stroke icon, 18px by default; inherits the text colour. */
export function Icon({ name, size = 18, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}
