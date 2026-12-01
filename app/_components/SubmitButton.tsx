"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

/**
 * A form's submit button that shows it has been pressed: it greys out and says
 * what is happening until the action finishes. For any form whose action runs
 * on the server, where the page would otherwise sit still and look ignored.
 *
 * Also for a plain form that posts to a URL (an upload to /api/…): React does not
 * track those, so the button watches its form's submit itself and stays pressed
 * until the browser moves on to the answer.
 */
export function SubmitButton({
  children,
  pendingLabel,
  className,
  disabled = false,
  onClick,
}: {
  children: React.ReactNode;
  /** What the button says while the action runs, e.g. "Saving…". */
  pendingLabel: string;
  className?: string;
  /** Also disabled while there is nothing to submit yet. */
  disabled?: boolean;
  /** Runs before the form is sent, e.g. a confirmation that may cancel it with e.preventDefault(). */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const { pending } = useFormStatus();
  const [posting, setPosting] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    // Only a form whose action is a URL; a React action is covered by useFormStatus.
    const posts = typeof form.getAttribute("action") === "string" && form.getAttribute("action")!.startsWith("/");
    if (!posts) return;
    // The submit event fires only once the browser has checked the fields, and is
    // not cancelled by greying the button afterwards.
    const onSubmit = (e: SubmitEvent) => {
      if (!e.defaultPrevented) setPosting(true);
    };
    // Coming back with the Back button shows the page as it was left: un-press it.
    const onShow = () => setPosting(false);
    form.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  const busy = pending || posting;
  return (
    <button
      ref={ref}
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy}
      onClick={onClick}
      className={`${className ?? ""} disabled:opacity-60`}
    >
      {busy ? pendingLabel : children}
    </button>
  );
}
