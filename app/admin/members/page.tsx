import Link from "next/link";
import { Suspense } from "react";
import { listUsers } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { mutate } from "../../actions";
import { button, card, Flash, Icon, Initial, input, label, muted, Op, page, pill, smallButton, smallInput } from "../../ui";

export const metadata = { title: "Team · Prospect report" };
const BACK = "/admin/members";

export default function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  return (
    <main className={page}>
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Members searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const ROLE = { super_admin: "Super admin", member: "Sales rep" } as const;
// Three actions fit on one line of a card.
const act = `${smallButton} w-full justify-center whitespace-nowrap px-2`;
const dangerButton = `${act} text-bad hover:border-bad`;

/** "Today, 4:16 AM UTC", "Dec 6, 1:19 PM UTC", or "Not signed in yet". */
function signedIn(d: Date | null | undefined) {
  if (!d) return "Not signed in yet";
  const t = new Date(d);
  const time = t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const today = t.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10);
  return `${today ? "Today" : t.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, ${time} UTC`;
}

/** A button that opens a small form under it (no client JS). */
function Popover({ text, children, wide }: { text: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <details data-menu className="relative">
      <summary className={`${act} list-none`}>{text}</summary>
      <div className={`${card} absolute left-0 z-20 mt-2 p-3 ${wide ? "w-72" : "w-60"}`}>{children}</div>
    </details>
  );
}

async function Members({ searchParams }: { searchParams: PageProps<"/admin/members">["searchParams"] }) {
  const me = await pageAdmin();
  const [users, sp] = await Promise.all([listUsers(me), searchParams]);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-60 flex-1">
          <h1 className="text-[clamp(26px,3.4vw,34px)] font-bold tracking-[-.02em]">Team</h1>
          <p className={`mt-1 ${muted}`}>Manage your team, roles and access to Veel Prospector.</p>
        </div>
        <details data-menu className="relative">
          <summary className={`${button} min-h-11 list-none px-5`}>
            <Icon name="plus" size={16} /> Add team member
          </summary>
          <form action={mutate} className={`${card} absolute right-0 z-20 mt-2 grid w-[min(420px,90vw)] gap-3 p-5`}>
            <Op op="user.create" back={BACK} />
            <p className={`text-sm ${muted}`}>They can sign in straight away with the temporary password.</p>
            <label className={label}>
              Name
              <input name="name" required className={input} />
            </label>
            <label className={label}>
              Email
              <input name="email" type="email" required className={input} />
            </label>
            <label className={label}>
              Temporary password (min 8)
              <input name="password" type="password" minLength={8} autoComplete="new-password" required className={input} />
            </label>
            <label className={label}>
              Role
              <select name="role" className={input}>
                <option value="member">Sales rep</option>
                <option value="super_admin">Super admin</option>
              </select>
            </label>
            <button className={button}>Add team member</button>
          </form>
        </details>
      </div>

      <Flash error={sp.error} />

      <p className="rounded-2xl bg-vt px-5 py-4 text-sm text-vtx">
        <b>Super admins</b> manage team accounts and access. <b>Sales reps</b> work on their assigned businesses. Keep at least one super admin active.
      </p>

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {users.map((u) => {
          const id = String(u._id);
          const self = id === me.id;
          const active = u.status === "active";
          return (
            <li key={id} className={`${card} flex flex-col gap-5 p-5 ${active ? "" : "opacity-70"}`}>
              <div className="flex items-center gap-3">
                <Initial name={u.name} size={48} round />
                <Link href={`/admin/members/${id}`} className="min-w-0 flex-1 hover:text-vtx">
                  <span className="block truncate text-base font-semibold">
                    {u.name} {self && <span className="font-normal text-muted">(you)</span>}
                  </span>
                  <span className={`block truncate text-sm ${muted}`}>{u.email}</span>
                </Link>
                <span className={`${pill} ${active ? "bg-okb text-ok" : "bg-off text-muted"}`}>{active ? "Active" : "Disabled"}</span>
              </div>
              <dl className="grid grid-cols-2 gap-3 border-b border-line pb-5 text-sm">
                <div>
                  <dt className={`text-[13px] ${muted}`}>Role</dt>
                  <dd className="font-semibold">{ROLE[u.role as keyof typeof ROLE] ?? u.role}</dd>
                </div>
                <div>
                  <dt className={`text-[13px] ${muted}`}>Last sign-in</dt>
                  <dd className="font-semibold">{signedIn(u.lastLoginAt)}</dd>
                </div>
              </dl>
              <div className="grid grid-cols-3 gap-1.5">
                <Popover text="Change role">
                  <form action={mutate} className="grid gap-2">
                    <Op op="user.update" back={BACK} userId={id} />
                    <select name="role" defaultValue={u.role} className={smallInput} aria-label={`Role of ${u.name}`}>
                      <option value="member">Sales rep</option>
                      <option value="super_admin">Super admin</option>
                    </select>
                    <button className={smallButton}>Save role</button>
                  </form>
                </Popover>
                <Popover text="Reset password" wide>
                  <form action={mutate} className="grid gap-2">
                    <Op op="user.update" back={BACK} userId={id} />
                    <input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="New password (min 8)" className={smallInput} aria-label={`New password for ${u.name}`} />
                    <button className={smallButton}>Set password</button>
                  </form>
                </Popover>
                <form action={mutate}>
                  <Op op="user.update" back={BACK} userId={id} status={active ? "disabled" : "active"} />
                  <button className={active ? dangerButton : act}>{active ? "Disable access" : "Enable access"}</button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
