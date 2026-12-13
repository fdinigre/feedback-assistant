"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const noSubscription = () => () => {};

function useSlot(id: string): HTMLElement | null {
  // Read from the document once the page is in the browser; on the server, and in
  // the usual look (which has no such element), there is nothing to fill.
  return useSyncExternalStore(
    noSubscription,
    () => document.getElementById(id),
    () => null
  );
}

/**
 * Puts a page's title, and its main buttons, in the navy header of the new look,
 * where the mock-ups have them. The header (in the layout) leaves two empty
 * places for this; in the usual look those do not exist, so this shows nothing
 * and the page's own heading does the job.
 */
export function LookHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  /** The buttons for the right of the header. */
  children?: React.ReactNode;
}) {
  const titleSlot = useSlot("look-title-slot");
  const actionsSlot = useSlot("look-actions-slot");
  if (!titleSlot) return null;
  return (
    <>
      {createPortal(
        <>
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-emerald-300">{eyebrow}</p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight text-white">{title}</h1>
        </>,
        titleSlot
      )}
      {actionsSlot && children ? createPortal(children, actionsSlot) : null}
    </>
  );
}
