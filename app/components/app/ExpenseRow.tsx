"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CATEGORY_COLORS } from "@/lib/categories";
import { formatINR } from "@/lib/money";
import { removeExpense, restoreExpense, type PersonalExpense } from "@/lib/client/ledger";

export async function deleteWithUndo(e: PersonalExpense) {
  await removeExpense(e.id);
  toast("Expense deleted", { action: { label: "Undo", onClick: () => void restoreExpense(e) } });
}

export function ExpenseRow({ expense, onEdit }: { expense: PersonalExpense; onEdit: (e: PersonalExpense) => void }) {
  const day = new Date(`${expense.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <li className="animate-enter flex items-center gap-3 py-3">
      <span className="size-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[expense.category] }} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{expense.note || expense.category}</p>
        <p className="text-xs text-muted-foreground">
          {expense.note ? `${expense.category}, ` : ""}
          {day}
        </p>
      </div>
      <span className="num text-sm font-semibold">{formatINR(expense.amount)}</span>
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
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => void deleteWithUndo(expense)}>
            <Trash2 className="mr-2 size-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
