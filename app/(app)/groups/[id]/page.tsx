"use client";

import Link from "next/link";
import { use, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, HandCoins, KeyRound, Plus, Trash2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { RequireUnlocked } from "@/components/app/EncryptionPanels";
import { GroupExpenseDialog, SettleDialog, type SettlePrefill } from "@/components/app/GroupDialogs";
import { formatINR } from "@/lib/money";
import { computeBalances, suggestSettlements } from "@/lib/split";
import {
  toGroupItem,
  useAddEntry,
  useDeleteEntry,
  useDeleteGroup,
  useGroup,
  useInviteMember,
  useRemoveMember,
  useReshareKey,
  type Member,
} from "@/lib/client/groups";
import { useVault } from "@/lib/client/vault";
import { cn } from "@/lib/utils";

function InviteForm({ groupId }: { groupId: string }) {
  const id = useId();
  const invite = useInviteMember(groupId);
  const [email, setEmail] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await invite.mutateAsync(email.trim());
          toast.success(`Added ${email.trim()}`);
          setEmail("");
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't add them");
        }
      }}
    >
      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor={id}>Add by email</Label>
        <Input id={id} type="email" placeholder="friend@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <Button type="submit" variant="outline" disabled={invite.isPending}>Add</Button>
    </form>
  );
}

function GroupView({ id }: { id: string }) {
  const router = useRouter();
  const { me } = useVault();
  const meId = me!.id;
  const { data, isLoading, error } = useGroup(id);
  const addEntry = useAddEntry(id);
  const deleteEntry = useDeleteEntry(id);
  const removeMember = useRemoveMember(id);
  const reshare = useReshareKey(id);
  const deleteGroup = useDeleteGroup();
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [settle, setSettle] = useState<SettlePrefill | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const derived = useMemo(() => {
    if (!data || data.locked) return null;
    const balances = computeBalances(data.entries.map((e) => toGroupItem(e.data)));
    return { balances, transfers: suggestSettlements(balances) };
  }, [data]);

  if (isLoading) return <div className="h-64 animate-pulse rounded-xl bg-muted" />;
  if (error) return <p className="rounded-xl border bg-card p-6 text-sm">{error.message}</p>;
  if (!data) return null;

  if (data.locked)
    return (
      <section className="rounded-xl border bg-card p-6">
        <h1 className="text-xl font-semibold">Waiting for access</h1>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">
          Your encryption keys changed, so you can&apos;t open this group yet. Ask any member to open the group and press
          &quot;Re-share access&quot; next to your name.
        </p>
      </section>
    );

  const active = data.members.filter((m) => !m.removedAt);
  const name = (u: string) => (u === meId ? "You" : data.members.find((m) => m.userId === u)?.name ?? "Former member");
  const bal = (u: string) => derived!.balances[u] ?? 0;
  const myBalance = bal(meId);
  const isOwner = data.myRole === "owner";
  const entries = [...data.entries].reverse();

  /** Zero a member's balance against the owner, recorded in history (DECISIONS.md: no removal with money owed). */
  async function clearBalance(m: Member, method: "outside" | "written-off") {
    const b = bal(m.userId);
    if (b === 0) return;
    const owner = data!.group.ownerId;
    await addEntry.mutateAsync({
      kind: "settlement",
      date: new Date().toISOString().slice(0, 10),
      from: b < 0 ? m.userId : owner,
      to: b < 0 ? owner : m.userId,
      amount: Math.abs(b),
      method,
    });
  }

  async function doRemove(m: Member) {
    try {
      await removeMember.mutateAsync(m.userId);
      if (m.userId === meId) {
        toast.success("You left the group");
        router.push("/groups");
      } else toast.success(`${m.name} no longer has access`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove them");
    }
    setRemoving(null);
  }

  return (
    <>
      <Link href="/groups" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All groups
      </Link>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">{data.name}</h1>
          <p className={cn("mt-1 text-sm", myBalance < 0 ? "text-warning" : "text-muted-foreground")}>
            {myBalance === 0 ? "You're all settled up" : myBalance < 0 ? `You owe ${formatINR(-myBalance)}` : `You're owed ${formatINR(myBalance)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSettle({ from: meId, to: "", amount: 0 })}>
            <HandCoins /> Record payment
          </Button>
          <Button onClick={() => setExpenseOpen(true)}>
            <Plus /> Add expense
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="min-w-0 rounded-xl border bg-card px-5 pt-4">
          <h2 className="text-sm font-medium">Activity</h2>
          {entries.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">No expenses yet. Add the first one, like the cab from the airport.</p>
          ) : (
            <ul className="stagger divide-y">
              {entries.map((e) => {
                const d = e.data;
                const canDelete = e.authorId === meId || isOwner;
                return (
                  <li key={e.id} className="animate-enter flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      {d.kind === "expense" ? (
                        <>
                          <p className="truncate text-sm font-medium">{d.note}</p>
                          <p className="text-xs text-muted-foreground">
                            {name(d.paidBy)} paid
                            {d.shares[meId] ? `, your share ${formatINR(d.shares[meId])}` : ", not in your split"}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-medium">
                            {name(d.from)} {d.method === "written-off" ? "had a balance written off with" : "paid"} {name(d.to)}
                          </p>
                          <p className="text-xs text-muted-foreground">{d.method === "outside" ? "Settled outside the app" : "Payment"}</p>
                        </>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="num text-sm font-semibold">{formatINR(d.amount)}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label="Delete entry"
                        onClick={() => deleteEntry.mutate(e.id, { onSuccess: () => toast.success("Entry deleted") })}
                        className="transition-ui grid size-11 sm:size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="space-y-6">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-sm font-medium">Settle up</h2>
            {derived!.transfers.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Everyone is even.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {derived!.transfers.map((t) => (
                  <li key={`${t.from}-${t.to}`} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{name(t.from)}</span> → <span className="font-medium">{name(t.to)}</span>
                    </span>
                    <span className="num font-semibold">{formatINR(t.amount)}</span>
                    <Button size="sm" variant="ghost" onClick={() => setSettle(t)}>Record</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="text-sm font-medium">Members</h2>
            <ul className="mt-3 divide-y">
              {data.members.map((m) => {
                const b = bal(m.userId);
                const gone = !!m.removedAt;
                return (
                  <li key={m.userId} className="flex items-center gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className={cn("truncate text-sm", gone && "text-muted-foreground line-through")}>
                        {m.userId === meId ? `${m.name} (you)` : m.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {gone ? "Former member" : m.role === "owner" ? "Owner" : m.needsKey ? "Needs access re-shared" : "Member"}
                        {b !== 0 && <span className={cn("num", b < 0 && "text-warning")}>{b < 0 ? `, owes ${formatINR(-b)}` : `, owed ${formatINR(b)}`}</span>}
                      </p>
                    </div>
                    {m.needsKey && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!m.publicKey || reshare.isPending}
                        title={m.publicKey ? undefined : "They need to turn on encryption again first"}
                        onClick={() => reshare.mutate(m, { onSuccess: () => toast.success(`Access re-shared with ${m.name}`) })}
                      >
                        <KeyRound /> Re-share access
                      </Button>
                    )}
                    {!gone && ((isOwner && m.userId !== meId) || (!isOwner && m.userId === meId)) && (
                      <button
                        type="button"
                        aria-label={m.userId === meId ? "Leave group" : `Remove ${m.name}`}
                        title={m.userId === meId ? "Leave group" : "Remove from group"}
                        onClick={() => setRemoving(m)}
                        className="transition-ui grid size-11 sm:size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <UserMinus className="size-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {isOwner && (
              <div className="mt-4 border-t pt-4">
                <InviteForm groupId={id} />
                <p className="mt-2 text-xs text-muted-foreground">They need an account with encryption turned on.</p>
              </div>
            )}
          </section>

          {isOwner && (
            <Button variant="ghost" className="w-full text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              Delete group
            </Button>
          )}
        </aside>
      </div>

      <GroupExpenseDialog groupId={id} members={active} meId={meId} open={expenseOpen} onOpenChange={setExpenseOpen} />
      <SettleDialog groupId={id} members={active} meId={meId} prefill={settle} onClose={() => setSettle(null)} />

      {/* Remove / leave: only allowed at a zero balance. Otherwise settle or write off first. */}
      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          {removing && bal(removing.userId) !== 0 ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {removing.userId === meId ? "Settle your balance before leaving" : `${removing.name} isn't settled up`}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {bal(removing.userId) < 0
                    ? `${name(removing.userId)} still owe${removing.userId === meId ? "" : "s"} ${formatINR(-bal(removing.userId))}.`
                    : `The group still owes ${name(removing.userId)} ${formatINR(bal(removing.userId))}.`}{" "}
                  {isOwner
                    ? "Record a payment first, or clear the balance. Clearing moves it to you as the owner and is shown in the group history."
                    : "Record a payment with the group first, then you can leave."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:flex-wrap">
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                {isOwner && (
                  <>
                    <Button variant="outline" onClick={() => void clearBalance(removing, "written-off").then(() => toast.success("Balance written off"))}>
                      Write off
                    </Button>
                    <Button onClick={() => void clearBalance(removing, "outside").then(() => toast.success("Marked as settled outside the app"))}>
                      Settled outside the app
                    </Button>
                  </>
                )}
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{removing?.userId === meId ? "Leave this group?" : `Remove ${removing?.name}?`}</AlertDialogTitle>
                <AlertDialogDescription>
                  {removing?.userId === meId
                    ? "You'll lose access right away. Your past entries stay in the history."
                    : "They lose access right away. Their past entries stay in the history under their name."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => removing && void doRemove(removing)}>
                  {removing?.userId === meId ? "Leave group" : "Remove"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {data.name} for everyone?</AlertDialogTitle>
            <AlertDialogDescription>All {data.entries.length} entries are deleted for every member. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                deleteGroup.mutate(id, {
                  onSuccess: () => {
                    toast.success("Group deleted");
                    router.push("/groups");
                  },
                })
              }
            >
              Delete group
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <RequireUnlocked why="Group data is encrypted. Unlock to read it on this device.">
      <GroupView id={id} />
    </RequireUnlocked>
  );
}
