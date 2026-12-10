"use client";

import { useEffect, useState } from "react";
import { barCompact } from "@/lib/barCompact";

const STEP = 8;

/**
 * Folds the phone tab bar while the page scrolls down and unfolds it on the way back up.
 * `resetKey` (the current path) brings it back to full size on every new page.
 * Reads window.scrollY at most once per frame; the anchor only moves after STEP px,
 * so a slow scroll still adds up to a fold.
 */
export function useBarCompact(resetKey: string): boolean {
  const [state, setState] = useState({ key: resetKey, compact: false });

  useEffect(() => {
    let anchor = window.scrollY;
    let frame = 0;

    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        if (Math.abs(y - anchor) <= STEP && y >= 32) return;
        const prev = anchor;
        anchor = y;
        setState((s) => {
          const current = s.key === resetKey && s.compact;
          const next = barCompact(prev, y, current, STEP);
          return s.key === resetKey && next === s.compact ? s : { key: resetKey, compact: next };
        });
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [resetKey]);

  return state.key === resetKey && state.compact;
}
