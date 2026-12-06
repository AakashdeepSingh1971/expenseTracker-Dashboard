"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/app/AppShell";
import { MonthSwitcher } from "@/components/app/MonthSwitcher";
import { useCountUp } from "@/lib/client/useCountUp";
import { ExpenseDialog } from "@/components/app/ExpenseDialog";
import { ExpenseRow } from "@/components/app/ExpenseRow";
import { colorOf } from "@/lib/categories";
import { BalancePrompt, BalanceSummary } from "@/components/app/BalanceSummary";
import { formatINR, formatMonth, shiftMonth, todayISO } from "@/lib/money";
import { byCategory, expensesInMonth, sortByDateDesc, sum, useLedger, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
import { cn } from "@/lib/utils";
import { monthBalance, subtotalsByBook } from "@/lib/books";
import { ALL_BOOKS, useActiveBook } from "@/lib/client/activeBook";
import { BookTabs, BookTotals } from "@/components/app/BookTabs";

export default function DashboardPage() {
  const ledger = useLedger();
  const activeBook = useActiveBook(ledger.books);
  const isAll = activeBook === ALL_BOOKS;
  const currentBook = ledger.books.find((b) => b.id === activeBook);
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalExpense | null>(null);
  const [kind, setKind] = useState<EntryKind>("debit");

  // PWA shortcut "Add expense" opens /dashboard?add=1
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("add")) setDialogOpen(true);
  }, []);

  const stats = useMemo(() => {
    const all = ledger.expenses;
    const scoped = isAll ? all : all.filter((e) => e.bookId === activeBook);
    const allInMonth = expensesInMonth(all, month);
    const inMonth = expensesInMonth(scoped, month);
    const spent = sum(inMonth);
    const prev = sum(expensesInMonth(scoped, shiftMonth(month, -1)));
    const isCurrent = month === todayISO().slice(0, 7);
    const [y, m] = month.split("-").map(Number);
    const daysElapsed = isCurrent ? new Date().getDate() : new Date(y, m, 0).getDate();
    const trend = Array.from({ length: 6 }, (_, i) => {
      const key = shiftMonth(month, i - 5);
      return { key, label: formatMonth(key).slice(0, 3), total: sum(expensesInMonth(scoped, key)) / 100 };
    });
    return {
      inMonth: sortByDateDesc(inMonth),
      spent,
      prev,
      perDay: daysElapsed ? Math.round(spent / daysElapsed) : 0,
      categories: byCategory(inMonth),
      trend,
      allSpent: sum(allInMonth),
      byBook: subtotalsByBook(allInMonth, ledger.books),
      balance: monthBalance(scoped, isAll ? ledger.credits : ledger.credits.filter((c) => c.bookId === activeBook), month),
    };
  }, [ledger.expenses, ledger.credits, ledger.books, month, isAll, activeBook]);

  const openAdd = (k: EntryKind = "debit") => {
    setKind(k);
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (e: PersonalExpense) => {
    setKind("debit");
    setEditing(e);
    setDialogOpen(true);
  };

  // The budget covers all ledgers, so it's only compared with the all-ledgers total.
  const budget = isAll ? ledger.monthlyBudget : null;
  const share = stats.allSpent ? Math.round((stats.spent / stats.allSpent) * 100) : 0;
  const rolling = useCountUp(stats.spent);
  // Whole rupees while rolling, so paise digits don't flicker; exact once it lands.
  const shownSpent = rolling === stats.spent ? stats.spent : Math.round(rolling / 100) * 100;
  const used = budget ? stats.spent / budget : 0;
  const change = stats.prev ? Math.round(((stats.spent - stats.prev) / stats.prev) * 100) : null;

  return (
    <>
      <PageHeader
        title="Overview"
        actions={
          <>
            <MonthSwitcher month={month} onChange={setMonth} />
            <Button variant="outline" onClick={() => openAdd("credit")}>
              <Plus /> Add income
            </Button>
            <Button onClick={() => openAdd()}>
              <Plus /> Add expense
            </Button>
          </>
        }
      />

      {!ledger.loaded ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : ledger.expenses.length + ledger.credits.length === 0 ? (
        <section className="rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <h2 className="text-lg font-semibold">Start your ledger</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Log what you spend, and what you receive, like salary. Everything stays on this device. You don&apos;t need an account until you want backups or groups.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button onClick={() => openAdd()}>
              <Plus /> Add expense
            </Button>
            <Button variant="outline" onClick={() => openAdd("credit")}>
              <Plus /> Add income
            </Button>
          </div>
        </section>
      ) : (
        <>
        <BookTabs books={ledger.books} active={activeBook} />
        <div key={`${month}-${activeBook}`} className="animate-enter-soft space-y-6">
          {stats.balance ? (
            <BalanceSummary balance={stats.balance} month={month} />
          ) : ledger.credits.length === 0 ? (
            <BalancePrompt onAdd={() => openAdd("credit")} />
          ) : null}

          {/* Spent-of-budget strip: the one number that matters, then two supporting ones. */}
          <section aria-label="This month" className="rounded-xl border bg-card p-5 sm:p-6">
            <div className="grid gap-6 sm:grid-cols-[1fr_auto_auto] sm:items-end sm:gap-10">
              <div>
                <p className="text-sm text-muted-foreground">
                  {currentBook ? `${currentBook.name}, ${formatMonth(month)}` : `Spent in ${formatMonth(month)}`}
                </p>
                <p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
                  <span className="sr-only">{formatINR(stats.spent)}</span>
                  <span aria-hidden>{formatINR(shownSpent)}</span>
                </p>
                {budget ? (
                  <p className={cn("mt-1 text-sm", used > 1 ? "text-destructive" : used > 0.85 ? "text-warning" : "text-muted-foreground")}>
                    {used > 1
                      ? `${formatINR(stats.spent - budget)} over your ${formatINR(budget)} budget`
                      : `${formatINR(budget - stats.spent)} left of ${formatINR(budget)}`}
                  </p>
                ) : !isAll ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {share}% of {formatINR(stats.allSpent)} across all ledgers
                  </p>
                ) : (
                  <Link href="/settings#budget" className="mt-1 inline-block text-sm text-primary underline-offset-4 hover:underline">
                    Set a monthly budget
                  </Link>
                )}
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Per day</p>
                <p className="mt-1 text-xl font-semibold">{formatINR(stats.perDay)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">vs {formatMonth(shiftMonth(month, -1)).split(" ")[0]}</p>
                <p className={cn("mt-1 text-xl font-semibold", change !== null && change > 0 && "text-warning")}>
                  {change === null ? "–" : `${change > 0 ? "+" : ""}${change}%`}
                </p>
              </div>
            </div>
            {budget ? (
              <div
                className="mt-5 h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label="Budget used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(used * 100))}
              >
                <div
                  className={cn("h-full rounded-full transition-[width,background-color] duration-500 [transition-timing-function:var(--ease-in-out)]", used > 1 ? "bg-destructive" : used > 0.85 ? "bg-warning" : "bg-primary")}
                  style={{ width: `${Math.min(100, used * 100)}%` }}
                />
              </div>
            ) : null}
          </section>

          {isAll && ledger.books.length > 1 && <BookTotals rows={stats.byBook.rows} total={stats.byBook.total} />}

          <div className="grid gap-6 lg:grid-cols-5">
            <section className="rounded-xl border bg-card p-5 lg:col-span-3">
              <h2 className="text-sm font-medium">Last 6 months</h2>
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.trend} margin={{ left: -12, right: 4, top: 4 }}>
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(var(--muted-foreground))" />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                      width={56}
                      stroke="hsl(var(--muted-foreground))"
                      tickFormatter={(v: number) => (v >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`)}
                    />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted))" }}
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 13,
                      }}
                      formatter={(v: number) => [formatINR(Math.round(v * 100)), "Spent"]}
                      labelFormatter={(_l, p) => (p?.[0] ? formatMonth(p[0].payload.key) : "")}
                    />
                    <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={44} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border bg-card p-5 lg:col-span-2">
              <h2 className="text-sm font-medium">Where it went</h2>
              {stats.categories.length === 0 ? (
                <p className="mt-6 text-sm text-muted-foreground">Nothing logged in {formatMonth(month)}.</p>
              ) : (
                <ul className="mt-4 space-y-3.5">
                  {stats.categories.map(({ category, total }) => (
                    <li key={category}>
                      <div className="flex justify-between text-sm">
                        <span>{category}</span>
                        <span className="num font-medium">{formatINR(total)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(total / stats.spent) * 100}%`, background: colorOf(ledger.categories.debit, category) }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="rounded-xl border bg-card px-5 pt-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Recent in {formatMonth(month)}</h2>
              <Link href="/expenses" className="text-sm text-primary underline-offset-4 hover:underline">
                See all
              </Link>
            </div>
            {stats.inMonth.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">No expenses this month yet.</p>
            ) : (
              <ul className="stagger divide-y">
                {stats.inMonth.slice(0, 8).map((e) => (
                  <ExpenseRow key={e.id} expense={e} onEdit={openEdit} book={isAll && ledger.books.length > 1 ? ledger.books.find((b) => b.id === e.bookId) : undefined} />
                ))}
              </ul>
            )}
          </section>
        </div>
        </>
      )}

      <ExpenseDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} kind={kind} defaultBookId={isAll ? undefined : activeBook} />
    </>
  );
}
