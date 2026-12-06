"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { paiseToRupeesString, parseRupees, todayISO } from "@/lib/money";
import { addEntry, changeEntryKind, updateEntry, useLedger, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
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

export function ExpenseDialog({ open, onOpenChange, editing, defaultBookId, kind: initialKind = "debit" }: Props) {
  const ids = useId();
  const { books, categories: allCategories } = useLedger();
  // The Dr/Cr toggle in the form can switch this; when editing, switching moves the entry to the other list.
  const [kind, setKind] = useState<EntryKind>(initialKind);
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
    setKind(initialKind);
    setAmount(editing ? paiseToRupeesString(editing.amount) : "");
    setCategory(editing?.category ?? allCategories[initialKind][0]?.name ?? "Other");
    setDate(editing?.date ?? todayISO());
    setNote(editing?.note ?? "");
    setBookId(editing?.bookId ?? (books.some((b) => b.id === defaultBookId) ? defaultBookId! : books[0].id));
    setError(null);
    // Reset only when the dialog opens; ledger edits while it's open shouldn't wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, initialKind]);

  // Keep the picked category if the other list has one with the same name (e.g. "Other"), else take its first.
  function switchKind(next: EntryKind) {
    if (next === kind) return;
    setKind(next);
    const list = allCategories[next];
    if (!list.some((c) => c.name === category)) setCategory(list[0]?.name ?? "Other");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const paise = parseRupees(amount);
    if (!paise || paise <= 0) return setError("Enter an amount above ₹0, like 250 or 99.50");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Pick a date");
    setSaving(true);
    try {
      const book = books.some((b) => b.id === bookId) ? bookId : books[0].id;
      const input = { bookId: book, amount: paise, category, date, note: note.trim().slice(0, 200) };
      if (editing && kind !== initialKind) {
        await changeEntryKind(initialKind, editing.id, input);
        toast.success(credit ? "Moved to income (Cr)" : "Moved to expenses (Dr)");
      } else if (editing) {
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
          <DialogDescription>Saved on this device only.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid grid-cols-2 rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Money out or money in">
            {([
              { v: "debit", label: "Debit (Dr)", hint: "Money out" },
              { v: "credit", label: "Credit (Cr)", hint: "Money in" },
            ] as const).map((o) => (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={kind === o.v}
                onClick={() => switchKind(o.v)}
                className={cn(
                  "transition-ui flex h-11 flex-col items-center justify-center rounded-md text-sm leading-tight text-muted-foreground",
                  kind === o.v && "bg-card font-medium text-foreground shadow-sm",
                  kind === o.v && o.v === "credit" && "text-success",
                )}
              >
                {o.label}
                <span className="text-[11px] font-normal text-muted-foreground">{o.hint}</span>
              </button>
            ))}
          </div>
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

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{credit ? "Source" : "Category"}</legend>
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
              <Link
                href="/settings#categories"
                onClick={() => onOpenChange(false)}
                className="transition-ui inline-flex min-h-9 items-center rounded-full border border-dashed px-3 text-sm text-muted-foreground hover:border-solid hover:text-foreground"
              >
                Edit list
              </Link>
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
