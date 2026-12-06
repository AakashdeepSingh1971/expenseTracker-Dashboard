"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, List, Plus, Search, Table2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/app/AppShell";
import { MonthSwitcher } from "@/components/app/MonthSwitcher";
import { EditableTable, type SortKey } from "@/components/app/EditableTable";
import { ExpenseDialog } from "@/components/app/ExpenseDialog";
import { ExpenseRow, countLabel } from "@/components/app/ExpenseRow";
import { BalanceSummary } from "@/components/app/BalanceSummary";
import { formatINR, todayISO } from "@/lib/money";
import { entriesOf, useLedger, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
import { exportCSV, exportXLSX } from "@/lib/client/export";
import { groupByBook, monthBalance, subtotalsByBook } from "@/lib/books";
import { ALL_BOOKS, useActiveBook } from "@/lib/client/activeBook";
import { BookSwatch, BookTabs } from "@/components/app/BookTabs";
import { cn } from "@/lib/utils";

export default function ExpensesPage() {
  const ledger = useLedger();
  const activeBook = useActiveBook(ledger.books);
  const isAll = activeBook === ALL_BOOKS;
  const multi = ledger.books.length > 1;
  const currentBook = ledger.books.find((b) => b.id === activeBook);
  // Debit (Dr) = money spent, credit (Cr) = money received.
  const [kind, setKindState] = useState<EntryKind>("debit");
  const credit = kind === "credit";
  const entries = entriesOf(ledger, kind);
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [allTime, setAllTime] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "desc" });
  // Phones default to a list (a 4-column sheet is cramped at 375px); the table is one tap away.
  const [view, setView] = useState<"table" | "list">("table");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalExpense | null>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setView("list");
    // "Add income" links land here with ?kind=credit.
    if (new URLSearchParams(window.location.search).get("kind") === "credit") setKindState("credit");
  }, []);
  // Category filters don't carry across: debits and credits have different lists.
  const setKind = (k: EntryKind) => {
    setKindState(k);
    setCategory("all");
  };

  // Brought forward + credit − debit for the month, in the selected ledger (or all of them).
  const balance = useMemo(() => {
    if (allTime) return null;
    const inScope = (e: PersonalExpense) => isAll || e.bookId === activeBook;
    return monthBalance(ledger.expenses.filter(inScope), ledger.credits.filter(inScope), month);
  }, [ledger.expenses, ledger.credits, allTime, isAll, activeBook, month]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = entries.filter(
      (e) =>
        (isAll || e.bookId === activeBook) &&
        (allTime || e.date.startsWith(month)) &&
        (category === "all" || e.category === category) &&
        (!q || e.note.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)),
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return filtered.sort((a, b) =>
      sort.key === "amount" ? (a.amount - b.amount) * dir : (a.date.localeCompare(b.date) || a.createdAt - b.createdAt) * dir,
    );
    // Sort only on explicit choice: re-sorting while someone edits a cell would move the row under them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries.length, ledger.loaded, kind, month, allTime, query, category, sort, activeBook]);

  // Keep row order stable during edits but always show the latest values.
  const byId = new Map(entries.map((e) => [e.id, e]));
  const liveRows = rows.map((r) => byId.get(r.id)).filter((r): r is NonNullable<typeof r> => !!r);

  // Subtotals use the same filters as the rows, so the strip always matches what's listed.
  const summary = subtotalsByBook(liveRows, ledger.books);
  const groups = isAll && multi ? groupByBook(liveRows, ledger.books) : null;

  const slug = (currentBook?.name ?? "all-ledgers").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ledger";
  const fileBase = `ledgerly-${slug}-${credit ? "income" : "expenses"}-${allTime ? "all-time" : month}`;
  async function doExport(format: "csv" | "xlsx") {
    if (liveRows.length === 0) return toast.error("Nothing to export with these filters");
    try {
      if (format === "csv") exportCSV(liveRows, ledger.books, `${fileBase}.csv`, kind);
      else await exportXLSX(liveRows, ledger.books, `${fileBase}.xlsx`, { kind, balance, month });
    } catch {
      toast.error("Export failed. Try CSV instead.");
    }
  }

  return (
    <>
      <PageHeader
        title={credit ? "Income" : "Expenses"}
        description={
          view === "table"
            ? "Edit any cell directly. Enter saves and moves down, Esc undoes the edit."
            : `Tap the menu on ${credit ? "an entry" : "an expense"} to edit or delete it.`
        }
        actions={
          <>
          <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Layout">
            {([
              { v: "list", label: "List", Icon: List },
              { v: "table", label: "Table", Icon: Table2 },
            ] as const).map(({ v, label, Icon }) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                onClick={() => setView(v)}
                className={cn("transition-ui inline-flex h-11 sm:h-9 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground", view === v && "bg-card text-foreground shadow-sm")}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void doExport("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void doExport("csv")}>CSV</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {view === "list" && (
            <Button onClick={() => { setEditing(null); setDialogOpen(true); }}>
              <Plus /> {credit ? "Add income" : "Add expense"}
            </Button>
          )}
          </>
        }
      />

      <BookTabs books={ledger.books} active={activeBook} />

      {balance && <BalanceSummary balance={balance} month={month} className="mb-4" />}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Money out or money in">
          {([
            { v: "debit", label: "Debit (Dr)", hint: "Money out" },
            { v: "credit", label: "Credit (Cr)", hint: "Money in" },
          ] as const).map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={kind === o.v}
              title={o.hint}
              onClick={() => setKind(o.v)}
              className={cn("transition-ui h-11 sm:h-9 rounded-md px-3 text-sm text-muted-foreground", kind === o.v && "bg-card font-medium text-foreground shadow-sm")}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Period">
          {[
            { v: false, label: "Month" },
            { v: true, label: "All time" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={allTime === o.v}
              onClick={() => setAllTime(o.v)}
              className={cn("transition-ui h-11 sm:h-9 rounded-md px-3 text-sm text-muted-foreground", allTime === o.v && "bg-card text-foreground shadow-sm")}
            >
              {o.label}
            </button>
          ))}
        </div>
        {!allTime && <MonthSwitcher month={month} onChange={setMonth} />}
        <select
          aria-label={credit ? "Filter by source" : "Filter by category"}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-10 max-w-full rounded-lg border bg-card px-3 text-sm"
        >
          <option value="all">{credit ? "All sources" : "All categories"}</option>
          {ledger.categories[kind].map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <div className="relative min-w-40 flex-1 sm:ml-auto sm:w-60 sm:flex-none">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search notes" placeholder="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
      </div>

      {isAll && multi && liveRows.length > 0 && (
        <div aria-label="Totals by ledger" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          {summary.rows
            .filter((r) => r.count > 0)
            .map((r) => (
              <span key={r.book.id} className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5">
                <BookSwatch color={r.book.color} />
                <span className="max-w-40 truncate text-muted-foreground">{r.book.name}</span>
                <span className="font-medium">{formatINR(r.total)}</span>
              </span>
            ))}
          <span className="inline-flex items-center gap-2 rounded-lg bg-foreground px-3 py-1.5 text-background">
            <span>Total</span>
            <span className="font-semibold">{formatINR(summary.total)}</span>
          </span>
        </div>
      )}

      {!ledger.loaded ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : (
        <div key={`${view}-${activeBook}-${kind}`} className="animate-enter-soft">
          {view === "table" ? (
            <EditableTable
              kind={kind}
              categories={ledger.categories[kind]}
              books={ledger.books}
              activeBook={activeBook}
              rows={liveRows}
              sort={sort}
              onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}
            />
          ) : liveRows.length > 0 ? (
            <section className="rounded-xl border bg-card px-4">
              {(groups ?? [{ book: currentBook ?? ledger.books[0], rows: liveRows, total: summary.total }]).map((g) => (
                <div key={g.book.id} className="[&+div]:border-t">
                  {groups && (
                    <h3 className="flex items-center gap-2 pb-1 pt-4 text-sm font-medium">
                      <BookSwatch color={g.book.color} />
                      <span className="truncate">{g.book.name}</span>
                    </h3>
                  )}
                  <ul className="stagger divide-y">
                    {g.rows.map((e) => (
                      <ExpenseRow key={e.id} expense={e} kind={kind} onEdit={(x) => { setEditing(x); setDialogOpen(true); }} />
                    ))}
                  </ul>
                  {groups && (
                    <p className="flex justify-between border-t border-dashed py-2.5 text-sm">
                      <span className="text-muted-foreground">{g.book.name} subtotal</span>
                      <span className="num font-semibold">{formatINR(g.total)}</span>
                    </p>
                  )}
                </div>
              ))}
              <p className="flex justify-between border-t py-3 text-sm font-semibold">
                <span>
                  {groups ? "Total, all ledgers" : currentBook ? `${currentBook.name} total` : "Total"}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {countLabel(liveRows.length, kind)}
                  </span>
                </span>
                <span className={cn("num", credit && "text-success")}>{formatINR(summary.total)}</span>
              </p>
            </section>
          ) : null}
          {liveRows.length === 0 && (
            <p className="mt-4 text-center text-sm text-muted-foreground">
              {entries.length > 0
                ? `Nothing matches these filters.`
                : credit
                  ? view === "table" ? "No income yet. Type your salary or other money you receive in the first row and press Enter." : "No income yet. Add your salary or money you receive."
                  : view === "table" ? "No expenses yet. Type one in the first row and press Enter." : "No expenses yet. Add your first one."}
            </p>
          )}
        </div>
      )}
      <ExpenseDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} kind={kind} defaultBookId={isAll ? undefined : activeBook} />
    </>
  );
}
