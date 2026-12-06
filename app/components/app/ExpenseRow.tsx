"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { colorOf } from "@/lib/categories";
import { formatINR } from "@/lib/money";
import { removeEntry, restoreEntry, useLedger, type Book, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
import { BookSwatch } from "./BookTabs";
import { cn } from "@/lib/utils";

export async function deleteWithUndo(e: PersonalExpense, kind: EntryKind = "debit") {
  await removeEntry(kind, e.id);
  toast(kind === "credit" ? "Income deleted" : "Expense deleted", { action: { label: "Undo", onClick: () => void restoreEntry(kind, e) } });
}

/** Signed amount: credits read "+₹12,000" in green, debits stay plain. */
export function EntryAmount({ amount, kind, className }: { amount: number; kind: EntryKind; className?: string }) {
  return (
    <span className={cn("num", kind === "credit" && "text-success", className)}>
      {kind === "credit" && <span aria-hidden>+</span>}
      {formatINR(amount)}
      {kind === "credit" && <span className="sr-only"> received</span>}
    </span>
  );
}

export function ExpenseRow({
  expense,
  onEdit,
  book,
  kind = "debit",
}: {
  expense: PersonalExpense;
  onEdit: (e: PersonalExpense) => void;
  /** Shown when rows from several ledgers are mixed. */
  book?: Book;
  kind?: EntryKind;
}) {
  const { categories } = useLedger();
  const day = new Date(`${expense.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <li className="animate-enter flex items-center gap-3 py-3">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(categories[kind], expense.category) }} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{expense.note || expense.category}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="shrink-0">
            {expense.note ? `${expense.category}, ` : ""}
            {day}
          </span>
          {book && (
            <span className="flex min-w-0 items-center gap-1">
              <BookSwatch color={book.color} className="size-2" />
              <span className="truncate">{book.name}</span>
            </span>
          )}
        </p>
      </div>
      <EntryAmount amount={expense.amount} kind={kind} className="text-sm font-semibold" />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${expense.note || expense.category}`}
          className="transition-ui grid size-11 sm:size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onEdit(expense)}>
            <Pencil className="mr-2 size-4" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => void deleteWithUndo(expense, kind)}>
            <Trash2 className="mr-2 size-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** "1 expense", "4 expenses", "2 credits", or "3 entries" when both are mixed. */
export function countLabel(n: number, kind: EntryKind | "all" = "debit") {
  if (kind === "all") return `${n} ${n === 1 ? "entry" : "entries"}`;
  const word = kind === "credit" ? "credit" : "expense";
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
