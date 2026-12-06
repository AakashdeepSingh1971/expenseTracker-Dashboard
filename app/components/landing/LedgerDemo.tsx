"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

// The hero's one interactive moment: flip between what your phone shows and what our
// server actually stores. The scrambled strings are illustrative AES-GCM-style ciphertext.
const ROWS = [
  { note: "December salary", tag: "Salary", kind: "Cr", amount: "+₹10,000", cipher: "q8Zk1v…Tn0=", camount: "x7Rb…" },
  { note: "From Mom", tag: "Family", kind: "Cr", amount: "+₹2,000", cipher: "Hc3uW9…pLa=", camount: "0dQe…" },
  { note: "Swiggy, biryani", tag: "Food", kind: "Dr", amount: "₹450", cipher: "mV2sYb…8kE=", camount: "J4tz…" },
  { note: "Room rent", tag: "Rent", kind: "Dr", amount: "₹3,000", cipher: "Rk9fA1…cWq=", camount: "uP6m…" },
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
          <span className="text-sm font-medium">Left in December</span>
          <span className={cn("text-2xl font-semibold tracking-tight transition-opacity", server && "font-normal tracking-normal text-muted-foreground")}>
            {server ? "9fK2…Lw=" : "₹8,550"}
          </span>
        </div>
        <ul className="divide-y">
          {ROWS.map((r) => (
            <li key={r.note} className="flex items-center gap-3 px-5 py-3.5">
              <span className={cn("size-2 shrink-0 rounded-full transition-opacity", r.kind === "Cr" ? "bg-success" : "bg-primary", server && "opacity-20")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", server ? "num text-muted-foreground" : "font-medium")}>
                  {server ? r.cipher : r.note}
                </span>
                <span className="block text-xs text-muted-foreground">{server ? "encrypted" : `${r.tag}, ${r.kind === "Cr" ? "credit (Cr)" : "debit (Dr)"}`}</span>
              </span>
              <span className={cn("num text-sm", server ? "text-muted-foreground" : "font-semibold", !server && r.kind === "Cr" && "text-success")}>
                {server ? r.camount : r.amount}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Your income and expenses never leave your phone unless you turn on backup, and then only in scrambled form.
      </p>
    </div>
  );
}
