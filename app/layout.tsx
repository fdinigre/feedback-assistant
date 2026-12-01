import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist_Mono, IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { NavLinks, type NavGroup } from "./_components/NavLinks";
import { getIaAttentionSummary } from "@/lib/dashboard/data";
import { namesHidden } from "@/lib/db/queries";
import { previewOn } from "@/lib/db/preview";
import { SidebarToggle } from "./_components/SidebarToggle";
import { RunningBar } from "./_components/RunningBar";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
});

// opsz is included so the browser's default optical sizing applies: a 46px
// name on the conference profile wants a different cut from a 19px heading,
// and without the axis every size renders at the 14pt text default.
const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  axes: ["opsz"],
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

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
  const collapsed = (await cookies()).get("nav")?.value === "collapsed";

  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${sourceSerif.variable} ${geistMono.variable} h-full antialiased`}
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
