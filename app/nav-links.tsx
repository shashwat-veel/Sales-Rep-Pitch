"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./ui";

/** Top-bar links; the one matching the current page is highlighted. */
export function NavLinks({ links }: { links: [string, string, IconName][] }) {
  const path = usePathname();
  // Longest matching prefix wins, so /admin/members doesn't also light up /admin.
  const active = links.map(([h]) => h).filter((h) => path === h || path.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="flex items-center gap-0.5 max-md:order-last max-md:-mx-1 max-md:w-full max-md:overflow-x-auto max-md:pb-2" aria-label="Main">
      {links.map(([href, text, icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === active ? "page" : undefined}
          className={`flex h-[38px] items-center gap-[7px] whitespace-nowrap rounded-full px-3.5 text-sm font-medium ${href === active ? "bg-vt text-vtx" : "text-muted hover:text-ink"}`}
        >
          <Icon name={icon} />
          {text}
        </Link>
      ))}
    </nav>
  );
}
