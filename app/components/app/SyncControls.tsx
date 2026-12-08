"use client";

import { useEffect, useId, useState } from "react";
import { History } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { useLedger } from "@/lib/client/ledger";
import { useVault } from "@/lib/client/vault";
import { lastBackupTime, restoreBackup } from "@/lib/client/backup";
import { previewFirstSync, replaceSyncedCopy, setSyncEnabled, syncStatusText, syncWasEverEnabled, useSyncStatus } from "@/lib/client/syncLoop";
import { entryCount } from "@/lib/sync";

/** "Sync this device" switch, its status, and the rarely needed Restore under "More". Shown only when unlocked. */
export function SyncControls() {
  const { keys, me } = useVault();
  const ledger = useLedger();
  const status = useSyncStatus();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ local: number; remote: number } | null>(null);

  if (!keys || !me) return null;
  const who = { userId: me.id, masterKey: keys.masterKey, publicKey: keys.publicKey };

  const turnOn = async () => {
    setBusy(true);
    try {
      // First time on a device that has entries: show what will be combined before anything changes.
      if (!(await syncWasEverEnabled()) && entryCount(ledger) > 0) {
        setPreview(await previewFirstSync(keys.masterKey));
        return;
      }
      await setSyncEnabled(true, who);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't turn on sync");
    } finally {
      setBusy(false);
    }
  };

  const confirmFirst = async () => {
    setPreview(null);
    setBusy(true);
    try {
      await setSyncEnabled(true, who);
      toast.success("Sync is on for this device");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't turn on sync");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={id}>Sync this device</Label>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {status.enabled ? syncStatusText(status) : "Keeps the same entries on every device you sign in to. The server only stores scrambled data it can't read."}
          </p>
          {status.enabled && status.nearLimit && <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">Your ledger is close to the sync limit</p>}
        </div>
        <Switch id={id} checked={status.enabled} disabled={busy} onCheckedChange={(on) => void (on ? turnOn() : setSyncEnabled(false))} />
      </div>

      {status.enabled && status.state === "paused" && status.canReplace && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" disabled={busy}>
              Replace synced copy with this device
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace your synced ledger with this device&apos;s?</AlertDialogTitle>
              <AlertDialogDescription>
                Your encryption was reset, and another device still using the old key saved the synced copy, so it can&apos;t be read any more. It will be replaced by the {entryCount(ledger)} entries on this device. Entries that exist only on that other device are not included; unlock it with your new passphrase and turn sync on there to add them back.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  setBusy(true);
                  try {
                    await replaceSyncedCopy();
                    toast.success("Synced copy replaced");
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't replace the synced copy");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Replace synced copy
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <AlertDialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Combine this device with your synced ledger?</AlertDialogTitle>
            <AlertDialogDescription>
              {preview?.local} {preview?.local === 1 ? "entry" : "entries"} on this device + {preview?.remote} in your synced ledger will be combined. Nothing on this device is replaced.
              {preview && preview.remote > 0 && " Entries you deleted here after your last backup may come back; you can delete them again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmFirst()}>Combine and sync</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <details className="group text-sm">
        <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">More</summary>
        <RestoreFromBackup masterKey={keys.masterKey} />
      </details>
    </div>
  );
}

/** Makes this device match the synced copy exactly (today's Restore, kept for rare cases). */
function RestoreFromBackup({ masterKey }: { masterKey: CryptoKey }) {
  const ledger = useLedger();
  const [last, setLast] = useState<Date | null | undefined>(undefined);

  useEffect(() => {
    lastBackupTime().then(setLast).catch(() => setLast(null));
  }, []);

  return (
    <div className="mt-3 space-y-2">
      <p className="text-muted-foreground">Replace everything on this device with the synced copy{last ? ` from ${last.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}.</p>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={!last}>
            <History /> Restore from backup
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace this device&apos;s entries with your backup?</AlertDialogTitle>
            <AlertDialogDescription>
              The {entryCount(ledger)} entries (expenses and income) on this device will be replaced by the backup from {last?.toLocaleDateString("en-IN")}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                try {
                  const n = await restoreBackup(masterKey);
                  toast.success(`Restored ${n} entries`);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Restore failed");
                }
              }}
            >
              Restore backup
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
