import Link from "next/link";
import { currentActor } from "@/lib/session";
import { logout } from "./actions";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";
import { smallButton } from "./ui";

/** Signed-in user, admin links for the super admin, sign out. Renders nothing when signed out. */
export async function UserBar() {
  const user = await currentActor();
  if (!user) return null;
  const links: [string, string][] = [["/businesses", "Businesses"]];
  if (user.role === "super_admin") links.push(["/admin", "Dashboard"], ["/admin/members", "Members"], ["/admin/activity", "Activity"]);
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-card">
      <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center gap-5 px-4 py-2 sm:px-8">
        <Link href="/businesses" aria-label="Home">
          <Logo />
        </Link>
        <NavLinks links={links} />
        <span className="ml-auto flex items-center gap-3 text-sm">
          <span className="text-right leading-tight max-sm:hidden">
            <span className="block font-medium">{user.name}</span>
            <span className="text-xs text-muted">{user.role === "super_admin" ? "Super admin" : "Member"}</span>
          </span>
          <span className="flex size-9 items-center justify-center rounded-full bg-vt text-xs font-semibold text-vtx" aria-hidden="true">
            {initials}
          </span>
          <form action={logout}>
            <button className={smallButton}>Sign out</button>
          </form>
        </span>
      </div>
    </header>
  );
}
