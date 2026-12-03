"use client";

import { useSyncExternalStore } from "react";
import type { Book } from "@/lib/books";

// Which ledger tab is selected ("all" or a ledger id). Shared by Overview and Expenses and
// remembered on this device, so switching pages keeps your place.

export const ALL_BOOKS = "all";
const KEY = "ledgerly-book";
const listeners = new Set<() => void>();
let current: string | null = null;

function read(): string {
  if (current === null) {
    try {
      current = localStorage.getItem(KEY) ?? ALL_BOOKS;
    } catch {
      current = ALL_BOOKS;
    }
  }
  return current;
}

export function setActiveBook(id: string) {
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Storage blocked: the choice lasts for this visit.
  }
  listeners.forEach((l) => l());
}

/** The selected ledger, falling back to "all" if it was deleted. */
export function useActiveBook(books: Book[]): string {
  const id = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => ALL_BOOKS,
  );
  return id === ALL_BOOKS || books.some((b) => b.id === id) ? id : ALL_BOOKS;
}
