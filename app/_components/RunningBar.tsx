"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Running = { key: string; text: string; href: string };

/**
 * What the app is working on right now, on every page: grading, reports, transcribing
 * or sorting, a whole class or one paper, and IA feedback. It all runs in the app, not
 * in a tab, so it keeps going when you move on; this says so, and links back to it.
 */
export function RunningBar() {
  const [running, setRunning] = useState<Running[]>([]);
  const pathname = usePathname();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      const json = (await fetch("/api/runs", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null)) as { running?: Running[] } | null;
      if (cancelled) return;
      const now = json?.running ?? [];
      setRunning(now);
      // Quicker while something runs, so the count moves; slower when nothing does.
      timer = setTimeout(tick, now.length > 0 ? 3000 : 8000);
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [pathname]);

  if (running.length === 0) return null;
  return (
    <div role="status" className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 print:hidden">
      <p className="font-medium">
        Working in the background — it keeps going if you leave the page; don&rsquo;t start it again.
      </p>
      <ul className="mt-1 space-y-0.5">
        {running.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-500" />
            <Link href={r.href} className="underline decoration-amber-300 underline-offset-2 hover:decoration-amber-700">
              {r.text}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
