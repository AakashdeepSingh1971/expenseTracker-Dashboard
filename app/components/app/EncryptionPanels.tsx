"use client";

import { useId, useState } from "react";
import { Check, Copy, Download, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { useVault } from "@/lib/client/vault";

const MIN_PASSPHRASE = 10;

function PassphraseFields({ label = "Passphrase", confirm = true }: { label?: string; confirm?: boolean }) {
  const id = useId();
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${id}-p`}>{label}</Label>
        <Input id={`${id}-p`} name="passphrase" type="password" autoComplete="new-password" minLength={MIN_PASSPHRASE} required />
        <p className="text-xs text-muted-foreground">At least {MIN_PASSPHRASE} characters. A short sentence is easy to remember.</p>
      </div>
      {confirm && (
        <div className="space-y-2">
          <Label htmlFor={`${id}-c`}>Type it again</Label>
          <Input id={`${id}-c`} name="confirm" type="password" autoComplete="new-password" required />
        </div>
      )}
    </>
  );
}

function readPassphrase(form: HTMLFormElement, confirm = true): string {
  const data = new FormData(form);
  const p = String(data.get("passphrase") ?? "");
  if (p.length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters`);
  if (confirm && p !== String(data.get("confirm") ?? "")) throw new Error("The two passphrases don't match");
  return p;
}

/** Shown exactly once after setup or reset. The user must confirm they saved it. */
export function RecoveryKeyDialog({ recoveryKey, onDone }: { recoveryKey: string | null; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const download = () => {
    const text = `Ledgerly recovery key\n\n${recoveryKey}\n\nUse this if you forget your encryption passphrase.\nKeep it somewhere safe and private. Anyone with it and your login can read your data.\n`;
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([text], { type: "text/plain" })),
      download: "ledgerly-recovery-key.txt",
    });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Dialog open={!!recoveryKey} onOpenChange={() => undefined}>
      <DialogContent onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()} className="[&>button:last-child]:hidden">
        <DialogHeader>
          <DialogTitle>Save your recovery key</DialogTitle>
          <DialogDescription>
            If you forget your passphrase, this key is the only way back into your encrypted data. We can&apos;t reset it for you, and you
            won&apos;t see it again.
          </DialogDescription>
        </DialogHeader>
        <p className="num select-all break-all rounded-lg border bg-muted px-4 py-4 text-center font-semibold tracking-wider sm:text-lg">
          {recoveryKey}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(recoveryKey ?? "");
              setCopied(true);
            }}
          >
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
          <Button variant="outline" onClick={download}>
            <Download /> Download as file
          </Button>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 size-4 accent-[hsl(var(--primary))]" />
          I&apos;ve saved my recovery key somewhere safe
        </label>
        <Button disabled={!saved} onClick={onDone}>
          Done
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function SetupEncryption() {
  const vault = useVault();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  return (
    <>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setBusy(true);
          try {
            setRecoveryKey(await vault.setUpEncryption(readPassphrase(e.currentTarget)));
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't turn on encryption");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-muted-foreground">
          Your passphrase never leaves this device. It locks your backups and group data so that only you and your group members can read
          them. It&apos;s separate from your login password.
        </p>
        <PassphraseFields />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>
          <KeyRound /> {busy ? "Creating keys…" : "Turn on encryption"}
        </Button>
      </form>
      <RecoveryKeyDialog recoveryKey={recoveryKey} onDone={() => { setRecoveryKey(null); toast.success("Encryption is on"); }} />
    </>
  );
}

type Mode = "unlock" | "recover" | "reset";

export function UnlockEncryption({ compact = false }: { compact?: boolean }) {
  const vault = useVault();
  const [mode, setMode] = useState<Mode>("unlock");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<string | null>(null);
  const id = useId();

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {mode === "unlock" && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const p = String(new FormData(e.currentTarget).get("passphrase") ?? "");
            void run(async () => {
              await vault.unlock(p);
              toast.success("Unlocked on this device");
            });
          }}
        >
          {!compact && <p className="text-sm text-muted-foreground">Enter your encryption passphrase to read backups and groups on this device.</p>}
          <div className="space-y-2">
            <Label htmlFor={`${id}-u`}>Encryption passphrase</Label>
            <Input id={`${id}-u`} name="passphrase" type="password" autoComplete="current-password" required />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy}>{busy ? "Unlocking…" : "Unlock"}</Button>
            <button type="button" className="text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setMode("recover"); setError(null); }}>
              Forgot passphrase?
            </button>
          </div>
        </form>
      )}

      {mode === "recover" && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void run(async () => {
              const key = String(new FormData(form).get("recovery") ?? "");
              await vault.recover(key, readPassphrase(form));
              toast.success("Passphrase reset. You're unlocked.");
              setMode("unlock");
            });
          }}
        >
          <p className="text-sm text-muted-foreground">Use the recovery key you saved when you turned on encryption, then choose a new passphrase.</p>
          <div className="space-y-2">
            <Label htmlFor={`${id}-r`}>Recovery key</Label>
            <Input id={`${id}-r`} name="recovery" autoComplete="off" spellCheck={false} placeholder="ABCD-EFGH-…" className="num uppercase" required />
          </div>
          <PassphraseFields label="New passphrase" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy}>{busy ? "Checking…" : "Reset passphrase"}</Button>
            <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => { setMode("unlock"); setError(null); }}>
              Back
            </button>
            <button type="button" className="text-sm text-destructive underline-offset-4 hover:underline sm:ml-auto" onClick={() => { setMode("reset"); setError(null); }}>
              Lost the recovery key too?
            </button>
          </div>
        </form>
      )}

      {mode === "reset" && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              setConfirmReset(readPassphrase(e.currentTarget));
            } catch (err) {
              setError(err instanceof Error ? err.message : "Check the passphrase");
            }
          }}
        >
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <p className="font-medium">Start over with new keys</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Your encrypted backup will be deleted. Expenses on this device are kept.</li>
              <li>You&apos;ll lose access to your groups until another member re-shares the group with you. They&apos;ll see a button for it.</li>
            </ul>
          </div>
          <PassphraseFields label="New passphrase" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-3">
            <Button type="submit" variant="destructive" disabled={busy}>Start over</Button>
            <Button type="button" variant="ghost" onClick={() => setMode("recover")}>Back</Button>
          </div>
        </form>
      )}

      <AlertDialog open={!!confirmReset} onOpenChange={(o) => !o && setConfirmReset(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your backup and create new keys?</AlertDialogTitle>
            <AlertDialogDescription>This can&apos;t be undone. Group members will need to re-share each group with you.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const p = confirmReset!;
                setConfirmReset(null);
                void run(async () => {
                  setRecoveryKey(await vault.resetEncryption(p));
                  setMode("unlock");
                });
              }}
            >
              Start over
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <RecoveryKeyDialog recoveryKey={recoveryKey} onDone={() => setRecoveryKey(null)} />
    </div>
  );
}

/** Renders children only when signed in with encryption unlocked; otherwise the right next step. */
export function RequireUnlocked({ children, why }: { children: React.ReactNode; why: string }) {
  const { status, me, keys } = useVault();
  if (status === "loading") return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  if (status === "signed-out")
    return (
      <section className="rounded-xl border border-dashed bg-card px-6 py-12 text-center">
        <h2 className="text-lg font-semibold">Sign in to continue</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{why}</p>
        <Button asChild className="mt-6">
          <a href="/login">Sign in or create an account</a>
        </Button>
      </section>
    );
  if (!me?.hasKeys)
    return (
      <section className="max-w-lg rounded-xl border bg-card p-6">
        <h2 className="text-lg font-semibold">Turn on encryption</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">{why}</p>
        <SetupEncryption />
      </section>
    );
  if (!keys)
    return (
      <section className="max-w-lg rounded-xl border bg-card p-6">
        <h2 className="mb-4 text-lg font-semibold">Unlock on this device</h2>
        <UnlockEncryption />
      </section>
    );
  return <>{children}</>;
}
