"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_SCHEME, SCHEME_KEY, SCHEMES, type Scheme } from "@/lib/schemes";

// Colour scheme (accent + neutrals), separate from light/dark. Stored in localStorage and
// applied as <html data-scheme="…">; the inline script in app/layout.tsx applies it before paint.

const listeners = new Set<() => void>();

function read(): Scheme {
  const v = document.documentElement.dataset.scheme;
  return SCHEMES.some((s) => s.value === v) ? (v as Scheme) : DEFAULT_SCHEME;
}

export function setScheme(scheme: Scheme) {
  const apply = () => {
    document.documentElement.dataset.scheme = scheme;
    listeners.forEach((l) => l());
  };
  try {
    localStorage.setItem(SCHEME_KEY, scheme);
  } catch {
    // Storage blocked (private mode): the choice still applies for this visit.
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (document.startViewTransition && !reduce) document.startViewTransition(apply);
  else apply();
}

export function useScheme(): Scheme {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => DEFAULT_SCHEME,
  );
}
