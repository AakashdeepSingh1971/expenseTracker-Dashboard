"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RollingAmount } from "@/components/app/RollingAmount";
import { formatINR, formatMonth, shiftMonth } from "@/lib/money";
import type { MonthBalance } from "@/lib/client/ledger";
import { cn } from "@/lib/utils";

/** "−₹4,000" with a real minus sign, so a negative balance can't be misread. */
export const signedINR = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));

/**
 * The month as a ledger: brought forward + credit (Cr) − debit (Dr) = carried forward.
 * The closing balance becomes next month's opening balance.
 */
export function BalanceSummary({ balance, month, className }: { balance: MonthBalance; month: string; className?: string }) {
  const prevMonth = formatMonth(shiftMonth(month, -1)).split(" ")[0];
  const nextMonth = formatMonth(shiftMonth(month, 1)).split(" ")[0];
  const first = balance.since === month;
  const cells = [
    { label: "Brought forward", hint: first ? "Tracking starts here" : `Left from ${prevMonth}`, value: signedINR(balance.opening), op: null },
    { label: "Credit (Cr)", hint: "Money in", value: formatINR(balance.credit), op: "+", tone: "text-success" },
    { label: "Debit (Dr)", hint: "Money out", value: formatINR(balance.debit), op: "−" },
    { label: "Balance", hint: `Carries to ${nextMonth}`, value: signedINR(balance.closing), op: "=", strong: true },
  ];
  return (
    <section aria-label={`Balance for ${formatMonth(month)}`} className={cn("overflow-hidden rounded-xl border bg-card", className)}>
      <dl className="grid grid-cols-2 sm:grid-cols-4">
        {cells.map((c, i) => (
          <div
            key={c.label}
            className={cn(
              "relative min-w-0 px-4 py-3 sm:p-5",
              i % 2 === 1 && "border-l",
              i >= 2 && "max-sm:border-t",
              i === 2 && "sm:border-l",
              c.strong && "bg-muted/50",
            )}
          >
            {c.op && (
              <span aria-hidden className="absolute -left-2.5 top-1/2 hidden size-5 -translate-y-1/2 place-items-center rounded-full border bg-card text-xs text-muted-foreground sm:grid">
                {c.op}
              </span>
            )}
            <dt className="text-xs text-muted-foreground sm:text-sm">{c.label}</dt>
            <dd
              className={cn(
                "num mt-1 truncate font-semibold",
                c.strong ? "text-xl sm:text-2xl" : "text-base sm:text-lg",
                c.tone,
                c.strong && balance.closing < 0 && "text-destructive",
              )}
            >
              {c.op === "+" && <span aria-hidden>+</span>}
              {c.op === "−" && <span aria-hidden>−</span>}
              {c.strong ? <RollingAmount text={c.value} /> : c.value}
            </dd>
            <dd className={cn("mt-0.5 truncate text-xs text-muted-foreground", !c.strong && "max-sm:hidden")}>{c.hint}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Shown before any income is logged: invites the first credit so the balance can start. */
export function BalancePrompt({ onAdd, className }: { onAdd: () => void; className?: string }) {
  return (
    <section className={cn("flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-card p-4 sm:p-5", className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-medium">Track what&apos;s left</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Add money you receive, like salary or money from family. Spending comes off it, and what&apos;s left carries into next month.</p>
      </div>
      <Button variant="outline" onClick={onAdd}>
        <Plus /> Add income
      </Button>
    </section>
  );
}
