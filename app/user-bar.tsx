import Link from "next/link";
import { currentActor } from "@/lib/session";
import { logout } from "./actions";

/** Signed-in user, admin links for the super admin, sign out. Renders nothing when signed out. */
export async function UserBar() {
  const user = await currentActor();
  if (!user) return null;
  const links: [string, string][] = [["/businesses", "Businesses"]];
  if (user.role === "super_admin") links.push(["/admin", "Dashboard"], ["/admin/members", "Members"], ["/admin/activity", "Activity"]);
  return (
    <nav className="border-b border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-4 px-4 py-2 text-sm sm:px-6">
        {links.map(([href, text]) => (
          <Link key={href} href={href} className="font-medium hover:underline">
            {text}
          </Link>
        ))}
        <span className="ml-auto text-zinc-500">
          {user.name}
          {user.role === "super_admin" ? " · Super admin" : ""}
        </span>
        <form action={logout}>
          <button className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">Sign out</button>
        </form>
      </div>
    </nav>
  );
}
