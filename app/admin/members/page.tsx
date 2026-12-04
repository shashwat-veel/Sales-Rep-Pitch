import Link from "next/link";
import { Suspense } from "react";
import { listUsers } from "@/lib/services";
import { pageAdmin } from "@/lib/session";
import { mutate } from "../../actions";
import { button, Flash, fmtTime, input, label, muted, Op, smallButton, Table } from "../../ui";

export const metadata = { title: "Members · Prospect report" };
const BACK = "/admin/members";

export default function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Members</h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">Create accounts, change roles, disable access. There must always be one active super admin.</p>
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
      <form action={mutate} className="grid gap-3 rounded-lg border border-zinc-200 p-4 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end dark:border-zinc-800">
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

      <Table head={["Name", "Email", "Role", "Access", "Last sign-in", "Reset password"]} minWidth={980}>
        {users.map((u) => {
          const id = String(u._id);
          const self = id === me.id;
          return (
            <tr key={id}>
              <td>
                <Link href={`/admin/members/${id}`} className="font-medium hover:underline">
                  {u.name}
                </Link>
                {self && <span className={`ml-1 text-xs ${muted}`}>(you)</span>}
              </td>
              <td className={muted}>{u.email}</td>
              <td>
                <form action={mutate} className="flex gap-2">
                  <Op op="user.update" back={BACK} userId={id} />
                  <select name="role" defaultValue={u.role} className={`${input} h-8 w-36`} aria-label={`Role of ${u.name}`}>
                    <option value="member">Member</option>
                    <option value="super_admin">Super admin</option>
                  </select>
                  <button className={smallButton}>Save</button>
                </form>
              </td>
              <td>
                <form action={mutate} className="flex items-center gap-2">
                  <Op op="user.update" back={BACK} userId={id} status={u.status === "active" ? "disabled" : "active"} />
                  <span className={u.status === "active" ? "text-emerald-700 dark:text-emerald-400" : muted}>{u.status === "active" ? "Active" : "Disabled"}</span>
                  <button className={smallButton}>{u.status === "active" ? "Disable" : "Enable"}</button>
                </form>
              </td>
              <td className={`tabular-nums ${muted}`}>{fmtTime(u.lastLoginAt)}</td>
              <td>
                <form action={mutate} className="flex gap-2">
                  <Op op="user.update" back={BACK} userId={id} />
                  <input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="New password" className={`${input} h-8 w-36`} aria-label={`New password for ${u.name}`} />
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
