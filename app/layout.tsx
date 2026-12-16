import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NavLinks, type NavGroup } from "./_components/NavLinks";
import { getIaAttentionSummary } from "@/lib/dashboard/data";
import { namesHidden } from "@/lib/db/queries";
import { previewOn } from "@/lib/db/preview";
import { SidebarToggle } from "./_components/SidebarToggle";
import { RunningBar } from "./_components/RunningBar";
import Link from "next/link";
import { NavTabs } from "./_components/NavTabs";
import { LOOK_COOKIE, isNewLook } from "@/lib/look";
import "./fonts/fonts.css";
import "./globals.css";

// The typefaces are files in app/fonts (see fonts.css there), not fetched from
// Google when the app is built: a build must work with no network.
export const metadata: Metadata = {
  title: "Feedback Assistant",
  description: "Evidence-anchored marking and feedback for scanned student work.",
};

/**
 * The sidebar, in the order the work happens: the marking itself, then what it
 * tells you about the students, then the settings. The IA entry is only for
 * teachers with a DP class, so it only appears once there is one.
 */
function navGroups(hasDpClass: boolean): NavGroup[] {
  return [
    { label: null, items: [{ href: "/", label: "Home" }] },
    {
      label: "Marking",
      items: [
        { href: "/classes", label: "Classes" },
        { href: "/assessments", label: "Assessments" },
        ...(hasDpClass ? [{ href: "/ia", label: "IA" }] : []),
      ],
    },
    {
      label: "What you learn",
      items: [
        { href: "/students", label: "Students" },
        { href: "/targets", label: "Targets to teach next" },
        { href: "/students/conferences", label: "Conferences" },
      ],
    },
    {
      label: null,
      items: [
        { href: "/guide", label: "Guide" },
        { href: "/settings", label: "Settings" },
      ],
    },
  ];
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Read here rather than on the client so a collapsed sidebar is collapsed on
  // the first paint of every page, not after a flash of the open one.
  const jar = await cookies();
  const collapsed = jar.get("nav")?.value === "collapsed";

  // The new look, the standard one unless this browser chose the usual look in
  // Settings: a header and a row of
  // tabs in place of the sidebar. Its colours are in globals.css under
  // html[data-look="new"]; everything below this block is the usual look, untouched.
  if (isNewLook(jar.get(LOOK_COOKIE)?.value)) {
    const chip =
      "rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100";
    return (
      <html lang="en" data-look="new" className="h-full antialiased">
        <body className="min-h-full flex flex-col bg-ground font-sans text-slate-900">
          <header className="look-bar flex flex-wrap items-center justify-between gap-4 border-b-[5px] border-emerald-500 bg-blue-700 px-8 py-5 print:hidden">
            <div>
              {/* A page puts its own title here (LookHeader); until one does, the app's name shows. */}
              <div id="look-title-slot" className="look-slot" />
              <div className="look-default">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-emerald-300">
                  Marking and feedback
                </p>
                <p className="mt-1 text-[26px] font-extrabold leading-tight text-white">Feedback Assistant</p>
              </div>
            </div>
            <div id="look-actions-slot" className="flex flex-wrap gap-3" />
          </header>
          <nav
            aria-label="Sections"
            className="flex flex-wrap items-center justify-between gap-x-6 border-b border-slate-200 bg-white px-8 print:hidden"
          >
            <NavTabs groups={navGroups(getIaAttentionSummary().hasDpClass)} />
            <div className="flex flex-wrap gap-2 py-2">
              {previewOn() && (
                <Link href="/settings#preview" className={chip}>
                  Preview copy: ON
                </Link>
              )}
              <Link href="/settings#names" className={chip}>
                Names hidden: {namesHidden() ? "ON" : "OFF"}
              </Link>
              <Link href="/settings#look" className={chip}>
                New look: ON
              </Link>
            </div>
          </nav>
          <main className="flex-1 print:overflow-visible">
            <div className="mx-auto max-w-7xl px-8 py-7 print:max-w-none print:px-0 print:py-0">
              <RunningBar />
              {children}
            </div>
          </main>
        </body>
      </html>
    );
  }

  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body
        data-nav={collapsed ? "collapsed" : "open"}
        className="group/app min-h-full flex bg-ground font-sans text-slate-900"
      >
        {/* The nav is a flex sibling of the page, so without print:hidden it prints
            at the top of the first sheet and leaves a 14rem gutter down every page.
            sticky h-screen keeps it in place on pages taller than the viewport —
            the review screen scrolls the window now rather than an inner pane. */}
        <aside className="sticky top-0 h-screen w-56 shrink-0 border-r border-slate-200 bg-panel flex flex-col print:hidden group-data-[nav=collapsed]/app:w-11">
          <div className="flex items-start justify-between gap-2 px-5 py-6 group-data-[nav=collapsed]/app:px-1.5">
            <span className="block font-display text-xl font-semibold leading-tight tracking-tight group-data-[nav=collapsed]/app:hidden">
              Feedback
              <br />
              Assistant
            </span>
            <SidebarToggle initialCollapsed={collapsed} />
          </div>
          {previewOn() && (
            <a
              href="/settings#preview"
              className="mx-3 mb-2 block rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 group-data-[nav=collapsed]/app:hidden"
            >
              Preview · a new teacher&rsquo;s empty copy. Your data is safe — go back in Settings.
            </a>
          )}
          {namesHidden() && (
            <a
              href="/settings#names"
              className="mx-3 mb-4 block rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900 group-data-[nav=collapsed]/app:hidden"
            >
              Names hidden · codes shown
            </a>
          )}
          <nav className="flex-1 px-3 pb-6 group-data-[nav=collapsed]/app:hidden">
            <NavLinks groups={navGroups(getIaAttentionSummary().hasDpClass)} />
          </nav>
        </aside>
        <main className="flex-1 min-h-screen overflow-y-auto print:overflow-visible">
          {/* Wider with the sidebar folded away: that is what folding it is for. */}
          <div className="mx-auto max-w-5xl px-8 py-8 group-data-[nav=collapsed]/app:max-w-7xl print:max-w-none print:px-0 print:py-0">
            <RunningBar />
            {children}
          </div>
        </main>
      </body>
    </html>
  );
}
