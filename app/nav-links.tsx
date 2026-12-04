"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Top-bar links; the one matching the current page is highlighted. */
export function NavLinks({ links }: { links: [string, string][] }) {
  const path = usePathname();
  // Longest matching prefix wins, so /admin/members doesn't also light up /admin.
  const active = links.map(([h]) => h).filter((h) => path === h || path.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="flex gap-1 max-sm:order-last max-sm:-mx-1 max-sm:w-full max-sm:overflow-x-auto" aria-label="Main">
      {links.map(([href, text]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === active ? "page" : undefined}
          className={`rounded-full px-3.5 py-2 text-sm font-medium ${href === active ? "bg-vt text-vtx" : "text-muted hover:text-ink"}`}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
