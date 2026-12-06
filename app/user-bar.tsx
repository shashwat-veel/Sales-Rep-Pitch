import Link from "next/link";
import { currentActor } from "@/lib/session";
import { logout } from "./actions";
import { Logo } from "./logo";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";
import { Icon, type IconName } from "./ui";

/** Signed-in user, admin links for the super admin, theme, sign out. Renders nothing when signed out. */
export async function UserBar() {
  const user = await currentActor();
  if (!user) return null;
  const admin = user.role === "super_admin";
  const links: [string, string, IconName][] = [
    ["/businesses", "Pipeline", "board"],
    ["/leads", "Leads", "briefcase"],
    ["/analytics", "Analytics", "chart"],
  ];
  if (admin) links.push(["/admin", "Dashboard", "chart"], ["/admin/members", "Team", "users"], ["/admin/activity", "Activity", "activity"]);
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-card/85 backdrop-blur-md backdrop-saturate-150">
      <div className="mx-auto flex min-h-16 w-full max-w-[1240px] flex-wrap items-center gap-3.5 px-4 sm:px-[4vw]">
        <Link href="/businesses" aria-label="Home" className="rounded-[10px] p-1">
          <Logo />
        </Link>
        <NavLinks links={links} />
        <span className="ml-auto flex items-center gap-2.5">
          <Link href="/businesses#new" className="flex size-10 items-center justify-center rounded-full border border-line bg-card text-ink2 hover:border-v hover:text-vtx" aria-label="Research a new business">
            <Icon name="plus" />
          </Link>
          <ThemeToggle />
          <span className="flex items-center gap-2.5 rounded-full border border-line bg-card py-[3px] pr-3 pl-[3px] max-lg:pr-[3px]">
            <span className="flex size-[34px] items-center justify-center rounded-full bg-v text-[13px] font-semibold text-white" aria-hidden="true">
              {initials}
            </span>
            <span className="leading-tight max-lg:hidden">
              <span className="block text-[13px] font-semibold">{user.name}</span>
              <span className="text-[11px] text-muted">{admin ? "Super admin" : "Sales rep"}</span>
            </span>
          </span>
          <form action={logout}>
            <button className="flex size-10 items-center justify-center rounded-full border border-line bg-card text-ink2 hover:border-v hover:text-vtx" aria-label="Sign out" title="Sign out">
              <Icon name="logout" />
            </button>
          </form>
        </span>
      </div>
    </header>
  );
}
