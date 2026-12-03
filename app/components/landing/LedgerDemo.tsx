"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

// The hero's one interactive moment: flip between what your phone shows and what our
// server actually stores. The scrambled strings are illustrative AES-GCM-style ciphertext.
const ROWS = [
  { note: "Swiggy, biryani", tag: "Food", amount: "₹450", cipher: "q8Zk1v…Tn0=", camount: "x7Rb…" },
  { note: "Metro card top-up", tag: "Transport", amount: "₹500", cipher: "Hc3uW9…pLa=", camount: "0dQe…" },
  { note: "Rent, December", tag: "Rent", amount: "₹12,000", cipher: "mV2sYb…8kE=", camount: "J4tz…" },
  { note: "Goa villa (your share)", tag: "Group", amount: "₹6,250", cipher: "Rk9fA1…cWq=", camount: "uP6m…" },
];

export function LedgerDemo() {
  const [server, setServer] = useState(false);
  return (
    <div className="relative">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {server ? "What our server stores" : "What you see on your phone"}
        </p>
        <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Choose a view">
          {[
            { v: false, label: "Your phone" },
            { v: true, label: "Our server" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={server === o.v}
              onClick={() => setServer(o.v)}
              className={cn(
                "h-11 sm:h-8 rounded-md px-3 text-xs font-medium text-muted-foreground transition-ui",
                server === o.v && "bg-card text-foreground shadow-sm",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className={cn("overflow-hidden rounded-2xl border bg-card shadow-[0_24px_60px_-30px_hsl(var(--primary)/0.45)] transition-colors", server && "bg-muted/40")}>
        <div className="flex items-baseline justify-between border-b px-5 py-4">
          <span className="text-sm font-medium">December</span>
          <span className={cn("text-2xl font-semibold tracking-tight transition-opacity", server && "font-normal tracking-normal text-muted-foreground")}>
            {server ? "9fK2…Lw=" : "₹19,200"}
          </span>
        </div>
        <ul className="divide-y">
          {ROWS.map((r) => (
            <li key={r.note} className="flex items-center gap-3 px-5 py-3.5">
              <span className={cn("size-2 shrink-0 rounded-full bg-primary transition-opacity", server && "opacity-20")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", server ? "num text-muted-foreground" : "font-medium")}>
                  {server ? r.cipher : r.note}
                </span>
                <span className="block text-xs text-muted-foreground">{server ? "encrypted" : r.tag}</span>
              </span>
              <span className={cn("num text-sm", server ? "text-muted-foreground" : "font-semibold")}>
                {server ? r.camount : r.amount}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Personal expenses never leave your phone unless you turn on backup, and then only in scrambled form.
      </p>
    </div>
  );
}
