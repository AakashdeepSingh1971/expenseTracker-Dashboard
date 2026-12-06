"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { BOOK_COLORS, BOOK_NAME_MAX, subtotalsByBook, type Book } from "@/lib/books";
import { formatINR } from "@/lib/money";
import { deleteBook, updateBook, useLedger } from "@/lib/client/ledger";
import { BookSwatch, NewBookDialog } from "./BookTabs";
import { cn } from "@/lib/utils";

function NameField({ book }: { book: Book }) {
  const [draft, setDraft] = useState(book.name);
  useEffect(() => setDraft(book.name), [book.name]);
  async function commit() {
    if (draft.trim() === book.name) return setDraft(book.name);
    try {
      await updateBook(book.id, { name: draft });
      toast.success("Ledger renamed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't rename the ledger");
      setDraft(book.name);
    }
  }
  return (
    <Input
      aria-label={`Name of ledger ${book.name}`}
      value={draft}
      maxLength={BOOK_NAME_MAX}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(book.name);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      className="h-10 min-w-0 flex-1"
    />
  );
}

function DeleteBookDialog({ book, count, books, onClose }: { book: Book | null; count: number; books: Book[]; onClose: () => void }) {
  const others = books.filter((b) => b.id !== book?.id);
  const [mode, setMode] = useState<"move" | "delete">("move");
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (book) {
      setMode("move");
      setTarget(books.find((b) => b.id !== book.id)?.id ?? "");
    }
  }, [book, books]);

  return (
    <AlertDialog open={!!book} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete the {book?.name} ledger?</AlertDialogTitle>
          <AlertDialogDescription>
            {count === 0 ? "It has no entries." : `It has ${count} ${count === 1 ? "entry" : "entries"} (expenses and income). Choose what happens to ${count === 1 ? "it" : "them"}.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {count > 0 && (
          <fieldset className="space-y-2 text-sm">
            <legend className="sr-only">What to do with its entries</legend>
            <label className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2">
              <input type="radio" name="book-delete" checked={mode === "move"} onChange={() => setMode("move")} className="size-4 accent-[hsl(var(--primary))]" />
              <span className="shrink-0">Move them to</span>
              <select
                aria-label="Ledger to move entries to"
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setMode("move");
                }}
                className="h-9 min-w-0 flex-1 rounded-md border bg-card px-2"
              >
                {others.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2">
              <input type="radio" name="book-delete" checked={mode === "delete"} onChange={() => setMode("delete")} className="size-4 accent-[hsl(var(--destructive))]" />
              <span>Delete them too</span>
            </label>
          </fieldset>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={async () => {
              if (!book) return;
              try {
                await deleteBook(book.id, count > 0 && mode === "move" ? target : null);
                const moved = books.find((b) => b.id === target)?.name;
                toast.success(count > 0 && mode === "move" ? `Ledger deleted. ${count} moved to ${moved}.` : "Ledger deleted");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Couldn't delete the ledger");
              }
            }}
          >
            Delete ledger
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Settings → Ledgers: rename, recolour, add and delete ledgers. Totals here are all-time. */
export function BookManager() {
  const { books, expenses, credits } = useLedger();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Book | null>(null);
  const { rows, total } = subtotalsByBook(expenses, books);

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-xl border bg-card">
        {rows.map(({ book, total: sub, count }) => (
          <li key={book.id} className="flex items-center gap-2 px-3 py-2.5">
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Colour of ledger ${book.name}`}
                className="transition-ui grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted sm:size-9"
              >
                <BookSwatch color={book.color} className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="grid grid-cols-4 gap-1 p-2">
                {BOOK_COLORS.map((c) => (
                  <DropdownMenuItem
                    key={c}
                    aria-label={`Use colour ${c}`}
                    onSelect={() => void updateBook(book.id, { color: c })}
                    className={cn("grid size-9 place-items-center p-0", book.color === c && "ring-2 ring-ring")}
                  >
                    <BookSwatch color={c} className="size-5" />
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <NameField book={book} />
            <span className="hidden w-28 shrink-0 text-right text-sm sm:block">
              <span className="num block font-medium">{formatINR(sub)}</span>
              <span className="block text-xs text-muted-foreground">
                {count} {count === 1 ? "expense" : "expenses"}
              </span>
            </span>
            <button
              type="button"
              aria-label={`Delete ledger ${book.name}`}
              title={books.length <= 1 ? "You need at least one ledger" : "Delete ledger"}
              disabled={books.length <= 1}
              onClick={() => setDeleting(book)}
              className="transition-ui grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-30 disabled:hover:bg-transparent sm:size-9"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3">
        <Button variant="outline" onClick={() => setCreating(true)}>
          <Plus /> New ledger
        </Button>
        <p className="text-sm">
          <span className="text-muted-foreground">All-time total </span>
          <span className="num font-semibold">{formatINR(total)}</span>
        </p>
      </div>
      <NewBookDialog open={creating} onOpenChange={setCreating} />
      <DeleteBookDialog
        book={deleting}
        count={deleting ? [...expenses, ...credits].filter((e) => e.bookId === deleting.id).length : 0}
        books={books}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
