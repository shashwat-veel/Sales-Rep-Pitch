import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HttpError } from "@/lib/rbac";
import { memberOverview } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { Section } from "../../../report-view";
import { ActivityList, fmtDate, fmtTime, muted, StatusBadge, Table } from "../../../ui";

export const metadata = { title: "Member · Prospect report" };

export default function MemberPage({ params }: PageProps<"/admin/members/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<p className={muted}>Loading…</p>}>
        <Member params={params} />
      </Suspense>
    </main>
  );
}

async function Member({ params }: { params: PageProps<"/admin/members/[id]">["params"] }) {
  const me = await pageAdmin();
  const { id } = await params;
  let o: Awaited<ReturnType<typeof memberOverview>>;
  try {
    o = await memberOverview(me, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const brand = new Map(o.businesses.map((b) => [String(b._id), b.brand]));
  const deleted = (d: unknown) => (d ? <span className="text-xs text-red-700"> · deleted {fmtDate(d as Date)}</span> : null);

  return (
    <>
      <Link href="/admin/members" className={`text-sm ${muted} hover:underline`}>
        ← Members
      </Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{o.user.name}</h1>
      <p className={`mt-1 text-sm ${muted}`}>
        {o.user.email} · {o.user.role === "super_admin" ? "Super admin" : "Member"} · {o.user.status} · last sign-in {fmtTime(o.user.lastLoginAt)}
      </p>

      <div className="mt-8 grid gap-10">
        <Section title={`Businesses (${o.businesses.length})`} note="Deleted ones included.">
          <Table head={["Business", "Status", "Meetings", "Next follow-up", "Added", "Last updated"]}>
            {o.businesses.map((b) => (
              <tr key={String(b._id)} className={b.deletedAt ? "opacity-60" : ""}>
                <td>
                  <Link href={`/businesses/${b._id}`} className="font-medium hover:underline">
                    {b.name || `@${b.brand}`}
                  </Link>
                  {deleted(b.deletedAt)}
                </td>
                <td>
                  <StatusBadge status={b.status} />
                </td>
                <td className="tabular-nums">{b.meetingCount}</td>
                <td className="tabular-nums">{fmtDate(b.nextFollowUpDate)}</td>
                <td className="tabular-nums">{fmtDate(b.createdAt)}</td>
                <td className="tabular-nums">{fmtDate(b.updatedAt)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title={`Creator requests (${o.creators.length})`}>
          <Table head={["Creator", "Business", "Status", "Updated"]} minWidth={560}>
            {o.creators.map((c) => (
              <tr key={String(c._id)} className={c.deletedAt ? "opacity-60" : ""}>
                <td>
                  @{c.handle}
                  {deleted(c.deletedAt)}
                </td>
                <td>@{brand.get(String(c.businessId)) ?? "?"}</td>
                <td>{c.status.replaceAll("_", " ")}</td>
                <td className="tabular-nums">{fmtDate(c.updatedAt)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title={`Proposals (${o.proposals.length})`}>
          <Table head={["Title", "Business", "Status", "Created"]} minWidth={560}>
            {o.proposals.map((p) => (
              <tr key={String(p._id)} className={p.deletedAt ? "opacity-60" : ""}>
                <td>
                  {p.title}
                  {deleted(p.deletedAt)}
                </td>
                <td>@{brand.get(String(p.businessId)) ?? "?"}</td>
                <td>{p.status === "sent" ? `Sent ${fmtDate(p.sentAt)}` : "Draft"}</td>
                <td className="tabular-nums">{fmtDate(p.createdAt)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title={`Meetings (${o.meetings.length})`}>
          <Table head={["Date", "Business", "Next follow-up", "Summary"]} minWidth={560}>
            {o.meetings.map((m) => (
              <tr key={String(m._id)} className={m.deletedAt ? "opacity-60" : ""}>
                <td className="tabular-nums">
                  {fmtDate(m.meetingDate)}
                  {deleted(m.deletedAt)}
                </td>
                <td>
                  <Link href={`/businesses/${m.businessId}?tab=meetings`} className="hover:underline">
                    @{brand.get(String(m.businessId)) ?? "?"}
                  </Link>
                </td>
                <td className="tabular-nums">{fmtDate(m.nextFollowUpDate)}</td>
                <td className="max-w-md truncate">{m.summary || "–"}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title="Activity timeline" note="Latest 300 actions.">
          <ActivityList items={o.activity} showUser={false} />
        </Section>
      </div>
    </>
  );
}
