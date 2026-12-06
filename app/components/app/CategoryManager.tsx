"use client";

import { useEffect, useId, useState } from "react";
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
import { CATEGORY_NAME_MAX, CATEGORY_PALETTE, type CategoryDef } from "@/lib/categories";
import { addCategory, deleteCategory, entriesOf, updateCategory, useLedger, type EntryKind } from "@/lib/client/ledger";
import { countLabel } from "./ExpenseRow";
import { cn } from "@/lib/utils";

const words = {
  debit: { one: "category", tab: "Spending categories", placeholder: "Petrol, school fees…" },
  credit: { one: "source", tab: "Income sources", placeholder: "Pocket money, rent received…" },
} as const;

function NameField({ kind, cat }: { kind: EntryKind; cat: CategoryDef }) {
  const [draft, setDraft] = useState(cat.name);
  useEffect(() => setDraft(cat.name), [cat.name]);
  async function commit() {
    if (draft.trim() === cat.name) return setDraft(cat.name);
    try {
      await updateCategory(kind, cat.name, { name: draft });
      toast.success(`Renamed to ${draft.trim().replace(/\s+/g, " ")}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't rename it");
      setDraft(cat.name);
    }
  }
  return (
    <Input
      aria-label={`Name of ${words[kind].one} ${cat.name}`}
      value={draft}
      maxLength={CATEGORY_NAME_MAX}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(cat.name);
          requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
        }
      }}
      className="h-10 min-w-0 flex-1"
    />
  );
}

function DeleteDialog({ kind, cat, count, list, onClose }: { kind: EntryKind; cat: CategoryDef | null; count: number; list: CategoryDef[]; onClose: () => void }) {
  const others = list.filter((c) => c.name !== cat?.name);
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (cat) setTarget(others.find((c) => c.name === "Other")?.name ?? others[0]?.name ?? "");
    // Pick a default only when the dialog opens for a category.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat]);
  const one = words[kind].one;

  return (
    <AlertDialog open={!!cat} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {cat?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {count === 0 ? `No entries use this ${one}.` : `${countLabel(count, kind)} use${count === 1 ? "s" : ""} it. They'll move to the ${one} you pick; nothing is deleted.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {count > 0 && (
          <label className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm">
            <span className="shrink-0">Move them to</span>
            <select
              aria-label={`${one} to move entries to`}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-md border bg-card px-2"
            >
              {others.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={async () => {
              if (!cat) return;
              try {
                await deleteCategory(kind, cat.name, target);
                toast.success(count > 0 ? `Deleted. ${countLabel(count, kind)} moved to ${target}.` : "Deleted");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Couldn't delete it");
              }
            }}
          >
            Delete {one}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AddRow({ kind }: { kind: EntryKind }) {
  const id = useId();
  const [name, setName] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const added = await addCategory(kind, name);
      setName("");
      toast.success(`Added ${added}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add it");
    }
  }
  return (
    <form onSubmit={submit} className="flex gap-2" noValidate>
      <label htmlFor={`${id}-new`} className="sr-only">
        New {words[kind].one}
      </label>
      <Input id={`${id}-new`} placeholder={words[kind].placeholder} maxLength={CATEGORY_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" />
      <Button type="submit" variant="outline" disabled={!name.trim()}>
        <Plus /> Add
      </Button>
    </form>
  );
}

/** Settings → Categories: the person's own spending categories and income sources. */
export function CategoryManager() {
  const ledger = useLedger();
  const [kind, setKind] = useState<EntryKind>("debit");
  const [deleting, setDeleting] = useState<CategoryDef | null>(null);
  const list = ledger.categories[kind];
  const counts = new Map<string, number>();
  for (const e of entriesOf(ledger, kind)) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Which list">
        {(["debit", "credit"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={cn("transition-ui h-11 rounded-md px-3 text-sm text-muted-foreground sm:h-9", kind === k && "bg-card font-medium text-foreground shadow-sm")}
          >
            {words[k].tab}
          </button>
        ))}
      </div>

      <ul key={kind} className="animate-enter-soft divide-y rounded-xl border bg-card">
        {list.map((cat) => {
          const count = counts.get(cat.name) ?? 0;
          return (
            <li key={cat.name} className="flex items-center gap-2 px-3 py-2">
              <DropdownMenu>
                <DropdownMenuTrigger aria-label={`Colour of ${cat.name}`} className="transition-ui grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted sm:size-9">
                  <span className="size-3.5 rounded-full" style={{ background: cat.color }} aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="grid grid-cols-6 gap-1 p-2">
                  {CATEGORY_PALETTE.map((c) => (
                    <DropdownMenuItem
                      key={c}
                      aria-label={`Use colour ${c}`}
                      onSelect={() => void updateCategory(kind, cat.name, { color: c })}
                      className={cn("grid size-9 place-items-center p-0", cat.color === c && "ring-2 ring-ring")}
                    >
                      <span className="size-4 rounded-full" style={{ background: c }} aria-hidden />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <NameField kind={kind} cat={cat} />
              <span className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground sm:block">{countLabel(count, kind)}</span>
              <button
                type="button"
                aria-label={`Delete ${cat.name}`}
                title={list.length <= 1 ? "Keep at least one" : `Delete ${words[kind].one}`}
                disabled={list.length <= 1}
                onClick={() => setDeleting(cat)}
                className="transition-ui grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-30 disabled:hover:bg-transparent sm:size-9"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>

      <AddRow kind={kind} />
      <DeleteDialog kind={kind} cat={deleting} count={deleting ? (counts.get(deleting.name) ?? 0) : 0} list={list} onClose={() => setDeleting(null)} />
    </div>
  );
}
