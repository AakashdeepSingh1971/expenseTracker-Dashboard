"use client";

import { useEffect, useId, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BOOK_NAME_MAX, type Book } from "@/lib/books";
import { formatINR } from "@/lib/money";
import { addBook } from "@/lib/client/ledger";
import { ALL_BOOKS, setActiveBook } from "@/lib/client/activeBook";
import { cn } from "@/lib/utils";

/** Ledgers get a small square; categories use round dots, so the two never look alike. */
export function BookSwatch({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)} style={{ background: color }} />;
}

export function NewBookDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated?: (id: string) => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName("");
      setError(null);
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const bookId = await addBook(name);
      toast.success(`Ledger "${name.trim()}" created`);
      onOpenChange(false);
      onCreated?.(bookId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the ledger");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>New ledger</DialogTitle>
          <DialogDescription>Keep separate books, like Home and Shop. Each gets its own subtotal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              autoFocus
              placeholder="Shop expenses"
              maxLength={BOOK_NAME_MAX}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              aria-invalid={!!error}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error && (
              <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Create ledger</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "All ledgers · Home · Shop · + New ledger" as chips that wrap, so every ledger and the add button stay visible on phones. */
export function BookTabs({ books, active }: { books: Book[]; active: string }) {
  const [creating, setCreating] = useState(false);
  const tabs = [{ id: ALL_BOOKS, name: "All ledgers", color: "" }, ...books];
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label="Ledger" className="flex min-w-0 flex-wrap gap-2">
        {tabs.map((b) => (
          <button
            key={b.id}
            type="button"
            role="radio"
            aria-checked={active === b.id}
            onClick={() => setActiveBook(b.id)}
            className={cn(
              "transition-ui inline-flex h-11 max-w-full items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground hover:text-foreground active:scale-[0.97] sm:h-9",
              active === b.id && "border-foreground bg-foreground font-medium text-background hover:text-background",
            )}
          >
            {b.color && <BookSwatch color={b.color} />}
            <span className="truncate">{b.name}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setCreating(true)}
        className="transition-ui inline-flex h-11 items-center gap-1.5 rounded-lg border border-dashed px-3 text-sm text-muted-foreground hover:border-solid hover:text-foreground active:scale-[0.97] sm:h-9"
      >
        <Plus className="size-4" /> New ledger
      </button>
      <NewBookDialog open={creating} onOpenChange={setCreating} onCreated={setActiveBook} />
    </div>
  );
}

/** Each ledger's subtotal and the grand total, for the "All ledgers" view. */
export function BookTotals({ rows, total, className }: { rows: { book: Book; total: number; count: number }[]; total: number; className?: string }) {
  return (
    <section aria-label="Totals by ledger" className={cn("rounded-xl border bg-card p-5", className)}>
      <h2 className="text-sm font-medium">By ledger</h2>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => {
          const share = total ? r.total / total : 0;
          return (
            <li key={r.book.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <BookSwatch color={r.book.color} />
                <span className="truncate">{r.book.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {r.count} {r.count === 1 ? "expense" : "expenses"}
                </span>
              </span>
              <span className="num font-medium">{formatINR(r.total)}</span>
              <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${share * 100}%`, background: r.book.color }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 flex justify-between border-t pt-3 text-sm font-semibold">
        <span>Total</span>
        <span className="num">{formatINR(total)}</span>
      </p>
    </section>
  );
}

