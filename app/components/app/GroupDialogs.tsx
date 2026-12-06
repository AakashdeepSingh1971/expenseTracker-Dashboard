"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatINR, paiseToRupeesString, parseRupees, todayISO } from "@/lib/money";
import { sharesTotal, splitEqually } from "@/lib/split";
import { useAddEntry, type Member } from "@/lib/client/groups";
import { cn } from "@/lib/utils";

const selectCls = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function GroupExpenseDialog({
  groupId,
  members,
  meId,
  open,
  onOpenChange,
}: {
  groupId: string;
  members: Member[]; // active members only
  meId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const id = useId();
  const add = useAddEntry(groupId);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayISO());
  const [paidBy, setPaidBy] = useState(meId);
  const [mode, setMode] = useState<"equal" | "exact">("equal");
  const [included, setIncluded] = useState<Set<string>>(new Set());
  const [exact, setExact] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setNote("");
    setDate(todayISO());
    setPaidBy(meId);
    setMode("equal");
    setIncluded(new Set(members.map((m) => m.userId)));
    setExact({});
    setError(null);
  }, [open, meId, members]);

  const total = parseRupees(amount) ?? 0;
  const exactPaise = Object.fromEntries(members.map((m) => [m.userId, parseRupees(exact[m.userId] || "0") ?? 0]));
  const exactSum = sharesTotal(exactPaise);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (total <= 0) return setError("Enter an amount above ₹0");
    if (!note.trim()) return setError("Add a short note so everyone knows what this was");
    let shares: Record<string, number>;
    if (mode === "equal") {
      if (included.size === 0) return setError("Pick at least one person to split between");
      shares = splitEqually(total, members.map((m) => m.userId).filter((u) => included.has(u)));
    } else {
      if (exactSum !== total) return setError(`Shares add up to ${formatINR(exactSum)}, but the total is ${formatINR(total)}`);
      shares = Object.fromEntries(Object.entries(exactPaise).filter(([, v]) => v > 0));
    }
    try {
      await add.mutateAsync({ kind: "expense", date, note: note.trim().slice(0, 120), amount: total, paidBy, shares, splitMode: mode });
      toast.success("Expense added to the group");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the expense");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add group expense</DialogTitle>
          <DialogDescription>Encrypted on your device before it&apos;s sent.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${id}-a`}>Amount (₹)</Label>
              <Input id={`${id}-a`} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} className="num text-lg font-semibold" />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${id}-d`}>Date</Label>
              <Input id={`${id}-d`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-n`}>What was it for?</Label>
            <Input id={`${id}-n`} maxLength={120} placeholder="Dinner at Toit" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-p`}>Paid by</Label>
            <select id={`${id}-p`} className={selectCls} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.userId === meId ? "You" : m.name}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-3">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium">Split</legend>
              <div className="inline-flex rounded-lg border bg-muted/60 p-0.5" role="radiogroup" aria-label="Split method">
                {(["equal", "exact"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => setMode(m)}
                    className={cn("transition-ui h-11 sm:h-8 rounded-md px-3 text-xs text-muted-foreground", mode === m && "bg-card text-foreground shadow-sm")}
                  >
                    {m === "equal" ? "Equally" : "Exact amounts"}
                  </button>
                ))}
              </div>
            </div>
            <ul className="divide-y rounded-lg border">
              {members.map((m) => {
                const share = mode === "equal" && included.has(m.userId) && total > 0
                  ? splitEqually(total, members.map((x) => x.userId).filter((u) => included.has(u)))[m.userId]
                  : 0;
                return (
                  <li key={m.userId} className="flex min-h-12 items-center gap-3 px-3">
                    {mode === "equal" ? (
                      <label className="flex flex-1 items-center gap-3 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-[hsl(var(--primary))]"
                          checked={included.has(m.userId)}
                          onChange={(e) =>
                            setIncluded((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(m.userId);
                              else n.delete(m.userId);
                              return n;
                            })
                          }
                        />
                        {m.userId === meId ? "You" : m.name}
                        <span className="num ml-auto text-muted-foreground">{share ? formatINR(share) : ""}</span>
                      </label>
                    ) : (
                      <>
                        <span className="flex-1 text-sm">{m.userId === meId ? "You" : m.name}</span>
                        <Input
                          aria-label={`Share for ${m.name}`}
                          inputMode="decimal"
                          placeholder="0"
                          value={exact[m.userId] ?? ""}
                          onChange={(e) => setExact((x) => ({ ...x, [m.userId]: e.target.value }))}
                          className="num h-9 w-28 text-right"
                        />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {mode === "exact" && total > 0 && (
              <p className={cn("text-xs", exactSum === total ? "text-success" : "text-muted-foreground")}>
                {formatINR(exactSum)} of {formatINR(total)} assigned
              </p>
            )}
          </fieldset>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={add.isPending}>Add expense</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface SettlePrefill {
  from: string;
  to: string;
  amount: number;
}

export function SettleDialog({
  groupId,
  members,
  meId,
  prefill,
  onClose,
}: {
  groupId: string;
  members: Member[];
  meId: string;
  prefill: SettlePrefill | null;
  onClose: () => void;
}) {
  const id = useId();
  const add = useAddEntry(groupId);
  const [from, setFrom] = useState(meId);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setFrom(prefill.from);
    setTo(prefill.to);
    setAmount(prefill.amount ? paiseToRupeesString(prefill.amount) : "");
    setError(null);
  }, [prefill]);

  const name = (u: string) => (u === meId ? "You" : members.find((m) => m.userId === u)?.name ?? "Former member");

  return (
    <Dialog open={!!prefill} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>For money paid back by UPI, cash or bank transfer.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const paise = parseRupees(amount);
            if (!paise || paise <= 0) return setError("Enter an amount above ₹0");
            if (!to || from === to) return setError("Pick two different people");
            try {
              await add.mutateAsync({ kind: "settlement", date: todayISO(), from, to, amount: paise, method: "paid" });
              toast.success(`Recorded: ${name(from)} paid ${name(to)} ${formatINR(paise)}`);
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't record the payment");
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${id}-f`}>Who paid</Label>
              <select id={`${id}-f`} className={selectCls} value={from} onChange={(e) => setFrom(e.target.value)}>
                {members.map((m) => <option key={m.userId} value={m.userId}>{name(m.userId)}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-t`}>Paid to</Label>
              <select id={`${id}-t`} className={selectCls} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="" disabled>Choose</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{name(m.userId)}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-a`}>Amount (₹)</Label>
            <Input id={`${id}-a`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="num" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={add.isPending}>Record payment</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
