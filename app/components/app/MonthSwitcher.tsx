"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonth, shiftMonth, todayISO } from "@/lib/money";

export function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const current = todayISO().slice(0, 7);
  return (
    <div className="inline-flex items-center rounded-lg border bg-card">
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => onChange(shiftMonth(month, -1))}
        className="transition-ui grid size-11 sm:size-10 place-items-center rounded-l-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-36 px-2 text-center text-sm font-medium" aria-live="polite">
        {formatMonth(month)}
      </span>
      <button
        type="button"
        aria-label="Next month"
        disabled={month >= current}
        onClick={() => onChange(shiftMonth(month, 1))}
        className="transition-ui grid size-11 sm:size-10 place-items-center rounded-r-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
