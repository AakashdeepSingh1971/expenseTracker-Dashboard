"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Rolls a number from its previous value to `target` (ease-out, ~450ms) so a total
 * changing doesn't snap. Jumps straight to the value when the user prefers reduced motion.
 */
export function useCountUp(target: number, duration = 450): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = from.current;
    if (start === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setValue(target);
      return;
    }
    const t0 = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - (1 - p) ** 3;
      const v = start + (target - start) * eased;
      from.current = v;
      setValue(p < 1 ? v : target);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
