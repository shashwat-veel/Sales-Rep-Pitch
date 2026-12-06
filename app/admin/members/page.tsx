import Link from "next/link";
import { Suspense } from "react";
import { listUsers } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { mutate } from "../../actions";
import { button, Flash, fmtTime, Initial, input, label, muted, Op, page, PageHead, pill, RoleTag, smallButton, smallInput, Table } from "../../ui";

export const metadata = { title: "Team · Prospect report" };
const BACK = "/admin/members";

export default function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  return (
    <main className={page}>
      <PageHead title="Team" sub="Create accounts, change roles, disable access. There must always be one active super admin." />
      <Suspense fallback={<p className={`mt-8 ${muted}`}>Loading…</p>}>
        <Members searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Members({ searchParams }: { searchParams: PageProps<"/admin/members">["searchParams"] }) {
  const me = await pageAdmin();
  const [users, sp] = await Promise.all([listUsers(me), searchParams]);
  return (
    <div className="mt-6 grid gap-8">
      <Flash error={sp.error} />
      <form action={mutate} className="grid gap-3 rounded-[20px] border border-line bg-card p-6 shadow-sh sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end">
        <div className="sm:col-span-full">
          <h2 className="text-lg font-semibold">Add a member</h2>
          <p className={`mt-1 text-sm ${muted}`}>They can sign in straight away with the temporary password.</p>
        </div>
        <Op op="user.create" back={BACK} />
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
            <option value="member">Member</option>
            <option value="super_admin">Super admin</option>
          </select>
        </label>
        <button className={button}>Create</button>
      </form>

      <Table head={["Person", "Role", "Access", "Last sign-in", "Reset password"]} minWidth={980}>
        {users.map((u) => {
          const id = String(u._id);
          const self = id === me.id;
          return (
            <tr key={id}>
              <td>
                <Link href={`/admin/members/${id}`} className="group flex items-center gap-2.5">
                  <Initial name={u.name} size={34} round />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-semibold group-hover:text-vtx">
                      {u.name}
                      {self && <span className="text-xs font-normal text-muted">(you)</span>}
                    </span>
                    <span className="block text-xs text-muted">{u.email}</span>
                  </span>
                </Link>
              </td>
              <td>
                <form action={mutate} className="flex items-center gap-2">
                  <RoleTag role={u.role} />
                  <Op op="user.update" back={BACK} userId={id} />
                  <select name="role" defaultValue={u.role} className={`${smallInput} w-[150px]`} aria-label={`Role of ${u.name}`}>
                    <option value="member">Member</option>
                    <option value="super_admin">Super admin</option>
                  </select>
                  <button className={smallButton}>Save</button>
                </form>
              </td>
              <td>
                <form action={mutate} className="flex items-center gap-2">
                  <Op op="user.update" back={BACK} userId={id} status={u.status === "active" ? "disabled" : "active"} />
                  <span className={`${pill} ${u.status === "active" ? "bg-okb text-ok" : "bg-off text-muted"}`}>{u.status === "active" ? "Active" : "Disabled"}</span>
                  <button className={smallButton}>{u.status === "active" ? "Disable" : "Enable"}</button>
                </form>
              </td>
              <td className={`tabular-nums ${muted}`}>{fmtTime(u.lastLoginAt)}</td>
              <td>
                <form action={mutate} className="flex gap-2">
                  <Op op="user.update" back={BACK} userId={id} />
                  <input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="New password" className={`${smallInput} w-36`} aria-label={`New password for ${u.name}`} />
                  <button className={smallButton}>Set</button>
                </form>
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
