"use client";

import { useEffect, useRef, useState } from "react";

/**
 * "Saved ✓" beside a save button, for a save that leaves nothing else on the
 * page to show it happened. It appears when a save finishes without an error and
 * goes again when the next one starts. Give it the form's own pending flag and
 * error.
 */
export function SavedNote({ pending, error }: { pending: boolean; error?: string | boolean | null }) {
  const [shown, setShown] = useState(false);
  const wasPending = useRef(false);
  useEffect(() => {
    if (pending) {
      wasPending.current = true;
      setShown(false);
    } else if (wasPending.current) {
      wasPending.current = false;
      setShown(!error);
    }
  }, [pending, error]);
  if (!shown) return null;
  return (
    <span role="status" className="text-sm font-medium text-emerald-700">
      Saved ✓
    </span>
  );
}
