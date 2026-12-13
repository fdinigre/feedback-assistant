"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveItem, type NavGroup } from "./NavLinks";

/**
 * The same destinations as the sidebar, as one row of tabs under the header.
 * Only the new look uses it; the groups lose their labels because a row of nine
 * short words reads fine without them.
 */
export function NavTabs({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const items = groups.flatMap((g) => g.items);

  return (
    <ul className="flex flex-wrap gap-x-7">
      {items.map((item) => {
        const active = isActiveItem(pathname, item, items);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "block border-b-4 border-emerald-500 px-1 py-4 text-[15px] font-bold text-blue-700"
                  : "block border-b-4 border-transparent px-1 py-4 text-[15px] font-bold text-slate-600 hover:text-blue-700"
              }
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
