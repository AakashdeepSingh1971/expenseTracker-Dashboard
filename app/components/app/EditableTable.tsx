"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { colorOf, type CategoryDef } from "@/lib/categories";
import { formatINR, paiseToRupeesString, parseRupees, todayISO } from "@/lib/money";
import { addEntry, updateEntry, type EntryKind, type PersonalExpense } from "@/lib/client/ledger";
import { groupByBook, type Book } from "@/lib/books";
import { ALL_BOOKS } from "@/lib/client/activeBook";
import { BookSwatch } from "./BookTabs";
import { countLabel, deleteWithUndo } from "./ExpenseRow";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// Spreadsheet-feel table: every cell is a real input, saved when you leave it.
// Enter moves down a row (like Excel), Esc reverts, Tab moves right, arrows move up/down in text cells.

type Col = "date" | "book" | "category" | "note" | "amount";


const cellBase =
  "h-10 w-full bg-transparent px-3 text-sm outline-none hover:bg-muted/60 focus:bg-card focus:ring-2 focus:ring-inset focus:ring-ring";

// Below 640px the table turns into stacked rows so no field runs off-screen:
//   [ note ............ ][ amount ][ x ]
//   [ date ............ ][ category ...]
const mobileRow = "max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_6.5rem_2.75rem] max-sm:py-1";
const at = {
  note: "max-sm:col-start-1 max-sm:row-start-1 max-sm:min-w-0",
  amount: "max-sm:col-start-2 max-sm:row-start-1",
  action: "max-sm:col-start-3 max-sm:row-start-1 max-sm:flex max-sm:justify-end",
  date: "max-sm:col-start-1 max-sm:row-start-2 max-sm:min-w-0",
  category: "max-sm:col-start-2 max-sm:col-span-2 max-sm:row-start-2 max-sm:min-w-0",
  /** Quick-add row only, in "All ledgers": a third line to pick the ledger. */
  bookNew: "max-sm:col-span-3 max-sm:col-start-1 max-sm:row-start-3",
};

function focusCell(table: HTMLElement | null, row: number, col: Col) {
  table?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();
}

function moveKeys(e: KeyboardEvent<HTMLElement>, row: number, col: Col, textual: boolean) {
  const table = e.currentTarget.closest("table");
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).blur();
    requestAnimationFrame(() => focusCell(table, row + 1, col));
  } else if (textual && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    focusCell(table, row + (e.key === "ArrowDown" ? 1 : -1), col);
  }
}

function TextCell({
  value,
  row,
  col,
  label,
  onCommit,
  align = "left",
  parse,
}: {
  value: string;
  row: number;
  col: Col;
  label: string;
  onCommit: (v: string) => void;
  align?: "left" | "right";
  parse?: (v: string) => boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  return (
    <input
      data-row={row}
      data-col={col}
      aria-label={label}
      aria-invalid={invalid}
      value={draft}
      inputMode={col === "amount" ? "decimal" : undefined}
      maxLength={200}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
      }}
      onBlur={() => {
        focused.current = false;
        if (draft === value) return;
        if (parse && !parse(draft)) {
          setInvalid(true);
          toast.error("Enter an amount above ₹0, like 250 or 99.50");
          setDraft(value);
          return;
        }
        onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setDraft(value);
          setInvalid(false);
          requestAnimationFrame(() => e.currentTarget?.blur());
          return;
        }
        moveKeys(e, row, col, true);
      }}
      className={cn(cellBase, col === "note" && "max-sm:font-medium", align === "right" && "num text-right font-medium", invalid && "ring-2 ring-destructive")}
    />
  );
}

function CategoryCell({ value, row, list, label, onCommit }: { value: string; row: number; list: CategoryDef[]; label: string; onCommit: (c: string) => void }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 size-2 -translate-y-1/2 rounded-full" style={{ background: colorOf(list, value) }} />
      <select
        data-row={row}
        data-col="category"
        aria-label={label}
        value={value}
        onChange={(e) => onCommit(e.target.value)}
        onKeyDown={(e) => moveKeys(e, row, "category", false)}
        className={cn(cellBase, "cursor-pointer appearance-none pl-7")}
      >
        {list.map(({ name: c }) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </div>
  );
}

function DateCell({ value, row, onCommit }: { value: string; row: number; onCommit: (d: string) => void }) {
  return (
    <input
      type="date"
      data-row={row}
      data-col="date"
      aria-label="Date"
      value={value}
      max="2100-12-31"
      onChange={(e) => e.target.value && onCommit(e.target.value)}
      onKeyDown={(e) => moveKeys(e, row, "date", false)}
      className={cn(cellBase, "num")}
    />
  );
}

function BookSelect({ books, value, onChange, label, row }: { books: Book[]; value: string; onChange: (id: string) => void; label: string; row?: number }) {
  const color = books.find((b) => b.id === value)?.color ?? "transparent";
  return (
    <div className="relative">
      <BookSwatch color={color} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
      <select
        data-row={row}
        data-col={row === undefined ? undefined : "book"}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={row === undefined ? undefined : (e) => moveKeys(e, row, "book", false)}
        className={cn(cellBase, "cursor-pointer appearance-none truncate pl-7")}
      >
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The always-present first row for typing a new expense quickly. */
function QuickAddRow({ books, defaultBookId, showBook, kind, categories }: { books: Book[]; defaultBookId: string; showBook: boolean; kind: EntryKind; categories: CategoryDef[] }) {
  const noun = kind === "credit" ? "income" : "expense";
  const [date, setDate] = useState(todayISO());
  const [pickedCategory, setCategory] = useState("");
  // Default to the first in the list; keep the pick while it still exists (it can be renamed or deleted).
  const category = categories.some((c) => c.name === pickedCategory) ? pickedCategory : (categories[0]?.name ?? "Other");
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [picked, setPicked] = useState(defaultBookId);
  const amountRef = useRef<HTMLInputElement>(null);
  // Follow the selected tab; in "All ledgers" keep the last pick if it still exists.
  const bookId = !showBook ? defaultBookId : books.some((b) => b.id === picked) ? picked : books[0].id;

  async function save() {
    const paise = parseRupees(amount);
    if (!paise || paise <= 0) {
      toast.error("Enter an amount above ₹0 to add the row");
      amountRef.current?.focus();
      return;
    }
    await addEntry(kind, { bookId, date, category, note: note.trim(), amount: paise });
    setNote("");
    setAmount("");
    toast.success(showBook ? `Added to ${books.find((b) => b.id === bookId)?.name}` : kind === "credit" ? "Income added" : "Expense added");
  }

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void save();
    }
  };

  return (
    <tr className={cn("border-b bg-accent/40", mobileRow)}>
      <td className={cn("p-0", at.date)}>
        <input type="date" aria-label={`New ${noun} date`} value={date} onChange={(e) => setDate(e.target.value)} onKeyDown={onKey} className={cn(cellBase, "num")} />
      </td>
      {showBook && (
        <td className={cn("p-0", at.bookNew)}>
          <BookSelect books={books} value={bookId} onChange={setPicked} label={`New ${noun} ledger`} />
        </td>
      )}
      <td className={cn("p-0", at.category)}>
        <select aria-label={kind === "credit" ? "New income source" : "New expense category"} value={category} onChange={(e) => setCategory(e.target.value)} onKeyDown={onKey} className={cn(cellBase, "cursor-pointer")}>
          {categories.map(({ name: c }) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </td>
      <td className={cn("p-0", at.note)}>
        <input aria-label={`New ${noun} note`} placeholder={`New ${noun} note`} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} onKeyDown={onKey} className={cellBase} />
      </td>
      <td className={cn("p-0", at.amount)}>
        <input
          ref={amountRef}
          aria-label={`New ${noun} amount`}
          inputMode="decimal"
          placeholder="₹0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={onKey}
          className={cn(cellBase, "num text-right font-medium")}
        />
      </td>
      <td className={cn("p-0 pr-1 text-right", at.action)}>
        <button type="button" onClick={() => void save()} className="transition-ui h-10 rounded-md px-3 text-sm font-medium text-primary hover:bg-accent active:scale-95 max-sm:w-full max-sm:px-1">
          Add
        </button>
      </td>
    </tr>
  );
}

export type SortKey = "date" | "amount";

export function EditableTable({
  rows,
  books,
  activeBook,
  sort,
  onSort,
  kind = "debit",
  categories,
}: {
  rows: PersonalExpense[];
  books: Book[];
  /** "all" or a ledger id. */
  activeBook: string;
  sort: { key: SortKey; dir: "asc" | "desc" };
  onSort: (key: SortKey) => void;
  /** "debit" (expenses, default) or "credit" (income). */
  kind?: EntryKind;
  /** Categories for debits, sources for credits. */
  categories: CategoryDef[];
}) {
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const SortIcon = sort.dir === "asc" ? ArrowUp : ArrowDown;
  const showBook = activeBook === ALL_BOOKS && books.length > 1;
  const current = books.find((b) => b.id === activeBook);
  const cols = showBook ? 6 : 5;
  // In "All ledgers", rows are grouped by ledger with a subtotal under each group.
  const groups = showBook ? groupByBook(rows, books) : [{ book: current ?? books[0], rows, total }];

  const header = (key: SortKey, label: string, right = false) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("p-0 font-medium", right && "text-right")}>
      <button type="button" onClick={() => onSort(key)} className={cn("inline-flex h-10 w-full items-center gap-1 px-3 hover:text-foreground", right && "justify-end")}>
        {label}
        {sort.key === key && <SortIcon className="size-3.5" />}
      </button>
    </th>
  );

  let index = 0; // keyboard row index runs across groups, so Enter moves straight into the next group
  return (
    // `relative` makes absolutely positioned children (e.g. sr-only labels) clip with the scroller,
    // otherwise they escape it and widen the whole page on phones.
    <div className="relative overflow-x-auto rounded-xl border bg-card">
      <table className={cn("w-full border-collapse text-sm max-sm:block", showBook ? "sm:min-w-[760px]" : "sm:min-w-[640px]")}>
        <colgroup className="max-sm:hidden">
          <col className="w-40" />
          {showBook && <col className="w-40" />}
          <col className="w-44" />
          <col />
          <col className="w-36" />
          <col className="w-14" />
        </colgroup>
        <thead className="border-b text-left text-xs text-muted-foreground max-sm:hidden">
          <tr>
            {header("date", "Date")}
            {showBook && <th scope="col" className="px-3 font-medium">Ledger</th>}
            <th scope="col" className="px-3 font-medium">{kind === "credit" ? "Source" : "Category"}</th>
            <th scope="col" className="px-3 font-medium">Note</th>
            {header("amount", "Amount", true)}
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="stagger max-sm:block">
          <QuickAddRow books={books} defaultBookId={current?.id ?? books[0].id} showBook={showBook} kind={kind} categories={categories} />
          {groups.map((g) => (
            <Fragment key={g.book.id}>
              {g.rows.map((r) => {
                const i = index++;
                return (
                  <tr key={r.id} className={cn("animate-enter-soft group border-b", mobileRow)}>
                    <td className={cn("p-0", at.date)}>
                      <DateCell value={r.date} row={i} onCommit={(date) => void updateEntry(kind, r.id, { date })} />
                    </td>
                    {showBook && (
                      <td className="p-0 max-sm:hidden">
                        <BookSelect books={books} value={r.bookId} row={i} label="Ledger" onChange={(bookId) => void updateEntry(kind, r.id, { bookId })} />
                      </td>
                    )}
                    <td className={cn("p-0", at.category)}>
                      <CategoryCell value={r.category} row={i} list={categories} label={kind === "credit" ? "Source" : "Category"} onCommit={(category) => void updateEntry(kind, r.id, { category })} />
                    </td>
                    <td className={cn("p-0", at.note)}>
                      <TextCell value={r.note} row={i} col="note" label="Note" onCommit={(note) => void updateEntry(kind, r.id, { note: note.trim() })} />
                    </td>
                    <td className={cn("p-0", at.amount)}>
                      <TextCell
                        value={paiseToRupeesString(r.amount)}
                        row={i}
                        col="amount"
                        label="Amount in rupees"
                        align="right"
                        parse={(v) => (parseRupees(v) ?? 0) > 0}
                        onCommit={(v) => void updateEntry(kind, r.id, { amount: parseRupees(v)! })}
                      />
                    </td>
                    <td className={cn("p-0 text-center", at.action)}>
                      <button
                        type="button"
                        aria-label={`Delete ${r.note || r.category} on ${r.date}`}
                        onClick={() => void deleteWithUndo(r, kind)}
                        className="grid size-11 sm:size-9 place-items-center rounded-md text-muted-foreground opacity-60 hover:bg-muted hover:text-destructive group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {showBook && (
                <tr className="border-b bg-muted/30 text-sm max-sm:flex max-sm:justify-between">
                  <td className="px-3 py-2.5" colSpan={cols - 2}>
                    <span className="flex items-center gap-2 font-medium">
                      <BookSwatch color={g.book.color} />
                      {g.book.name} subtotal
                      <span className="font-normal text-muted-foreground">
                        {countLabel(g.rows.length, kind)}
                      </span>
                    </span>
                  </td>
                  <td className="num px-3 py-2.5 text-right font-semibold">{formatINR(g.total)}</td>
                  <td className="max-sm:hidden" />
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
        <tfoot className="max-sm:block">
          <tr className="border-t bg-muted/40 font-medium max-sm:flex max-sm:justify-between">
            <td className="px-3 py-3" colSpan={cols - 2}>
              {showBook ? "Total, all ledgers" : current ? `${current.name} total` : "Total"}
              <span className="ml-2 font-normal text-muted-foreground">
                {countLabel(rows.length, kind)}
              </span>
            </td>
            <td className="num px-3 py-3 text-right font-semibold">{formatINR(total)}</td>
            <td className="max-sm:hidden" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
