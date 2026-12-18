"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Nav link: in the mobile drawer it is a plain row; in the desktop side nav (white-on-blue) it highlights the current page.
export function SidebarLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`lg:flex lg:min-h-10 lg:items-center lg:gap-3 lg:rounded-lg lg:px-3 lg:!text-white lg:no-underline lg:hover:bg-white/10 ${
        active ? "lg:bg-white/20 lg:font-semibold" : ""
      }`}
    >
      {children}
    </Link>
  );
}
