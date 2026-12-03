"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronRight, Lock, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/app/AppShell";
import { RequireUnlocked } from "@/components/app/EncryptionPanels";
import { useCreateGroup, useGroups } from "@/lib/client/groups";

function CreateGroup() {
  const id = useId();
  const router = useRouter();
  const create = useCreateGroup();
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        try {
          const gid = await create.mutateAsync(name.trim().slice(0, 60));
          toast.success("Group created");
          router.push(`/groups/${gid}`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't create the group");
        }
      }}
    >
      <div className="w-full space-y-2 sm:w-72">
        <Label htmlFor={id}>New group</Label>
        <Input id={id} placeholder="Goa trip, Flat 302…" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <Button type="submit" disabled={create.isPending || !name.trim()}>
        <Plus /> Create group
      </Button>
    </form>
  );
}

function GroupList() {
  const { data, isLoading, error, refetch } = useGroups();
  if (isLoading) return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  if (error)
    return (
      <div className="rounded-xl border bg-card p-6 text-sm">
        <p>{error.message}</p>
        <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  return (
    <div className="space-y-8">
      <CreateGroup />
      {data!.length === 0 ? (
        <section className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
          <h2 className="font-semibold">No groups yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Create one for a trip, a flat or a dinner club, then invite people by email. Only members can read what&apos;s inside.
          </p>
        </section>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {data!.map((g) => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-muted/50">
                <span className="grid size-10 place-items-center rounded-lg bg-accent font-semibold text-accent-foreground" aria-hidden>
                  {g.locked ? <Lock className="size-4" /> : g.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{g.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {g.locked ? "Waiting for a member to re-share access" : g.role === "owner" ? "You own this group" : "Member"}
                  </span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <>
      <PageHeader title="Groups" description="Split costs with friends and flatmates. Amounts are encrypted so only members can read them." />
      <RequireUnlocked why="Groups are stored online, encrypted with keys only members hold.">
        <GroupList />
      </RequireUnlocked>
    </>
  );
}
