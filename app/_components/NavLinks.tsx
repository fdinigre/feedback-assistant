"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };
/** A labelled run of links; the label is left out for the first, unnamed run. */
export type NavGroup = { label: string | null; items: NavItem[] };

/**
 * Whether a link is the section the page is in. /students must not light up on
 * /students/conferences, which has its own entry; everything else matches on its
 * prefix.
 */
export function isActiveItem(pathname: string, item: NavItem, items: NavItem[]): boolean {
  if (item.href === "/") return pathname === "/";
  return (
    pathname === item.href ||
    (pathname.startsWith(`${item.href}/`) &&
      !items.some(
        (other) =>
          other !== item && pathname.startsWith(other.href) && other.href.length > item.href.length
      ))
  );
}

/**
 * The sidebar links. Client-side only so the current section can be marked —
 * with seven destinations and several of them nested, "where am I" is worth a
 * client boundary this small.
 */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const items = groups.flatMap((g) => g.items);

  return (
    <div className="space-y-5">
      {groups.map((group, g) => (
        <div key={group.label ?? `unlabelled-${g}`}>
          {group.label && (
            <p className="px-3 pb-1.5 text-xs font-medium uppercase tracking-wider text-slate-600">
              {group.label}
            </p>
          )}
    <ul className="space-y-0.5">
      {group.items.map((item) => {
        const active = isActiveItem(pathname, item, items);

        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "block rounded-md bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                  : "block rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/60 hover:text-slate-900"
              }
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
        </div>
      ))}
    </div>
  );
}
