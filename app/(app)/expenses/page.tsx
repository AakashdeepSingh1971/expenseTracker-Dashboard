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
import { EditableTable, type SortKey, type TableMode } from "@/components/app/EditableTable";
import { ExpenseDialog } from "@/components/app/ExpenseDialog";
import { ExpenseRow, countLabel } from "@/components/app/ExpenseRow";
import { BalanceSummary, signedINR } from "@/components/app/BalanceSummary";
import { formatINR, todayISO } from "@/lib/money";
import { entriesOf, useLedger, type KindedEntry, type PersonalExpense } from "@/lib/client/ledger";
import { exportAllCSV, exportCSV, exportXLSX } from "@/lib/client/export";
import { flowTotals, groupByBook, monthBalance, signedAmount, subtotalsByBook, tagKind } from "@/lib/books";
import { ALL_BOOKS, useActiveBook } from "@/lib/client/activeBook";
import { BookSwatch, BookTabs } from "@/components/app/BookTabs";
import { cn } from "@/lib/utils";

export default function ExpensesPage() {
  const ledger = useLedger();
  const activeBook = useActiveBook(ledger.books);
  const isAll = activeBook === ALL_BOOKS;
  const multi = ledger.books.length > 1;
  const currentBook = ledger.books.find((b) => b.id === activeBook);
  // "all" shows debits (Dr, money spent) and credits (Cr, money received) together.
  const [mode, setModeState] = useState<TableMode>("all");
  const credit = mode === "credit";
  const mixed = mode === "all";
  const entries = useMemo(
    () =>
      mode === "all"
        ? [...tagKind(ledger.expenses, "debit"), ...tagKind(ledger.credits, "credit")]
        : tagKind(entriesOf(ledger, mode), mode),
    [ledger, mode],
  );
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [allTime, setAllTime] = useState(false);
  const [query, setQuery] = useState("");
  /** "all", or "debit:Food" / "credit:Salary". */
  const [category, setCategory] = useState<string>("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "desc" });
  // Phones default to a list (a 4-column sheet is cramped at 375px); the table is one tap away.
  const [view, setView] = useState<"table" | "list">("table");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KindedEntry | null>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setView("list");
    // Links can open a single kind with ?kind=credit or ?kind=debit.
    const k = new URLSearchParams(window.location.search).get("kind");
    if (k === "credit" || k === "debit") setModeState(k);
  }, []);
  const setMode = (m: TableMode) => {
    setModeState(m);
    if (m !== "all" && !category.startsWith(`${m}:`)) setCategory("all");
  };

  // Brought forward + credit − debit for the month, in the selected ledger (or all of them).
  const balance = useMemo(() => {
    if (allTime) return null;
    const inScope = (e: PersonalExpense) => isAll || e.bookId === activeBook;
    return monthBalance(ledger.expenses.filter(inScope), ledger.credits.filter(inScope), month);
  }, [ledger.expenses, ledger.credits, allTime, isAll, activeBook, month]);

  const key = (e: KindedEntry) => `${e.kind}:${e.id}`;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = entries.filter(
      (e) =>
        (isAll || e.bookId === activeBook) &&
        (allTime || e.date.startsWith(month)) &&
        (category === "all" || `${e.kind}:${e.category}` === category) &&
        (!q || e.note.toLowerCase().includes(q) || e.category.toLowerCase().includes(q)),
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return filtered.sort((a, b) =>
      sort.key === "amount" ? (a.amount - b.amount) * dir : (a.date.localeCompare(b.date) || a.createdAt - b.createdAt) * dir,
    );
    // Sort only on explicit choice: re-sorting while someone edits a cell would move the row under them.
    // Both list lengths are deps: moving an entry between Dr and Cr keeps the total count but must refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledger.expenses.length, ledger.credits.length, ledger.loaded, mode, month, allTime, query, category, sort, activeBook]);

  // Keep row order stable during edits but always show the latest values.
  const byId = new Map(entries.map((e) => [key(e), e]));
  const liveRows = rows.map((r) => byId.get(key(r))).filter((r): r is NonNullable<typeof r> => !!r);

  // Subtotals use the same filters as the rows, so the strip always matches what's listed.
  // Mixed lists count credits up and debits down, so each ledger shows its net.
  const summary = subtotalsByBook(mixed ? liveRows.map((r) => ({ bookId: r.bookId, amount: signedAmount(r) })) : liveRows, ledger.books);
  const flow = flowTotals(liveRows);
  const groups = isAll && multi ? groupByBook(liveRows, ledger.books) : null;
  const groupTotal = (list: KindedEntry[]) => (mixed ? flowTotals(list).net : list.reduce((a, r) => a + r.amount, 0));
  const money = (paise: number) => (mixed && paise > 0 ? `+${formatINR(paise)}` : signedINR(paise));

  const slug = (currentBook?.name ?? "all-ledgers").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ledger";
  const fileBase = `ledgerly-${slug}-${mixed ? "all" : credit ? "income" : "expenses"}-${allTime ? "all-time" : month}`;
  async function doExport(format: "csv" | "xlsx") {
    if (liveRows.length === 0) return toast.error("Nothing to export with these filters");
    const debits = liveRows.filter((r) => r.kind === "debit");
    const credits = liveRows.filter((r) => r.kind === "credit");
    try {
      if (format === "csv") {
        if (mixed) exportAllCSV(debits, credits, ledger.books, `${fileBase}.csv`);
        else exportCSV(liveRows, ledger.books, `${fileBase}.csv`, mode);
      } else if (mixed) {
        await exportXLSX(debits, ledger.books, `${fileBase}.xlsx`, { kind: "debit", balance, month, credits });
      } else {
        await exportXLSX(liveRows, ledger.books, `${fileBase}.xlsx`, { kind: mode, balance, month });
      }
    } catch {
      toast.error("Export failed. Try CSV instead.");
    }
  }

  return (
    <>
      <PageHeader
        title={mixed ? "Expenses & income" : credit ? "Income" : "Expenses"}
        description={
          view === "table"
            ? "Edit any cell directly. Enter saves and moves down, Esc undoes the edit."
            : "Tap the menu on an entry to edit or delete it."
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
              <Plus /> {mixed ? "Add entry" : credit ? "Add income" : "Add expense"}
            </Button>
          )}
          </>
        }
      />

      <BookTabs books={ledger.books} active={activeBook} />

      {balance && <BalanceSummary balance={balance} month={month} className="mb-4" />}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Show debits, credits or both">
          {([
            { v: "all", label: "All", hint: "Money in and out" },
            { v: "debit", label: "Debit (Dr)", hint: "Money out" },
            { v: "credit", label: "Credit (Cr)", hint: "Money in" },
          ] as const).map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={mode === o.v}
              title={o.hint}
              onClick={() => setMode(o.v)}
              className={cn("transition-ui h-11 sm:h-9 rounded-md px-3 text-sm text-muted-foreground", mode === o.v && "bg-card font-medium text-foreground shadow-sm")}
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
          aria-label={credit ? "Filter by source" : mixed ? "Filter by category or source" : "Filter by category"}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-10 max-w-full rounded-lg border bg-card px-3 text-sm"
        >
          <option value="all">{credit ? "All sources" : mixed ? "All categories and sources" : "All categories"}</option>
          {(mixed ? (["debit", "credit"] as const) : [mode]).map((k) => {
            const options = ledger.categories[k].map((c) => (
              <option key={`${k}:${c.name}`} value={`${k}:${c.name}`}>
                {c.name}
              </option>
            ));
            return mixed ? (
              <optgroup key={k} label={k === "credit" ? "Income sources (Cr)" : "Spending categories (Dr)"}>
                {options}
              </optgroup>
            ) : (
              options
            );
          })}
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
                <span className="font-medium">{money(r.total)}</span>
              </span>
            ))}
          <span className="inline-flex items-center gap-2 rounded-lg bg-foreground px-3 py-1.5 text-background">
            <span>{mixed ? "Net" : "Total"}</span>
            <span className="font-semibold">{money(summary.total)}</span>
          </span>
        </div>
      )}

      {!ledger.loaded ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : (
        <div key={`${view}-${activeBook}-${mode}`} className="animate-enter-soft">
          {view === "table" ? (
            <EditableTable
              mode={mode}
              categories={ledger.categories}
              books={ledger.books}
              activeBook={activeBook}
              rows={liveRows}
              sort={sort}
              onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}
            />
          ) : liveRows.length > 0 ? (
            <section className="rounded-xl border bg-card px-4">
              {(groups ?? [{ book: currentBook ?? ledger.books[0], rows: liveRows }]).map((g) => (
                <div key={g.book.id} className="[&+div]:border-t">
                  {groups && (
                    <h3 className="flex items-center gap-2 pb-1 pt-4 text-sm font-medium">
                      <BookSwatch color={g.book.color} />
                      <span className="truncate">{g.book.name}</span>
                    </h3>
                  )}
                  <ul className="stagger divide-y">
                    {g.rows.map((e) => (
                      <ExpenseRow key={key(e)} expense={e} kind={e.kind} onEdit={() => { setEditing(e); setDialogOpen(true); }} />
                    ))}
                  </ul>
                  {groups && (
                    <p className="flex justify-between border-t border-dashed py-2.5 text-sm">
                      <span className="text-muted-foreground">
                        {g.book.name} {mixed ? "net" : "subtotal"}
                      </span>
                      <span className="num font-semibold">{money(groupTotal(g.rows))}</span>
                    </p>
                  )}
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t py-3 text-sm font-semibold">
                <span>
                  {groups ? (mixed ? "Net, all ledgers" : "Total, all ledgers") : currentBook ? `${currentBook.name} ${mixed ? "net" : "total"}` : mixed ? "Net" : "Total"}
                  <span className="ml-2 font-normal text-muted-foreground">{countLabel(liveRows.length, mode)}</span>
                  {mixed && (
                    <span className="num mt-0.5 block text-xs font-normal text-muted-foreground">
                      Cr <span className="text-success">+{formatINR(flow.credit)}</span>, Dr −{formatINR(flow.debit)}
                    </span>
                  )}
                </span>
                <span className={cn("num", credit && "text-success", mixed && flow.net < 0 && "text-destructive")}>{money(groupTotal(liveRows))}</span>
              </div>
            </section>
          ) : null}
          {liveRows.length === 0 && (
            <p className="mt-4 text-center text-sm text-muted-foreground">
              {entries.length > 0
                ? "Nothing matches these filters."
                : credit
                  ? view === "table" ? "No income yet. Type your salary or other money you receive in the first row and press Enter." : "No income yet. Add your salary or money you receive."
                  : view === "table" ? "Nothing here yet. Type an entry in the first row and press Enter." : "Nothing here yet. Add your first entry."}
            </p>
          )}
        </div>
      )}
      <ExpenseDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        kind={editing ? editing.kind : credit ? "credit" : "debit"}
        defaultBookId={isAll ? undefined : activeBook}
      />
    </>
  );
}
