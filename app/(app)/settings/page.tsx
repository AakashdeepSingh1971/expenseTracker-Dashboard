"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/app/AppShell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SchemePicker } from "@/components/SchemePicker";
import { SetupEncryption, UnlockEncryption } from "@/components/app/EncryptionPanels";
import { formatINR, paiseToRupeesString, parseRupees } from "@/lib/money";
import { clearExpenses, setMonthlyBudget, useLedger } from "@/lib/client/ledger";
import { BookManager } from "@/components/app/BookManager";
import { CategoryManager } from "@/components/app/CategoryManager";
import { useVault } from "@/lib/client/vault";
import { SyncControls } from "@/components/app/SyncControls";
import { useSyncStatus } from "@/lib/client/syncLoop";
import { exportAllCSV, exportXLSX } from "@/lib/client/export";

function Section({ id, title, description, children }: { id?: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-24 gap-4 border-b py-8 first:pt-0 last:border-b-0 md:grid-cols-[240px_1fr] md:gap-10">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 max-w-lg">{children}</div>
    </section>
  );
}

function BudgetForm() {
  const ledger = useLedger();
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ledger.loaded) setValue(ledger.monthlyBudget ? paiseToRupeesString(ledger.monthlyBudget) : "");
  }, [ledger.loaded, ledger.monthlyBudget]);

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim()) {
          await setMonthlyBudget(null);
          return toast.success("Budget removed");
        }
        const paise = parseRupees(value);
        if (!paise) return setError("Enter an amount like 25000");
        setError(null);
        await setMonthlyBudget(paise);
        toast.success(`Monthly budget set to ${formatINR(paise)}`);
      }}
    >
      <div className="w-full space-y-2 sm:w-56">
        <Label htmlFor={id}>Monthly budget (₹)</Label>
        <Input id={id} inputMode="decimal" placeholder="No budget" value={value} onChange={(e) => setValue(e.target.value)} className="num" aria-invalid={!!error} />
      </div>
      <Button type="submit" variant="outline">Save budget</Button>
      {error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}

function ChangePassphrase() {
  const vault = useVault();
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Change passphrase
      </Button>
    );
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const next = String(d.get("next"));
        if (next.length < 10) return toast.error("Use at least 10 characters");
        if (next !== String(d.get("confirm"))) return toast.error("The new passphrases don't match");
        try {
          await vault.changePassphrase(String(d.get("current")), next);
          toast.success("Passphrase changed");
          setOpen(false);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't change passphrase");
        }
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-c`}>Current passphrase</Label>
        <Input id={`${id}-c`} name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-n`}>New passphrase</Label>
        <Input id={`${id}-n`} name="next" type="password" autoComplete="new-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-r`}>Type it again</Label>
        <Input id={`${id}-r`} name="confirm" type="password" autoComplete="new-password" required />
      </div>
      <div className="flex gap-2">
        <Button type="submit">Change passphrase</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export default function SettingsPage() {
  const vault = useVault();
  const ledger = useLedger();
  const total = ledger.expenses.length + ledger.credits.length;
  const syncing = useSyncStatus().enabled;

  return (
    <>
      <PageHeader title="Settings" />

      <Section title="Appearance" description="Pick a colour scheme, then light, dark, or follow your device.">
        <div className="space-y-4">
          <SchemePicker />
          <ThemeToggle />
        </div>
      </Section>

      <Section id="ledgers" title="Ledgers" description="Separate books, like Home and Shop. Each has its own subtotal; Overview and Expenses add them up.">
        <BookManager />
      </Section>

      <Section id="categories" title="Categories" description="Your own spending categories and income sources. Renaming one renames it on every entry; deleting one moves its entries to another.">
        <CategoryManager />
      </Section>

      <Section id="budget" title="Budget" description="One monthly budget across all ledgers, shown on the Overview. Leave empty for no budget.">
        <BudgetForm />
      </Section>

      <Section title="Account" description="Only needed for sync and groups. Personal expenses work without one.">
        {vault.status === "loading" ? (
          <div className="h-10 w-48 animate-pulse rounded-md bg-muted" />
        ) : vault.status === "signed-out" ? (
          <Button asChild>
            <Link href="/login">Sign in or create an account</Link>
          </Button>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">{vault.me?.name}</p>
              <p className="text-sm text-muted-foreground">{vault.me?.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void vault.signOut()}>Sign out</Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" className="text-destructive hover:text-destructive">Delete account</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete your account?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This deletes your login, your encrypted backup and any groups you own that have no other members. You&apos;ll leave
                      other groups, and your past entries stay there under your name. Expenses on this device are kept. This can&apos;t be
                      undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={async () => {
                        try {
                          await vault.deleteAccount();
                          toast.success("Account deleted");
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : "Couldn't delete the account");
                        }
                      }}
                    >
                      Delete account
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        )}
      </Section>

      {vault.status === "signed-in" && (
        <Section
          title="Encryption and sync"
          description="Synced ledgers and group data are encrypted on your device before upload. Nobody else, including us, can read them."
        >
          {!vault.me?.hasKeys ? (
            <SetupEncryption />
          ) : !vault.keys ? (
            <UnlockEncryption />
          ) : (
            <div className="space-y-8">
              <SyncControls />
              <div className="flex flex-wrap gap-2 border-t pt-6">
                <ChangePassphrase />
                <Button variant="ghost" onClick={() => void vault.lock().then(() => toast.success("Locked on this device"))}>
                  <Lock /> Lock this device
                </Button>
              </div>
            </div>
          )}
        </Section>
      )}

      <Section title="Your data" description="Download everything on this device, or wipe it.">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!total} onClick={() => void exportXLSX(ledger.expenses, ledger.books, "ledgerly-all.xlsx", { credits: ledger.credits })}>
            Export to Excel
          </Button>
          <Button variant="outline" disabled={!total} onClick={() => exportAllCSV(ledger.expenses, ledger.credits, ledger.books, "ledgerly-all.csv")}>
            Export to CSV
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="text-destructive hover:text-destructive" disabled={!total}>
                {syncing ? "Delete all entries" : "Delete all on this device"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{syncing ? `Delete all ${total} entries?` : `Delete all ${total} entries on this device?`}</AlertDialogTitle>
                <AlertDialogDescription>
                  {syncing
                    ? "Every expense and income entry is deleted on this device and on every device you sync with. Your ledgers, categories and budget stay. This can't be undone."
                    : "Every expense and income entry is deleted. Your ledgers, categories and budget stay. Your synced copy (if you have one) is not affected. Without one, this can't be undone."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={async () => {
                    await clearExpenses(syncing);
                    toast.success(syncing ? "Deleted all entries" : "Deleted all entries on this device");
                  }}
                >
                  Delete all
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </Section>
    </>
  );
}
