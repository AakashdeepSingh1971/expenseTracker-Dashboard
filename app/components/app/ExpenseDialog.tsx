"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupeesString, parseRupees, todayISO } from "@/lib/money";
import { addEntry, updateEntry, useLedger, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
import { BookSwatch } from "./BookTabs";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: PersonalExpense | null;
  /** Ledger for new expenses (the selected tab); falls back to the first ledger. */
  defaultBookId?: string;
  /** "debit" for an expense (default), "credit" for money received. */
  kind?: EntryKind;
}

export function ExpenseDialog({ open, onOpenChange, editing, defaultBookId, kind = "debit" }: Props) {
  const ids = useId();
  const { books, categories: allCategories } = useLedger();
  const categories = allCategories[kind];
  const credit = kind === "credit";
  const noun = credit ? "income" : "expense";
  const [bookId, setBookId] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(editing ? paiseToRupeesString(editing.amount) : "");
    setCategory(editing?.category ?? categories[0]?.name ?? "Other");
    setDate(editing?.date ?? todayISO());
    setNote(editing?.note ?? "");
    setBookId(editing?.bookId ?? (books.some((b) => b.id === defaultBookId) ? defaultBookId! : books[0].id));
    setError(null);
    // Reset only when the dialog opens; ledger edits while it's open shouldn't wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, kind]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const paise = parseRupees(amount);
    if (!paise || paise <= 0) return setError("Enter an amount above ₹0, like 250 or 99.50");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Pick a date");
    setSaving(true);
    try {
      const book = books.some((b) => b.id === bookId) ? bookId : books[0].id;
      const input = { bookId: book, amount: paise, category, date, note: note.trim().slice(0, 200) };
      if (editing) {
        await updateEntry(kind, editing.id, input);
        toast.success(credit ? "Income updated" : "Expense updated");
      } else {
        await addEntry(kind, input);
        toast.success(credit ? "Income added" : "Expense added");
      }
      onOpenChange(false);
    } catch {
      setError("Couldn't save on this device. Check that the browser allows site storage.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${noun}` : `Add ${noun}`}</DialogTitle>
          <DialogDescription>{credit ? "Money in (credit, Cr). " : "Money out (debit, Dr). "}Saved on this device only.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-amount`}>Amount</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-2xl text-muted-foreground">
                ₹
              </span>
              <Input
                id={`${ids}-amount`}
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${ids}-error` : undefined}
                className="num h-14 pl-9 text-2xl font-semibold"
              />
            </div>
          </div>

          <fieldset className="relative space-y-2">
            <legend className="text-sm font-medium">{credit ? "Source" : "Category"}</legend>
            <Link
              href="/settings#categories"
              onClick={() => onOpenChange(false)}
              className="absolute -top-0.5 right-0 !mt-0 text-xs text-primary underline-offset-4 hover:underline"
            >
              Edit list
            </Link>
            <div className="flex flex-wrap gap-1.5">
              {categories.map(({ name: c, color }) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-ui hover:bg-muted",
                    category === c && "border-primary bg-accent text-accent-foreground hover:bg-accent",
                  )}
                >
                  <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
                  {c}
                </button>
              ))}
            </div>
          </fieldset>

          {books.length > 1 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Ledger</legend>
              <div className="flex flex-wrap gap-1.5">
                {books.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={bookId === b.id}
                    onClick={() => setBookId(b.id)}
                    className={cn(
                      "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border px-3 text-sm transition-ui hover:bg-muted",
                      bookId === b.id && "border-primary bg-accent text-accent-foreground hover:bg-accent",
                    )}
                  >
                    <BookSwatch color={b.color} />
                    <span className="truncate">{b.name}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${ids}-date`}>Date</Label>
              <Input id={`${ids}-date`} type="date" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${ids}-note`}>Note</Label>
              <Input
                id={`${ids}-note`}
                placeholder={credit ? "December salary, from Mom…" : "Swiggy dinner, metro card…"}
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <p id={`${ids}-error`} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {editing ? "Save changes" : `Add ${noun}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
