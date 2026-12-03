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
import { ExpenseRow } from "@/components/app/ExpenseRow";
import { CATEGORIES } from "@/lib/categories";
import { formatINR, todayISO } from "@/lib/money";
import { useLedger, type PersonalExpense } from "@/lib/client/ledger";
import { exportCSV, exportXLSX } from "@/lib/client/export";
import { cn } from "@/lib/utils";

export default function ExpensesPage() {
  const ledger = useLedger();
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
  }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = ledger.expenses.filter(
      (e) =>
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
  }, [ledger.expenses.length, ledger.loaded, month, allTime, query, category, sort]);

  // Keep row order stable during edits but always show the latest values.
  const byId = new Map(ledger.expenses.map((e) => [e.id, e]));
  const liveRows = rows.map((r) => byId.get(r.id)).filter((r): r is NonNullable<typeof r> => !!r);

  const fileBase = `ledgerly-${allTime ? "all" : month}`;
  async function doExport(kind: "csv" | "xlsx") {
    if (liveRows.length === 0) return toast.error("Nothing to export with these filters");
    try {
      if (kind === "csv") exportCSV(liveRows, `${fileBase}.csv`);
      else await exportXLSX(liveRows, `${fileBase}.xlsx`);
    } catch {
      toast.error("Export failed. Try CSV instead.");
    }
  }

  return (
    <>
      <PageHeader
        title="Expenses"
        description={view === "table" ? "Edit any cell directly. Enter saves and moves down, Esc undoes the edit." : "Tap the menu on an expense to edit or delete it."}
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
              <Plus /> Add expense
            </Button>
          )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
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
          aria-label="Filter by category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-10 rounded-lg border bg-card px-3 text-sm"
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <div className="relative min-w-40 flex-1 sm:ml-auto sm:w-60 sm:flex-none">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search notes" placeholder="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
      </div>

      {!ledger.loaded ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : (
        <div key={view} className="animate-enter-soft">
          {view === "table" ? (
            <EditableTable
              rows={liveRows}
              sort={sort}
              onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}
            />
          ) : liveRows.length > 0 ? (
            <section className="rounded-xl border bg-card px-4">
              <ul className="stagger divide-y">
                {liveRows.map((e) => (
                  <ExpenseRow key={e.id} expense={e} onEdit={(x) => { setEditing(x); setDialogOpen(true); }} />
                ))}
              </ul>
              <p className="flex justify-between border-t py-3 text-sm font-medium">
                <span>{liveRows.length} {liveRows.length === 1 ? "expense" : "expenses"}</span>
                <span className="num">{formatINR(liveRows.reduce((a, r) => a + r.amount, 0))}</span>
              </p>
            </section>
          ) : null}
          {liveRows.length === 0 && (
            <p className="mt-4 text-center text-sm text-muted-foreground">
              {ledger.expenses.length === 0
                ? view === "table" ? "No expenses yet. Type one in the first row and press Enter." : "No expenses yet. Add your first one."
                : "No expenses match these filters."}
            </p>
          )}
        </div>
      )}
      <ExpenseDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />
    </>
  );
}
